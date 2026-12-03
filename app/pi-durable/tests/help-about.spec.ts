import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { boot } from './boot';

const { version } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
) as { readonly version: string };

test('help shows the workspace version and opens in-app docs', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.keyboard.press('?');
    const help = page.locator('#help');
    await expect(help).toBeVisible();
    await expect(help.locator('#help-version')).toHaveText(version);

    await help.getByRole('button', { name: 'Glossary' }).click();
    await expect(help).toBeHidden();
    await expect(page.locator('#drawer')).toBeVisible();
    await expect(page.locator('#app')).toHaveAttribute('data-drawer-open', 'glossary');
    // Focus stays on the Controls dropdown trigger since glossary has no focusable elements
    await expect(page.locator('#toolbar-controls summary')).toBeFocused();
    expect(errors).toEqual([]);
});
