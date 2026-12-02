import { expect, test } from '@playwright/test';
import { boot } from './boot';

test('prompt input recalls recent submissions with ArrowUp and ArrowDown', async ({ page }) => {
    const errors = await boot(page);
    const input = page.locator('#prompt-input');

    for (const text of ['first question', 'second question']) {
        await input.fill(text);
        await page.locator('#prompt-submit').click();
        await expect(input).toHaveValue('');
    }

    await input.press('ArrowUp');
    await expect(input).toHaveValue('second question');
    await input.press('ArrowUp');
    await expect(input).toHaveValue('first question');

    await input.press('ArrowDown');
    await expect(input).toHaveValue('second question');
    await input.press('ArrowDown');
    await expect(input).toHaveValue('');

    expect(errors).toEqual([]);
});
