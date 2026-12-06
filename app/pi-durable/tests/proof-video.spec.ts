import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { boot, call } from './boot';

const OUT = process.env.SG_DURABLE_SHOTS ?? resolve(import.meta.dirname, '../proof');
mkdirSync(OUT, { recursive: true });

test.skip(!process.env.SG_DURABLE_PROOF, 'capture-only: SG_DURABLE_PROOF=1');
test.use({ video: { mode: 'on', size: { width: 1280, height: 800 } } });
test.setTimeout(300_000);

test('teaser tour: prompt → fork → approve → time-travel', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const canvas = page.locator('#canvas canvas').first();

    // 1. Cold boot + canvas tour (pan/zoom)
    const errors = await boot(page, '?shot=basic-turn');
    await page.waitForTimeout(300);
    await page.mouse.move(640, 323); // move to center of canvas
    await page.waitForTimeout(100);
    await page.mouse.wheel(0, -500); // zoom in
    await page.waitForTimeout(300);
    await page.mouse.wheel(0, 500); // zoom out
    await page.waitForTimeout(300);

    // 2. Send prompt → auto-focus on new answer
    await call(page, 'prompt', 'Reply with exactly: ready.');
    await page.waitForTimeout(800); // wait for answer + camera settle

    // 3. Inspect + switch views
    await call(page, 'reveal', 'd:1:entry:1-answer');
    await page.waitForTimeout(500); // rail open
    await call(page, 'setView', 'transcript');
    await page.waitForTimeout(400);
    await call(page, 'setView', 'graph');
    await page.waitForTimeout(300);
    await page.keyboard.press('0'); // reset view (fit)
    await page.waitForTimeout(300);

    // 4. Fork conversation (use loadShot for fast transition)
    await call(page, 'loadShot', 'fork-tabs');
    await page.waitForTimeout(300);
    await call(page, 'forkAt');
    await page.waitForTimeout(500);
    await call(page, 'setTab', '2');
    await page.waitForTimeout(400);
    // Pan to fork edge
    await page.mouse.move(400, 300);
    await page.mouse.down();
    await page.mouse.move(500, 400);
    await page.mouse.up();
    await page.waitForTimeout(300);

    // 5. Approve sleeping task (use loadShot for fast transition)
    await call(page, 'loadShot', 'sleeping-approval');
    await page.waitForTimeout(300);
    await call(page, 'lens', 'approve');
    await page.waitForTimeout(800); // task settles
    await call(page, 'setView', 'tasks');
    await page.waitForTimeout(400);
    await page.mouse.wheel(0, -300); // zoom into task hierarchy
    await page.waitForTimeout(300);

    // 6. Time travel + resume (use loadShot with asOf)
    await call(page, 'loadShot', 'compaction', { asOf: 2 });
    await page.waitForTimeout(700); // graph rewinds
    await call(page, 'loadShot', 'resumed');
    await page.waitForTimeout(700); // boundary highlighted
    await call(page, 'toggleFocusLens', 'd:1:conversation');
    await page.waitForTimeout(500);

    expect(errors).toEqual([]);
});
