import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { boot, call } from './boot';

const OUT = process.env.SG_DURABLE_SHOTS ?? resolve(import.meta.dirname, '../proof');
mkdirSync(OUT, { recursive: true });

test.skip(!process.env.SG_DURABLE_PROOF, 'capture-only: SG_DURABLE_PROOF=1');
test.use({ video: { mode: 'on', size: { width: 1600, height: 1000 } } });
test.setTimeout(120_000);

test('proof: controls dropdown, trail, tabs, help, focus lens', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    const errors = await boot(page, '?shot=basic-turn&rung=passage');
    const snap = (name: string) => page.screenshot({ path: resolve(OUT, name), animations: 'disabled' });

    // 1. Trail with three landmarks (view, layout, rung) capped
    await snap('01-trail.png');
    await expect(page.locator('#trail button')).toHaveCount(3);
    await expect(page.locator('#trail button[aria-current="page"]')).toHaveText('passage');

    // 2. Controls dropdown open
    await page.locator('#toolbar-controls summary').click();
    await expect(page.locator('#toolbar-controls')).toHaveAttribute('open', '');
    await snap('02-controls-dropdown.png');

    // 3. Help overlay (focus returns to Controls)
    await page.locator('#toolbar-controls [data-action="help"]').click();
    await expect(page.locator('#help')).toBeVisible();
    await snap('03-help.png');
    await page.keyboard.press('Escape');
    await expect(page.locator('#help')).toBeHidden();
    await expect(page.locator('#toolbar-controls summary')).toBeFocused();

    // 4. Focus lens active on a node
    await call(page, 'reveal', 'd:1:conversation');
    await call(page, 'toggleFocusLens', 'd:1:conversation');
    await expect.poll(() => call<boolean>(page, 'focusLensActive')).toBe(true);
    await snap('04-focus-lens.png');
    await page.keyboard.press('Escape');
    await expect(page.locator('#help')).toBeHidden();

    // 5. Tab overflow with 6 conversations
    for (let i = 0; i < 5; i++) expect(await call<boolean>(page, 'newConversation')).toBe(true);
    await expect(page.locator('#tab-strip [role="tab"]')).toHaveCount(5);
    await expect(page.locator('#tab-overflow')).toBeVisible();
    await page.locator('#tab-overflow summary').click();
    await snap('05-tab-overflow.png');

    // 6. Session browser with Watch/Unwatch buttons
    await page.keyboard.press('Escape');
    const now = Date.now();
    const session = (id: string, watched: boolean, name: string) => ({
        id, status: 'idle', agent: null, name, preview: '', content: '',
        recap: 'Committed turn', messages: 3, updatedAt: now, watched,
        archived: false, parentID: undefined,
    });
    await call(page, 'setSessionBrowser', [
        session('1', true, 'Capital of France'),
        session('2', false, 'Population follow-up'),
    ]);
    await page.locator('#toolbar-controls summary').click();
    await page.locator('#toolbar-controls [data-drawer="sessions"]').click();
    await expect(page.locator('#session-list .session-row')).toHaveCount(2);
    await expect(page.locator('#session-list [data-session="2"] [data-session-action="watch"]')).toHaveText('Watch');
    await expect(page.locator('#session-list [data-session="1"] [data-session-action="watch"]')).toHaveText('Unwatch');
    await snap('06-sessions-watch.png');

    await page.video()?.saveAs(resolve(OUT, 'proof.webm'));
    expect(errors).toEqual([]);
});
