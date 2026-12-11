import { chromium } from '@playwright/test';
import { BASE, readyOf, startVite } from './harness';

/**
 * Render benchmark: requestAnimationFrame intervals while the wall works —
 * idle, a camera pan/zoom flight, and a crowded wall. Run with:
 *   pnpm --dir app/zoom-terminal run render-bench [-- --headed]
 * Headless runs on software GL (SwiftShader), so the idle budget is a floor
 * for a usable frame rate (≈ 30 fps), not a desktop-GPU claim. The camera
 * flight re-renders the whole scene per viewport change and its frame
 * times vary by multiples run-to-run on software GL (observed p95 50–100 ms),
 * so that scenario reports without gating — compare its numbers directly
 * on a real GPU.
 */

const MEASURE_MS = 4000;

type BenchResult = {
    name: string;
    frames: number;
    p50: number;
    p95: number;
    p99: number;
    heapMb: number;
    budgetP95: number;
    passed: boolean;
};

const percentile = (sorted: readonly number[], p: number): number =>
    sorted.length ? (sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0) : 0;

/**
 * In-page measurement as a script string: a serialized callback would carry
 * the transpiler's name helpers (`__name`) into the page, where they do not
 * exist.
 */
const MEASURE_SCRIPT = `(async () => {
    const cmd = window.__benchCmd;
    const deadline = performance.now() + cmd.ms;
    const deltas = [];
    let last = performance.now();
    const frame = (now) => {
        deltas.push(now - last);
        last = now;
        if (now < deadline) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    if (cmd.driveCamera) {
        const { renderer } = window.__zt;
        const base = renderer.getViewport();
        const t0 = performance.now();
        const pan = (now) => {
            const k = Math.sin((now - t0) / 700);
            renderer.setViewport({
                zoom: base.zoom * (1 + 0.15 * k),
                center: [base.center[0] + 300 * k, base.center[1] + 150 * k, 0],
            });
            if (now < deadline) requestAnimationFrame(pan);
        };
        requestAnimationFrame(pan);
    }
    await new Promise((done) => setTimeout(done, cmd.ms));
    return { deltas, heapMb: (performance.memory?.usedJSHeapSize ?? 0) / 1024 / 1024 };
})()`;

/** Frame intervals over `MEASURE_MS`, optionally driving the camera the whole time. */
const measure = async (
    page: import('@playwright/test').Page,
    driveCamera: boolean,
    budgetP95: number,
): Promise<BenchResult> => {
    await page.evaluate(`window.__benchCmd = ${JSON.stringify({ ms: MEASURE_MS, driveCamera })}`);
    const { deltas, heapMb } = (await page.evaluate(MEASURE_SCRIPT)) as {
        deltas: number[];
        heapMb: number;
    };
    const sorted = [...deltas].sort((a, b) => a - b);
    const p95 = percentile(sorted, 95);
    return {
        name: '',
        frames: deltas.length,
        p50: percentile(sorted, 50),
        p95,
        p99: percentile(sorted, 99),
        heapMb,
        budgetP95,
        passed: deltas.length > 0 && p95 <= budgetP95,
    };
};

const report = (result: BenchResult): void => {
    console.log(
        `${result.name} ${result.passed ? 'PASS' : 'FAIL'}  frames=${result.frames}` +
            ` p50=${result.p50.toFixed(1)}ms p95=${result.p95.toFixed(1)}ms` +
            ` p99=${result.p99.toFixed(1)}ms heap=${result.heapMb.toFixed(1)}MB` +
            (Number.isFinite(result.budgetP95)
                ? ` (budget p95 ≤ ${result.budgetP95}ms)`
                : ' (diagnostic)'),
    );
};

const main = async (): Promise<void> => {
    const proc = await startVite();
    try {
        const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
        await page.goto(`${BASE}?mode=sim`);
        await readyOf(page, 30_000);
        await page.evaluate(() => window.__zt.fitAll());
        await page.waitForTimeout(1000);

        const results: BenchResult[] = [];
        for (const [name, driveCamera, budgetP95] of [
            ['idle-4term', false, 34],
            ['camera-4term', true, Number.POSITIVE_INFINITY],
        ] as const) {
            const result = { ...(await measure(page, driveCamera, budgetP95)), name };
            report(result);
            results.push(result);
        }
        // A crowded wall: four more windows, then idle again.
        for (let i = 0; i < 4; i += 1) await page.evaluate(() => window.__zt.addTerminal());
        await page.evaluate(() => window.__zt.fitAll());
        await page.waitForTimeout(1000);
        const crowded = { ...(await measure(page, false, 34)), name: 'idle-8term' };
        report(crowded);
        results.push(crowded);

        await browser.close();
        if (!results.every((result) => result.passed)) process.exitCode = 1;
    } finally {
        proc.kill('SIGTERM');
    }
};

void main().catch((error: unknown) => {
    console.error('render-bench failed:', error);
    process.exit(1);
});
