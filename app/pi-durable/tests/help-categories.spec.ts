import { expect, test } from '@playwright/test';
import { boot } from './boot';

test('shortcut overlay groups bindings by category', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.keyboard.press('?');
    await expect(page.locator('#help')).toBeVisible();

    const groups = await page.locator('#help-shortcuts .shortcut-group').allInnerTexts();
    expect(groups).toEqual([
        'WEAVE',
        'LENS',
        'PANELS',
        'CONSOLE',
        'PROMPT',
        'NAVIGATION',
        'LABS',
        'CLIPBOARD',
        'CONVERSATIONS',
    ]);
    const text = await page.locator('#help-shortcuts').innerText();
    for (const binding of ['Ctrl/⌘ K', 'Ctrl+W', 'Shift+Z', 'Alt+← / →'])
        expect(text).toContain(binding);

    await page.locator('#help-close').click();
    await expect(page.locator('#help')).toBeHidden();
    expect(errors).toEqual([]);
});
