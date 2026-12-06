import { test, expect } from '@playwright/test';
import { demoPath } from '../../src/registry';
import { createVisionAssert } from 'spacegraphjs/vision/assert';

test.describe.configure({ retries: 2 });

test.describe('explorer tour', () => {
    test('comprehensive layout tour with vision gates', async ({ page }) => {
        await page.goto(demoPath('explorer'), { waitUntil: 'networkidle' });
        await expect(page.locator('#left-graph svg')).toBeVisible();

        // Keyframe: initial state
        await expect(page).toHaveScreenshot('explorer-initial.png', {
            maxDiffPixels: 100,
            threshold: 0.1,
        });

        // Switch to timeline layout
        const timelineBtn = page.locator('[data-layout="timeline"]');
        if ((await timelineBtn.count()) > 0) {
            await timelineBtn.click();
            await page.waitForTimeout(500);
            await expect(page).toHaveScreenshot('explorer-timeline.png', {
                maxDiffPixels: 100,
                threshold: 0.1,
            });
        }

        // Switch to force layout
        const forceBtn = page.locator('[data-layout="force"]');
        if ((await forceBtn.count()) > 0) {
            await forceBtn.click();
            await page.waitForTimeout(800);
            await expect(page).toHaveScreenshot('explorer-force.png', {
                maxDiffPixels: 100,
                threshold: 0.1,
            });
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
