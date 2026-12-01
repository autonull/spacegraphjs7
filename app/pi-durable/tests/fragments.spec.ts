import { expect, test } from '@playwright/test';
import { bootConsole, call, settle } from './boot';

type Fragment = { readonly id: string; readonly startID: string; readonly endID: string };
type Line = { readonly id: string; readonly text: string };

test('multiple transcript fragments sit in the graph and descend to the line band', async ({ page }) => {
    const errors = await bootConsole(page);
    const lines = (): Promise<readonly Line[]> => call<readonly Line[]>(page, 'replLines');
    await call(page, 'setView', 'graph');
    expect(await call<boolean>(page, 'consoleEmbed', true)).toBe(true);
    await settle(page);
    const fragments = await call<readonly Fragment[]>(page, 'consoleFragments');
    expect(fragments.length).toBeGreaterThanOrEqual(2);
    expect(fragments.length).toBeLessThanOrEqual(3);
    const nodes = page.locator('#canvas [data-node-id^="fragment:"]');
    await expect(nodes).toHaveCount(fragments.length);
    await expect(nodes.first()).toBeVisible();
    expect(await page.locator('#canvas canvas')).toHaveCount(1);
    await expect(page.locator('#console-pane')).toHaveCount(0);
    const committed = await lines();
    const first = fragments[0]!;
    const start = committed.findIndex((line) => line.id === first.startID);
    const end = committed.findIndex((line) => line.id === first.endID);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThanOrEqual(start);
    const preview = committed[start]!.text.trim().slice(0, 20);
    await expect(nodes.first()).toContainText(preview);

    await nodes.first().click();
    await expect.poll(() => call<string>(page, 'viewName')).toBe('transcript');
    await expect.poll(() => call<{ tail?: string }>(page, 'address')).toMatchObject({
        tail: first.startID,
    });
    await expect(page.locator('#canvas .sg-terminal-line')).not.toHaveCount(0);

    await call(page, 'setView', 'graph');
    expect(await call<boolean>(page, 'consoleEmbed', false)).toBe(false);
    await expect(page.locator('#canvas [data-node-id^="fragment:"]')).toHaveCount(0);
    expect(errors).toEqual([]);
});
