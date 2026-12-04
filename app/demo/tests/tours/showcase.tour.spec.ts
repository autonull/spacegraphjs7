import { test, expect } from '@playwright/test';
import { demoPath } from '../../src/registry';
import { createVisionAssert } from 'spacegraphjs/vision/assert';

test.describe.configure({ retries: 2, video: 'on' });

test.describe('showcase tour', () => {
    test('showcase demo with vision gates', async ({ page }) => {
        await page.goto(demoPath('showcase'), { waitUntil: 'networkidle' });
        await expect(page.locator('svg')).toBeVisible();

        // Keyframe: initial state
        await expect(page).toHaveScreenshot('showcase-initial.png', { maxDiffPixels: 100, threshold: 0.1 });

        // Try to interact with layout controls if present
        const layoutSelect = page.locator('select[data-layout], [data-layout-select]');
        if (await layoutSelect.count() > 0) {
            await layoutSelect.first().selectOption({ index: 1 });
            await page.waitForTimeout(500);
            await expect(page).toHaveScreenshot('showcase-layout-1.png', { maxDiffPixels: 100, threshold: 0.1 });
        }

        // Vision gate
        const vision = createVisionAssert(page);
        await vision.noOverlap();
        await vision.expectedLayoutScore(80);
    });
});