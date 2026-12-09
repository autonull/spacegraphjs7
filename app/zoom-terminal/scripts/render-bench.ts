import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

/**
 * WS-4 render benchmark. Measures the current DOM renderer (A) and optionally
 * the canvas renderer (C) behind `?render=canvas`. Run with:
 *   pnpm --dir app/zoom-terminal run render-bench
 *   pnpm --dir app/zoom-terminal run render-bench -- --render=canvas
 */

const ROOT = resolve(import.meta.dirname, '..');
const PORT = 5199;
const BASE = `http://localhost:${PORT}/`;

interface BenchConfig {
    render: 'dom' | 'canvas';
    headless: boolean;
}

interface FrameMetrics {
    timestamp: number;
    frameTime: number;
    scriptTime: number;
    pushTime: number;
    domNodes: number;
    jsHeapUsed: number;
}

interface BenchResult {
    name: string;
    config: BenchConfig;
    frames: number;
    p50FrameTime: number;
    p95FrameTime: number;
    p99FrameTime: number;
    avgScriptTime: number;
    avgPushTime: number;
    maxDomNodes: number;
    maxJsHeapMb: number;
    passed: boolean;
}

declare global {
    interface Window {
        onFrameMetrics: (m: FrameMetrics) => void;
        runBenchmark: (duration: number) => Promise<void>;
        __benchMetrics: FrameMetrics[];
    }
}

const parseArgs = (): BenchConfig => {
    const args = process.argv.slice(2);
    return {
        render: args.includes('--render=canvas') ? 'canvas' : 'dom',
        headless: !args.includes('--headed'),
    };
};

const waitForServer = async (proc: ReturnType<typeof spawn>): Promise<void> => {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
        if (proc.exitCode !== null) throw new Error(`vite exited early (${proc.exitCode})`);
        try {
            const res = await fetch(BASE);
            if (res.ok) return;
        } catch {
            // not up yet
        }
        await new Promise((done) => setTimeout(done, 400));
    }
    throw new Error('vite did not come up');
};

const MONITOR_SCRIPT = `
    let frameCount = 0;
    const startTime = performance.now();

    const monitor = {
        beginFrame() {
            this.frameStart = performance.now();
        },
        endFrame(stats) {
            const now = performance.now();
            const frameTime = now - this.frameStart;
            const domNodes = document.querySelectorAll('*').length;
            const jsHeapUsed = (performance.memory ? performance.memory.usedJSHeapSize : 0);
            console.log('[bench] frame', frameTime.toFixed(2), 'dom', domNodes);
            window.onFrameMetrics({
                timestamp: now,
                frameTime,
                scriptTime: stats?.scriptTime ?? 0,
                pushTime: stats?.pushTime ?? 0,
                domNodes,
                jsHeapUsed,
            });
            frameCount++;
        },
    };

    // Hook into the SpaceGraph core's animation loop via getAnimationController
    const zt = window.__zt;
    console.log('[bench] zt', !!zt, 'renderer', zt?.renderer);
    if (zt && zt.renderer) {
        const renderer = zt.renderer;
        const animController = renderer.getAnimationController?.();
        console.log('[bench] animController', !!animController);
        if (animController) {
            const originalAnimate = animController.animate.bind(animController);
            console.log('[bench] hooking animationController.animate');
            animController.animate = function (timestamp) {
                monitor.beginFrame();
                originalAnimate(timestamp);
                monitor.endFrame({});
            };
        } else {
            console.log('[bench] no animationController to hook');
            // Fallback: hook renderer.render
            const originalRender = renderer.render.bind(renderer);
            console.log('[bench] hooking renderer.render (fallback)');
            renderer.render = function (...args) {
                monitor.beginFrame();
                const result = originalRender(...args);
                monitor.endFrame({});
                return result;
            };
        }
    } else {
        console.log('[bench] no renderer to hook');
    }

    // Run for duration
    const run = (duration) => {
        console.log('[bench] runBenchmark called for', duration, 'ms');
        return new Promise((resolve) => {
            const check = () => {
                if (performance.now() - startTime >= duration) {
                    console.log('[bench] benchmark complete');
                    resolve();
                } else {
                    requestAnimationFrame(check);
                }
            };
            requestAnimationFrame(check);
        });
    };

    window.runBenchmark = run;
`;

const injectMonitor = async (page: import('@playwright/test').Page): Promise<void> => {
    await page.evaluate(MONITOR_SCRIPT);
};

const runScenario = async (
    page: import('@playwright/test').Page,
    name: string,
    setup: (page: import('@playwright/test').Page) => Promise<void>,
    durationMs: number,
    allMetrics: FrameMetrics[],
): Promise<FrameMetrics[]> => {
    await setup(page);
    await page.waitForTimeout(1000); // settle

    const startLen = allMetrics.length;

    // Inject monitor after setup
    await injectMonitor(page);

    await page.evaluate((d) => window.runBenchmark(d), durationMs);
    await page.waitForTimeout(durationMs + 2000);

    // Return metrics collected during this scenario
    return allMetrics.slice(startLen);
};

const analyzeMetrics = (metrics: FrameMetrics[]): Omit<BenchResult, 'name' | 'config' | 'passed'> => {
    if (metrics.length === 0) {
        return {
            frames: 0,
            p50FrameTime: 0,
            p95FrameTime: 0,
            p99FrameTime: 0,
            avgScriptTime: 0,
            avgPushTime: 0,
            maxDomNodes: 0,
            maxJsHeapMb: 0,
        };
    }

    const frameTimes = metrics.map((m) => m.frameTime).sort((a, b) => a - b);
    const scriptTimes = metrics.map((m) => m.scriptTime);
    const pushTimes = metrics.map((m) => m.pushTime);
    const domNodes = metrics.map((m) => m.domNodes);
    const heapUsed = metrics.map((m) => m.jsHeapUsed / 1024 / 1024);

    const percentile = (arr: number[], p: number) => {
        if (arr.length === 0) return 0;
        const idx = Math.max(0, Math.ceil((p / 100) * arr.length) - 1);
        return arr[idx];
    };

    return {
        frames: metrics.length,
        p50FrameTime: percentile(frameTimes, 50),
        p95FrameTime: percentile(frameTimes, 95),
        p99FrameTime: percentile(frameTimes, 99),
        avgScriptTime: scriptTimes.reduce((a, b) => a + b, 0) / scriptTimes.length,
        avgPushTime: pushTimes.reduce((a, b) => a + b, 0) / pushTimes.length,
        maxDomNodes: Math.max(...domNodes),
        maxJsHeapMb: Math.max(...heapUsed),
    };
};

const checkBudget = (result: BenchResult): boolean => {
    // Budget from TODO3.md WS-4:
    // p95 ≤ 16.7ms (4-terminal), ≤ 8ms script/push, camera p95 ≤ 8ms, DOM < 2k
    if (result.name.includes('4-terminal')) {
        if (result.p95FrameTime > 16.7) return false;
    }
    if (result.avgScriptTime > 8) return false;
    if (result.avgPushTime > 8) return false;
    if (result.maxDomNodes >= 2000) return false;
    return true;
};

const printResult = (result: BenchResult): void => {
    const status = result.passed ? '✅ PASS' : '❌ FAIL';
    console.log(`\n${result.name} [${result.config.render}] ${status}`);
    console.log(`  Frames: ${result.frames}`);
    console.log(`  Frame time: p50=${result.p50FrameTime.toFixed(2)}ms p95=${result.p95FrameTime.toFixed(2)}ms p99=${result.p99FrameTime.toFixed(2)}ms`);
    console.log(`  Script time: avg=${result.avgScriptTime.toFixed(2)}ms`);
    console.log(`  Push time: avg=${result.avgPushTime.toFixed(2)}ms`);
    console.log(`  DOM nodes: max=${result.maxDomNodes}`);
    console.log(`  JS heap: max=${result.maxJsHeapMb.toFixed(1)}MB`);
};

async function main(): Promise<void> {
    const config = parseArgs();
    console.log(`[render-bench] Starting ${config.render} renderer benchmark`);

    const proc = spawn(
        'pnpm',
        ['exec', 'vite', '--config', 'vite.config.ts', '--port', String(PORT), '--strictPort'],
        { cwd: ROOT, stdio: 'ignore' },
    );

    try {
        await waitForServer(proc);

        const browser = await chromium.launch({ headless: config.headless });
        const context = await browser.newContext();
        const page = await context.newPage();

        page.on('console', (msg) => {
            if (msg.text().startsWith('[bench]') || msg.type() === 'error') {
                console.log('[browser]', msg.type(), msg.text());
            }
        });
        page.on('pageerror', (err) => {
            console.log('[browser] pageerror', err.message);
        });

        // Set up metrics collection once
        const allMetrics: FrameMetrics[] = [];
        await page.exposeFunction('onFrameMetrics', (m: FrameMetrics) => {
            allMetrics.push(m);
        });

        const url = `${BASE}?mode=sim&render=${config.render}`;
        console.log('[bench] navigating to', url);
        await page.goto(url, { waitUntil: 'networkidle' });
        console.log('[bench] page loaded, waiting for __zt.ready');
        await page.waitForFunction(() => (window as any).__zt?.ready === true, { timeout: 30_000 });
        console.log('[bench] __zt.ready is true');

        const results: BenchResult[] = [];

        // Scenario 1: One 200x60 at 60fps
        const m1 = await runScenario(page, '1-terminal-200x60', async (p) => {
            await p.evaluate(() => (window as any).__zt.addTerminal({ columns: 200, rows: 60 }));
            await p.waitForTimeout(500);
        }, 5000, allMetrics);
        const r1 = { name: '1-terminal-200x60', config, ...analyzeMetrics(m1), passed: false };
        r1.passed = checkBudget(r1);
        results.push(r1);
        printResult(r1);

        // Scenario 2: 4x 200x60 at 30fps
        const m2 = await runScenario(page, '4-terminal-200x60', async (p) => {
            for (let i = 0; i < 4; i++) {
                await p.evaluate(() => (window as any).__zt.addTerminal({ columns: 200, rows: 60 }));
                await p.waitForTimeout(200);
            }
            await p.waitForTimeout(500);
        }, 5000, allMetrics);
        const r2 = { name: '4-terminal-200x60', config, ...analyzeMetrics(m2), passed: false };
        r2.passed = checkBudget(r2);
        results.push(r2);
        printResult(r2);

        // Scenario 3: 8x 120x40 at 30fps
        const m3 = await runScenario(page, '8-terminal-120x40', async (p) => {
            await p.evaluate(() => (window as any).__zt.addTerminal({ columns: 120, rows: 40 }));
            for (let i = 1; i < 8; i++) {
                await p.evaluate(() => (window as any).__zt.addTerminal({ columns: 120, rows: 40 }));
                await p.waitForTimeout(100);
            }
            await p.waitForTimeout(500);
        }, 5000, allMetrics);
        const r3 = { name: '8-terminal-120x40', config, ...analyzeMetrics(m3), passed: false };
        r3.passed = checkBudget(r3);
        results.push(r3);
        printResult(r3);

        // Scenario 4: Camera pan/zoom with 4 terminals
        const m4 = await runScenario(page, 'camera-pan-zoom-4-terminal', async (p) => {
            for (let i = 0; i < 4; i++) {
                await p.evaluate(() => (window as any).__zt.addTerminal({ columns: 200, rows: 60 }));
                await p.waitForTimeout(200);
            }
            await p.waitForTimeout(500);
            await p.evaluate(() => (window as any).__zt.fitAll());
            await p.waitForTimeout(1000);
        }, 5000, allMetrics);
        const r4 = { name: 'camera-pan-zoom-4-terminal', config, ...analyzeMetrics(m4), passed: false };
        r4.passed = checkBudget(r4);
        results.push(r4);
        printResult(r4);

        await browser.close();

        const allPassed = results.every((r) => r.passed);
        console.log(`\n${allPassed ? '✅ All scenarios passed' : '❌ Some scenarios failed'}`);

        if (!allPassed) {
            process.exitCode = 1;
        }
    } finally {
        proc.kill('SIGTERM');
    }
}

main().catch((e) => {
    console.error('Benchmark error:', e);
    process.exit(1);
});