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

    const box = (await page.locator('#canvas').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -900);
    await expect.poll(() => call<string>(page, 'consoleLOD')).toBe('card');
    await settle(page);
    await expect(page.locator('#canvas [data-node-id^="chapter-label-"]').first()).toBeVisible();
    expect((await address(page))['tail']).toBe(focused);
    expect((await visibleLines(page))[0]).toBe(position);

    await page.mouse.wheel(0, 900);
    await expect.poll(() => call<string>(page, 'consoleLOD')).toBe('glyph');
    await settle(page);
    await expect(page.locator('#canvas [data-node-id^="chapter-label-"]')).toHaveCount(0);
    expect((await address(page))['tail']).toBe(focused);
    expect((await visibleLines(page))[0]).toBe(position);

    await page.mouse.wheel(0, -900);
    await expect.poll(() => call<boolean>(page, 'consoleBandZoomed')).toBe(true);
    await settle(page);
    const zoomed = Number((await address(page))['zoom']);
    await page.keyboard.press('Escape');
    await expect.poll(() => call<boolean>(page, 'consoleBandZoomed')).toBe(false);
    await settle(page);
    expect(Number((await address(page))['zoom'])).toBeLessThan(zoomed);
    expect((await address(page))['tail']).toBe(focused);

    await page.mouse.wheel(0, -900);
    await expect.poll(() => call<string>(page, 'consoleLOD')).toBe('card');
    await page.keyboard.press('0');
    await expect.poll(() => call<string>(page, 'consoleLOD')).toBe('glyph');
    await settle(page);
    expect((await address(page))['tail']).toBe(focused);
    expect((await visibleLines(page))[0]).toBe(position);
    expect(errors).toEqual([]);
});
