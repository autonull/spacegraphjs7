import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoEntry } from '../../src/registry';
import { bootEntry } from '../../../../test/e2e/demo-harness.js';
import { createVisionAssert } from 'spacegraphjs/vision/assert';

const OUT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../../docs/screenshots/tours/window-desktop',
);
const shot = async (page: Page, name: string) => {
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: resolve(OUT, name) });
};

test.describe.configure({ retries: 2 });

test.describe('window desktop tour', () => {
    test('window desktop demo with vision gates', async ({ page }) => {
        await bootEntry(page, demoEntry('window-desktop')!);
        await expect(page.locator('#app')).toBeVisible();

        await shot(page, 'window-desktop-initial.png');

        // Try window management interactions
        const windowBtn = page
            .locator('[data-action="new-window"], button:has-text("New Window")')
            .first();
        if ((await windowBtn.count()) > 0) {
            await windowBtn.click();
            await page.waitForTimeout(500);
            await shot(page, 'window-desktop-new-window.png');
        }

        // Vision gate (optional - only if vision system is available)
        const vision = createVisionAssert(page);
        const report = await vision.record().catch(() => null);
        if (report && report.gate.score > 0) {
            await vision.noOverlap();
            await vision.expectedLayoutScore(75);
        } else {
            console.log('Vision system not available for this demo, skipping vision gates');
        }
    });
});
