import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

test('Ctrl+W closes a conversation and asks twice for an unsent prompt', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    expect(await call<boolean>(page, 'newConversation')).toBe(true);
    expect(await call<string[]>(page, 'sessions')).toHaveLength(2);

    await page.keyboard.press('Control+w');
    await expect.poll(() => call<string[]>(page, 'sessions')).toHaveLength(1);

    expect(await call<boolean>(page, 'newConversation')).toBe(true);
    await page.fill('#prompt-input', 'Keep this draft');
    await page.keyboard.press('Control+w');
    expect(await call<string[]>(page, 'sessions')).toHaveLength(2);
    await expect(page.locator('#announcer')).toContainText('press Ctrl+W again');
    await page.keyboard.press('Control+w');
    await expect.poll(() => call<string[]>(page, 'sessions')).toHaveLength(1);
    expect(errors).toEqual([]);
});

test('middle-click closes a tab, and the last conversation stays open', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    expect(await call<boolean>(page, 'newConversation')).toBe(true);
    const sessions = await call<string[]>(page, 'sessions');
    const closing = sessions[0]!;
    const kept = sessions[1]!;
    await page.locator(`#tab-strip [data-tab="${closing}"]`).click({ button: 'middle' });
    await expect.poll(() => call<string[]>(page, 'sessions')).toEqual([kept]);

    await page.keyboard.press('Control+w');
    expect(await call<string[]>(page, 'sessions')).toHaveLength(1);
    await expect(page.locator('#announcer')).toContainText('Keep at least one conversation open');
    expect(errors).toEqual([]);
});
