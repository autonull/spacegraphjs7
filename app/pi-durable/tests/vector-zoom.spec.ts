import { expect, test, type Page } from '@playwright/test';
import { bootConsole, call, settle } from './boot';

const lineIDs = (page: Page): Promise<readonly string[]> =>
    page
        .locator('#canvas [data-node-id]:has(.sg-terminal-line)')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-node-id') ?? ''));

const address = (page: Page): Promise<Record<string, unknown>> =>
    call<Record<string, unknown>>(page, 'address');

const visibleLines = async (page: Page): Promise<readonly string[]> =>
    page
        .locator('#canvas .sg-terminal-line')
        .evaluateAll((lines) =>
            lines.flatMap((line) => {
                const id = line.closest<HTMLElement>('[data-node-id]')?.dataset['nodeId'];
                return id ? [id] : [];
            }),
        );

test('the console zooms from the line band to the turn band and back', async ({ page }) => {
    const errors = await bootConsole(page, '?shot=basic-turn&view=transcript');
    await settle(page);
    const ids = await lineIDs(page);
    expect(ids.length).toBeGreaterThan(4);
    const focused = ids[Math.floor(ids.length / 2)]!;
    await call(page, 'consoleFocus', `line:${focused}`);
    const before = await address(page);
    expect(before['tail']).toBe(focused);
    expect(before['view']).toBe('transcript');
    const position = (await visibleLines(page))[0];
    expect(position).toBeTruthy();
    expect(await page.locator('#canvas canvas')).toHaveCount(1);
    await expect(page.locator('#reader')).toBeHidden();
    await expect(page.locator('#console-pane')).toHaveCount(0);

    // Manually set LOD to card (detail view)
    await call(page, 'consoleLOD', 'card');
    await settle(page);
    await expect(page.locator('#canvas [data-node-id^="chapter-label-"]').first()).toBeVisible();
    expect((await address(page))['tail']).toBe(focused);
    expect((await visibleLines(page))[0]).toBe(position);

    // Manually set LOD to glyph (compact view)
    await call(page, 'consoleLOD', 'glyph');
    await settle(page);
    await expect(page.locator('#canvas [data-node-id^="chapter-label-"]')).toHaveCount(0);
    expect((await address(page))['tail']).toBe(focused);
    expect((await visibleLines(page))[0]).toBe(position);

    // Test manual LOD control
    await call(page, 'consoleLOD', 'card');
    await settle(page);
    expect((await address(page))['tail']).toBe(focused);

    await call(page, 'consoleLOD', 'glyph');
    await settle(page);
    expect((await address(page))['tail']).toBe(focused);

    // Reset LOD to auto
    await call(page, 'consoleLOD', 'auto');
    await settle(page);
    expect((await address(page))['tail']).toBe(focused);
    expect((await visibleLines(page))[0]).toBe(position);
    expect(errors).toEqual([]);
});
