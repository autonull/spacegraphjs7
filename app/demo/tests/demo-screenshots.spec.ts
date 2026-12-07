import { expect, test } from '@playwright/test';
import { bootEntry } from '../../../test/e2e/demo-harness.js';
import { DEMOS } from '../src/registry';

// Pixel-smoke gate: only catalogue `smoke` entries (the static hosts) carry baselines, at
// mirrored demo paths. Everything else is covered geometrically by unit tests
// (demo-geometry.test.ts), the error gate (demo-errors), and evidence captures
// (test/e2e/demo-capture.spec.ts). check:demos asserts this set exactly.

test.describe.configure({ retries: 1 });

for (const demo of DEMOS.filter((entry) => entry.smoke)) {
    test(`screenshot: ${demo.path}`, async ({ page }) => {
        await bootEntry(page, demo, { viewport: false });
        await page.waitForTimeout(400);
        await expect(page).toHaveScreenshot(demo.path.replace(/\.(html|ts)$/, '.png'), {
            maxDiffPixels: 100,
            threshold: 0.1,
        });
    });
}
