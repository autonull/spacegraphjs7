import { expect, test } from '@playwright/test';
import { boot, bootConsole, call } from './boot';

type LineView = { readonly id: string; readonly nodes: readonly string[]; readonly label: string };

test('z creates a line view from the focused graph node', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    expect(await call<readonly LineView[]>(page, 'views')).toEqual([]);

    await call(page, 'reveal', 'd:1:entry:1-user');
    await page.keyboard.press('z');
    const after = await call<readonly LineView[]>(page, 'views');
    expect(after).toHaveLength(1);
    expect(after[0]!.nodes).toContain('d:1:entry:1-user');
    expect(errors).toEqual([]);
});

test('z creates a line view from the console selection', async ({ page }) => {
    const errors = await bootConsole(page);
    const lines = page.locator('#canvas [data-node-id]');
    await lines.first().focus();
    await page.keyboard.press('Shift+ArrowDown');
    expect(await call<string | undefined>(page, 'consoleRange')).toBeTruthy();

    await page.keyboard.press('z');
    const views = await call<readonly LineView[]>(page, 'views');
    expect(views.length).toBeGreaterThan(0);
    expect(views[0]!.label).toBe('Console selection');
    expect(await call<string>(page, 'viewName')).toBe('graph');
    expect(errors).toEqual([]);
});
