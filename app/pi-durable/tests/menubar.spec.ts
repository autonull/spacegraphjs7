import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

test('the menu bar groups every action and closes predictably', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    expect(await page.locator('#toolbar > details').count()).toBe(6);
    for (const id of [
        'toolbar-session',
        'toolbar-view',
        'toolbar-panels',
        'toolbar-labs',
        'toolbar-tools',
        'toolbar-help',
    ])
        await expect(page.locator(`#${id} summary`)).toHaveAttribute('aria-label', /\S/);

    const session = page.locator('#toolbar-session');
    const view = page.locator('#toolbar-view');
    const panels = page.locator('#toolbar-panels');
    await session.locator('summary').click();
    await expect(session).toHaveAttribute('open', '');
    await view.locator('summary').click();
    await expect(session).not.toHaveAttribute('open', '');
    await expect(view).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(view).not.toHaveAttribute('open', '');
    await expect(view.locator('summary')).toBeFocused();

    await view.locator('summary').click();
    await view.locator('[data-menu-view="transcript"]').click();
    await expect(page.locator('#view-badge')).toHaveText('transcript');
    await expect(view).not.toHaveAttribute('open', '');

    // Test panels menu closes when labs opens
    await panels.locator('summary').click();
    await expect(panels).toHaveAttribute('open', '');
    const labs = page.locator('#toolbar-labs');
    await labs.locator('summary').click();
    await expect(panels).not.toHaveAttribute('open', '');
    await expect(labs).toHaveAttribute('open', '');

    await call(page, 'lens', 'view graph');
    await view.locator('summary').click();
    await expect(view.locator('[data-menu-view="graph"]')).toHaveAttribute('aria-checked', 'true');
    expect(errors).toEqual([]);
});
