import { expect, test } from '@playwright/test';

test('server mode streams a real prompt answer over SSE', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?server=1');
    await expect(page.locator('#status')).toContainText('Connected', { timeout: 15_000 });
    await page.fill('#prompt-input', 'Capital of France?');
    await page.click('#send');
    await expect(page.locator('#spine')).toContainText('Paris.', { timeout: 15_000 });
    await expect(page.locator('.line[data-role="user"]').last()).toContainText(
        'Capital of France?',
    );
    expect(errors).toEqual([]);
});
