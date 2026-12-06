import { test, expect } from '@playwright/test';
import { demoPath } from '../src/registry';

test.describe('smoke tests', () => {
    const smokeDemos = ['index', 'showcase', 'explorer', 'layouts', 'source-graph'];

    for (const demoId of smokeDemos) {
        test(`smoke: ${demoId} loads without errors`, async ({ page }) => {
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(error.message));
            page.on('console', (msg) => {
                if (msg.type() === 'error') errors.push(msg.text());
            });

            await page.goto(demoPath(demoId), { waitUntil: 'networkidle' });

            // Wait for any canvas/SVG to appear (demo content rendered)
            const canvas = page.locator('canvas, svg').first();
            await expect(canvas).toBeVisible({ timeout: 20_000 });

            expect(errors).toEqual([]);
        });
    }
});
