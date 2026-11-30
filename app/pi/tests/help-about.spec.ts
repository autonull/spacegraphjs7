import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { boot } from './boot';

const { version } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
) as { readonly version: string };

test('help shows the workspace version and opens in-app docs', async ({ page }) => {
    const errors = await boot(page);
    await page.locator('#canvas').focus();
    await page.keyboard.press('?');
    const surface = page.locator('#command-surface');
    await expect(surface).toBeVisible();
    await expect(surface.locator('[data-command-id="help.about"] .command-label')).toHaveText(
        `SpaceGraphJS Pi Agent · v${version}`,
    );

    await surface.locator('[data-command-id="help.docs.reference"]').click();
    await expect(surface).toBeHidden();
    await expect(page.locator('#rail-learn')).toBeVisible();
    await expect(page.locator('#rail-strip [data-rail-panel="rail-learn"]')).toHaveAttribute(
        'aria-pressed',
        'true',
    );
    await expect(page.locator('#rail-learn > summary')).toBeFocused();
    expect(errors).toEqual([]);
});
