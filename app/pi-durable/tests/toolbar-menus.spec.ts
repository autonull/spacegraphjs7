import { expect, test } from '@playwright/test';
import { boot } from './boot';

test('toolbar dropdowns close after activation and on Escape', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    const controls = page.locator('#toolbar-controls');

    await controls.locator('summary').click();
    await expect(controls).toHaveAttribute('open', '');
    await controls.getByRole('menuitem', { name: 'Preferences' }).click();
    await expect(controls).not.toHaveAttribute('open', '');
    await expect(page.locator('#drawer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#drawer')).toBeHidden();

    await controls.locator('summary').click();
    await page.keyboard.press('Escape');
    await expect(controls).not.toHaveAttribute('open', '');
    expect(errors).toEqual([]);
});
