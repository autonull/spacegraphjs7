import type { Page } from '@playwright/test';
import { expect, test, typeIn, zt } from './support';

const palette = (page: Page) => page.locator('#palette');
const options = (page: Page) => page.locator('#palette-list [role=option]');

test('the palette runs a command and hands typing back to the terminal', async ({ page }) => {
    await zt(page, 'setFocused', 'build');
    await page.keyboard.press('Control+Shift+Space');
    await expect(palette(page)).toBeVisible();
    const input = page.locator('#palette-input');
    await expect(input).toBeFocused();

    await page.keyboard.type('rename');
    await expect(options(page).first()).toContainText('rename focused terminal');
    await page.keyboard.press('Enter');

    await expect(palette(page)).toBeHidden();
    await expect(page.locator('#renamebar')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#renamebar')).toBeHidden();
});

test('@ filters windows by title and jumping focuses and fits one', async ({ page }) => {
    await page.keyboard.press('Control+Shift+Space');
    await page.keyboard.type('@logs');
    const first = options(page).first();
    await expect(first).toContainText('logs');
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect.poll(() => zt(page, 'focused')).toBe('logs');
});

test('? finds text in a window and jumps to it', async ({ page }) => {
    await typeIn(page, 'build', 'echo palette-needle');
    await expect.poll(() => zt(page, 'text', 'build')).toContain('palette-needle');

    await page.keyboard.press('Control+Shift+Space');
    await page.keyboard.type('?palette-needle');
    const first = options(page).first();
    await expect(first).toContainText('palette-needle');
    await page.keyboard.press('Enter');
    await expect.poll(() => zt(page, 'focused')).toBe('build');
});

test('the palette keeps focus and Escape closes it', async ({ page }) => {
    await page.keyboard.press('Control+Shift+Space');
    const input = page.locator('#palette-input');
    await page.keyboard.press('Tab');
    await expect(input).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();
});
