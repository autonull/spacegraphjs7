import { expect, test, type Page } from '@playwright/test';
import { boot, call } from './boot';

type Geometry = { readonly left: number; readonly top: number; readonly width: number };

const hud = (page: Page): Promise<Geometry> =>
    page.evaluate(() => {
        const pane = document.getElementById('lab-hud')!;
        return {
            left: Number.parseFloat(pane.style.left),
            top: Number.parseFloat(pane.style.top),
            width: Number.parseFloat(pane.style.width),
        };
    });

const drag = async (page: Page, selector: string, dx: number, dy: number): Promise<void> => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`missing handle ${selector}`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 4 });
    await page.mouse.up();
};

test('presets, verbs and a pinned window share one kernel', async ({ page }) => {
    const errors = await boot(page, '?scenario=orchestration');
    const before = await call<number>(page, 'ops');

    expect(await call<string>(page, 'profile')).toBe('studio');
    await call(page, 'setProfile', 'chat');
    expect(await call<string>(page, 'profile')).toBe('chat');
    expect(await call<string>(page, 'rung')).toBe('fact');
    await call(page, 'setProfile', 'studio');
    expect(await call<string>(page, 'profile')).toBe('studio');
    expect(await call<number>(page, 'ops')).toBe(before);

    await page.keyboard.press('Control+k');
    const lens = page.getByRole('textbox', { name: 'Lens command' });
    await lens.fill('profile operator');
    await lens.press('Enter');
    expect(await call<string>(page, 'profile')).toBe('operator');
    await call(page, 'setProfile', 'studio');

    expect(await call<boolean>(page, 'hudActive')).toBe(false);
    expect(await call<boolean>(page, 'openHud')).toBe(true);
    await expect(page.locator('#lab-hud .gw-window')).toBeVisible();
    const start = await hud(page);
    await drag(page, '#lab-hud [data-hud-handle="move"]', 80, 40);
    const moved = await hud(page);
    expect(moved.left).toBeGreaterThan(start.left);
    expect(moved.top).toBeGreaterThan(start.top);

    await drag(page, '#lab-hud [data-hud-handle="resize"]', 60, 40);
    const resized = await hud(page);
    expect(resized.width).toBeGreaterThan(moved.width);
    await page.keyboard.press('Escape');
    expect(await call<boolean>(page, 'hudActive')).toBe(false);
    expect(await call<number>(page, 'ops')).toBe(before);
    expect(errors).toEqual([]);
});

test('theme and installed capabilities follow the surface', async ({ page }) => {
    const errors = await boot(page, '?shot=orchestration');
    expect(await call<string>(page, 'theme')).toBe('dark');
    await page.locator('#toolbar-view summary').click();
    await page.locator('#toolbar-view [data-action="theme"]').click();
    expect(await call<string>(page, 'theme')).toBe('light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.goto('/?shot=orchestration&theme=light');
    await page.waitForFunction(
        () => (window as { __durable?: { ready?: () => boolean } }).__durable?.ready?.() === true,
    );
    expect(await call<string>(page, 'theme')).toBe('light');

    await call(page, 'setCapabilities', { orchestration: false, codemode: false, images: false });
    expect(await call<string>(page, 'profile')).toBe('chat');
    await expect(page.locator('#profile-badge')).toContainText(
        'caps missing: orchestration, codemode, images',
    );
    await expect(page.locator('#announcer')).toContainText(/Profile lowered to chat/);
    expect(await call<boolean>(page, 'setProfile', 'studio')).toBe(false);
    expect(errors).toEqual([]);
});

test('the pinned window follows a selection and undoes its geometry', async ({ page }) => {
    const errors = await boot(page, '?scenario=orchestration');
    await call(page, 'focus', 'd:1:task:2');
    await call(page, 'openHud');
    const original = await hud(page);
    await drag(page, '#lab-hud [data-hud-handle="move"]', 40, 20);
    const moved = await hud(page);
    expect(moved.left).not.toBe(original.left);
    expect(await call<number>(page, 'hudUndoDepth')).toBe(1);
    await page.getByRole('button', { name: /Undo the last window move/ }).click();
    expect(await hud(page)).toEqual(original);
    await page.getByRole('button', { name: /Redo the last window move/ }).click();
    expect(await hud(page)).toEqual(moved);

    await page.getByRole('button', { name: 'Follow selection' }).click();
    expect(await call<boolean>(page, 'hudFollow')).toBe(true);
    await call(page, 'focus', 'd:1:task:3');
    await call(page, 'focus', 'd:1:task:2');
    const followed = await hud(page);
    expect(followed.left).not.toBe(moved.left);
    expect(errors).toEqual([]);
});

test('the surface keeps one selection at RTL, narrow width and reduced motion', async ({
    page,
}) => {
    const errors = await boot(page, '?scenario=orchestration');
    await page.setViewportSize({ width: 390, height: 700 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await call(page, 'setDirection', 'rtl');
    await call(page, 'focus', 'd:1:task:3');

    await call(page, 'openHud');
    await expect(page.locator('#lab-hud .gw-window')).toBeVisible();
    expect(await page.locator('#lab-hud .gw-plan').first()).toContainText('why');
    const handle = page.locator('#lab-hud [data-hud-handle="move"]');
    expect(
        await handle.evaluate((element) => element.getBoundingClientRect().height),
    ).toBeGreaterThanOrEqual(44);
    await drag(page, '#lab-hud [data-hud-handle="move"]', -40, 20);
    expect((await hud(page)).left).toBeGreaterThanOrEqual(0);
    await call(page, 'closeHud');
    expect(await call<{ focus?: string }>(page, 'address')).toMatchObject({ focus: 'd:1:task:3' });
    expect(errors).toEqual([]);
});

test('a focused node keeps a chip and an anchored facts card', async ({ page }) => {
    const errors = await boot(page, '?scenario=orchestration');
    const id = 'd:1:task:3';
    await call(page, 'focus', id);

    const chip = page.locator('#focus-overlay');
    const card = page.locator('#focus-inspector');
    await expect(chip).toBeVisible();
    await expect(chip).toContainText('FOCUS ·');
    await expect(card).toBeVisible();
    await expect(card).toContainText(id);
    await expect(page.locator('#inspector')).toContainText(id);
    await expect(page.locator('#focus-connector')).toBeVisible();
    expect(Number(await page.locator('#focus-connector line').getAttribute('x1'))).toBeGreaterThan(
        0,
    );

    const position = (): Promise<string> =>
        card.evaluate((element) => `${element.style.insetInlineStart}:${element.style.top}`);
    const before = await position();
    await call(page, 'zoomBy', 1.4);
    await expect.poll(position).not.toBe(before);

    await call(page, 'setView', 'tasks');
    await expect(chip).toBeVisible();
    await call(page, 'setView', 'graph');
    await page.locator('#focus-inspect-toggle').click();
    await expect(card).toBeHidden();
    await expect(chip).toBeVisible();
    await expect(page.locator('#announcer')).toContainText('Node inspector off');
    await page.locator('#focus-inspect-toggle').click();
    await expect(card).toBeVisible();

    await call(page, 'setDirection', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    expect(await position()).not.toBe(before);
    const within = await page.evaluate(() => {
        const stage = document.getElementById('stage')!.getBoundingClientRect();
        const pane = document.getElementById('focus-inspector')!.getBoundingClientRect();
        return (
            pane.left >= stage.left - 1 &&
            pane.right <= stage.right + 1 &&
            pane.top >= stage.top - 1 &&
            pane.bottom <= stage.bottom + 1
        );
    });
    expect(within).toBe(true);
    expect(errors).toEqual([]);
});
