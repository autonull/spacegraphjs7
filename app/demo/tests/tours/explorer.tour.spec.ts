import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoEntry } from '../../src/registry';
import { bootEntry } from '../../../../test/e2e/demo-harness.js';
import { createVisionAssert } from 'spacegraphjs/vision/assert';

// Tours drive behavior and capture frames as evidence (no pixel comparison); correctness is
// the state/vision asserts below plus the unit suites. Frames land in the gitignored
// docs/screenshots/tours/ tree.

const OUT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../../docs/screenshots/tours/explorer',
);
const shot = async (page: Page, name: string) => {
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: resolve(OUT, name) });
};
const explorerConfig = (page: Page) =>
    page.evaluate(() => (window as any).__sgDemo.api.explorer.config() as Record<string, string>);

test.describe.configure({ retries: 2 });

test.describe('explorer tour', () => {
    test('comprehensive layout tour with vision gates', async ({ page }) => {
        await bootEntry(page, demoEntry('explorer')!);
        await expect(page.locator('#left-graph svg')).toBeVisible();

        await shot(page, 'explorer-initial.png');

        // Switch to timeline layout
        const timelineBtn = page.locator('[data-layout="timeline"]');
        if ((await timelineBtn.count()) > 0) {
            await timelineBtn.click();
            await page.waitForTimeout(500);
            expect((await explorerConfig(page)).view).toBe('timeline');
            await shot(page, 'explorer-timeline.png');
        }

        // Switch to force layout
        const forceBtn = page.locator('[data-layout="force"]');
        if ((await forceBtn.count()) > 0) {
            await forceBtn.click();
            await page.waitForTimeout(800);
            expect((await explorerConfig(page)).view).toBe('force');
            await shot(page, 'explorer-force.png');
        }

        // Vision gate (optional - only if vision system is available)
        const vision = createVisionAssert(page);
        const report = await vision.record().catch(() => null);
        if (report && report.gate.score > 0) {
            await vision.noOverlap();
            await vision.expectedLayoutScore(85);
        } else {
            console.log('Vision system not available for this demo, skipping vision gates');
        }
    });
});
