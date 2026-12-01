import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

test('lang opt-in localises the status usage and doctor counts', async ({ page }) => {
    const errors = await boot(page, '?lang=de');
    expect(await call<string>(page, 'locale')).toBe('de');
    await expect(page.locator('#status-strip')).toContainText('0,0000');
    await expect(page.locator('#status-strip')).not.toContainText('0.0000');
    await call(page, 'toggleDoctor', true);
    await expect(page.locator('#doctor-body')).toContainText('2.048');
    await page.keyboard.press('Escape');
    await expect(page.locator('#lab-doctor')).toBeHidden();
    expect(errors).toEqual([]);
});

test('an absent lang keeps the legacy status text', async ({ page }) => {
    const errors = await boot(page);
    expect(await call<string>(page, 'locale')).toBe('');
    await expect(page.locator('#status-strip')).toContainText('0.0000');
    expect(errors).toEqual([]);
});
