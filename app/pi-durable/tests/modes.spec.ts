import { expect, test } from '@playwright/test';
import { bootConsole, call } from './boot';

type CatalogueEntry = {
    readonly id: string;
    readonly scope: string;
    readonly experimental?: boolean;
};
type ModeState = {
    readonly view: string;
    readonly layout: string;
    readonly profile: string;
    readonly lod: string;
    readonly weave?: string;
    readonly parts: readonly string[];
};

test('every catalogue mode is applyable and listed', async ({ page }) => {
    const errors = await bootConsole(page);
    const modes = await call<readonly CatalogueEntry[]>(page, 'viewModes');
    const ids = modes.map((mode) => mode.id);
    expect(ids.length).toBeGreaterThan(20);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('layout:column');
    expect(ids).toContain('layout:lanes');
    const lines = await call<readonly { id: string }[]>(page, 'replLines');
    await call(page, 'focus', lines[0]!.id);
    for (const id of ids) expect(await call(page, 'applyMode', id)).toBe(true);
    expect((await call<ModeState>(page, 'modeState')).weave).toBe('fractal');
    expect(ids).toContain(await call<string>(page, 'heuristicMode'));
    expect(errors).toEqual([]);
});

test('modes apply one layer and leave it observable', async ({ page }) => {
    const errors = await bootConsole(page);
    await call(page, 'applyMode', 'view:tasks');
    expect((await call<ModeState>(page, 'modeState')).view).toBe('tasks');

    await call(page, 'applyMode', 'layout:column');
    expect(await call<string>(page, 'layoutName')).toBe('column');
    expect((await call<ModeState>(page, 'modeState')).layout).toBe('column');
    expect((await call<{ layout?: string }>(page, 'address')).layout).toBe('column');

    await call(page, 'applyMode', 'layout:lanes');
    expect(await call<string>(page, 'layoutName')).toBe('lanes');

    await call(page, 'applyMode', 'profile:fractal');
    const profiled = await call<ModeState>(page, 'modeState');
    expect(profiled.profile).toBe('fractal');
    expect(profiled.view).toBe('transcript');

    await call(page, 'applyMode', 'lod:detail');
    expect((await call<ModeState>(page, 'modeState')).lod).toBe('detail');

    await call(page, 'applyMode', 'weave:swimlane');
    expect((await call<ModeState>(page, 'modeState')).weave).toBe('swimlane');
    expect(await call(page, 'weaveEnabled')).toBe(true);
    expect(errors).toEqual([]);
});

test('the Lens applies a mode and part modes toggle a line view', async ({ page }) => {
    const errors = await bootConsole(page);
    const lines = await call<readonly { id: string }[]>(page, 'replLines');
    await call(page, 'setView', 'graph');
    await call(page, 'focus', lines[0]!.id);

    expect(await call(page, 'lens', 'mode part:lines')).toBe(true);
    expect((await call<ModeState>(page, 'modeState')).parts.length).toBe(1);
    await expect(page.locator('#canvas [data-node-id^="view:"]').first()).toBeVisible();

    expect(await call(page, 'lens', 'mode part:expanded')).toBe(true);
    expect((await call<ModeState>(page, 'modeState')).parts).toEqual([]);
    expect(errors).toEqual([]);
});
