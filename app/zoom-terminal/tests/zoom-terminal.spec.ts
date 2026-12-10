import { expect, test, type Page } from '@playwright/test';

type Def = {
    key: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    kind: string;
};

type Status = {
    unread: boolean;
    busy: boolean;
    idle: string;
    scroll?: { offset: number; total: number };
};

type Zt = {
    ready?: boolean;
    mode(): string;
    defs(): Def[];
    focused(): string | undefined;
    text(key: string): string;
    setFocused(key: string | undefined): void;
    notes(): string[];
    panels(): string[];
    togglePanel(key: string): void;
    fitPanel(key: string): void;
    fitAll(): void;
    fitTerminal(key: string): void;
    history(key: string): { offset: number; total: number } | undefined;
    status(key: string): Status;
    cwd(key: string): string | undefined;
    selection(): { key: string; text: string } | undefined;
    copy(): void;
    capabilities(): string[];
    metaframes(): { active(): { affordance: string }[] };
    renderer: {
        getViewport(): { zoom: number; center: [number, number, number] };
        getModel(): { nodes: { id: string; position: [number, number, number] }[] } | null;
    };
    back(): boolean;
    forward(): boolean;
};

/** Every capability this build had before the plan; it may only grow. */
const CAPABILITIES = [
    'pty',
    'focus',
    'broadcast',
    'chords',
    'paste',
    'ime',
    'selection',
    'copy',
    'wheel',
    'mouse-report',
    'move',
    'grid-resize',
    'font-resize',
    'dive',
    'fit',
    'tile',
    'notes',
    'frames',
    'metaframes',
    'unread',
    'busy',
    'idle',
    'scroll',
    'size',
    'scale',
    'layout',
    'persistence',
    'cwd',
    'close',
    'exit',
    'commands',
    'api',
    'zoom',
    'pan',
    'matrix',
    'panel',
];

declare global {
    interface Window {
        __zt: Zt;
    }
}

const defsOf = (page: Page): Promise<Def[]> => page.evaluate(() => window.__zt.defs());
const focusedOf = (page: Page): Promise<string | undefined> =>
    page.evaluate(() => window.__zt.focused());
const modeOf = (page: Page): Promise<string> => page.evaluate(() => window.__zt.mode());
const textOf = (page: Page, key: string): Promise<string> =>
    page.evaluate((k) => window.__zt.text(k), key);
const statusOf = (page: Page, key: string): Promise<Status> =>
    page.evaluate((k) => window.__zt.status(k), key);
const notesOf = (page: Page): Promise<string[]> => page.evaluate(() => window.__zt.notes());
const setFocused = (page: Page, key: string): Promise<void> =>
    page.evaluate((k) => window.__zt.setFocused(k), key);
const affordancesOf = (page: Page): Promise<string[]> =>
    page.evaluate(() =>
        window.__zt
            .metaframes()
            .active()
            .map((frame: { affordance: string }) => frame.affordance),
    );

const centerOf = async (page: Page, selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`no box for ${selector}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const defOf = async (page: Page, key: string): Promise<Def> => {
    const def = (await defsOf(page)).find((candidate) => candidate.key === key);
    if (!def) throw new Error(`no def ${key}`);
    return def;
};

const boot = async (page: Page): Promise<void> => {
    await page.goto('/');
    await page.waitForFunction(() => window.__zt?.ready === true);
};

/** A window's one matrix node: its box is exactly the rendered grid. */
const matrixOf = async (page: Page, key: string) => {
    const box = await page.locator(`[data-node-id="${key}:screen"]`).boundingBox();
    if (!box) throw new Error(`no matrix for ${key}`);
    const def = await defOf(page, key);
    return {
        box,
        columns: Math.max(1, def.columns),
        rows: Math.max(1, def.rows),
        width: box.width / Math.max(1, def.columns),
        height: box.height / Math.max(1, def.rows),
    };
};

/** The screen point at the centre of a cell. */
const cellCenter = async (page: Page, key: string, x: number, y: number) => {
    const matrix = await matrixOf(page, key);
    return {
        x: matrix.box.x + (x + 0.5) * matrix.width,
        y: matrix.box.y + (y + 0.5) * matrix.height,
    };
};

/** A row's screen box, from the matrix's own pitch. */
const rowBox = async (page: Page, key: string, y: number) => {
    const matrix = await matrixOf(page, key);
    return {
        x: matrix.box.x,
        y: matrix.box.y + y * matrix.height,
        width: matrix.box.width,
        height: matrix.height,
    };
};

const typeIn = async (page: Page, key: string, text: string): Promise<void> => {
    const row = await cellCenter(page, key, 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
};

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.clear());
    await boot(page);
});

test('boots four framed shells in one space', async ({ page }) => {
    expect((await defsOf(page)).map((def) => def.key)).toEqual(['build', 'shell', 'logs', 'notes']);
    await expect(page.locator('[data-zt-key="build"] .pane-title')).toHaveText('build');
    expect(await modeOf(page)).toBe('pty');
    expect((await defsOf(page)).every((def) => def.kind === 'pty')).toBe(true);
});

test('capabilities are a superset of today, so no workstream can drop one', async ({ page }) => {
    const capabilities = await page.evaluate(() => window.__zt.capabilities());
    expect(capabilities).toEqual(expect.arrayContaining(CAPABILITIES));
    expect(capabilities).toContain('motion');
    expect(new Set(capabilities).size).toBe(capabilities.length);
});

test('hovering a head lights the move metaframe; corner lights resize', async ({ page }) => {
    const head = await centerOf(page, '[data-zt-key="build"] .meta-head[data-metaframe-move]');
    await page.mouse.move(head.x, head.y);
    await page.waitForTimeout(350);
    expect(await affordancesOf(page)).toContain('move');

    const grip = await centerOf(page, '[data-zt-key="shell"] .meta-resize[data-metaframe-resize]');
    await page.mouse.move(grip.x, grip.y);
    await page.waitForTimeout(350);
    expect(await affordancesOf(page)).toContain('resize');
});

test('dragging a head moves the terminal in world space', async ({ page }) => {
    const before = (await defOf(page, 'build')).offset;
    const head = await centerOf(page, '[data-zt-key="build"] .meta-head[data-metaframe-move]');
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.move(head.x + 180, head.y + 90, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = (await defOf(page, 'build')).offset;
    expect(Math.abs(after[0] - before[0])).toBeGreaterThan(80);
    expect(Math.abs(after[1] - before[1])).toBeGreaterThan(30);
});

test('pulling the corner resizes the shell grid', async ({ page }) => {
    page.on('console', msg => console.log('BROWSER:', msg.text()));
    const before = await defOf(page, 'shell');
    console.log('BEFORE:', before.columns, before.rows, 'scale:', before.scale);
    
    // Check if screen node exists
    const screenNode = page.locator('[data-zt-key="shell"]');
    await screenNode.waitFor({ state: 'attached', timeout: 10000 });
    console.log('SCREEN NODE attached');
    
    const grip = page.locator('[data-zt-key="shell"] .meta-resize[data-metaframe-resize]');
    await grip.waitFor({ state: 'attached', timeout: 10000 });
    console.log('GRIP attached');
    
    // Debug: check computed styles
    const style = await grip.evaluate(el => {
        const s = window.getComputedStyle(el);
        return {
            width: s.width,
            height: s.height,
            display: s.display,
            visibility: s.visibility,
            pointerEvents: s.pointerEvents,
            position: s.position,
            top: s.top,
            left: s.left,
            right: s.right,
            bottom: s.bottom,
        };
    });
    console.log('GRIP STYLE:', style);
    
    const box = (await grip.boundingBox())!;
    console.log('BOX:', box);
    
    // Move right by 300 pixels (about 2 columns worth at scale 1)
    // Also move down by 150 pixels (about 1 row worth)
    const targetX = box.x + box.width / 2 + 300;
    const targetY = box.y + box.height / 2 + 150;
    console.log('TARGET:', targetX, targetY);
    
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(targetX, targetY, { steps: 20 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const after = await defOf(page, 'shell');
    console.log('AFTER:', after.columns, after.rows, 'DIFF:', after.columns - before.columns, after.rows - before.rows);
    expect(after.columns).toBeGreaterThan(before.columns + 4);
    expect(after.rows).toBeGreaterThan(before.rows);
    await typeIn(page, 'shell', 'echo ZT_RESIZED_OK');
    await page.waitForTimeout(600);
    expect(await textOf(page, 'shell')).toContain('ZT_RESIZED_OK');
});

test('click focuses typing; Esc releases to the camera', async ({ page }) => {
    await typeIn(page, 'shell', 'echo ZT_MARKER_42');
    await page.waitForTimeout(600);
    expect(await focusedOf(page)).toBe('shell');
    expect(await textOf(page, 'shell')).toContain('ZT_MARKER_42');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    expect(await focusedOf(page)).toBeUndefined();
});

test('add terminal spawns a fifth shell', async ({ page }) => {
    await page.locator('#add-terminal').click();
    await page.waitForTimeout(500);
    const defs = await defsOf(page);
    expect(defs).toHaveLength(5);
    expect(await focusedOf(page)).toBe(defs.at(-1)!.key);
});

test('the wheel scrolls history, and typing returns to the live screen', async ({ page }) => {
    await typeIn(page, 'shell', 'seq 1 200');
    await page.waitForTimeout(1200);
    const row = await cellCenter(page, 'shell', 0, 4);
    await page.mouse.move(row.x, row.y);
    await page.mouse.wheel(0, -600);
    await page.waitForTimeout(400);
    const scrolled = (await statusOf(page, 'shell')).scroll!;
    expect(scrolled.offset).toBeGreaterThan(0);
    await expect(page.locator('[data-zt-key="shell"] .zt-scroll')).toHaveText(
        `↑${scrolled.offset}`,
    );

    // The view holds still while the shell keeps printing nothing new, then
    // typing brings it back to the bottom.
    const top = (await textOf(page, 'shell')).split('\n')[0];
    await page.waitForTimeout(500);
    expect((await textOf(page, 'shell')).split('\n')[0]).toBe(top);
    await page.keyboard.type('echo back');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    expect((await statusOf(page, 'shell')).scroll!.offset).toBe(0);
});

test('a window that printed while unfocused stays marked until focused', async ({ page }) => {
    await typeIn(page, 'shell', 'echo quiet');
    await page.waitForTimeout(400);
    // Writes after a delay, so the window is unfocused when its output lands.
    await typeIn(page, 'logs', 'sleep 1; echo hello-from-logs');
    await setFocused(page, 'build');
    await page.waitForTimeout(1600);
    expect((await statusOf(page, 'logs')).unread).toBe(true);
    await expect(page.locator('[data-zt-key="logs"] .zt-activity')).toHaveClass(/unread/);

    const row = await cellCenter(page, 'logs', 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.waitForTimeout(300);
    expect((await statusOf(page, 'logs')).unread).toBe(false);
    await expect(page.locator('[data-zt-key="logs"] .zt-activity')).not.toHaveClass(/unread/);
});

test('a quiet window shows how long it has been idle', async ({ page }) => {
    await setFocused(page, 'build');
    await page.waitForTimeout(5500);
    const status = await statusOf(page, 'build');
    expect(status.busy).toBe(false);
    expect(status.idle).toMatch(/^\d+[smh]$/);
});

test('Ctrl+Shift chords drive the app without reaching the shell', async ({ page }) => {
    await typeIn(page, 'shell', 'echo chord');
    await page.waitForTimeout(500);
    const before = await defsOf(page);

    await page.keyboard.press('Control+Shift+KeyT');
    await page.waitForTimeout(500);
    const added = await defsOf(page);
    expect(added).toHaveLength(before.length + 1);
    expect(await focusedOf(page)).toBe(added.at(-1)!.key);

    await page.keyboard.press('Control+Shift+KeyW');
    await page.waitForTimeout(500);
    expect(await defsOf(page)).toHaveLength(before.length);

    await page.keyboard.press('Control+Shift+Digit1');
    await page.waitForTimeout(300);
    expect(await focusedOf(page)).toBe(before[0]!.key);
    // The chord never reached a shell: no `t` was typed anywhere.
    expect((await textOf(page, 'build')).includes('chordt')).toBe(false);
});

test('a new terminal opens in the focused terminal directory', async ({ page }) => {
    await typeIn(page, 'shell', 'cd /tmp');
    await page.waitForTimeout(700);
    await page.keyboard.press('Control+Shift+KeyT');
    await page.waitForTimeout(1200);
    const key = (await defsOf(page)).at(-1)!.key;
    await expect(page.locator(`[data-zt-key="${key}"] .pane-title`)).toHaveText(`term 5`);
    expect(await page.evaluate((k) => window.__zt.text(k), key)).toContain('/tmp');
    expect(await page.evaluate((k) => window.__zt.cwd(k), key)).toBe('/tmp');
});

test('a window whose program exits closes itself', async ({ page }) => {
    await typeIn(page, 'notes', 'exit');
    await page.waitForTimeout(900);
    expect((await defsOf(page)).map((def) => def.key)).toEqual(['build', 'shell', 'logs']);
    await expect(page.locator('#status')).toContainText('exited');
});

test('a note is a node in the space: editable, movable, pinnable', async ({ page }) => {
    await page.locator('#add-note').click();
    await page.waitForTimeout(400);
    const [key] = await notesOf(page);
    expect(key).toMatch(/^note:/);

    await page.keyboard.type('ship the retry loop');
    await page.waitForTimeout(400);
    expect(await page.locator(`[data-node-id="${key}"] .node-content`).textContent()).toBe(
        'ship the retry loop',
    );

    const before = await page.locator(`[data-zt-key="${key}"]`).boundingBox();
    // Grab the title end of the head: at this width the head's exact centre
    // falls on the pin button, which (correctly) refuses to start a drag.
    const headBox = await page.locator(`[data-zt-key="${key}"] .meta-head[data-metaframe-move]`).boundingBox();
    const head = { x: headBox!.x + 14, y: headBox!.y + headBox!.height / 2 };
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.move(head.x + 120, head.y + 70, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await page.locator(`[data-zt-key="${key}"]`).boundingBox();
    expect(after!.x - before!.x).toBeGreaterThan(80);

    // Pinning swaps the node for a fixed widget, keeping the text; unpinning
    // brings the node back.
    await page.locator(`[data-zt-key="${key}"] [data-act="pin"]`).click();
    await page.waitForTimeout(400);
    expect(await notesOf(page)).toHaveLength(0);
    const sticky = page.locator(`.zt-sticky[data-zt-note="${key.split(':')[1]}"] .meta-body`);
    await expect(sticky).toHaveText('ship the retry loop');

    await page.locator(`.zt-sticky[data-zt-note="${key.split(':')[1]}"] [data-act="pin"]`).click();
    await page.waitForTimeout(500);
    expect(await notesOf(page)).toEqual([key]);
    expect(await page.locator(`[data-node-id="${key}"] .node-content`).textContent()).toBe(
        'ship the retry loop',
    );
});

test('clicking a plain prompt types no mouse report', async ({ page }) => {
    const row = await cellCenter(page, 'build', 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.mouse.click(row.x + 24, row.y);
    await page.keyboard.type('echo ZT_PLAIN_CLICK');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const text = await textOf(page, 'build');
    expect(text).toContain('ZT_PLAIN_CLICK');
    // The shell prompt never asked for the mouse: a report would land here.
    expect(text).not.toContain('[<');
    expect(await page.evaluate(() => window.__zt.selection())).toBeUndefined();
});

test('dragging selects text and Ctrl+Shift+C copies it', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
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

    const picked = await page.evaluate(() => window.__zt.selection());
    expect(picked?.key).toBe('shell');
    expect(picked?.text).toContain('ZT_SELECT_ME');

    // The highlight sits on the row it selects, not next to it.
    const highlight = (await page.locator('.zt-selection').first().boundingBox())!;
    expect(Math.abs(highlight.y - first.y)).toBeLessThan(4);
    expect(Math.abs(highlight.height - first.height)).toBeLessThan(4);

    await page.keyboard.press('Control+Shift+KeyC');
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('ZT_SELECT_ME');

    // The first Esc drops the selection; the keyboard stays on the window.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    expect(await page.locator('.zt-selection').count()).toBe(0);
    expect(await page.evaluate(() => window.__zt.selection())).toBeUndefined();
    expect(await focusedOf(page)).toBe('shell');
});

test('composed text (IME, dictation) reaches the shell', async ({ page }) => {
    const row = await cellCenter(page, 'shell', 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.keyboard.type('echo ZT_IME_');
    // `insertText` is the browser's composed/IME commit: no keydown at all.
    await page.keyboard.insertText('日本');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    expect(await textOf(page, 'shell')).toContain('ZT_IME_日本');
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
    const text = await textOf(page, 'notes');
    expect(text).toContain('ZT_RAW_PASTE');
    expect(text).not.toContain('[200~');
    await page.keyboard.press('Control+KeyC');
});

test('one matrix node per window draws no row boxes to seam', async ({ page }) => {
    const ids = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-node-id]')].map(
            (element) => element.dataset['nodeId'],
        ),
    );
    expect(ids.filter((id) => id?.endsWith(':screen'))).toHaveLength(4);
    expect(ids.some((id) => /^(build|shell|logs|notes):\d+$/.test(id ?? ''))).toBe(false);
    const nodes = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.zt-matrix-node')].map((node) => ({
            pre: node.querySelectorAll('pre.zt-text').length,
            layers: node.querySelectorAll('.zt-cells').length,
        })),
    );
    expect(nodes).toHaveLength(4);
    expect(nodes.every((node) => node.pre === 1 && node.layers === 1)).toBe(true);

    // The plate and the matrix share one rect: no 1px ring, no drift.
    const pairs = await page.evaluate(() =>
        ['build', 'shell', 'logs', 'notes'].map((key) => {
            const node = document.querySelector<HTMLElement>(`[data-node-id="${key}:screen"]`)!;
            const surface = document.querySelector<HTMLElement>(
                `[data-zt-key="${key}"] .pane-surface`,
            )!;
            const a = node.getBoundingClientRect();
            const b = surface.getBoundingClientRect();
            return {
                key,
                dx: Math.abs(a.x - b.x),
                dy: Math.abs(a.y - b.y),
                dw: Math.abs(a.width - b.width),
                dh: Math.abs(a.height - b.height),
            };
        }),
    );
    for (const { key, dx, dy, dw, dh } of pairs) {
        expect(Math.max(dx, dy, dw, dh), key).toBeLessThan(1.5);
    }
});

test('the matrix fills its node, so the glyphs and cells are not clipped', async ({ page }) => {
    // A redraw streams in over several frames; measure once every window has
    // glyphs, so a mid-redraw blank screen cannot fake a clipped matrix.
    await page.waitForFunction(
        () =>
            [...document.querySelectorAll('.zt-matrix-node pre.zt-text')].every(
                (pre) => (pre.textContent ?? '').trim().length > 0,
            ),
        undefined,
        { timeout: 5000 },
    );
    const boxes = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.zt-matrix-node')].map((node) => {
            const matrix = node.querySelector<HTMLElement>('.zt-matrix')!;
            const pre = node.querySelector<HTMLElement>('pre.zt-text')!;
            return {
                key: node.closest<HTMLElement>('[data-node-id]')?.dataset['nodeId'] ?? '?',
                node: node.getBoundingClientRect().height,
                matrix: matrix.getBoundingClientRect().height,
                pre: pre.getBoundingClientRect().height,
                text: pre.textContent?.trim().length ?? 0,
            };
        }),
    );
    expect(boxes).toHaveLength(4);
    for (const box of boxes) {
        expect(box.text, box.key).toBeGreaterThan(0);
        expect(Math.abs(box.matrix - box.node)).toBeLessThan(1.5);
        expect(Math.abs(box.pre - box.matrix)).toBeLessThan(1.5);
    }
});

test('font size and grid size are independent', async ({ page }) => {
    const before = await defOf(page, 'shell');
    const grip = page.locator('[data-zt-key="shell"] .meta-resize[data-metaframe-resize]');
    const box = (await grip.boundingBox())!;
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

    // Shift-drag the corner: the font grows, the grid stays the same size.
    await page.keyboard.down('Shift');
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x + 90, centre.y, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await page.waitForTimeout(400);
    const grown = await defOf(page, 'shell');
    expect(grown.scale).toBeGreaterThan(before.scale + 0.05);
    expect(grown.columns).toBe(before.columns);
    expect(grown.rows).toBe(before.rows);

    // No re-mount: the shell kept its screen and still answers keys.
    await typeIn(page, 'shell', 'echo FONT_ONLY');
    await page.waitForTimeout(600);
    expect(await textOf(page, 'shell')).toContain('FONT_ONLY');

    // A plain corner pull changes the grid and leaves the font alone.
    const moved = (await grip.boundingBox())!;
    const gripCentre = { x: moved.x + moved.width / 2, y: moved.y + moved.height / 2 };
    await page.mouse.move(gripCentre.x, gripCentre.y);
    await page.mouse.down();
    await page.mouse.move(gripCentre.x + 120, gripCentre.y + 60, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const resized = await defOf(page, 'shell');
    expect(resized.scale).toBeCloseTo(grown.scale, 2);
    expect(resized.columns).toBeGreaterThan(grown.columns);
});

test('a title bar grab focuses that window', async ({ page }) => {
    await setFocused(page, 'build');
    const head = await centerOf(page, '[data-zt-key="shell"] .meta-head[data-metaframe-move]');
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(250);
    expect(await focusedOf(page)).toBe('shell');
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
    const text = (await textOf(page, 'shell')).split('\n')[line]!;
    const matrix = await matrixOf(page, 'shell');
    const row = await rowBox(page, 'shell', line);
    const word = text.indexOf('alpha_beta-1.md');
    await page.mouse.dblclick(row.x + (word + 4) * matrix.width, row.y + row.height / 2);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__zt.selection()?.text)).toBe('alpha_beta-1.md');
    expect(await focusedOf(page)).toBe('shell');
});

test('simulated fallback keeps the virtual shell working', async ({ page }) => {
    await page.goto('/?mode=sim');
    await page.waitForFunction(() => window.__zt?.ready === true);
    expect(await modeOf(page)).toBe('sim');
    await typeIn(page, 'shell', 'ls');
    await page.waitForTimeout(500);
    expect(await textOf(page, 'shell')).toContain('README.md');
    expect(await textOf(page, 'shell')).toContain('zoom-shell');

    // The fallback keeps scrollback too, so the wheel behaves the same there.
    await typeIn(page, 'shell', 'seq 1 60');
    await page.waitForTimeout(600);
    const row = await cellCenter(page, 'shell', 0, 4);
    await page.mouse.move(row.x, row.y);
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(400);
    expect((await statusOf(page, 'shell')).scroll!.offset).toBeGreaterThan(0);
});

// ---------------------------------------------------------------------------
// WS-1 — The wall: status at rest, no hidden head required.

const wallPreset = (page: Page): Promise<string | undefined> =>
    page.evaluate(() => document.getElementById('graph')?.dataset['wall']);

const visiblePips = (page: Page): Promise<number> =>
    page.evaluate(
        () =>
            [...document.querySelectorAll<HTMLElement>('[data-zt-key] .zt-pip')].filter(
                (pip) => !pip.hidden,
            ).length,
    );

test('the wall reads at rest: output fills a pip while the head is hidden', async ({ page }) => {
    await typeIn(page, 'logs', 'sleep 1; echo wall-hello');
    await setFocused(page, 'build');
    await page.waitForFunction(() => window.__zt.status('logs').unread === true, undefined, {
        timeout: 8000,
    });
    // Park the pointer away from every plate, so nothing is hovered.
    await page.mouse.move(1, 1);
    await page.waitForTimeout(250);
    const wall = await page.evaluate(() => {
        const frame = document.querySelector<HTMLElement>('[data-zt-key="logs"]')!;
        const pip = frame.querySelector<HTMLElement>('.zt-pip')!;
        const head = frame.querySelector<HTMLElement>('.meta-head[data-metaframe-move]')!;
        return {
            hidden: pip.hidden,
            unread: pip.classList.contains('unread'),
            head: getComputedStyle(head).opacity,
            frame: getComputedStyle(frame).opacity,
            edge: frame.dataset['edge'],
            summary: document.getElementById('wall-summary')?.textContent ?? '',
        };
    });
    expect(wall.hidden).toBe(false);
    expect(wall.unread).toBe(true);
    expect(wall.frame).toBe('1');
    expect(Number(wall.head)).toBeLessThan(0.05);
    expect(wall.edge).toBe('false');
    expect(wall.summary).toContain('●');
    expect(await page.evaluate(() => window.__zt.capabilities())).toContain('wall');
});

test('the wall button cycles full, minimal and off', async ({ page }) => {
    expect(await wallPreset(page)).toBe('minimal');
    expect(await visiblePips(page)).toBe(4);
    await page.locator('#wall').click();
    expect(await wallPreset(page)).toBe('off');
    expect(await visiblePips(page)).toBe(0);
    await page.locator('#wall').click();
    expect(await wallPreset(page)).toBe('full');
    expect(await visiblePips(page)).toBe(4);
    const edge = await page.evaluate(
        () => document.querySelector<HTMLElement>('[data-zt-key="shell"]')?.dataset['edge'],
    );
    expect(edge).toBe('true');
    await page.locator('#wall').click();
    expect(await wallPreset(page)).toBe('minimal');
});

test('the wall URL beats storage, and storage applies without one', async ({ page }) => {
    // This runs after the beforeEach clear, so it seeds the last value seen.
    await page.addInitScript(() =>
        localStorage.setItem(
            'zoom-terminal:settings-v3',
            JSON.stringify({ version: 3, wall: 'full' }),
        ),
    );
    await page.goto('/?wall=off');
    await page.waitForFunction(() => window.__zt?.ready === true);
    expect(await wallPreset(page)).toBe('off');
    expect(await visiblePips(page)).toBe(0);

    await page.goto('/');
    await page.waitForFunction(() => window.__zt?.ready === true);
    expect(await wallPreset(page)).toBe('full');
    expect(await visiblePips(page)).toBe(4);
});

test('the wall summary focuses the next unread window', async ({ page }) => {
    // Wait for every boot prompt, then clear the two windows that must not be
    // the next unread, so only the logs command can be counted.
    await page.waitForFunction(() =>
        ['build', 'shell', 'logs'].every((key) => window.__zt.text(key).includes('❯')),
    );
    await setFocused(page, 'build');
    await typeIn(page, 'shell', 'sleep 1; echo wall-summary');
    await setFocused(page, 'notes');
    await setFocused(page, 'logs');
    await page.waitForFunction(() => window.__zt.status('shell').unread === true, undefined, {
        timeout: 8000,
    });
    expect(
        await page.evaluate(() => document.getElementById('wall-summary')?.textContent ?? ''),
    ).toContain('●');
    await page.locator('#wall-summary').click();
    expect(await focusedOf(page)).toBe('shell');
});

test('reduced motion kills the flash but keeps the wall', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForFunction(() => window.__zt?.ready === true);
    await typeIn(page, 'logs', 'sleep 1; echo wall-flash');
    await setFocused(page, 'build');
    await page.waitForFunction(() => window.__zt.status('logs').unread === true, undefined, {
        timeout: 8000,
    });
    const flashing = await page.evaluate(
        () => document.querySelector<HTMLElement>('[data-zt-key="logs"]')?.dataset['flash'],
    );
    expect(flashing).toBeUndefined();
    expect(await visiblePips(page)).toBe(4);
});

// ---------------------------------------------------------------------------
// WS-2 — Motion: continuous flights, no hard cuts.

type Viewport = { zoom: number; center: [number, number, number] };

const viewportOf = (page: Page): Promise<Viewport> =>
    page.evaluate(() => window.__zt.renderer.getViewport());

test('a terminal fit flies through an intermediate frame', async ({ page }) => {
    await page.evaluate(() => window.__zt.fitAll());
    await page.waitForTimeout(700);
    const home = await viewportOf(page);
    await page.evaluate(() => window.__zt.fitTerminal('build'));
    await page.waitForTimeout(250);
    const middle = await viewportOf(page);
    await page.waitForTimeout(700);
    const dived = await viewportOf(page);
    const delta = dived.center[0] - home.center[0];
    expect(Math.abs(delta)).toBeGreaterThan(1);
    const travelled = middle.center[0] - home.center[0];
    expect(travelled).not.toBeCloseTo(0, 1);
    expect(travelled).not.toBeCloseTo(delta, 1);
    expect(Math.abs(travelled)).toBeLessThan(Math.abs(delta));
});

test('Alt+Left returns to the pre-dive view; Alt+Right goes forward again', async ({ page }) => {
    await page.evaluate(() => window.__zt.fitAll());
    await page.waitForTimeout(700);
    const home = await viewportOf(page);
    await page.evaluate(() => window.__zt.fitTerminal('build'));
    await page.waitForTimeout(700);
    const dived = await viewportOf(page);
    expect(dived.zoom).toBeGreaterThan(home.zoom);

    await page.keyboard.press('Alt+ArrowLeft');
    await page.waitForTimeout(700);
    const back = await viewportOf(page);
    expect(back.zoom).toBeCloseTo(home.zoom, 2);
    expect(back.center[0]).toBeCloseTo(home.center[0], 0);

    await page.keyboard.press('Alt+ArrowRight');
    await page.waitForTimeout(700);
    expect((await viewportOf(page)).zoom).toBeCloseTo(dived.zoom, 2);
});

test('tile settles on the same pitch and offsets, twice in a row', async ({ page }) => {
    await page.locator('#tile').click();
    await page.waitForTimeout(550);
    const first = await defsOf(page);
    // Grid fills each cell at the window's own font scale: scales and grids
    // stay per-terminal instead of collapsing to one uniform pitch.
    expect(new Set(first.map((def) => def.scale)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(first.map((def) => def.columns)).size).toBeGreaterThan(1);

    await page.locator('#tile').click();
    await page.waitForTimeout(550);
    const second = await defsOf(page);
    expect(second.map((def) => def.offset)).toEqual(first.map((def) => def.offset));
    expect(second.map((def) => [def.columns, def.rows, def.scale])).toEqual(
        first.map((def) => [def.columns, def.rows, def.scale]),
    );
});

test('seeds span font scales and grid shapes, with panels popped out', async ({ page }) => {
    const defs = await defsOf(page);
    expect(new Set(defs.map((def) => def.scale)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(defs.map((def) => def.columns)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(defs.map((def) => def.rows)).size).toBeGreaterThanOrEqual(3);
    // Panels are now graph nodes; check by node id.
    await expect(page.locator('[data-node-id="shell:panel"]')).toBeAttached();
    await expect(page.locator('[data-node-id="logs:panel"]')).toBeAttached();
});

test('panel sliders size one terminal and leave the others alone', async ({ page }) => {
    const before = await defsOf(page);
    await page.locator('[data-zt-key="build"] [data-act="panel"]').click();
    // Wait for the panel HtmlNode to be rendered in the DOM.
    await page.waitForFunction(
        () => document.querySelector('[data-node-id="build:panel"] .node-inner-wrapper')?.querySelector('input[data-field="scale"]'),
        { timeout: 5000 },
    );
    const panelNode = page.locator('[data-node-id="build:panel"] .node-inner-wrapper');
    await expect(panelNode).toBeAttached();

    const setSlider = async (field: string, value: number): Promise<void> => {
        await page.evaluate(
            ({ f, v }) => {
                const input = document.querySelector(
                    '[data-node-id="build:panel"] .node-inner-wrapper input[data-field="' + f + '"]',
                ) as HTMLInputElement | null;
                if (!input) throw new Error('input not found for ' + f);
                input.value = String(v);
                if (input.oninput) input.oninput({ target: input } as any);
            },
            { f: field, v: value },
        );
        await page.waitForTimeout(500);
    };
    await setSlider('scale', 1.4);
    await setSlider('columns', 90);

    const after = await defsOf(page);
    const build = after.find((def) => def.key === 'build')!;
    const shell = after.find((def) => def.key === 'shell')!;
    const shellBefore = before.find((def) => def.key === 'shell')!;
    expect(build.scale).toBeCloseTo(1.4, 1);
    expect(build.columns).toBe(90);
    expect(shell.scale).toBe(shellBefore.scale);
    expect(shell.columns).toBe(shellBefore.columns);

    // The panel stays up while another terminal is typed in.
    const row = await cellCenter(page, 'shell', 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.keyboard.type('echo ZT_PANEL');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-node-id="build:panel"]')).toBeAttached();

    // Call togglePanel directly since force: true bypasses onclick handlers
    await page.evaluate(() => {
        (window as any).togglePanel('build');
    });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-node-id="build:panel"]')).toBeHidden();
});

test('the anchored wheel keeps the cell under the pointer', async ({ page }) => {
    await setFocused(page, 'build');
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

test('reduced motion frames the terminal in one jump', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForFunction(() => window.__zt?.ready === true);
    await page.evaluate(() => window.__zt.fitAll());
    await page.waitForTimeout(50);
    const home = await viewportOf(page);
    await page.evaluate(() => window.__zt.fitTerminal('build'));
    await page.waitForTimeout(50);
    const first = await viewportOf(page);
    await page.waitForTimeout(500);
    const settled = await viewportOf(page);
    expect(first.zoom).toBe(settled.zoom);
    expect(first.zoom).toBeGreaterThan(home.zoom);
});
