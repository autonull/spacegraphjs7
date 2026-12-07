import { expect, test } from '@playwright/test';
import { bootEntry } from '../../../test/e2e/demo-harness.js';
import { demoEntry } from '../src/registry';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT =
    process.env.SG_SCENARIO_SHOTS ??
    resolve(root, 'docs/screenshots/labs/scenario-workflow-chapters');

const capture = async (page: import('@playwright/test').Page, layout: string, file: string) => {
    await bootEntry(page, demoEntry('scenario')!, {
        query: `?domain=workflow&layout=${layout}`,
    });
    await expect
        .poll(() => page.evaluate(() => (globalThis as any).__sgDemo?.api.scenario.layout))
        .toBe(layout);
    await expect(page.locator('#canvas canvas').first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: file, animations: 'disabled' });
};

test.describe('scenario proof pair', () => {
    test('captures the workflow incumbent and chapter variant', async ({ page }) => {
        mkdirSync(OUT, { recursive: true });
        await capture(page, 'grid', resolve(OUT, 'incumbent.png'));
        await capture(page, 'chapters', resolve(OUT, 'variant.png'));
    });
});
