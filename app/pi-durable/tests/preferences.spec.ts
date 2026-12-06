import { expect, test } from '@playwright/test';
import { boot, call, openPanel } from './boot';

test('preferences persist, apply instantly and sync from other tabs', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await openPanel(page, 'preferences');

    await page.selectOption('#pref-density', 'compact');
    await expect(page.locator('#app')).toHaveAttribute('data-density', 'compact');
    await page.selectOption('#pref-motion', 'off');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    await page.selectOption('#pref-rung', 'passage');
    await expect.poll(() => call<string>(page, 'rung')).toBe('passage');

    await page.evaluate(() => {
        const values = {
            ...JSON.parse(localStorage.getItem('spacegraph.preferences') ?? '{}'),
            density: 'dense',
        };
        localStorage.setItem('spacegraph.preferences', JSON.stringify(values));
        window.dispatchEvent(new StorageEvent('storage', { key: 'spacegraph.preferences' }));
    });
    await expect(page.locator('#pref-density')).toHaveValue('dense');
    await expect(page.locator('#app')).toHaveAttribute('data-density', 'dense');

    await page.reload();
    await openPanel(page, 'preferences');
    await expect(page.locator('#pref-density')).toHaveValue('dense');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    expect(errors).toEqual([]);
});
