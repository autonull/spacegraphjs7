import { expect, test } from '@playwright/test';
import { bootConsole, call } from './boot';

type ModeState = {
    readonly scope?: string;
    readonly focus?: number;
    readonly view: string;
};

const focused = async (page: import('@playwright/test').Page): Promise<string> => {
    const lines = await call<readonly { id: string }[]>(page, 'replLines');
    await call(page, 'setView', 'graph');
    await call(page, 'focus', lines[0]!.id);
    return lines[0]!.id;
};

test('scopes filter presentation and restore without losing facts', async ({ page }) => {
    const errors = await bootConsole(page);
    await focused(page);
    const before = await call<{ nodes: readonly unknown[] }>(page, 'kernel');

    expect(await call(page, 'applyMode', 'scope:turn')).toBe(true);
    expect((await call<ModeState>(page, 'modeState')).scope).toBe('turn');
    await expect(page.locator('#mode-badge')).toContainText('scope: turn');
    expect((await call<{ nodes: readonly unknown[] }>(page, 'kernel')).nodes.length).toBe(
        before.nodes.length,
    );

    expect(await call(page, 'applyMode', 'scope:focus')).toBe(true);
    expect((await call<ModeState>(page, 'modeState')).scope).toBe('focus');
    await expect(page.locator('#canvas [data-node-id]').first()).toBeVisible();

    expect(await call(page, 'applyMode', 'scope:all')).toBe(true);
    expect((await call<ModeState>(page, 'modeState')).scope).toBeUndefined();
    await expect(page.locator('#mode-badge')).toHaveText('mode: default');
    expect(errors).toEqual([]);
});

test('graded focus keeps every committed fact', async ({ page }) => {
    const errors = await bootConsole(page);
    await focused(page);
    const before = await call<{ nodes: readonly unknown[] }>(page, 'kernel');

    expect(await call(page, 'applyMode', 'focus:2')).toBe(true);
    expect((await call<ModeState>(page, 'modeState')).focus).toBe(2);
    await expect(page.locator('#mode-badge')).toContainText('focus: 2');
    expect((await call<{ nodes: readonly unknown[] }>(page, 'kernel')).nodes.length).toBe(
        before.nodes.length,
    );
    expect(errors).toEqual([]);
});

test('the gallery filters, applies by keyboard and closes on Escape', async ({ page }) => {
    const errors = await bootConsole(page);
    await focused(page);

    await page.keyboard.press('Shift+M');
    await expect(page.locator('#mode-gallery')).toBeVisible();
    await page.locator('#mode-filter').fill('scope:turn');
    await expect(page.locator('#mode-gallery-list .mode-option')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page.locator('#mode-gallery')).toBeHidden();
    expect((await call<ModeState>(page, 'modeState')).scope).toBe('turn');

    await call(page, 'openModeGallery');
    await page.keyboard.press('Escape');
    await expect(page.locator('#mode-gallery')).toBeHidden();
    expect(errors).toEqual([]);
});

test('the gallery refuses a scope without a focused node', async ({ page }) => {
    const errors = await bootConsole(page);
    await call(page, 'setView', 'graph');
    await call(page, 'openModeGallery');
    await page.locator('#mode-filter').fill('scope:focus');
    await page.keyboard.press('Enter');
    await expect(page.locator('#mode-gallery')).toBeHidden();
    expect((await call<ModeState>(page, 'modeState')).scope).toBeUndefined();
    expect(errors).toEqual([]);
});
