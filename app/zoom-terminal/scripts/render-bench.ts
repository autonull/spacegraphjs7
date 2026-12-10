import { chromium } from '@playwright/test';
import { BASE, startVite } from './harness';

/**
 * WS-4 render benchmark. Measures the current DOM renderer. Run with:
 *   pnpm --dir app/zoom-terminal run render-bench
 *   pnpm --dir app/zoom-terminal run render-bench -- --headed
 */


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

const parseHeaded = (): boolean => process.argv.includes('--headed');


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

const analyzeMetrics = (metrics: FrameMetrics[]): Omit<BenchResult, 'name' | 'passed'> => {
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
    console.log(`\n${result.name} ${status}`);
    console.log(`  Frames: ${result.frames}`);
    console.log(`  Frame time: p50=${result.p50FrameTime.toFixed(2)}ms p95=${result.p95FrameTime.toFixed(2)}ms p99=${result.p99FrameTime.toFixed(2)}ms`);
    console.log(`  Script time: avg=${result.avgScriptTime.toFixed(2)}ms`);
    console.log(`  Push time: avg=${result.avgPushTime.toFixed(2)}ms`);
    console.log(`  DOM nodes: max=${result.maxDomNodes}`);
    console.log(`  JS heap: max=${result.maxJsHeapMb.toFixed(1)}MB`);
};

async function main(): Promise<void> {
    const headless = !parseHeaded();
    console.log('[render-bench] Starting DOM renderer benchmark');

    const proc = await startVite();

    try {

        const browser = await chromium.launch({ headless });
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

        const url = `${BASE}?mode=sim`;
        console.log('[bench] navigating to', url);
        await page.goto(url, { waitUntil: 'networkidle' });
        console.log('[bench] page loaded, waiting for __zt.ready');
        await page.waitForFunction(() => (window as any).__zt?.ready === true, { timeout: 30_000 });
        console.log('[bench] __zt.ready is true');

        const results: BenchResult[] = [];

        type Page = import('@playwright/test').Page;
        const addTerminals = async (page: Page, count: number, columns: number, rows: number) => {
            for (let i = 0; i < count; i++) {
                await page.evaluate(
                    (size) => (window as any).__zt.addTerminal(size),
                    { columns, rows },
                );
                await page.waitForTimeout(200);
            }
            await page.waitForTimeout(500);
        };
        const scenarios: { name: string; setup: (page: Page) => Promise<void> }[] = [
            {
                name: '1-terminal-200x60',
                setup: (p) => addTerminals(p, 1, 200, 60),
            },
            {
                name: '4-terminal-200x60',
                setup: (p) => addTerminals(p, 4, 200, 60),
            },
            {
                name: '8-terminal-120x40',
                setup: (p) => addTerminals(p, 8, 120, 40),
            },
            {
                name: 'camera-pan-zoom-4-terminal',
                setup: async (p) => {
                    await addTerminals(p, 4, 200, 60);
                    await p.evaluate(() => (window as any).__zt.fitAll());
                    await p.waitForTimeout(1000);
                },
            },
        ];
        for (const { name, setup } of scenarios) {
            const metrics = await runScenario(page, setup, 5000, allMetrics);
            const result = { name, ...analyzeMetrics(metrics), passed: false };
            result.passed = checkBudget(result);
            results.push(result);
            printResult(result);
        }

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