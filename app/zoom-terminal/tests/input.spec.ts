import {
    allowClipboard,
    defOf,
    expect,
    frameDataOf,
    overlayPaintedIn,
    rowBox,
    test,
    typeIn,
    zt,
} from './support';
import { cellCenter, matrixOf } from '../scripts/harness';

test('the a11y mirror lists native widgets and button areas, and activates them', async ({
    page,
}) => {
    type Click = { id: string; areaId?: string };
    await page.evaluate(async () => {
        const base = window.__zt.renderer as any;
        const host = document.createElement('div');
        host.id = 'a11y-probe';
        host.style.cssText = 'position:absolute;left:0;top:0;width:480px;height:320px;';
        document.body.append(host);
        const renderer = new base.constructor();
        const clicks: Click[] = [];
        (window as unknown as { __a11yClicks: Click[] }).__a11yClicks = clicks;
        (window as unknown as { __a11yRenderer: unknown }).__a11yRenderer = renderer;
        renderer.on('nodeClick', (payload: Click) => clicks.push(payload));
        await renderer.mount(host, {
            theme: base.getTheme(),
            projection: '2d',
            a11yMirror: true,
        });
        renderer.setModel({
            nodes: [
                {
                    id: 'run',
                    kind: 'button',
                    label: 'Run',
                    position: [0, 0, 0],
                    size: [120, 40, 1],
                },
                {
                    id: 'frame',
                    kind: 'session',
                    label: 'Frame',
                    position: [300, 0, 0],
                    size: [200, 100, 1],
                    hitAreas: [
                        {
                            id: 'close',
                            x: 80,
                            y: 30,
                            width: 20,
                            height: 20,
                            role: 'button',
                            ariaLabel: 'Close frame',
                        },
                    ],
                },
            ],
            edges: [],
        });
    });
    await page.waitForFunction(
        () =>
            document
                .querySelector('#a11y-probe [data-sg-a11y-mirror] ul')
                ?.textContent.includes('Close frame') ?? false,
    );
    const labels = await page.evaluate(() =>
        [...document.querySelectorAll('#a11y-probe [data-sg-a11y-mirror] li')].map(
            (li) => li.textContent,
        ),
    );
    expect(labels).toEqual([
        expect.stringContaining('Run'),
        expect.stringContaining('Close frame'),
    ]);

    // Mirror activation reports the same clicks as pressing the widgets:
    // Enter on the list (roving focus on the first item), then a click on
    // the area item.
    await page.evaluate(() => {
        const list = document.querySelector('#a11y-probe [data-sg-a11y-mirror] ul')!;
        list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await page.evaluate(() => {
        const hosts = document.querySelectorAll<HTMLElement>(
            '#a11y-probe [data-sg-a11y-mirror] li',
        );
        hosts[1]!.click();
    });
    await page.waitForFunction(() => {
        const clicks = (window as unknown as { __a11yClicks: Click[] }).__a11yClicks;
        return clicks.length >= 2;
    });
    const clicks = await page.evaluate(
        () => (window as unknown as { __a11yClicks: Click[] }).__a11yClicks,
    );
    expect(clicks).toEqual([{ id: 'run' }, { id: 'frame', areaId: 'close' }]);
    await page.evaluate(() => {
        (window as unknown as { __a11yRenderer: { dispose(): void } }).__a11yRenderer.dispose();
    });
});

test('click focuses typing; Esc releases to the camera', async ({ page }) => {
    await typeIn(page, 'shell', 'echo ZT_MARKER_42');
    await page.waitForTimeout(600);
    expect(await zt(page, 'focused')).toBe('shell');
    expect(await zt(page, 'text', 'shell')).toContain('ZT_MARKER_42');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    expect(await zt(page, 'focused')).toBeUndefined();
});

test('the wheel scrolls history, and typing returns to the live screen', async ({ page }) => {
    await typeIn(page, 'shell', 'seq 1 200');
    await page.waitForTimeout(1200);
    const row = await cellCenter(page, 'shell', 0, 4);
    await page.mouse.move(row.x, row.y);
    await page.mouse.wheel(0, -600);
    await page.waitForTimeout(400);
    const scrolled = (await zt(page, 'status', 'shell')).scroll!;
    expect(scrolled.offset).toBeGreaterThan(0);
    await expect
        .poll(async () => (await frameDataOf(page, 'shell'))?.['pip'])
        .toEqual({ tone: 'back', text: `↑${scrolled.offset}` });

    // The view holds still while the shell keeps printing nothing new, then
    // typing brings it back to the bottom.
    const top = (await zt(page, 'text', 'shell')).split('\n')[0];
    await page.waitForTimeout(500);
    expect((await zt(page, 'text', 'shell')).split('\n')[0]).toBe(top);
    await page.keyboard.type('echo back');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    expect((await zt(page, 'status', 'shell')).scroll!.offset).toBe(0);
});

test('Ctrl+Shift chords drive the app without reaching the shell', async ({ page }) => {
    await typeIn(page, 'shell', 'echo chord');
    await page.waitForTimeout(500);
    const before = await zt(page, 'defs');

    await page.keyboard.press('Control+Shift+KeyT');
    await page.waitForTimeout(500);
    const added = await zt(page, 'defs');
    expect(added).toHaveLength(before.length + 1);
    expect(await zt(page, 'focused')).toBe(added.at(-1)!.key);

    await page.keyboard.press('Control+Shift+KeyW');
    await page.waitForTimeout(500);
    expect(await zt(page, 'defs')).toHaveLength(before.length);

    await page.keyboard.press('Control+Shift+Digit1');
    await page.waitForTimeout(300);
    expect(await zt(page, 'focused')).toBe(before[0]!.key);
    // The chord never reached a shell: no `t` was typed anywhere.
    expect((await zt(page, 'text', 'build')).includes('chordt')).toBe(false);
});

test('broadcast toggles by button and chord, and keys reach every window', async ({ page }) => {
    await page.locator('#broadcast').click();
    await expect(page.locator('#broadcast')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#status')).toContainText('broadcast on');
    await typeIn(page, 'shell', 'echo bcast-probe');
    await page.waitForTimeout(900);
    expect(await zt(page, 'text', 'build')).toContain('bcast-probe');
    await page.keyboard.press('Control+Shift+KeyB');
    await expect(page.locator('#broadcast')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#status')).toContainText('broadcast off');
});

test('clicking a plain prompt types no mouse report', async ({ page }) => {
    const row = await cellCenter(page, 'build', 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.mouse.click(row.x + 24, row.y);
    await page.keyboard.type('echo ZT_PLAIN_CLICK');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const text = await zt(page, 'text', 'build');
    expect(text).toContain('ZT_PLAIN_CLICK');
    // The shell prompt never asked for the mouse: a report would land here.
    expect(text).not.toContain('[<');
    expect(await zt(page, 'selection')).toBeUndefined();
});

test('dragging selects text and Ctrl+Shift+C copies it', async ({ page }) => {
    await allowClipboard(page);
    await typeIn(page, 'shell', 'clear; echo ZT_SELECT_ME');
    await page.waitForTimeout(700);
    const line = await page.evaluate(() =>
        window.__zt
            .text('shell')
            .split('\n')
            .findIndex((text) => text.includes('ZT_SELECT_ME')),
    );
    expect(line).toBeGreaterThanOrEqual(0);
    const first = await rowBox(page, 'shell', line);
    const middle = first.y + first.height / 2;
    await page.mouse.move(first.x + 2, middle);
    await page.mouse.down();
    await page.mouse.move(first.x + Math.min(first.width - 4, 280), middle, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);

    const picked = await zt(page, 'selection');
    expect(picked?.key).toBe('shell');
    expect(picked?.text).toContain('ZT_SELECT_ME');

    // The highlight paints on the adapter overlay canvas over the row it
    // selects (no DOM selection layer exists any more).
    expect(await page.locator('.zt-selection-layer').count()).toBe(0);
    await expect.poll(() => overlayPaintedIn(page, first)).toBe(true);

    await page.keyboard.press('Control+Shift+KeyC');
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('ZT_SELECT_ME');

    // The first Esc drops the selection; the keyboard stays on the window.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect.poll(() => overlayPaintedIn(page, first)).toBe(false);
    expect(await zt(page, 'selection')).toBeUndefined();
    expect(await zt(page, 'focused')).toBe('shell');
});

test('composed text (IME, dictation) reaches the shell', async ({ page }) => {
    const row = await cellCenter(page, 'shell', 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.keyboard.type('echo ZT_IME_');
    // `insertText` is the browser's composed/IME commit: no keydown at all.
    await page.keyboard.insertText('日本');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    expect(await zt(page, 'text', 'shell')).toContain('ZT_IME_日本');
});

test('paste carries no bracketed framing into a program that never asked', async ({ page }) => {
    const row = await cellCenter(page, 'notes', 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.keyboard.type('cat');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await page.evaluate(() => {
        const data = new DataTransfer();
        data.setData('text/plain', 'ZT_RAW_PASTE');
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    });
    await page.waitForTimeout(500);
    const text = await zt(page, 'text', 'notes');
    expect(text).toContain('ZT_RAW_PASTE');
    expect(text).not.toContain('[200~');
    await page.keyboard.press('Control+KeyC');
});

test('double-clicking text selects a word; the title bar still dives', async ({ page }) => {
    await typeIn(page, 'shell', 'clear; echo alpha_beta-1.md');
    await page.waitForTimeout(700);
    const line = await page.evaluate(() =>
        window.__zt
            .text('shell')
            .split('\n')
            .findIndex((text) => text.includes('alpha_beta-1.md')),
    );
    expect(line).toBeGreaterThanOrEqual(0);
    const text = (await zt(page, 'text', 'shell')).split('\n')[line]!;
    const matrix = await matrixOf(page, 'shell');
    const row = await rowBox(page, 'shell', line);
    const word = text.indexOf('alpha_beta-1.md');
    await page.mouse.dblclick(row.x + (word + 4) * matrix.width, row.y + row.height / 2);
    await page.waitForTimeout(300);
    expect(await (await zt(page, 'selection'))?.text).toBe('alpha_beta-1.md');
    expect(await zt(page, 'focused')).toBe('shell');
});

test('triple-clicking text selects the whole line', async ({ page }) => {
    await typeIn(page, 'shell', 'clear; echo alpha_beta-1.md');
    await page.waitForTimeout(700);
    const line = await page.evaluate(() =>
        window.__zt
            .text('shell')
            .split('\n')
            .findIndex((text) => text.includes('alpha_beta-1.md')),
    );
    expect(line).toBeGreaterThanOrEqual(0);
    const text = (await zt(page, 'text', 'shell')).split('\n')[line]!;
    const matrix = await matrixOf(page, 'shell');
    const row = await rowBox(page, 'shell', line);
    await page.mouse.click(row.x + 4 * matrix.width, row.y + row.height / 2, { clickCount: 3 });
    await page.waitForTimeout(300);
    expect(await (await zt(page, 'selection'))?.text).toBe(text.trimEnd());
    expect(await zt(page, 'focused')).toBe('shell');
});

test('ctrl+shift+= and ctrl+shift+- size the focused terminal font', async ({ page }) => {
    await zt(page, 'setFocused', 'shell');
    const before = (await defOf(page, 'shell')).scale;
    await page.keyboard.press('Control+Shift+Equal');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'shell')).scale).toBeCloseTo(before + 0.1, 2);
    await page.keyboard.press('Control+Shift+Minus');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'shell')).scale).toBeCloseTo(before, 2);
});

test('the anchored wheel keeps the cell under the pointer', async ({ page }) => {
    await zt(page, 'setFocused', 'build');
    await page.waitForTimeout(700);
    const before = await cellCenter(page, 'build', 4, 4);
    await page.mouse.move(before.x, before.y);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -180);
    await page.keyboard.up('Control');
    await page.waitForTimeout(300);
    const after = await cellCenter(page, 'build', 4, 4);
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(20);
});

test('the shortcut help card toggles by button and chord, Esc closes', async ({ page }) => {
    await page.locator('#help-toggle').click();
    await page.waitForTimeout(300);
    await expect(page.locator('#helpbar')).toBeVisible();
    await expect(page.locator('#helpbar')).toContainText('Ctrl+Shift+F');
    await expect(page.locator('#helpbar')).toContainText('duplicate');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect(page.locator('#helpbar')).toBeHidden();
    await page.keyboard.press('Control+Shift+Slash');
    await page.waitForTimeout(300);
    await expect(page.locator('#helpbar')).toBeVisible();
    await page.locator('#help-toggle').click();
    await page.waitForTimeout(200);
    await expect(page.locator('#helpbar')).toBeHidden();
});
