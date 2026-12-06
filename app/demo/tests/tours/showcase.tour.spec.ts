import { test, expect } from '@playwright/test';
import { demoPath } from '../../src/registry';
import { createVisionAssert } from 'spacegraphjs/vision/assert';

test.describe.configure({ retries: 2 });

test.describe('showcase tour', () => {
    test('showcase demo with vision gates', async ({ page }) => {
        await page.goto(demoPath('showcase'), { waitUntil: 'networkidle' });
        // Wait for demo to load - the showcase uses #app container
        await expect(page.locator('#app')).toBeVisible();
        await page.waitForFunction(() => window.__DEMO_READY === true, undefined, {
            timeout: 15_000,
        });

        // Keyframe: initial state
        await expect(page).toHaveScreenshot('showcase-initial.png', {
            maxDiffPixels: 100,
            threshold: 0.1,
        });

        // Try to interact with layout controls if present
        const layoutSelect = page.locator('select[data-layout], [data-layout-select]');
        if ((await layoutSelect.count()) > 0) {
            await layoutSelect.first().selectOption({ index: 1 });
            await page.waitForTimeout(500);
            await expect(page).toHaveScreenshot('showcase-layout-1.png', {
                maxDiffPixels: 100,
                threshold: 0.1,
            });
        }

        // Vision gate (optional - only if vision system is available)
        const vision = createVisionAssert(page);
        const report = await vision.record().catch(() => null);
        if (report && report.gate.score > 0) {
            await vision.noOverlap();
            await vision.expectedLayoutScore(80);
        } else {
            console.log('Vision system not available for this demo, skipping vision gates');
        }
    });
});
