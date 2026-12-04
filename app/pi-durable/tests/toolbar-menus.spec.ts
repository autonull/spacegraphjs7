import { expect, test } from '@playwright/test';
import { boot } from './boot';

test('toolbar dropdowns close after activation and on Escape', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    const panels = page.locator('#toolbar-panels');

    await panels.locator('summary').click();
    await expect(panels).toHaveAttribute('open', '');
    await panels.getByRole('menuitem', { name: 'Preferences' }).click();
    await expect(panels).not.toHaveAttribute('open', '');
    await expect(page.locator('#drawer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#drawer')).toBeHidden();

    await panels.locator('summary').click();
    await page.keyboard.press('Escape');
    await expect(panels).not.toHaveAttribute('open', '');
    expect(errors).toEqual([]);
});
