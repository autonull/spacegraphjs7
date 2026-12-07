import { test, expect } from '@playwright/test';
import { bootEntry } from '../../../test/e2e/demo-harness.js';
import { demoEntry } from '../src/registry';

test.describe('smoke tests', () => {
    const smokeDemos = ['index', 'showcase', 'explorer', 'layouts', 'source-graph'];

    for (const demoId of smokeDemos) {
        test(`smoke: ${demoId} loads without errors`, async ({ page }) => {
            const errors = await bootEntry(page, demoEntry(demoId)!);

            // Wait for any canvas/SVG to appear (demo content rendered)
            const canvas = page.locator('canvas, svg').first();
            await expect(canvas).toBeVisible({ timeout: 20_000 });

            expect(errors).toEqual([]);
        });
    }
});
