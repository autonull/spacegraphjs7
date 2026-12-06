import { expect, test, type Page } from '@playwright/test';
import { bootConsole, call, settle } from './boot';

type Chapter = { readonly startID: string; readonly endID: string; readonly label: string };
type LineView = { readonly id: string; readonly nodes: readonly string[]; readonly label: string };
type Line = { readonly id: string; readonly text: string };
type Node = { readonly id: string; readonly kind: string; readonly label: string };

const lines = (page: Page, chapter: Chapter): Promise<readonly Line[]> =>
    call<readonly Line[]>(page, 'replLines').then((all) => {
        const start = all.findIndex((line) => line.id === chapter.startID);
        const end = all.findIndex((line) => line.id === chapter.endID);
        return start < 0 || end < start ? [] : all.slice(start, end + 1);
    });

test('any committed set becomes a compact line view in the same scene', async ({ page }) => {
    const errors = await bootConsole(page);
    await call(page, 'setView', 'graph');
    const chapters = await call<readonly Chapter[]>(page, 'consoleChapters');
    expect(chapters.length).toBeGreaterThan(2);
    const first = (await call<LineView>(
        page,
        'viewRange',
        chapters[0]!.startID,
        chapters[0]!.endID,
    ))!;
    const second = (await call<LineView>(
        page,
        'viewRange',
        chapters[1]!.startID,
        chapters[1]!.endID,
    ))!;
    await settle(page);
    expect(await call<readonly LineView[]>(page, 'views')).toHaveLength(2);
    const node = page.locator(`#canvas [data-node-id="${first.id}"]`);
    await expect(node).toBeVisible();
    await expect(page.locator(`#canvas [data-node-id="${chapters[0]!.startID}"]`)).toHaveCount(0);
    for (const line of await lines(page, chapters[0]!))
        if (line.text.trim()) await expect(node).toContainText(line.text.trim().slice(0, 16));

    for (const chapter of chapters.slice(2))
        await call(page, 'viewRange', chapter.startID, chapter.endID);
    expect(await call<readonly LineView[]>(page, 'views')).toHaveLength(chapters.length);

    await call(page, 'unview', first.id);
    await expect(page.locator(`#canvas [data-node-id="${chapters[0]!.startID}"]`)).toBeVisible();
    expect(await call<readonly LineView[]>(page, 'views')).toHaveLength(chapters.length - 1);
    await expect(page.locator(`#canvas [data-node-id="${second.id}"]`)).toBeVisible();

    await page.locator(`[data-view-id="${second.id}"]`).click();
    await expect(page.locator(`#canvas [data-node-id="${second.id}"]`)).toHaveCount(0);
    await expect(page.locator(`#canvas [data-node-id="${chapters[1]!.startID}"]`)).toBeVisible();
    expect(await page.locator('#canvas canvas')).toHaveCount(1);
    await expect(page.locator('#console-pane')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('a single committed node can be viewed as one line', async ({ page }) => {
    const errors = await bootConsole(page, '?shot=sleeping-approval');
    await call(page, 'setView', 'graph');
    const task = (await call<{ nodes: readonly Node[] }>(page, 'kernel')).nodes.find(
        (node) => node.kind === 'task',
    );
    expect(task).toBeTruthy();
    const view = (await call<LineView>(page, 'viewLines', [task!.id]))!;
    await settle(page);
    const node = page.locator(`#canvas [data-node-id="${view.id}"]`);
    await expect(node).toBeVisible();
    await expect(node).toContainText(task!.label.slice(0, 16));
    await call(page, 'unview', view.id);
    await expect(page.locator(`#canvas [data-node-id="${task!.id}"]`)).toBeVisible();
    expect(errors).toEqual([]);
});
