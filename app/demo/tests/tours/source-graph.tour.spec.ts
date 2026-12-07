import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoEntry } from '../../src/registry';
import { bootEntry } from '../../../../test/e2e/demo-harness.js';
import {
    createVisionAssert,
    failVisionSkipInCI,
    visionRecordOrNull,
} from 'spacegraphjs/vision/assert';

const OUT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../../docs/screenshots/tours/source-graph',
);
const shot = async (page: Page, name: string) => {
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: resolve(OUT, name) });
};

test.describe.configure({ retries: 2 });

test.describe('source graph tour', () => {
    test('source graph demo with vision gates', async ({ page }) => {
        await bootEntry(page, demoEntry('source-graph')!);
        await expect(page.locator('svg')).toBeVisible();

        await shot(page, 'source-graph-initial.png');

        // Try to interact with controls if present
        const controls = page.locator('[data-control], button, select').first();
        if ((await controls.count()) > 0) {
            await controls.click();
            await page.waitForTimeout(300);
            await shot(page, 'source-graph-interacted.png');
        }

        // Vision gate: loud skip outside CI, hard failure in CI (see visionRecordOrNull).
        const vision = createVisionAssert(page);
        const { report, reason } = await visionRecordOrNull(page);
        if (report && report.gate.score > 0) {
            await vision.noOverlap();
            await vision.expectedLayoutScore(80);
        } else {
            const why = report ? 'zero gate score' : reason;
            failVisionSkipInCI(why);
            console.log(`Vision gates skipped (non-CI): ${why}`);
            test.info().annotations.push({ type: 'vision-skip', description: why });
        }
    });
});
