import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

test('doctor labels the local fixture and closes by its button', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    expect(await call<boolean>(page, 'toggleDoctor', true)).toBe(true);
    await expect(page.locator('#lab-doctor')).toBeVisible();
    await expect(page.locator('#lab-doctor')).toHaveAttribute('data-status', 'warn');
    await expect(page.locator('#doctor-body')).toContainText('local fixture');
    await page.locator('#doctor-close').click();
    await expect(page.locator('#lab-doctor')).toBeHidden();
    expect(await call<boolean>(page, 'doctorOpen')).toBe(false);
    expect(errors).toEqual([]);
});

test('doctor shows committed server health and closes by Escape', async ({ page }) => {
    const errors = await boot(page);
    expect(await call<boolean>(page, 'toggleDoctor')).toBe(true);
    await expect(page.locator('#lab-doctor')).toHaveAttribute('data-status', 'ok');
    await expect(page.locator('#doctor-body')).toContainText('faux');
    await expect(page.locator('#doctor-body')).toContainText('jsonl');
    expect(await call<number>(page, 'doctorRows')).toBeGreaterThan(5);
    await page.keyboard.press('Escape');
    await expect(page.locator('#lab-doctor')).toBeHidden();
    expect(errors).toEqual([]);
});
