import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

const SYMBOL = 'source:pi-durable:pi-durable:src/translator:translateTasks';
const PACKAGE = 'source:pi-durable:pi-durable';

test('a source symbol is a committed node with a why and a window', async ({ page }) => {
    const errors = await boot(page, '?scenario=source');
    const representation = await call<{ edgeKinds: readonly string[] }>(page, 'representation');
    expect(representation.edgeKinds).toEqual(expect.arrayContaining(['contains', 'imports', 'references', 'writes']));

    expect(await call<string[]>(page, 'sourceAt', 'dot')).toContain(PACKAGE);
    expect(await call<string[]>(page, 'sourceAt', 'card')).toContain(SYMBOL);
    expect(await call<string>(page, 'sourceText', SYMBOL)).toContain('translateTasks');
    expect(await call<string>(page, 'sourceText', SYMBOL)).toContain('tasks.flatMap');
    const explain = await call<{ why: readonly string[]; containment: readonly string[] }>(
        page,
        'sourceExplain',
        SYMBOL,
    );
    expect(explain.containment).toContain('source:pi-durable:pi-durable:src/translator');
    expect(explain.why.length).toBeGreaterThan(0);

    await call(page, 'lens', 'source');
    await call(page, 'focus', SYMBOL);
    await call(page, 'lens', 'why');
    await expect(page.locator('#announcer')).toContainText('came from commit');

    await call(page, 'openHud');
    const body = page.locator('#lab-hud .gw-plan[data-hud-kind="source"]');
    await expect(body).toContainText('translateTasks');
    await expect(body).toContainText('Project durable task facts');
    await expect(body).toContainText('containment');
    await page.keyboard.press('Escape');
    expect(await call<boolean>(page, 'hudActive')).toBe(false);
    expect(await call<{ focus?: string }>(page, 'address')).toMatchObject({ focus: SYMBOL });
    expect(errors).toEqual([]);
});
