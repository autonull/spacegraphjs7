import { expect, test, type Page } from '@playwright/test';
import { cellCenter, matrixOf, readyOf, type Def, type Status } from '../scripts/harness';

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
    'cwd',
    'close',
    'exit',
    'commands',
    'api',
    'zoom',
    'pan',
    'matrix',
    'panel',
    'duplicate',
    'rename',
    'links',
    'scrollback-find',
    'help',
    'disconnect',
    'raise',
    'parking',
    'persistence',
    'keyboard',
];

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
const cwdOf = (page: Page, key: string): Promise<string | undefined> =>
    page.evaluate((k) => window.__zt.cwd(k), key);
const selectionOf = (page: Page) => page.evaluate(() => window.__zt.selection());
const panelsOf = (page: Page): Promise<string[]> => page.evaluate(() => window.__zt.panels());
const keyboardsOf = (page: Page): Promise<string[]> => page.evaluate(() => window.__zt.keyboards());
const panelOpenOf = (page: Page, key: string): Promise<boolean> =>
    page.evaluate((k) => window.__zt.panelOpen(k), key);
const keyboardOpenOf = (page: Page, key: string): Promise<boolean> =>
    page.evaluate((k) => window.__zt.keyboardOpen(k), key);
const closedCountOf = (page: Page): Promise<number> =>
    page.evaluate(() => window.__zt.closedCount());
const historyOf = (page: Page, key: string) => page.evaluate((k) => window.__zt.history(k), key);
const togglePanel = (page: Page, key: string): Promise<void> =>
    page.evaluate((k) => window.__zt.togglePanel(k), key);
const fitPanel = (page: Page, key: string): Promise<void> =>
    page.evaluate((k) => window.__zt.fitPanel(k), key);
const fitAll = (page: Page): Promise<void> => page.evaluate(() => window.__zt.fitAll());
const fitTerminal = (page: Page, key: string): Promise<void> =>
    page.evaluate((k) => window.__zt.fitTerminal(k), key);
const severPty = (page: Page, key: string): Promise<void> =>
    page.evaluate((k) => window.__zt.severPty(k), key);
const addTerminal = (page: Page, size?: { columns: number; rows: number }): Promise<void> =>
    page.evaluate((s) => window.__zt.addTerminal(s), size);
const duplicateTerminal = (page: Page, key: string): Promise<void> =>
    page.evaluate((k) => window.__zt.duplicate(k), key);
const addNote = (page: Page): Promise<void> => page.evaluate(() => window.__zt.addNote());
const allowClipboard = (page: Page): Promise<void> =>
    page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

const defOf = async (page: Page, key: string): Promise<Def> => {
    const def = (await defsOf(page)).find((candidate) => candidate.key === key);
    if (!def) throw new Error(`no def ${key}`);
    return def;
};

const boot = async (page: Page): Promise<void> => {
    await page.goto('/');
    await readyOf(page);
};

type Box = { x: number; y: number; width: number; height: number };

/**
 * Whether the adapter's overlay canvas painted inside a screen box (selection
 * and find highlights are canvas quads now, not DOM blocks). The probe insets
 * by a pixel so a hairline outline on the box edge cannot satisfy it.
 */
const overlayPaintedIn = (page: Page, box: Box): Promise<boolean> =>
    page.evaluate((rect) => {
        const canvas = document.querySelector<HTMLCanvasElement>(
            'canvas[data-sg-affordance-overlay]',
        );
        if (!canvas?.width || !canvas.height) return false;
        const bounds = canvas.getBoundingClientRect();
        const scaleX = canvas.width / bounds.width;
        const scaleY = canvas.height / bounds.height;
        const left = Math.max(0, Math.floor((rect.x + 1 - bounds.left) * scaleX));
        const top = Math.max(0, Math.floor((rect.y + 1 - bounds.top) * scaleY));
        const width = Math.max(
            0,
            Math.min(canvas.width - left, Math.floor((rect.width - 2) * scaleX)),
        );
        const height = Math.max(
            0,
            Math.min(canvas.height - top, Math.floor((rect.height - 2) * scaleY)),
        );
        if (!width || !height) return false;
        const data = canvas.getContext('2d')!.getImageData(left, top, width, height).data;
        for (let index = 3; index < data.length; index += 4) if (data[index]! > 0) return true;
        return false;
    }, box);

/**
 * Whether the GL canvas painted glyph pixels inside a screen box (the matrix
 * is renderer text now: one canvas texture read back through an <img>, the
 * shot.ts trick for headless SwiftShader tile lag). Pixels differing from
 * the screen background colour count as glyphs.
 */
const glyphsPaintedIn = (page: Page, box: Box): Promise<boolean> =>
    page.evaluate(async (rect) => {
        const gl = document.querySelector<HTMLCanvasElement>(
            'canvas:not([data-sg-affordance-overlay])',
        );
        if (!gl?.width || !gl.height) return false;
        const node = window.__zt.renderer
            .getModel()
            ?.nodes.find((candidate) => candidate.id.endsWith(':screen'));
        const bgHex = ((node?.data?.['background'] as string | undefined) ?? '#16191d').replace(
            '#',
            '',
        );
        const bg = [0, 2, 4].map((at) => Number.parseInt(bgHex.slice(at, at + 2), 16));
        const img = new Image();
        await new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.src = gl.toDataURL('image/png');
        });
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const bounds = gl.getBoundingClientRect();
        const scaleX = canvas.width / bounds.width;
        const scaleY = canvas.height / bounds.height;
        const left = Math.max(0, Math.floor((rect.x + 2 - bounds.left) * scaleX));
        const top = Math.max(0, Math.floor((rect.y + 2 - bounds.top) * scaleY));
        const width = Math.max(
            0,
            Math.min(canvas.width - left, Math.floor((rect.width - 4) * scaleX)),
        );
        const height = Math.max(
            0,
            Math.min(canvas.height - top, Math.floor((rect.height - 4) * scaleY)),
        );
        if (!width || !height) return false;
        const data = ctx.getImageData(left, top, width, height).data;
        let glyphs = 0;
        for (let index = 0; index < data.length; index += 4) {
            if (
                Math.abs(data[index]! - bg[0]!) > 24 ||
                Math.abs(data[index + 1]! - bg[1]!) > 24 ||
                Math.abs(data[index + 2]! - bg[2]!) > 24
            )
                glyphs++;
        }
        return glyphs > 20;
    }, box);

/** A frame anchor's screen point (head centre, grip centre, or a named area). */
const framePointOf = async (page: Page, key: string, areaId: string) => {
    const point = await page.evaluate(([k, area]) => window.__zt.framePoint(k, area), [
        key,
        areaId,
    ] as const);
    if (!point) throw new Error(`no frame point ${areaId} for ${key}`);
    return point;
};

/** A frame node's render-model data field (title chips, pip, buttons). */
const frameDataOf = (page: Page, key: string) =>
    page.evaluate(
        (k) =>
            (
                window.__zt.renderer.getModel()?.nodes.find((n) => n.id === `${k}:frame`) as
                    { label?: string; data?: Record<string, unknown> } | undefined
            )?.data,
        key,
    );

const frameLabelOf = (page: Page, key: string) =>
    page.evaluate(
        (k) =>
            (
                window.__zt.renderer.getModel()?.nodes.find((n) => n.id === `${k}:frame`) as
                    { label?: string } | undefined
            )?.label,
        key,
    );

/** A docked plate area's screen box (core-generated areas, resolved live). */
const dockAreaOf = async (page: Page, id: string, areaId: string) => {
    const box = await page.evaluate(([i, area]) => window.__zt.dockArea(i, area), [
        id,
        areaId,
    ] as const);
    if (!box) throw new Error(`no dock area ${areaId} for ${id}`);
    return box;
};

const dockPointOf = async (page: Page, id: string, areaId: string) => {
    const point = await page.evaluate(([i, area]) => window.__zt.dockPoint(i, area), [
        id,
        areaId,
    ] as const);
    if (!point) throw new Error(`no dock point ${areaId} for ${id}`);
    return point;
};

/** Click a docked plate area (stepper, key, foot button) at its live centre. */
const clickDock = async (page: Page, id: string, areaId: string): Promise<void> => {
    const box = await dockAreaOf(page, id, areaId);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(200);
};

const modelNodeOf = (page: Page, id: string) =>
    page.evaluate((i) => window.__zt.renderer.getModel()?.nodes.find((n) => n.id === i), id);

/** The app mirror's item text for the item starting with `prefix` ('' while absent). */
const mirrorTextOf = (page: Page, prefix: string): Promise<string> =>
    page.evaluate(
        (s) =>
            [...document.querySelectorAll('[data-sg-a11y-mirror] li')]
                .map((li) => li.textContent ?? '')
                .find((text) => text.startsWith(s)) ?? '',
        prefix,
    );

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
    // Clear once per tab: a reload inside a test must keep the layout it saved.
    await page.addInitScript(() => {
        if (!sessionStorage.getItem('zt-init')) {
            localStorage.clear();
            sessionStorage.setItem('zt-init', '1');
        }
    });
    await boot(page);
});

test('boots four framed shells in one space', async ({ page }) => {
    expect((await defsOf(page)).map((def) => def.key)).toEqual(['build', 'shell', 'logs', 'notes']);
    await expect.poll(() => frameLabelOf(page, 'build')).toBe('build');
    expect(await modeOf(page)).toBe('pty');
    expect((await defsOf(page)).every((def) => def.kind === 'pty')).toBe(true);
});

test('the mode chip re-enables the system shell', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    expect(await modeOf(page)).toBe('sim');
    await page.locator('#mode').click();
    await expect.poll(() => modeOf(page)).toBe('pty');
    await addTerminal(page);
    await expect
        .poll(async () => (await defsOf(page)).find((def) => def.key.startsWith('term-'))?.kind)
        .toBe('pty');
});

test('the minimap pans and zooms the camera from its corner', async ({ page }) => {
    const minimap = page.locator('.sg-minimap');
    // Hidden by default; the header `map` button opts in.
    await expect(minimap).toBeHidden();
    const toggle = page.locator('#minimap-toggle');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(minimap).toBeAttached();
    // The DOM thumbnail canvas carries the pass (survives main clears).
    await expect
        .poll(() =>
            page.evaluate(() => {
                const thumb = document.querySelector<HTMLCanvasElement>('.sg-minimap-thumb');
                return !!thumb && thumb.width > 0;
            }),
        )
        .toBe(true);
    const viewportOf = () => page.evaluate(() => window.__zt.renderer.getViewport());
    const box = (await minimap.boundingBox())!;
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

    const before = await viewportOf();
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x + 40, centre.y, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const panned = await viewportOf();
    expect(Math.abs(panned.center[0] - before.center[0])).toBeGreaterThan(100);

    // The wheel over the minimap zooms the camera.
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(400);
    const zoomed = await viewportOf();
    expect(Math.abs(zoomed.zoom - panned.zoom)).toBeGreaterThan(0.01);

    // The opt-in survives a reload, like the layout and notes do.
    await page.reload();
    await readyOf(page);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(minimap).toBeAttached();
});

/**
 * At deviceScaleFactor 2 the GL backing store must align with CSS geometry:
 * the minimap pass used to hand THREE physical pixels (it multiplies by the
 * pixel ratio internally), doubling the restored main viewport — cards
 * rendered shifted/scaled while picking and outlines stayed in CSS space.
 */
test('at deviceScaleFactor 2 the GL scene aligns with CSS geometry and input lands', async ({
    browser,
}) => {
    const context = await browser.newContext({
        viewport: { width: 1600, height: 1000 },
        deviceScaleFactor: 2,
        colorScheme: 'dark',
    });
    const page = await context.newPage();
    try {
        await page.addInitScript(() => {
            localStorage.clear();
        });
        await boot(page);
        const glSample = () =>
            page.evaluate(async () => {
                const gl = document.querySelector<HTMLCanvasElement>(
                    'canvas:not([data-sg-affordance-overlay])',
                );
                if (!gl?.width || !gl.height) return null;
                const box = window.__zt.screenBox('build');
                const node = window.__zt.renderer
                    .getModel()
                    ?.nodes.find((candidate) => candidate.id === 'build:screen');
                if (!box || !node) return null;
                const bgHex = (
                    (node.data?.['background'] as string | undefined) ?? '#16191d'
                ).replace('#', '');
                const bg = [0, 2, 4].map((at) => Number.parseInt(bgHex.slice(at, at + 2), 16));
                const img = new Image();
                await new Promise<void>((resolve) => {
                    img.onload = () => resolve();
                    img.src = gl.toDataURL('image/png');
                });
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d')!;
                ctx.drawImage(img, 0, 0);
                const bounds = gl.getBoundingClientRect();
                const scaleX = canvas.width / bounds.width;
                const scaleY = canvas.height / bounds.height;
                const sample = (cssX: number, cssY: number) => {
                    const x = Math.floor((cssX - bounds.left) * scaleX);
                    const y = Math.floor((cssY - bounds.top) * scaleY);
                    const data = ctx.getImageData(x, y, 1, 1).data;
                    return [data[0]!, data[1]!, data[2]!];
                };
                const nearBg = (rgb: number[]) =>
                    rgb.every((channel, index) => Math.abs(channel - bg[index]!) <= 4);
                const inset = 14;
                const inside = [
                    sample(box.x + inset, box.y + inset),
                    sample(box.x + box.width - inset, box.y + inset),
                    sample(box.x + inset, box.y + box.height - inset),
                    sample(box.x + box.width - inset, box.y + box.height - inset),
                ];
                const outside = [
                    sample(box.x - inset, box.y + box.height / 2),
                    sample(box.x + box.width + inset, box.y + box.height / 2),
                    sample(box.x + box.width / 2, box.y - inset),
                    sample(box.x + box.width / 2, box.y + box.height + inset),
                ];
                return {
                    // >= 3: the grip nub may paint over the bottom-right corner.
                    insideCornersAreCard: inside.filter(nearBg).length >= 3,
                    outsideMidpointsAreCard: outside.some(nearBg),
                };
            });
        await expect.poll(async () => (await glSample())?.insideCornersAreCard).toBe(true);
        await expect.poll(async () => (await glSample())?.outsideMidpointsAreCard).toBe(false);

        const box = await page.evaluate(() => window.__zt.screenBox('build'));
        expect(box).toBeTruthy();
        await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
        await page.keyboard.type('echo DPR2_OK');
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await textOf(page, 'build')).includes('DPR2_OK')).toBe(true);
    } finally {
        await context.close();
    }
});

test('the zoom-to head button frames without opening the control panel', async ({ page }) => {
    expect(await panelOpenOf(page, 'build')).toBe(false);
    const head = await framePointOf(page, 'build', 'head');
    await page.mouse.move(head.x, head.y);
    await page.waitForTimeout(400);
    const zoomTo = await framePointOf(page, 'build', 'focus');
    await page.mouse.click(zoomTo.x, zoomTo.y);
    await page.waitForTimeout(700);
    expect(await focusedOf(page)).toBe('build');
    expect(await panelOpenOf(page, 'build')).toBe(false);
    await expect(page.locator('[data-node-id="build:panel"]')).toHaveCount(0);
});

test('clicking an overlapped terminal raises its whole window band', async ({ page }) => {
    const buildBox = await page.evaluate(() => window.__zt.screenBox('build'));
    const shellHead = await framePointOf(page, 'shell', 'head');
    // Park shell over build's screen (shell grabs focus on the way).
    await page.mouse.move(shellHead.x, shellHead.y);
    await page.mouse.down();
    await page.mouse.move(buildBox!.x + buildBox!.width * 0.35, buildBox!.y + 6, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    expect(await focusedOf(page)).toBe('shell');

    // Click build's exposed right strip (outside shell's whole plate):
    // focus lands in build and the whole window (screen + frame head)
    // restacks above shell's band.
    await page.mouse.click(buildBox!.x + buildBox!.width - 16, buildBox!.y + buildBox!.height / 2);
    await page.waitForTimeout(500);
    expect(await focusedOf(page)).toBe('build');
    const zOf = await page.evaluate(() => {
        const nodes = window.__zt.renderer.getModel()?.nodes ?? [];
        const z = (id: string) => nodes.find((node) => node.id === id)?.position[2] ?? NaN;
        return {
            buildScreen: z('build:screen'),
            shellScreen: z('shell:screen'),
            buildFrame: z('build:frame'),
            shellFrame: z('shell:frame'),
        };
    });
    expect(zOf.buildScreen).toBeGreaterThan(zOf.shellScreen);
    expect(zOf.buildFrame).toBeGreaterThan(zOf.shellScreen);
    expect(zOf.buildFrame).toBeGreaterThan(zOf.shellFrame);
});

test('capabilities are a superset of today, so no workstream can drop one', async ({ page }) => {
    const capabilities = await page.evaluate(() => window.__zt.capabilities());
    expect(capabilities).toEqual(expect.arrayContaining(CAPABILITIES));
    expect(capabilities).toContain('motion');
    expect(new Set(capabilities).size).toBe(capabilities.length);
});

test('hovering a head names the move area; the corner names resize', async ({ page }) => {
    const head = await framePointOf(page, 'build', 'head');
    await page.mouse.move(head.x, head.y);
    await expect
        .poll(() => page.evaluate(() => window.__zt.frameHover()))
        .toEqual({ key: 'build', areaId: 'move' });

    const grip = await framePointOf(page, 'shell', 'grip');
    await page.mouse.move(grip.x, grip.y);
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => window.__zt.frameHover())).toEqual({
        key: 'shell',
        areaId: 'resize',
    });
});

test('the backend draws affordance outlines and attributes hit-area presses', async ({ page }) => {
    type Click = { id: string; areaId?: string };
    type Press = { id: string; areaId?: string; pointerId?: number };
    type ProbeRenderer = {
        getSpaceGraph(): {
            loadSpec(spec: unknown): void;
            renderer: { renderer: { domElement: HTMLElement } };
            graph: {
                queryEngine: {
                    getNode(id: string): { position: { x: number; y: number } } | undefined;
                };
            };
        } | null;
        fit(ids: readonly string[]): void;
        on(event: 'nodeClick', handler: (payload: Click) => void): void;
        on(event: 'nodePointerDown', handler: (payload: Press) => void): void;
        on(event: 'nodePointerUp', handler: (payload: Press) => void): void;
        projectWorld(
            point: readonly [number, number, number],
        ): { x: number; y: number } | undefined;
    };
    const probe = await page.evaluate(async () => {
        const renderer = window.__zt.renderer as unknown as ProbeRenderer;
        const sg = renderer.getSpaceGraph();
        if (!sg) throw new Error('no space graph');
        const clicks: Click[] = [];
        (window as unknown as { __ztClicks: Click[] }).__ztClicks = clicks;
        renderer.on('nodeClick', (payload) => clicks.push(payload));
        const presses = { down: [] as Press[], up: [] as Press[] };
        (window as unknown as { __ztPresses: typeof presses }).__ztPresses = presses;
        renderer.on('nodePointerDown', (payload) => presses.down.push(payload));
        renderer.on('nodePointerUp', (payload) => presses.up.push(payload));
        sg.loadSpec({
            nodes: [
                {
                    id: 'probe:backend',
                    type: 'ShapeNode',
                    label: 'Probe',
                    position: [5200, -5200, 0],
                    data: {
                        size: 300,
                        color: 0x3388ff,
                        affordances: ['move'],
                        hitAreas: [
                            {
                                id: 'grip',
                                x: 0,
                                y: -150,
                                width: 150,
                                height: 150,
                                act: 'resize',
                            },
                            // Outside the 300-wide mesh: hittable only through
                            // the node's content-plane area test.
                            {
                                id: 'tab',
                                x: 150,
                                y: 60,
                                width: 80,
                                height: 40,
                                act: 'resize',
                            },
                            // A button area with its own affordance: hover
                            // outlines the area (not the node) in activate.
                            {
                                id: 'btn',
                                x: -140,
                                y: 60,
                                width: 80,
                                height: 60,
                                act: 'btn',
                                affordance: 'activate',
                            },
                        ],
                    },
                },
            ],
            edges: [],
        });
        renderer.fit(['probe:backend']);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const rect = sg.renderer.renderer.domElement.getBoundingClientRect();
        const at = (x: number, y: number) => {
            const point = renderer.projectWorld([x, y, 0]);
            if (!point) throw new Error('cannot project probe point');
            return { x: point.x + rect.left, y: point.y + rect.top };
        };
        return {
            centre: at(5200, -5200),
            grip: at(5275, -5275),
            tab: at(5390, -5120),
            btn: at(5100, -5110),
            btnBox: { tl: at(5060, -5080), br: at(5140, -5140) },
        };
    });

    await page.mouse.move(probe.centre.x, probe.centre.y);
    await page.waitForFunction(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(
            'canvas[data-sg-affordance-overlay]',
        );
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx || !canvas.width) return false;
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let index = 3; index < data.length; index += 4) if (data[index]! > 0) return true;
        return false;
    });

    // Chip + cursor parity with the DOM metaframe: the icon chip paints
    // adjacent to the outline's top-left corner (above it, or tucked inside
    // when the outline hugs the stage top), and the canvas cursor follows
    // the hovered affordance (`move` → grab). Locate the outline from the
    // canvas pixels rather than assumed bounds: the topmost alpha row is
    // the chip when it paints above, the outline stroke otherwise — either
    // way a missing chip leaves both strips empty.
    const chip = await page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(
            'canvas[data-sg-affordance-overlay]',
        );
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx || !canvas.width) return false;
        const { width, height } = canvas;
        const data = ctx.getImageData(0, 0, width, height).data;
        let top = Infinity;
        let left = Infinity;
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (data[(y * width + x) * 4 + 3]! > 0) {
                    top = Math.min(top, y);
                    left = Math.min(left, x);
                }
            }
            if (top === y) break;
        }
        if (!Number.isFinite(top)) return false;
        const scale = width / canvas.getBoundingClientRect().width;
        const stripHasPixels = (y0: number, h: number): boolean => {
            const x0 = Math.max(0, Math.floor(left));
            const sy = Math.max(0, Math.floor(y0));
            const w = Math.min(width - x0, Math.ceil(52 * scale));
            const hh = Math.min(height - sy, Math.ceil(h));
            if (w <= 0 || hh <= 0) return false;
            const part = ctx.getImageData(x0, sy, w, hh).data;
            for (let index = 3; index < part.length; index += 4) if (part[index]! > 0) return true;
            return false;
        };
        return stripHasPixels(top + 3 * scale, 20 * scale);
    });
    expect(chip).toBe(true);
    await expect
        .poll(() =>
            page.evaluate(() => {
                const renderer = window.__zt.renderer as unknown as {
                    getSpaceGraph(): { renderer: { renderer: { domElement: HTMLElement } } } | null;
                };
                return renderer.getSpaceGraph()?.renderer.renderer.domElement.style.cursor;
            }),
        )
        .toBe('grab');

    await page.mouse.click(probe.grip.x, probe.grip.y);
    await page.waitForFunction(() =>
        (window as unknown as { __ztClicks: Click[] }).__ztClicks.some(
            (click) => click.id === 'probe:backend',
        ),
    );
    const clicks = await page.evaluate(
        () => (window as unknown as { __ztClicks: Click[] }).__ztClicks,
    );
    expect(clicks).toContainEqual(
        expect.objectContaining({
            id: 'probe:backend',
            areaId: 'grip',
            pointerId: expect.any(Number),
        }),
    );
    const presses = await page.evaluate(
        () =>
            (
                window as unknown as {
                    __ztPresses: { down: Press[]; up: Press[] };
                }
            ).__ztPresses,
    );
    expect(presses.down).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: 'probe:backend', areaId: 'grip' })]),
    );
    expect(presses.up).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: 'probe:backend', areaId: 'grip' })]),
    );

    // The grip declares act:'resize', so pressing and dragging it must not
    // drag the node: the press belongs to the area's owner, not core drag.
    await page.mouse.move(probe.grip.x, probe.grip.y);
    await page.mouse.down();
    await page.mouse.move(probe.grip.x + 140, probe.grip.y + 70, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const position = await page.evaluate(() => {
        const renderer = window.__zt.renderer as unknown as ProbeRenderer;
        const node = renderer.getSpaceGraph()?.graph.queryEngine.getNode('probe:backend');
        return node ? { x: node.position.x, y: node.position.y } : undefined;
    });
    expect(position).toBeDefined();
    expect(Math.abs(position!.x - 5200)).toBeLessThan(2);
    expect(Math.abs(position!.y - -5200)).toBeLessThan(2);

    // The tab hangs past the mesh edge: a press there still names the area
    // (content-plane test), for click and both press events.
    await page.mouse.click(probe.tab.x, probe.tab.y);
    await page.waitForFunction(() =>
        (window as unknown as { __ztClicks: Click[] }).__ztClicks.some(
            (click) => click.id === 'probe:backend' && click.areaId === 'tab',
        ),
    );

    // Area affordance: hovering the activate button area outlines the area
    // rect (not the node) and the cursor follows the area (pointer), while
    // the node's own move affordance would give grab + node outline.
    await page.mouse.move(probe.btn.x, probe.btn.y);
    await expect
        .poll(() =>
            page.evaluate(() => {
                const renderer = window.__zt.renderer as unknown as {
                    getSpaceGraph(): { renderer: { renderer: { domElement: HTMLElement } } } | null;
                };
                return renderer.getSpaceGraph()?.renderer.renderer.domElement.style.cursor;
            }),
        )
        .toBe('pointer');
    const btnPixels = await page.evaluate((box) => {
        const canvas = document.querySelector<HTMLCanvasElement>(
            'canvas[data-sg-affordance-overlay]',
        );
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return false;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const x0 = Math.max(0, Math.round((box.tl.x - rect.left) * scaleX) - 6);
        const y0 = Math.max(0, Math.round((box.tl.y - rect.top) * scaleY) - 6);
        const x1 = Math.round((box.br.x - rect.left) * scaleX) + 6;
        const y1 = Math.round((box.br.y - rect.top) * scaleY) + 6;
        const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
        for (let index = 3; index < data.length; index += 4) if (data[index]! > 0) return true;
        return false;
    }, probe.btnBox);
    expect(btnPixels).toBe(true);
});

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

test('dragging a head moves the terminal in world space', async ({ page }) => {
    const before = (await defOf(page, 'build')).offset;
    const head = await framePointOf(page, 'build', 'head');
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
    const before = await defOf(page, 'shell');
    const grip = await framePointOf(page, 'shell', 'grip');
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x + 300, grip.y + 150, { steps: 20 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const after = await defOf(page, 'shell');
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
    await expect
        .poll(async () => (await frameDataOf(page, 'shell'))?.['pip'])
        .toEqual({ tone: 'back', text: `↑${scrolled.offset}` });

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
    await expect
        .poll(async () =>
            (
                (await frameDataOf(page, 'logs'))?.['left'] as
                    { id: string; text: string }[] | undefined
            )?.find((item) => item.id === 'activity'),
        )
        .toMatchObject({ text: '●' });

    const row = await cellCenter(page, 'logs', 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.waitForTimeout(300);
    expect((await statusOf(page, 'logs')).unread).toBe(false);
    // The activity chip is no longer the filled unread dot (it may remain as
    // the hollow busy dot while the log tail keeps printing).
    await expect
        .poll(
            async () =>
                (
                    ((await frameDataOf(page, 'logs'))?.['left'] as
                        { id: string; text: string }[] | undefined | null) ?? []
                ).find((item) => item.id === 'activity')?.text,
        )
        .not.toBe('●');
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

test('broadcast toggles by button and chord, and keys reach every window', async ({ page }) => {
    await page.locator('#broadcast').click();
    await expect(page.locator('#broadcast')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#status')).toContainText('broadcast on');
    await typeIn(page, 'shell', 'echo bcast-probe');
    await page.waitForTimeout(900);
    expect(await textOf(page, 'build')).toContain('bcast-probe');
    await page.keyboard.press('Control+Shift+KeyB');
    await expect(page.locator('#broadcast')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#status')).toContainText('broadcast off');
});

test('a new terminal opens in the focused terminal directory', async ({ page }) => {
    await typeIn(page, 'shell', 'cd /tmp');
    await page.waitForTimeout(700);
    await page.keyboard.press('Control+Shift+KeyT');
    await page.waitForTimeout(1200);
    const key = (await defsOf(page)).at(-1)!.key;
    await expect.poll(() => frameLabelOf(page, key)).toBe('term 5');
    expect(await textOf(page, key)).toContain('/tmp');
    expect(await cwdOf(page, key)).toBe('/tmp');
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

    const before = await page.locator(`[data-node-id="${key}"]`).boundingBox();
    // Grab the title end of the head: at this width the head's exact centre
    // falls on the pin button, which (correctly) refuses to start a drag.
    const headCentre = await framePointOf(page, key, 'head');
    const head = { x: headCentre.x - 60, y: headCentre.y };
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.move(head.x + 120, head.y + 70, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await page.locator(`[data-node-id="${key}"]`).boundingBox();
    expect(after!.x - before!.x).toBeGreaterThan(80);
    const draggedPos = await page.evaluate(
        (k) => window.__zt.renderer.getModel()?.nodes.find((n) => n.id === k)?.position,
        key,
    );

    // Pinning swaps the node for a fixed widget, keeping the text; unpinning
    // brings the node back.
    const pinPoint = await framePointOf(page, key, 'pin');
    await page.mouse.click(pinPoint.x, pinPoint.y);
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

    // Notes persistence is on (TODO7 §1 step 2): text and the dragged
    // position survive a reload.
    await page.reload();
    await readyOf(page);
    await page.waitForTimeout(600);
    expect(await notesOf(page)).toEqual([key]);
    expect(await page.locator(`[data-node-id="${key}"] .node-content`).textContent()).toBe(
        'ship the retry loop',
    );
    const restoredPos = await page.evaluate(
        (k) => window.__zt.renderer.getModel()?.nodes.find((n) => n.id === k)?.position,
        key,
    );
    expect(Math.abs(restoredPos![0] - draggedPos![0])).toBeLessThan(25);
    expect(Math.abs(restoredPos![1] - draggedPos![1])).toBeLessThan(25);
});

test('a note copies its text from the frame head and the pinned widget', async ({ page }) => {
    await allowClipboard(page);
    await page.locator('#add-note').click();
    await page.waitForTimeout(400);
    const [key] = await notesOf(page);
    await page.keyboard.type('ship the retry loop');
    await page.waitForTimeout(400);

    const copyPoint = await framePointOf(page, key, 'copy');
    await page.mouse.click(copyPoint.x, copyPoint.y);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('ship the retry loop');
    expect(await page.locator('#status').textContent()).toContain('copied note');

    const pinPoint = await framePointOf(page, key, 'pin');
    await page.mouse.click(pinPoint.x, pinPoint.y);
    await page.waitForTimeout(400);
    // Scramble the clipboard, then copy again from the pinned widget.
    await page.evaluate(() => navigator.clipboard.writeText('stale'));
    await page.locator(`.zt-sticky[data-zt-note="${key.split(':')[1]}"] [data-act="copy"]`).click();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('ship the retry loop');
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
    expect(await selectionOf(page)).toBeUndefined();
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

    const picked = await selectionOf(page);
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
    expect(await selectionOf(page)).toBeUndefined();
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
    // One native tui-screen node per window: no DOM matrix at all, so no
    // per-row boxes exist to seam (and no :screen DOM element either).
    const screens = await page.evaluate(() =>
        (window.__zt.renderer.getModel()?.nodes ?? [])
            .filter((node) => node.id.endsWith(':screen'))
            .map((node) => ({ id: node.id, kind: node.kind })),
    );
    expect(screens).toHaveLength(4);
    expect(screens.every((node) => node.kind === 'tui-screen')).toBe(true);
    const domMatrix = await page.evaluate(
        () => document.querySelectorAll('.zt-matrix-node, .tg-tui-text, .tg-tui-cells').length,
    );
    expect(domMatrix).toBe(0);

    // The frame plate and the matrix share one rect (the frame centre sits
    // half a head-height above it): no 1px ring, no drift.
    const pairs = await page.evaluate(() =>
        ['build', 'shell', 'logs', 'notes'].map((key) => {
            const nodes = window.__zt.renderer.getModel()?.nodes ?? [];
            const a = nodes.find((n) => n.id === `${key}:screen`)!;
            const b = nodes.find((n) => n.id === `${key}:frame`)!;
            return {
                key,
                dx: Math.abs(a.position[0] - b.position[0]),
                dy: Math.abs(a.position[1] - b.position[1]),
                dw: Math.abs(a.size[0] - b.size[0]),
                dh: Math.abs(a.size[1] - b.size[1]),
            };
        }),
    );
    for (const { key, dx, dy, dw, dh } of pairs) {
        expect(dx, key).toBeLessThan(1.5);
        expect(dw, key).toBeLessThan(1.5);
        expect(dh, key).toBeLessThan(1.5);
        // Centre sits half the 24-unit head strip above the plate centre.
        expect(dy, key).toBeCloseTo(12, 0);
    }
});

test('the matrix fills its node, so the glyphs and cells are not clipped', async ({ page }) => {
    // A redraw streams in over several frames; measure once every window's
    // glyph runs carry text, so a mid-redraw blank screen cannot fake a
    // clipped matrix. The screen box is the model rect projected — the
    // canvas texture fills it by construction (size = the grid's own dims).
    await page.waitForFunction(
        () =>
            (window.__zt.renderer.getModel()?.nodes ?? [])
                .filter((node) => node.id.endsWith(':screen'))
                .every((node) => {
                    const rows = (node.data?.['rows'] as { runs: { text: string }[] }[]) ?? [];
                    return (
                        rows
                            .flatMap((row) => row.runs.map((run) => run.text))
                            .join('')
                            .trim().length > 0
                    );
                }),
        undefined,
        { timeout: 5000 },
    );
    for (const key of ['build', 'shell', 'logs', 'notes']) {
        const matrix = await matrixOf(page, key);
        expect(matrix.box.width, key).toBeGreaterThan(0);
        expect(matrix.box.height, key).toBeGreaterThan(0);
        // Glyphs actually painted across the top rows (not a blank texture).
        await expect
            .poll(
                () =>
                    glyphsPaintedIn(page, {
                        x: matrix.box.x,
                        y: matrix.box.y,
                        width: matrix.box.width,
                        height: matrix.height * 3,
                    }),
                { timeout: 5000 },
            )
            .toBe(true);
    }
});

test('font size and grid size are independent', async ({ page }) => {
    const before = await defOf(page, 'shell');
    const centre = await framePointOf(page, 'shell', 'grip');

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
    const gripCentre = await framePointOf(page, 'shell', 'grip');
    await page.mouse.move(gripCentre.x, gripCentre.y);
    await page.mouse.down();
    await page.mouse.move(gripCentre.x + 120, gripCentre.y + 60, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const resized = await defOf(page, 'shell');
    expect(resized.scale).toBeCloseTo(grown.scale, 2);
    expect(resized.columns).toBeGreaterThan(grown.columns);
});

test('titlebar font steppers resize the font only, readout in sync', async ({ page }) => {
    const before = await defOf(page, 'shell');
    const scaleText = async () =>
        (
            (await frameDataOf(page, 'shell'))?.['left'] as
                { id: string; text: string }[] | undefined
        )?.find((item) => item.id === 'scale')?.text;
    const fontUp = await framePointOf(page, 'shell', 'font-up');
    await page.mouse.click(fontUp.x, fontUp.y);
    await page.waitForTimeout(250);
    const grown = await defOf(page, 'shell');
    expect(grown.scale).toBeCloseTo(before.scale + 0.1, 2);
    expect(grown.columns).toBe(before.columns);
    expect(grown.rows).toBe(before.rows);
    await expect.poll(scaleText).toBe(`${grown.scale.toFixed(2)}×`);

    const fontDown = await framePointOf(page, 'shell', 'font-down');
    await page.mouse.click(fontDown.x, fontDown.y);
    await page.mouse.click(fontDown.x, fontDown.y);
    await page.waitForTimeout(250);
    const shrunk = await defOf(page, 'shell');
    expect(shrunk.scale).toBeCloseTo(before.scale - 0.1, 2);
    await expect.poll(scaleText).toBe(`${shrunk.scale.toFixed(2)}×`);
    // The terminal itself still answers keys after stepping.
    await typeIn(page, 'shell', 'echo STEPPED_FONT');
    await page.waitForTimeout(600);
    expect(await textOf(page, 'shell')).toContain('STEPPED_FONT');
});

test('a slow head drag keeps following the pointer across frames', async ({ page }) => {
    // Regression: stacking used to re-append plates on the next frame after a
    // background window was grabbed (raise-on-focus), dropping pointer
    // capture mid-drag — slow human drags died a frame in while fast
    // synthetic ones completed before the restack landed.
    const before = (await defOf(page, 'build')).offset;
    const head = await framePointOf(page, 'build', 'head');
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.move(head.x + 30, head.y + 15, { steps: 3 });
    await page.waitForTimeout(600);
    // The move area stays attributed to the moving frame mid-drag.
    expect((await page.evaluate(() => window.__zt.frameHover()))?.areaId).toBe('move');
    await page.mouse.move(head.x + 160, head.y + 80, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = (await defOf(page, 'build')).offset;
    expect(after[0] - before[0]).toBeGreaterThan(80);
    expect(before[1] - after[1]).toBeGreaterThan(30);
    expect(await focusedOf(page)).toBe('build');
});

test('a title bar grab focuses that window', async ({ page }) => {
    await setFocused(page, 'build');
    const head = await framePointOf(page, 'shell', 'head');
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
    expect(await (await selectionOf(page))?.text).toBe('alpha_beta-1.md');
    expect(await focusedOf(page)).toBe('shell');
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
    const text = (await textOf(page, 'shell')).split('\n')[line]!;
    const matrix = await matrixOf(page, 'shell');
    const row = await rowBox(page, 'shell', line);
    await page.mouse.click(row.x + 4 * matrix.width, row.y + row.height / 2, { clickCount: 3 });
    await page.waitForTimeout(300);
    expect(await (await selectionOf(page))?.text).toBe(text.trimEnd());
    expect(await focusedOf(page)).toBe('shell');
});

test('Ctrl+Shift+G tiles every window into a grid', async ({ page }) => {
    const before = (await defsOf(page)).map((def) => def.offset);
    await page.keyboard.press('Control+Shift+KeyG');
    await page.waitForTimeout(500);
    const after = (await defsOf(page)).map((def) => def.offset);
    expect(after).not.toEqual(before);
    expect(new Set(after.map(([x, y]) => `${x},${y}`)).size).toBe(after.length);
    expect(await page.locator('#status').textContent()).toContain('tiled 4 terminals');
});

test('simulated fallback keeps the virtual shell working', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    expect(await modeOf(page)).toBe('sim');
    await typeIn(page, 'shell', 'ls');
    await page.waitForTimeout(500);
    expect(await textOf(page, 'shell')).toContain('README.md');
    expect(await textOf(page, 'shell')).toContain('zoom-shell');

    // Paths resolve against the cwd, `..` included; grep scans a file.
    await typeIn(page, 'shell', 'cd src');
    await page.waitForTimeout(400);
    await typeIn(page, 'shell', 'cat ../README.md');
    await page.waitForTimeout(400);
    expect(await textOf(page, 'shell')).toContain('Every shell is a window');
    await typeIn(page, 'shell', 'grep window ../README.md');
    await page.waitForTimeout(400);
    expect(await textOf(page, 'shell')).toContain('Every shell is a window');
    await typeIn(page, 'shell', 'cd ..');
    await page.waitForTimeout(400);
    await typeIn(page, 'shell', 'pwd');
    await page.waitForTimeout(400);
    expect(await textOf(page, 'shell')).toContain('/home/dev');

    // The fallback keeps scrollback too, so the wheel behaves the same there.
    await typeIn(page, 'shell', 'seq 1 60');
    await page.waitForTimeout(600);
    const row = await cellCenter(page, 'shell', 0, 4);
    await page.mouse.move(row.x, row.y);
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(400);
    expect((await statusOf(page, 'shell')).scroll!.offset).toBeGreaterThan(0);
});

test('the control satellite is a graph node with font and grid steppers', async ({ page }) => {
    expect(await modelNodeOf(page, 'build:panel')).toBeUndefined();
    expect(await panelOpenOf(page, 'build')).toBe(false);

    await togglePanel(page, 'build');
    await page.waitForTimeout(400);
    await page.waitForFunction(
        (id) => window.__zt.renderer.getModel()?.nodes.some((n) => n.id === id),
        'build:panel',
    );
    expect(await panelsOf(page)).toEqual(['build']);
    const model = await page.evaluate(() => window.__zt.renderer.getModel());
    expect(model?.nodes.map((node) => node.id)).toContain('build:panel');
    // The satellite attends its terminal; it never rivals it for space.
    const termSize = model!.nodes.find((node) => node.id === 'build:screen')!.size;
    const panelSize = model!.nodes.find((node) => node.id === 'build:panel')!.size;
    expect(panelSize[0]).toBeLessThan(termSize[0] * 0.6);
    expect(panelSize[1]).toBeLessThan(termSize[1] * 0.75);
    // The plate is a native node, not a DOM card.
    await expect(page.locator('[data-node-id="build:panel"]')).toHaveCount(0);

    const before = await defOf(page, 'build');
    await clickDock(page, 'build:panel', 'font-up');
    await page.waitForTimeout(300);
    const grown = await defOf(page, 'build');
    expect(grown.scale).toBeCloseTo(before.scale + 0.1, 2);
    expect(grown.columns).toBe(before.columns);
    expect(grown.rows).toBe(before.rows);

    await clickDock(page, 'build:panel', 'cols-up');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'build')).columns).toBe(before.columns + 4);

    // The shell is untouched: steppers act on their own terminal only.
    expect((await defOf(page, 'shell')).scale).toBeCloseTo(1, 2);

    await clickDock(page, 'build:panel', 'hide');
    await page.waitForTimeout(300);
    await expect.poll(() => modelNodeOf(page, 'build:panel')).toBeUndefined();
    expect(await panelsOf(page)).toEqual([]);

    // Diving on the title bar frames and focuses only — the satellite
    // opens from its own ⚙ button, never as a side effect of zooming.
    const buildHead = await framePointOf(page, 'build', 'head');
    await page.mouse.dblclick(buildHead.x, buildHead.y);
    await page.waitForTimeout(500);
    expect(await focusedOf(page)).toBe('build');
    expect(await panelOpenOf(page, 'build')).toBe(false);
    await expect.poll(() => modelNodeOf(page, 'build:panel')).toBeUndefined();
});

test('the control satellite copies the terminal working directory', async ({ page }) => {
    await allowClipboard(page);
    await togglePanel(page, 'shell');
    await page.waitForTimeout(400);
    const cwd = await cwdOf(page, 'shell');
    expect(cwd).toBeTruthy();
    // The panel-open camera fit is still tweening on a cold PTY boot, so one
    // click at a computed point can land stale: re-click at the live point
    // until the copy lands rather than trusting a single shot.
    await expect
        .poll(
            async () => {
                await clickDock(page, 'shell:panel', 'cwd');
                return page.evaluate(() => navigator.clipboard.readText());
            },
            { timeout: 8000 },
        )
        .toBe(cwd);
    expect(await page.locator('#status').textContent()).toContain('copied cwd');
});

test('the on-screen keyboard types with sticky modifiers and survives reload', async ({ page }) => {
    // The notes terminal docks its keyboard below every seeded window, so
    // no neighbour frame plate can cover the keys at any viewport.
    await setFocused(page, 'notes');
    await page.keyboard.press('Control+Shift+KeyK');
    await page.waitForTimeout(500);
    await page.waitForFunction(
        (id) => window.__zt.renderer.getModel()?.nodes.some((n) => n.id === id),
        'notes:keyboard',
    );
    expect(await keyboardsOf(page)).toEqual(['notes']);
    await fitPanel(page, 'notes');
    await page.waitForTimeout(800);
    // The keyboard attends its terminal; it never rivals it for space.
    const model = await page.evaluate(() => window.__zt.renderer.getModel());
    const termSize = model!.nodes.find((node) => node.id === 'notes:screen')!.size;
    const kbSize = model!.nodes.find((node) => node.id === 'notes:keyboard')!.size;
    expect(kbSize[0]).toBeLessThan(termSize[0] * 0.75);
    expect(kbSize[1]).toBeLessThan(termSize[1] * 0.6);
    // The keyboard is a native plate, not a DOM card.
    await expect(page.locator('[data-node-id="notes:keyboard"]')).toHaveCount(0);

    // Shift is sticky for one keypress: ⇧ then q types a capital Q. The
    // pressed state rides the a11y mirror item (on/off), as aria-pressed did.
    await clickDock(page, 'notes:keyboard', 'shift');
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('toggle');
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('on');
    await clickDock(page, 'notes:keyboard', 'q');
    await clickDock(page, 'notes:keyboard', 'z');
    await clickDock(page, 'notes:keyboard', 'z');
    await clickDock(page, 'notes:keyboard', 'Enter');
    await page.waitForTimeout(600);
    expect(await textOf(page, 'notes')).toContain('Qzz');
    // The modifier consumed itself.
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('off');

    // Mirror activation sends once, like a press: ⇧ in the list, then q on
    // the plate types a capital Q on the new line.
    await page.evaluate(() => {
        [...document.querySelectorAll<HTMLLIElement>('[data-sg-a11y-mirror] li')]
            .find((li) => li.textContent === '⇧ — toggle — off')
            ?.click();
    });
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('on');
    await clickDock(page, 'notes:keyboard', 'q');
    // The capital landed at the prompt (fish may autosuggest after it, so
    // no word boundary follows the Q); submitting it errors as a command.
    await expect.poll(async () => await textOf(page, 'notes'), { timeout: 5000 }).toMatch(/❯ Q/);
    await clickDock(page, 'notes:keyboard', 'Enter');
    await expect
        .poll(async () => await textOf(page, 'notes'), { timeout: 5000 })
        .toContain('Unknown command: Q');

    // Open state persists with the layout.
    await page.reload();
    await readyOf(page);
    await page.waitForTimeout(600);
    await page.waitForFunction(
        (id) => window.__zt.renderer.getModel()?.nodes.some((n) => n.id === id),
        'notes:keyboard',
    );
    expect(await keyboardOpenOf(page, 'notes')).toBe(true);

    // The head carries no title label — the × button alone hides it.
    await clickDock(page, 'notes:keyboard', 'close');
    await page.waitForTimeout(400);
    await expect.poll(() => modelNodeOf(page, 'notes:keyboard')).toBeUndefined();

    await setFocused(page, 'notes');
    await page.keyboard.press('Control+Shift+KeyK');
    await page.waitForTimeout(400);
    await page.waitForFunction(
        (id) => window.__zt.renderer.getModel()?.nodes.some((n) => n.id === id),
        'notes:keyboard',
    );
    await page.keyboard.press('Control+Shift+KeyK');
    await page.waitForTimeout(400);
    await expect.poll(() => modelNodeOf(page, 'notes:keyboard')).toBeUndefined();
    expect(await keyboardsOf(page)).toEqual([]);
});

test('the on-screen keyboard navigates the line and repeats held keys', async ({ page }) => {
    await setFocused(page, 'notes');
    await page.keyboard.press('Control+Shift+KeyK');
    await page.waitForTimeout(500);
    await page.waitForFunction(
        (id) => window.__zt.renderer.getModel()?.nodes.some((n) => n.id === id),
        'notes:keyboard',
    );
    await fitPanel(page, 'notes');
    await page.waitForTimeout(800);

    // Home returns to the start of the draft: the z lands before 'echo hi'.
    await page.keyboard.type('echo hi');
    await page.waitForTimeout(300);
    await clickDock(page, 'notes:keyboard', 'Home');
    await page.keyboard.type('z');
    await page.waitForTimeout(200);
    await clickDock(page, 'notes:keyboard', 'Enter');
    await page.waitForTimeout(600);
    expect(await textOf(page, 'notes')).toContain('zecho hi');

    // Holding a key repeats it after the initial press.
    const aBox = await dockAreaOf(page, 'notes:keyboard', 'a');
    await page.mouse.move(aBox.x + aBox.width / 2, aBox.y + aBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(950);
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await textOf(page, 'notes')).toMatch(/a{4,}/);
});

test('an unread window shows a pip at rest; clicking it focuses', async ({ page }) => {
    await typeIn(page, 'logs', 'sleep 1; echo pip-hello');
    await setFocused(page, 'build');
    await page.waitForFunction(() => window.__zt.status('logs').unread === true, undefined, {
        timeout: 8000,
    });
    await page.mouse.move(1, 1);
    await page.waitForTimeout(250);
    await expect
        .poll(async () => (await frameDataOf(page, 'logs'))?.['pip'])
        .toEqual({ tone: 'unread' });
    // At rest with no hover, the head is not drawn (hover state drives it).
    expect(await page.evaluate(() => window.__zt.frameHover())).toBeUndefined();

    const pip = await framePointOf(page, 'logs', 'pip');
    await page.mouse.click(pip.x, pip.y);
    await page.waitForTimeout(300);
    expect(await focusedOf(page)).toBe('logs');
    expect((await statusOf(page, 'logs')).unread).toBe(false);
});

test('ctrl+shift+= and ctrl+shift+- size the focused terminal font', async ({ page }) => {
    await setFocused(page, 'shell');
    const before = (await defOf(page, 'shell')).scale;
    await page.keyboard.press('Control+Shift+Equal');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'shell')).scale).toBeCloseTo(before + 0.1, 2);
    await page.keyboard.press('Control+Shift+Minus');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'shell')).scale).toBeCloseTo(before, 2);
});

test('ctrl+shift+z relaunches the last closed sim terminal with its scrollback', async ({
    page,
}) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    await typeIn(page, 'shell', 'echo ZT_REOPEN_ME');
    await page.waitForTimeout(600);
    expect(await textOf(page, 'shell')).toContain('ZT_REOPEN_ME');

    await setFocused(page, 'shell');
    await page.keyboard.press('Control+Shift+KeyW');
    await page.waitForTimeout(400);
    expect((await defsOf(page)).map((def) => def.key)).not.toContain('shell');
    expect(await closedCountOf(page)).toBe(1);

    await page.keyboard.press('Control+Shift+KeyZ');
    await page.waitForTimeout(600);
    expect((await defsOf(page)).map((def) => def.key)).toContain('shell');
    // Sim scrollback restore is on (TODO7 §1 step 3): the echoed line is back.
    const text = await textOf(page, 'shell');
    expect(text).toContain('zoom-shell — main shell');
    expect(text).toContain('ZT_REOPEN_ME');
    expect(await focusedOf(page)).toBe('shell');
});

test('find highlights matches in the focused terminal and steps through them', async ({ page }) => {
    await typeIn(page, 'shell', 'clear; seq 1 12');
    await page.waitForTimeout(900);
    await setFocused(page, 'shell');
    await page.keyboard.press('Control+Shift+KeyF');
    await page.waitForTimeout(200);
    await expect(page.locator('#findbar')).toBeVisible();
    await page.keyboard.type('7');
    await page.waitForTimeout(300);
    expect(await page.locator('#find-count').textContent()).toBe('1/1');
    // The current-match highlight paints on the overlay canvas over the
    // matched cell (the lone `7` line's first cell), inside the matrix.
    expect(await page.locator('.zt-find-current').count()).toBe(0);
    const line = await page.evaluate(() =>
        window.__zt
            .text('shell')
            .split('\n')
            .findIndex((text) => text.trim() === '7'),
    );
    expect(line).toBeGreaterThanOrEqual(0);
    const row = await rowBox(page, 'shell', line);
    const columns = (await defOf(page, 'shell')).columns;
    const cell = { ...row, width: row.width / columns };
    await expect.poll(() => overlayPaintedIn(page, cell)).toBe(true);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    expect(await page.locator('#find-count').textContent()).toBe('1/1');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect(page.locator('#findbar')).toBeHidden();
});

test('find can match case-insensitively from the find bar', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    await typeIn(page, 'shell', 'seq 1 12');
    await page.waitForTimeout(600);
    await setFocused(page, 'shell');
    await page.keyboard.press('Control+Shift+KeyF');
    await page.waitForTimeout(200);
    await page.keyboard.type('SEQ');
    await page.waitForTimeout(300);
    expect(await page.locator('#find-count').textContent()).toBe('0/0');
    await page.locator('#find-case').click();
    await page.waitForTimeout(300);
    await expect(page.locator('#find-case')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('#find-count').textContent()).toBe('1/1');
    expect(await page.locator('.zt-find-current').count()).toBe(0);
    const line = await page.evaluate(() =>
        window.__zt
            .text('shell')
            .split('\n')
            .findIndex((text) => text.includes('seq 1 12')),
    );
    expect(line).toBeGreaterThanOrEqual(0);
    const row = await rowBox(page, 'shell', line);
    await expect.poll(() => overlayPaintedIn(page, row)).toBe(true);
    await page.locator('#find-case').click();
    await page.waitForTimeout(300);
    expect(await page.locator('#find-count').textContent()).toBe('0/0');
});

test('terminal glyphs render in a monospace font', async ({ page }) => {
    // The screen node's declared font is the monospace stack its cell math
    // measures in (the canvas texture paints with exactly it).
    const family = await page.evaluate(() => {
        const node = window.__zt.renderer
            .getModel()
            ?.nodes.find((candidate) => candidate.id === 'shell:screen');
        return (node?.data?.['fontFamily'] as string | undefined) ?? '';
    });
    expect(family).toMatch(/mono/i);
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

test('a failed PTY spawn closes only its window', async ({ page }) => {
    await page.goto('/?mode=pty&program=/definitely/not/a/program');
    await readyOf(page);
    // The host answers the failed spawn instead of crashing the socket: the
    // bad window reports and closes, and its neighbours keep running.
    await expect
        .poll(async () => (await defsOf(page)).some((def) => def.key === 'build'), {
            timeout: 8000,
        })
        .toBe(false);
    expect((await defsOf(page)).map((def) => def.key)).toEqual(['shell', 'logs', 'notes']);
});

test('a severed PTY transport closes the window as disconnected, reopenable', async ({ page }) => {
    await severPty(page, 'shell');
    await page.waitForTimeout(900);
    expect((await defsOf(page)).map((def) => def.key)).not.toContain('shell');
    await expect(page.locator('#status')).toContainText('disconnected');
    // Captured, not dropped: the program did not exit on its own.
    expect(await closedCountOf(page)).toBe(1);
    await page.keyboard.press('Control+Shift+KeyZ');
    await page.waitForTimeout(1200);
    expect((await defsOf(page)).map((def) => def.key)).toContain('shell');
    expect(await focusedOf(page)).toBe('shell');
});

test('boot survives a legacy pre-v2 layout value in localStorage', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem(
            'zoom-terminal:layout-v2',
            JSON.stringify([
                {
                    key: 'old',
                    title: 'old',
                    columns: 60,
                    rows: 15,
                    scale: 1,
                    offset: [100, 200],
                    center: [100, 200],
                    width: 480,
                    deadField: true,
                },
                { key: 'broken', title: 'broken' },
            ]),
        );
    });
    await page.goto('/?mode=sim');
    await readyOf(page);
    const defs = await defsOf(page);
    // Layout restore is on: the one valid legacy entry boots, the broken
    // one is dropped, dead fields stripped.
    expect(defs.map((def) => def.key)).toEqual(['old']);
    expect(defs[0]).toMatchObject({ title: 'old', columns: 60, rows: 15, scale: 1 });
    expect(defs.every((def) => def.columns >= 12 && def.rows >= 4 && def.scale > 0)).toBe(true);
    expect(
        defs.every((def) => Number.isFinite(def.offset[0]) && Number.isFinite(def.offset[1])),
    ).toBe(true);
});

test('layout persists across reload: added window, rename and grid come back', async ({ page }) => {
    await addTerminal(page, { columns: 72, rows: 21 });
    await page.waitForTimeout(400);
    const added = (await defsOf(page)).find((def) => def.key.startsWith('term-'));
    expect(added).toBeTruthy();
    await page.evaluate((key) => window.__zt.rename(key, 'persisted'), added!.key);
    await page.waitForTimeout(300);

    await page.reload();
    await readyOf(page);
    await page.waitForTimeout(600);
    const restored = (await defsOf(page)).find((def) => def.key === added!.key);
    expect(restored).toMatchObject({ title: 'persisted', columns: 72, rows: 21, scale: 1 });
});

test('sim scrollback survives reload with the layout', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    await typeIn(page, 'shell', 'echo ZT_SCROLLBACK_MARKER');
    await page.waitForTimeout(600);
    // Any layout mutation snapshots the sim scrollback into localStorage.
    await addTerminal(page);
    await page.waitForTimeout(300);

    await page.reload();
    await readyOf(page);
    await page.waitForTimeout(600);
    const text = await textOf(page, 'shell');
    expect(text).toContain('zoom-shell — main shell');
    expect(text).toContain('ZT_SCROLLBACK_MARKER');
    // The seeded log worker restarts from the saved layout, not just its text.
    expect((await statusOf(page, 'logs')).busy).toBe(true);
});

test('the simulated shell guards its filesystem and clears the view', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    await typeIn(page, 'shell', 'mkdir drafts');
    await typeIn(page, 'shell', 'mkdir drafts');
    await typeIn(page, 'shell', 'touch missing/file');
    await typeIn(page, 'shell', 'cat src');
    await typeIn(page, 'shell', 'echo ZT_CLEAR_ME');
    await expect
        .poll(async () => await textOf(page, 'shell'), { timeout: 5000 })
        .toContain('ZT_CLEAR_ME');
    const text = await textOf(page, 'shell');
    expect(text).toContain('mkdir: drafts: already exists');
    expect(text).toContain('touch: no such directory: missing/file');
    expect(text).toContain('cat: src: is a directory');
    expect(text).toContain('ZT_CLEAR_ME');
    await typeIn(page, 'shell', 'clear');
    await expect
        .poll(async () => await textOf(page, 'shell'), { timeout: 5000 })
        .not.toContain('ZT_CLEAR_ME');
});

test('a program-set window title names the window head', async ({ page }) => {
    const code =
        "import sys,time;sys.stdout.write(chr(27)+']2;ZT_TITLE'+chr(7));sys.stdout.flush();time.sleep(30)";
    await page.goto(
        `/?mode=pty&program=/usr/bin/python3&args=${encodeURIComponent(JSON.stringify(['-c', code]))}`,
    );
    await readyOf(page);
    await page.waitForTimeout(1500);
    expect((await defsOf(page)).find((def) => def.key === 'build')?.title).toBe('ZT_TITLE');
});

test('a custom program survives duplicate and reload', async ({ page }) => {
    await page.goto(
        `/?mode=pty&program=/usr/bin/python3&args=${encodeURIComponent(JSON.stringify(['-u']))}`,
    );
    await readyOf(page);
    await page.waitForTimeout(1000);
    expect(await textOf(page, 'build')).toContain('>>>');

    await duplicateTerminal(page, 'build');
    await page.waitForTimeout(1000);
    const copy = (await defsOf(page)).find((def) => def.title === 'build copy');
    expect(copy).toBeTruthy();
    expect(await textOf(page, copy!.key)).toContain('>>>');

    await page.reload();
    await readyOf(page);
    await page.waitForTimeout(1200);
    const restored = (await defsOf(page)).find((def) => def.key === copy!.key);
    expect(restored?.title).toBe('build copy');
    // The copy still runs python3 after reload: its command persisted.
    expect(await textOf(page, copy!.key)).toContain('>>>');
});

test('duplicate clones the focused terminal and focuses the copy', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    const source = await defOf(page, 'shell');
    await setFocused(page, 'shell');
    await page.keyboard.press('Control+Shift+KeyD');
    await page.waitForTimeout(600);
    const defs = await defsOf(page);
    expect(defs).toHaveLength(5);
    const copy = defs.at(-1)!;
    expect(copy.title).toBe('shell copy');
    expect(copy.columns).toBe(source.columns);
    expect(copy.rows).toBe(source.rows);
    expect(copy.scale).toBeCloseTo(source.scale, 2);
    expect(copy.offset).not.toEqual(source.offset);
    expect(await panelOpenOf(page, copy.key)).toBe(false);
    expect(await focusedOf(page)).toBe(copy.key);
    await typeIn(page, copy.key, 'echo ZT_DUP_OK');
    await page.waitForTimeout(600);
    expect(await textOf(page, copy.key)).toContain('ZT_DUP_OK');
    expect(await textOf(page, 'shell')).not.toContain('ZT_DUP_OK');

    // The satellite carries the same act.
    await togglePanel(page, 'shell');
    await page.waitForTimeout(500);
    await clickDock(page, 'shell:panel', 'duplicate');
    await page.waitForTimeout(600);
    expect(await defsOf(page)).toHaveLength(6);
});

test('rename updates the def, the pane head, and the satellite header', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    await setFocused(page, 'shell');
    await page.keyboard.press('Control+Shift+KeyR');
    await page.waitForTimeout(300);
    await expect(page.locator('#renamebar')).toBeVisible();
    await page.keyboard.type('workbench');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await expect(page.locator('#renamebar')).toBeHidden();
    expect((await defOf(page, 'shell')).title).toBe('workbench');
    await expect.poll(() => frameLabelOf(page, 'shell')).toBe('workbench');

    await togglePanel(page, 'shell');
    await page.waitForTimeout(500);
    await expect
        .poll(async () => (await modelNodeOf(page, 'shell:panel'))?.label, { timeout: 5000 })
        .toBe('workbench controls');

    // Esc cancels a later rename instead of committing it.
    await setFocused(page, 'shell');
    await page.keyboard.press('Control+Shift+KeyR');
    await page.waitForTimeout(300);
    await page.keyboard.type('nope');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'shell')).title).toBe('workbench');
});

test('echoed URLs render as links with untouched metrics', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    await typeIn(page, 'shell', 'echo go https://example.com/path?q=1 end');
    await page.waitForTimeout(700);
    // The glyph runs carry the URL as link segments at exact cell offsets —
    // the command echo and its output both linkify; nothing else does.
    const links = await page.evaluate(() => {
        const node = window.__zt.renderer
            .getModel()
            ?.nodes.find((candidate) => candidate.id === 'shell:screen');
        const rows =
            (node?.data?.['rows'] as
                | { y: number; runs: { start: number; end: number; link?: string }[] }[]
                | undefined) ?? [];
        return rows.flatMap((row) =>
            row.runs
                .filter((run) => run.link !== undefined)
                .map((run) => ({ y: row.y, start: run.start, end: run.end, url: run.link! })),
        );
    });
    expect(links.length).toBeGreaterThanOrEqual(1);
    expect(links.every((link) => link.url === 'https://example.com/path?q=1')).toBe(true);
    // Clicking a painted URL cell opens it in a new tab (host-resolved; the
    // canvas glyphs carry no anchors).
    const target = links[links.length - 1]!;
    const point = await cellCenter(page, 'shell', target.start + 2, target.y);
    const popupPromise = page.waitForEvent('popup', { timeout: 5000 });
    await page.mouse.click(point.x, point.y);
    const popup = await popupPromise;
    expect(popup.url()).toBe('https://example.com/path?q=1');
    await popup.close();
});

test('find steps to a match older than the viewport and scrolls to it', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    await typeIn(page, 'shell', 'echo ZT_OLD_TOKEN');
    await page.waitForTimeout(400);
    await typeIn(page, 'shell', 'seq 1 60');
    await page.waitForTimeout(700);
    await setFocused(page, 'shell');
    await page.keyboard.press('Control+Shift+KeyF');
    await page.waitForTimeout(200);
    await page.keyboard.type('ZT_OLD_TOKEN');
    await page.waitForTimeout(900);
    expect(await page.locator('#find-count').textContent()).toBe('1/2');
    expect(await page.locator('.zt-find-current').count()).toBe(0);
    const matrix = await matrixOf(page, 'shell');
    await expect
        .poll(() =>
            overlayPaintedIn(page, {
                x: matrix.box.x,
                y: matrix.box.y,
                width: matrix.box.width,
                height: matrix.box.height,
            }),
        )
        .toBe(true);
    const history = await historyOf(page, 'shell');
    expect(history?.offset ?? 0).toBeGreaterThan(0);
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

test('focusing an overlapped window raises it above its neighbour', async ({ page }) => {
    const orderOf = () =>
        page.evaluate(() =>
            (window.__zt.renderer.getModel()?.nodes ?? [])
                .map((node) => node.id)
                .filter((id) => id.endsWith(':screen')),
        );
    const shellHead = await framePointOf(page, 'shell', 'head');
    const buildHead = await framePointOf(page, 'build', 'head');
    await page.mouse.move(shellHead.x, shellHead.y);
    await page.mouse.down();
    await page.mouse.move(buildHead.x, buildHead.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    expect((await orderOf()).indexOf('build:screen')).toBeLessThan(
        (await orderOf()).indexOf('shell:screen'),
    );

    await setFocused(page, 'build');
    await page.waitForTimeout(400);
    const order = await orderOf();
    expect(order.indexOf('build:screen')).toBeGreaterThan(order.indexOf('shell:screen'));

    const buildBox = (await matrixOf(page, 'build')).box;
    const buildCentre = { x: buildBox.x + buildBox.width / 2, y: buildBox.y + buildBox.height / 2 };
    await page.mouse.click(buildCentre.x, buildCentre.y);
    await page.waitForTimeout(300);
    expect(await focusedOf(page)).toBe('build');
});

test('a satellite parks where dragged, follows its terminal, side-toggle unparks', async ({
    page,
}) => {
    const panelPos = () =>
        page.evaluate(
            () =>
                window.__zt.renderer.getModel()?.nodes.find((node) => node.id === 'shell:panel')
                    ?.position,
        );
    await togglePanel(page, 'shell');
    await page.waitForTimeout(900);
    const before = await panelPos();
    if (!before) throw new Error('no shell panel node');
    const head = await dockPointOf(page, 'shell:panel', 'head');
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.move(head.x + 70, head.y + 50, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const parked = await panelPos();
    if (!parked) throw new Error('no shell panel node after park');
    expect(Math.hypot(parked[0] - before[0], parked[1] - before[1])).toBeGreaterThan(10);

    const termBefore = (await defOf(page, 'shell')).offset;
    const termHead = await framePointOf(page, 'shell', 'head');
    await page.mouse.move(termHead.x, termHead.y);
    await page.mouse.down();
    await page.mouse.move(termHead.x + 120, termHead.y + 60, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const termAfter = (await defOf(page, 'shell')).offset;
    const moved = await panelPos();
    if (!moved) throw new Error('no shell panel node after move');
    const panelDelta = [moved[0] - parked[0], moved[1] - parked[1]];
    const termDelta = [termAfter[0] - termBefore[0], termAfter[1] - termBefore[1]];
    expect(Math.abs(panelDelta[0] - termDelta[0])).toBeLessThan(Math.abs(termDelta[0]) * 0.4 + 20);
    expect(Math.abs(panelDelta[1] - termDelta[1])).toBeLessThan(Math.abs(termDelta[1]) * 0.4 + 20);

    await clickDock(page, 'shell:panel', 'side');
    await page.waitForTimeout(500);
    const unparked = await panelPos();
    if (!unparked) throw new Error('no shell panel node after side toggle');
    // Side-toggle clears the parked offset and flips sides (shell seeds
    // left, so it now parks right): centre = terminal right edge + gap +
    // half the panel, recomputed from the model nodes themselves.
    const model = await page.evaluate(() => window.__zt.renderer.getModel());
    const screen = model?.nodes.find((node) => node.id === 'shell:screen');
    const panel = model?.nodes.find((node) => node.id === 'shell:panel');
    if (!screen || !panel) throw new Error('missing model nodes');
    const termRight = screen.position[0] + screen.size[0] / 2;
    const expectedCentre = termRight + 12 + panel.size[0] / 2;
    expect(Math.abs(unparked[0] - expectedCentre)).toBeLessThan(40);
});

test('a satellite parked over its terminal still answers its steppers', async ({ page }) => {
    await togglePanel(page, 'shell');
    await page.waitForTimeout(900);
    // Park the panel over the shell matrix itself: presses resolve to the
    // plate areas host-side (the frame grip seam), never to the matrix.
    const head = await dockPointOf(page, 'shell:panel', 'head');
    const shellBox = (await matrixOf(page, 'shell')).box;
    const centre = { x: shellBox.x + shellBox.width / 2, y: shellBox.y + shellBox.height / 2 };
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.move(centre.x, centre.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(600);
    await setFocused(page, 'build');

    const before = await defOf(page, 'shell');
    await clickDock(page, 'shell:panel', 'font-up');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'shell')).scale).toBeCloseTo(before.scale + 0.1, 2);
    // The press belonged to the plate, not the matrix under it.
    expect(await focusedOf(page)).toBe('build');
});

test('a note dragged over a window head owns the overlap cleanly', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    await addNote(page);
    await page.waitForTimeout(700);
    const [noteKey] = await notesOf(page);
    await setFocused(page, 'logs');
    await page.waitForTimeout(400);

    // Drag the note so its card covers the logs head (the 09-note shape).
    const noteHead = await framePointOf(page, noteKey, 'head');
    const logsHead = await framePointOf(page, 'logs', 'head');
    await page.mouse.move(noteHead.x, noteHead.y);
    await page.mouse.down();
    await page.mouse.move(logsHead.x, logsHead.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(700);

    // Inside the note∩logs overlap the note must be on top: no terminal
    // chrome slicing across the card, and the press must not land on logs.
    const probe = await page.evaluate((key) => {
        const note = document.querySelector(`[data-node-id="${key}"]`)?.getBoundingClientRect();
        const logs = window.__zt.screenBox('logs');
        if (!note || !logs) return null;
        const x = Math.max(note.left, logs.x) + 10;
        const y = Math.max(note.top, logs.y) + 10;
        return x < Math.min(note.right, logs.x + logs.width) &&
            y < Math.min(note.bottom, logs.y + logs.height)
            ? { x, y }
            : null;
    }, noteKey);
    if (!probe) throw new Error('note does not overlap logs after drag');
    const top = await page.evaluate((pt: { x: number; y: number }) => {
        const el = document.elementFromPoint(pt.x, pt.y);
        return (
            el?.closest?.('[data-node-id]')?.getAttribute('data-node-id') ??
            el?.closest?.('[data-zt-key]')?.getAttribute('data-zt-key') ??
            el?.tagName ??
            'none'
        );
    }, probe);
    expect(top).not.toBe('logs');
    expect(top).toContain(noteKey);

    await setFocused(page, 'logs');
    await page.waitForTimeout(500);
    await page.mouse.click(probe.x, probe.y);
    await page.waitForTimeout(300);
    expect(await focusedOf(page)).not.toBe('logs');
});

test('reduced motion frames the terminal in one jump', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await readyOf(page);
    const viewportOf = () => page.evaluate(() => window.__zt.renderer.getViewport());
    await fitAll(page);
    await page.waitForTimeout(50);
    const home = await viewportOf();
    await fitTerminal(page, 'build');
    await page.waitForTimeout(50);
    const first = await viewportOf();
    await page.waitForTimeout(500);
    const settled = await viewportOf();
    expect(first.zoom).toBe(settled.zoom);
    expect(first.zoom).toBeGreaterThan(home.zoom);
});
