import { expect, test, type Page } from '@playwright/test';

type PiTuiWindow = {
    __piTuiMulti?: {
        ids(): string[];
        graphIds(): string[];
        edgeCount(): number;
        dynamicEdges(): string[];
        active(): string;
        text(key: string): string;
    };
};

const multiText = (page: Page, key: string): Promise<string> =>
    page.evaluate((k) => (window as unknown as PiTuiWindow).__piTuiMulti?.text(k) ?? '', key);

test('multi-terminal space wires four shaped terminals into one graph', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as unknown as PiTuiWindow).__piTuiMulti !== undefined);

    await page.selectOption('#scene', 'multi');
    await expect
        .poll(() => page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.ids()))
        .toEqual(['console', 'markdown', 'logs', 'game']);

    // Shared graph nodes and edges are present alongside the terminal rows.
    await expect
        .poll(() =>
            page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.graphIds()),
        )
        .toEqual(['hub', 'agent', 'memory', 'tools', 'session']);
    await expect
        .poll(() =>
            page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.edgeCount()),
        )
        .toBeGreaterThan(0);
    await expect.poll(() => multiText(page, 'console')).toContain('pi-repl · tui in a space');
    await expect.poll(() => multiText(page, 'markdown')).toContain('A space, in markdown');
    await expect.poll(() => multiText(page, 'logs')).toContain('20,000');
    await expect.poll(() => multiText(page, 'game')).toContain('embers');

    // Clicking a console row focuses that terminal; typing lands there only.
    // (Live scenes re-render constantly, so click by bounding box, not locator stability.)
    const clickNode = async (id: string): Promise<void> => {
        const box = await page.locator(`[data-node-id="${id}"]`).boundingBox();
        expect(box).not.toBeNull();
        await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    };
    await clickNode('console:22');
    await expect
        .poll(() => page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.active()))
        .toBe('console');
    await page.keyboard.type('multi typed turn');
    await page.keyboard.press('Enter');
    await expect.poll(() => multiText(page, 'console')).toContain('multi typed turn');
    expect(await multiText(page, 'logs')).not.toContain('multi typed turn');

    // Clicking a logs row re-routes input to the logs terminal.
    await page.click('#fit');
    await page.waitForTimeout(300);
    await clickNode('logs:2');
    await expect
        .poll(() => page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.active()))
        .toBe('logs');
    await page.keyboard.type('ERROR');
    await expect.poll(() => multiText(page, 'logs')).toContain('ERROR');

    await page.click('#fit');
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'proof/gallery-multi.png' });
    expect(errors).toEqual([]);
});

test('each terminal carries its own relative scale', async ({ page }) => {
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as unknown as PiTuiWindow).__piTuiMulti !== undefined);
    await page.selectOption('#scene', 'multi');
    await expect
        .poll(() =>
            page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.ids().length),
        )
        .toBe(4);
    const fontOf = (id: string): Promise<string> =>
        page.evaluate(
            (nodeID) =>
                (document.querySelector(`[data-node-id="${nodeID}"]`) as HTMLElement | null)?.style
                    .fontSize ?? '',
            id,
        );
    await expect.poll(() => fontOf('console:0')).toBe('1em');
    await expect.poll(() => fontOf('markdown:0')).toBe('0.85em');
    await expect.poll(() => fontOf('logs:0')).toBe('1.15em');
    await expect.poll(() => fontOf('game:0')).toBe('1.4em');
});

test('single-scene scale remounts without losing typed state', async ({ page }) => {
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as { __piTui?: unknown }).__piTui !== undefined);
    await page.click('#focus-toggle');
    await page.keyboard.type('keep me');
    await page.keyboard.press('Enter');
    await page.selectOption('#font', '1.4');
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (document.querySelector('[data-node-id="tui:0"]')! as HTMLElement).style
                        .fontSize,
            ),
        )
        .toBe('1.4em');
    await expect
        .poll(() =>
            page.evaluate(() =>
                (
                    window as unknown as {
                        __piTui?: { snapshot(): { lines: readonly { text: string }[] } };
                    }
                ).__piTui
                    ?.snapshot()
                    .lines.map((line) => line.text)
                    .join('\n'),
            ),
        )
        .toContain('keep me');
    await page.screenshot({ path: 'proof/gallery-font-large.png' });
});

test('light theme syncs space palette and terminal surface', async ({ page }) => {
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as { __piTui?: unknown }).__piTui !== undefined);
    await page.selectOption('#theme', 'light');
    await expect
        .poll(() =>
            page.evaluate(() => {
                const row = document.querySelector<HTMLElement>('.tg-tui-row');
                return row ? getComputedStyle(row).backgroundColor : '';
            }),
        )
        .toBe('rgb(246, 248, 250)');
});

test('aria-live announces changed terminal lines', async ({ page }) => {
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as { __piTui?: unknown }).__piTui !== undefined);
    await page.click('#focus-toggle');
    await page.keyboard.type('announced turn');
    await page.keyboard.press('Enter');
    await expect(page.locator('#a11y-live')).toContainText('announced turn');
});

test('add/remove terminals at runtime in the multi space', async ({ page }) => {
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as unknown as PiTuiWindow).__piTuiMulti !== undefined);
    await page.selectOption('#scene', 'multi');
    await expect
        .poll(() =>
            page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.ids().length),
        )
        .toBe(4);

    await page.click('#add-terminal');
    await expect
        .poll(() => page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.ids()))
        .toContain('prompts');
    const box = await page.locator('[data-node-id="prompts:10"]').boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.keyboard.type('added terminal');
    await expect.poll(() => multiText(page, 'prompts')).toContain('added terminal');

    await page.click('#remove-terminal');
    await expect
        .poll(() => page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.ids()))
        .not.toContain('prompts');
});

test('broadcast typing reaches nearby terminals only', async ({ page }) => {
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as unknown as PiTuiWindow).__piTuiMulti !== undefined);
    await page.selectOption('#scene', 'multi');
    await expect
        .poll(() =>
            page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.ids().length),
        )
        .toBe(4);
    await page.check('#broadcast');
    const box = await page.locator('[data-node-id="console:22"]').boundingBox();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.keyboard.type('zz');
    await expect.poll(() => multiText(page, 'logs')).toContain('0 matches');
});

test('terminal content mentioning a graph node grows an edge to it', async ({ page }) => {
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as unknown as PiTuiWindow).__piTuiMulti !== undefined);
    await page.selectOption('#scene', 'multi');
    const box = await page.locator('[data-node-id="console:22"]').boundingBox();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.keyboard.type('remember the memory');
    await page.keyboard.press('Enter');
    await expect
        .poll(() =>
            page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiMulti?.dynamicEdges()),
        )
        .toContain('x-console-memory');
});
