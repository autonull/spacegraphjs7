import { expect, test } from '@playwright/test';

const expanded = (page: import('@playwright/test').Page): Promise<string[]> =>
    page.evaluate(() =>
        (window as unknown as { __transcript: { expanded(): string[] } }).__transcript.expanded(),
    );

test('scene prompt submits through the console', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/html/interaction/transcript.html');
    await page.waitForFunction(() => Boolean((window as { __transcript?: unknown }).__transcript));

    const field = page.locator('[data-node-id="terminal-prompt"] [data-terminal-prompt]');
    await expect(field).toBeVisible();
    await field.fill('from the scene');
    await field.press('Enter');
    await expect(page.locator('#announcer')).toContainText('Sent: from the scene');
    await expect(field).toHaveValue('');
    expect(errors).toEqual([]);
});

test('transcript rows toggle an expandable detail panel', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/html/interaction/transcript.html');
    await page.waitForFunction(() => Boolean((window as { __transcript?: unknown }).__transcript));

    const row = page.locator('.row[data-node="e1"]');
    await row.click();
    const detail = page.locator('.row-wrap:has(.row[data-node="e1"]) .row-detail');
    await expect(detail).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Center' })).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Children' })).toBeVisible();
    await expect(detail.locator('.row-detail-body')).toHaveText('1 failure · vitest');
    expect(await expanded(page)).toContain('e1');

    await row.click();
    await expect(detail).toHaveCount(0);
    expect(await expanded(page)).not.toContain('e1');
    expect(errors).toEqual([]);
});

test('scene detail toggles in inline, popup and rail modes', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/html/interaction/transcript.html');
    await page.waitForFunction(() => Boolean((window as { __transcript?: unknown }).__transcript));

    await page.locator('[data-node-id="e1"] .zcard').click();
    expect(await expanded(page)).toContain('e1');
    const detail = page.locator('[data-node-id="detail-e1"] .tg-detail');
    await expect(detail).toBeVisible();

    for (const mode of ['popup', 'rail']) {
        await page.evaluate((value) => {
            const api = (
                window as unknown as { __transcript: { setDetailMode(mode: string): void } }
            ).__transcript;
            api.setDetailMode(value);
        }, mode);
        await expect(detail).toBeVisible();
    }

    await page.locator('[data-node-id="detail-e1"] .tg-detail').click();
    await expect(detail).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('arrow keys and Home/End move through transcript rows', async ({ page }) => {
    await page.goto('/html/interaction/transcript.html');
    await page.waitForFunction(() => Boolean((window as { __transcript?: unknown }).__transcript));
    const first = page.locator('.row').first();
    await first.click();
    await expect(first).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.row').nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.locator('.row').last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(page.locator('.row').first()).toBeFocused();
});

test('number keys switch surfaces without stealing the prompt', async ({ page }) => {
    await page.goto('/html/interaction/transcript.html');
    await page.waitForFunction(() => Boolean((window as { __transcript?: unknown }).__transcript));

    await page.keyboard.press('3');
    await expect(page.locator('[data-view-value="transcript"]')).toHaveAttribute(
        'aria-pressed',
        'true',
    );
    await page.keyboard.press('1');
    await expect(page.locator('[data-view-value="graph"]')).toHaveAttribute('aria-pressed', 'true');

    await page.locator('#prompt-input').fill('2');
    await expect(page.locator('[data-view-value="hybrid"]')).toHaveAttribute(
        'aria-pressed',
        'false',
    );
    await expect(page.locator('#prompt-input')).toHaveValue('2');
});
