import { test, expect } from '@playwright/test';
import { demoPath } from '../../src/registry';
import { createVisionAssert } from 'spacegraphjs/vision/assert';

test.describe.configure({ retries: 2, video: 'on' });

test.describe('source-graph tour', () => {
    test('source graph demo with vision gates', async ({ page }) => {
        await page.goto(demoPath('source-graph'), { waitUntil: 'networkidle' });
        await expect(page.locator('svg')).toBeVisible();

        // Keyframe: initial state
        await expect(page).toHaveScreenshot('source-graph-initial.png', { maxDiffPixels: 100, threshold: 0.1 });

        // Try to interact with controls if present
        const controls = page.locator('[data-control], button, select').first();
        if (await controls.count() > 0) {
            await controls.click();
            await page.waitForTimeout(300);
            await expect(page).toHaveScreenshot('source-graph-interacted.png', { maxDiffPixels: 100, threshold: 0.1 });
        }

        // Vision gate
        const vision = createVisionAssert(page);
        await vision.noOverlap();
        await vision.expectedLayoutScore(80);
    });
});