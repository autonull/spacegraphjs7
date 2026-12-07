#!/usr/bin/env node
/**
 * Cockpit flight frame-time measurement for a physical-display session.
 *
 * The <80ms flight budget (see docs/performance.md) cannot be verified under Xvfb —
 * the virtual framebuffer presentation path saturates at ~100ms on full-screen damage
 * while JS/GPU work is sub-millisecond. Run this headed on a machine with a real
 * display + GPU (an interactive console seat session), e.g.:
 *
 *   node verification/flight-measure.mjs
 *
 * It boots the pi app (?shot=cockpit, local feed), samples rAF deltas at rest and
 * during three traverseEdge flights, reports the WebGL renderer string so the
 * device is on record, and prints median/p95 against the 80ms budget.
 */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = Number(process.env.SG_FLIGHT_PORT ?? 5195);
const BUDGET_MS = 80;

const server = spawn(
    'pnpm',
    ['exec', 'vite', '--config', 'app/pi/vite.config.ts', '--port', String(PORT), '--strictPort'],
    {
        cwd: new URL('..', import.meta.url).pathname,
        stdio: 'ignore',
        env: { ...process.env, PI_LOCAL_FEED: '1' },
    },
);

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;

async function main() {
    for (let attempt = 0; attempt < 60; attempt++) {
        try {
            const probe = await fetch(`http://localhost:${PORT}/`);
            if (probe.ok) break;
        } catch {}
        await new Promise((r) => setTimeout(r, 500));
    }
    const browser = await chromium.launch({ headless: false, args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    await page.goto(`http://localhost:${PORT}/?shot=cockpit`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__pi?.ready === true, null, { timeout: 30000 });
    const renderer = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (!gl) return 'no webgl';
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return ext
            ? `${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)} | ${gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)}`
            : String(gl.getParameter(gl.RENDERER));
    });
    console.log(`WEBGL: ${renderer}`);
    const sample = (flight) =>
        page.evaluate(async (fly) => {
            const pi = window.__pi;
            pi.loadFixture();
            await new Promise((r) => setTimeout(r, 300));
            const stamps = [];
            let stop = false;
            const loop = (t) => {
                stamps.push(t);
                if (!stop) requestAnimationFrame(loop);
            };
            requestAnimationFrame(loop);
            if (fly) pi.traverseEdge(pi.edges()[0].id);
            await new Promise((r) => setTimeout(r, 1200));
            stop = true;
            return stamps.slice(1).map((t, i) => t - stamps[i]);
        }, flight);
    const report = (label, deltas) => {
        deltas.sort((a, b) => a - b);
        const median = percentile(deltas, 50);
        const p95 = percentile(deltas, 95);
        console.log(
            `${label}: frames=${deltas.length} median=${median.toFixed(1)}ms p95=${p95.toFixed(1)}ms ` +
                `(budget p95 < ${BUDGET_MS}ms: ${p95 < BUDGET_MS ? 'PASS' : 'MISS'})`,
        );
        return p95;
    };
    report('rest', await sample(false));
    let worst = 0;
    for (let i = 1; i <= 3; i++) worst = Math.max(worst, report(`flight#${i}`, await sample(true)));
    console.log(`worst flight p95: ${worst.toFixed(1)}ms — ${worst < BUDGET_MS ? 'within' : 'over'} the ${BUDGET_MS}ms budget`);
    await browser.close();
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => server.kill());
