import { chromium } from '@playwright/test';
import { BASE, readyOf, startVite } from './harness';

/**
 * The chrome-sync gate (TODO11 Phase 7): the mean frame chrome sync from
 * `__zt.stats()` on a quiet wall at 1, 9, 17 and 25 windows. The full
 * sync stays while the mean is under the budget; above it, a per-window
 * sync pays for itself. Run with:
 *   pnpm --dir app/zoom-terminal run chrome-bench
 * A quiet simulated wall prints rarely, so the sync count is small: read
 * the mean, not the rate.
 */

const BUDGET_MS = 4;
const SETTLE_MS = 3000;
const SIZES = [1, 9, 17, 25] as const;

type Sync = { readonly count: number; readonly meanMs: number };

const measure = async (page: import('@playwright/test').Page): Promise<Sync> => {
    // The first call covers boot; the next reads the settled wall.
    await page.evaluate(() => window.__zt.stats());
    await page.waitForTimeout(SETTLE_MS);
    return (await page.evaluate(() => window.__zt.stats())).syncChrome;
};

const main = async (): Promise<void> => {
    const proc = await startVite();
    try {
        const browser = await chromium.launch();
        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
        await page.goto(`${BASE}?mode=sim`);
        await readyOf(page, 30_000);
        await page.evaluate(() => window.__zt.fitAll());

        const measured: { size: number; sync: Sync }[] = [];
        let windows = await page.evaluate(() => window.__zt.defs().length);
        for (const size of SIZES) {
            while (windows < size) {
                await page.evaluate(() => window.__zt.addTerminal());
                windows += 1;
            }
            measured.push({ size, sync: await measure(page) });
        }
        for (const { size, sync } of measured)
            console.log(`${size} windows: ${sync.count} syncs, mean ${sync.meanMs} ms`);

        const passed = measured.every(({ sync }) => sync.meanMs <= BUDGET_MS);
        console.log(
            `budget: mean sync ≤ ${BUDGET_MS} ms — ${
                passed ? 'PASS (the full sync stays)' : 'FAIL (a per-window sync pays)'
            }`,
        );
        await browser.close();
        if (!passed) process.exitCode = 1;
    } finally {
        proc.kill('SIGTERM');
    }
};

void main().catch((error: unknown) => {
    console.error('chrome-bench failed:', error);
    process.exit(1);
});
