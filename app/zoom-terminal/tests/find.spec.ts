import {
    bootAt,
    defOf,
    expect,
    lineIndexOf,
    openFind,
    overlayPaintedIn,
    rowBox,
    test,
    typeIn,
    zt,
} from './support';
import { matrixOf } from '../scripts/harness';

test('find highlights matches in the focused terminal and steps through them', async ({ page }) => {
    await typeIn(page, 'shell', 'clear; seq 1 12');
    await page.waitForTimeout(900);
    await openFind(page, 'shell');
    await page.keyboard.type('7');
    await page.waitForTimeout(300);
    expect(await page.locator('#find-count').textContent()).toBe('1/1');
    // The current-match highlight paints on the overlay canvas over the
    // matched cell (the lone `7` line's first cell), inside the matrix.
    expect(await page.locator('.zt-find-current').count()).toBe(0);
    const line = await lineIndexOf(page, 'shell', '7', true);
    const row = await rowBox(page, 'shell', line);
    const columns = (await defOf(page, 'shell')).columns;
    const cell = { ...row, width: row.width / columns };
    await expect.poll(() => overlayPaintedIn(page, cell)).toBe(true);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    expect(await page.locator('#find-count').textContent()).toBe('1/1');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect(page.locator('#findbar')).toBeHidden();
});

test('find can match case-insensitively from the find bar', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await typeIn(page, 'shell', 'seq 1 12');
    await page.waitForTimeout(600);
    await openFind(page, 'shell');
    await page.keyboard.type('SEQ');
    await page.waitForTimeout(300);
    expect(await page.locator('#find-count').textContent()).toBe('0/0');
    await page.locator('#find-case').click();
    await page.waitForTimeout(300);
    await expect(page.locator('#find-case')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('#find-count').textContent()).toBe('1/1');
    expect(await page.locator('.zt-find-current').count()).toBe(0);
    const line = await lineIndexOf(page, 'shell', 'seq 1 12');
    const row = await rowBox(page, 'shell', line);
    await expect.poll(() => overlayPaintedIn(page, row)).toBe(true);
    await page.locator('#find-case').click();
    await page.waitForTimeout(300);
    expect(await page.locator('#find-count').textContent()).toBe('0/0');
});

test('find steps to a match older than the viewport and scrolls to it', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await typeIn(page, 'shell', 'echo ZT_OLD_TOKEN');
    await page.waitForTimeout(400);
    await typeIn(page, 'shell', 'seq 1 60');
    await page.waitForTimeout(700);
    await openFind(page, 'shell');
    await page.keyboard.type('ZT_OLD_TOKEN');
    await page.waitForTimeout(900);
    expect(await page.locator('#find-count').textContent()).toBe('1/2');
    expect(await page.locator('.zt-find-current').count()).toBe(0);
    const matrix = await matrixOf(page, 'shell');
    await expect
        .poll(() =>
            overlayPaintedIn(page, {
                x: matrix.box.x,
                y: matrix.box.y,
                width: matrix.box.width,
                height: matrix.box.height,
            }),
        )
        .toBe(true);
    const history = await zt(page, 'history', 'shell');
    expect(history?.offset ?? 0).toBeGreaterThan(0);
});

test('opening find closes the rename prompt', async ({ page }) => {
    await zt(page, 'setFocused', 'shell');
    await page.keyboard.press('Control+Shift+KeyR');
    await expect(page.locator('#renamebar')).toBeVisible();
    await page.keyboard.press('Control+Shift+KeyF');
    await expect(page.locator('#renamebar')).toBeHidden();
    await expect(page.locator('#findbar')).toBeVisible();
    await page.keyboard.press('Escape');
});
