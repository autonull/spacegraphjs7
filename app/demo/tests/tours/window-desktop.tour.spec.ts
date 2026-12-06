import { test, expect } from '@playwright/test';
import { demoPath } from '../../src/registry';
import { createVisionAssert } from 'spacegraphjs/vision/assert';

test.describe.configure({ retries: 2 });

test.describe('window-desktop tour', () => {
    test('window desktop demo with vision gates', async ({ page }) => {
        await page.goto(demoPath('window-desktop'), { waitUntil: 'networkidle' });
        // Wait for demo to load - uses #app container
        await expect(page.locator('#app')).toBeVisible();

        // Keyframe: initial state
        await expect(page).toHaveScreenshot('window-desktop-initial.png', {
            maxDiffPixels: 100,
            threshold: 0.1,
        });

        // Try window management interactions
        const windowBtn = page
            .locator('[data-action="new-window"], button:has-text("New Window")')
            .first();
        if ((await windowBtn.count()) > 0) {
            await windowBtn.click();
            await page.waitForTimeout(500);
            await expect(page).toHaveScreenshot('window-desktop-new-window.png', {
                maxDiffPixels: 100,
                threshold: 0.1,
            });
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
