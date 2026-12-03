import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { boot, call } from './boot';

const OUT = process.env.SG_DURABLE_SHOTS ?? resolve(import.meta.dirname, '../proof');
mkdirSync(OUT, { recursive: true });

test.skip(!process.env.SG_DURABLE_PROOF, 'capture-only: SG_DURABLE_PROOF=1');
test.use({ video: { mode: 'on', size: { width: 1280, height: 800 } } });
test.setTimeout(120_000);

test('video tour: trail, controls, help, focus lens, tabs, sessions', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const errors = await boot(page, '?shot=basic-turn&rung=passage');
    await page.waitForTimeout(500);

    await page.locator('#toolbar-controls summary').click();
    await page.waitForTimeout(400);
    await page.locator('#toolbar-controls [data-action="help"]').click();
    await page.waitForTimeout(600);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    await call(page, 'reveal', 'd:1:conversation');
    await call(page, 'toggleFocusLens', 'd:1:conversation');
    await page.waitForTimeout(1200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    for (let i = 0; i < 5; i++) await call(page, 'newConversation');
    await page.waitForTimeout(400);
    await page.locator('#tab-overflow summary').click();
    await page.waitForTimeout(600);

    expect(errors).toEqual([]);
});
