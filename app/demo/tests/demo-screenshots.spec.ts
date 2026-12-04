import { expect, test } from '@playwright/test';
import { DEMOS, demoPath } from '../src/registry';

test.describe.configure({ retries: 1 });

const seen = new Map<string, number>();
for (const demo of DEMOS) {
    const count = seen.get(demo.id) ?? 0;
    seen.set(demo.id, count + 1);
    const suffix = count > 0 ? `-${count}` : '';
    const testName = `screenshot: ${demo.id}${suffix}`;
    const screenshotName = `${demo.id}${suffix}.png`;

    test(testName, async ({ page }) => {
        await page.goto(demoPath(demo.id), { waitUntil: 'networkidle' });

        await page.waitForFunction(
            () => document.readyState === 'complete',
            undefined,
            { timeout: 15_000 }
        );

        await expect(page).toHaveScreenshot(screenshotName, {
            maxDiffPixels: 100,
            threshold: 0.1,
        });
    });
}