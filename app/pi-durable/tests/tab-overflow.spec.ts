import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

test('tab strip caps visible tabs and overflows the rest into a menu', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    for (let i = 0; i < 5; i++) expect(await call<boolean>(page, 'newConversation')).toBe(true);

    const tabs = await call<string[]>(page, 'sessions');
    expect(tabs.length).toBeGreaterThan(5);
    await expect(page.locator('#tab-strip [role="tab"]')).toHaveCount(5);
    const overflow = page.locator('#tab-overflow');
    await expect(overflow).toBeVisible();
    await expect(overflow.locator('summary')).toContainText('more');

    await overflow.locator('summary').click();
    const hidden = tabs[4]!;
    await overflow.locator(`[data-tab="${hidden}"]`).click();
    expect((await call<{ s?: string }>(page, 'address')).s).toBe(hidden);

    for (let i = 0; i < 6; i++) await call<boolean>(page, 'newConversation');
    expect((await call<string[]>(page, 'sessions')).length).toBe(10);
    expect(await call<boolean>(page, 'newConversation')).toBe(false);
    await expect(page.locator('#announcer')).toContainText('Ten conversations open');
    expect(errors).toEqual([]);
});
