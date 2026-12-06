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

test('server mode lists sessions in the browser', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?server=1');
    await expect(page.locator('#status')).toContainText('Connected', { timeout: 15_000 });
    await page.locator('#sessions-button').click();
    await expect(page.locator('#sessions .session-row').first()).toContainText('workspace show');
    expect(errors).toEqual([]);
});

test('server session browser can delete a session', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const created = await page.request.post('/api/conversations', { data: {} });
    const { id } = (await created.json()) as { id: string };
    await page.goto('/?server=1');
    await expect(page.locator('#status')).toContainText('Connected', { timeout: 15_000 });
    await page.locator('#sessions-button').click();
    const row = page.locator('.session-row', { hasText: `Conversation ${id}` });
    await expect(row).toBeVisible();
    await row.getByText('Delete').click();
    await expect(page.locator('.session-row', { hasText: `Conversation ${id}` })).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('server mode forks the selected entry into a new conversation', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?server=1');
    await expect(page.locator('#status')).toContainText('Connected', { timeout: 15_000 });
    await page.fill('#prompt-input', 'Capital of France?');
    await page.click('#send');
    await expect(page.locator('#spine')).toContainText('Paris.', { timeout: 15_000 });

    const before = await page.locator('#tabs button').count();
    await page.locator('.line[data-role="user"]').last().click();
    await page.locator('#fork-button').click();
    await expect(page.locator('#tabs button')).toHaveCount(before + 1, { timeout: 15_000 });
    await expect(page.locator('#spine')).toContainText('Capital of France?', { timeout: 15_000 });
    expect(errors).toEqual([]);
});
