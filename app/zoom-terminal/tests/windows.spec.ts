import {
    bootAt,
    clickDock,
    cursorOf,
    defOf,
    drag,
    expect,
    frameDataOf,
    frameLabelOf,
    framePointOf,
    menuClick,
    modelNodeOf,
    test,
    typeIn,
    zt,
} from './support';
import { cellCenter, matrixOf } from '../scripts/harness';

test('the zoom-to head button frames without opening the control panel', async ({ page }) => {
    expect(await zt(page, 'panelOpen', 'build')).toBe(false);
    const head = await framePointOf(page, 'build', 'head');
    await page.mouse.move(head.x, head.y);
    await page.waitForTimeout(400);
    const zoomTo = await framePointOf(page, 'build', 'focus');
    await page.mouse.click(zoomTo.x, zoomTo.y);
    await page.waitForTimeout(700);
    expect(await zt(page, 'focused')).toBe('build');
    expect(await zt(page, 'panelOpen', 'build')).toBe(false);
    await expect(page.locator('[data-node-id="build:panel"]')).toHaveCount(0);
});

test('a drag snaps its edge to a neighbour and undoes', async ({ page }) => {
    await zt(page, 'fitAll');
    await page.waitForTimeout(600);
    const [buildBox, shellBox] = [
        await page.evaluate(() => window.__zt.screenBox('build')),
        await page.evaluate(() => window.__zt.screenBox('shell')),
    ];
    expect(buildBox && shellBox).toBeTruthy();
    const before = (await defOf(page, 'build')).offset;
    const head = await framePointOf(page, 'build', 'head');
    // Land build's left edge 4 screen pixels from shell's: the snap pulls it
    // flush, and the live guide names shell's world edge.
    const dx = shellBox!.x + 4 - buildBox!.x;
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.move(head.x + dx, head.y, { steps: 8 });
    await page.waitForTimeout(300);
    const shellX = (await defOf(page, 'shell')).offset[0];
    expect(await page.evaluate(() => window.__zt.guides())).toContainEqual(
        expect.objectContaining({ axis: 'x', at: shellX }),
    );
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect((await defOf(page, 'build')).offset[0]).toBeCloseTo(shellX, 5);
    await zt(page, 'undo');
    await page.waitForTimeout(400);
    expect((await defOf(page, 'build')).offset).toEqual(before);
    await zt(page, 'redo');
    await page.waitForTimeout(400);
    expect((await defOf(page, 'build')).offset[0]).toBeCloseTo(shellX, 5);
});

test('undo covers a note as well as a window', async ({ page }) => {
    expect(await zt(page, 'notes')).toEqual([]);
    await zt(page, 'addNote');
    await page.waitForTimeout(400);
    expect(await zt(page, 'notes')).toHaveLength(1);
    await zt(page, 'undo');
    await page.waitForTimeout(400);
    expect(await zt(page, 'notes')).toEqual([]);
    await zt(page, 'redo');
    await page.waitForTimeout(400);
    expect(await zt(page, 'notes')).toHaveLength(1);
});

test('a dive remembers the camera and back returns to it', async ({ page }) => {
    const viewport = () =>
        page.evaluate(() => {
            const vp = window.__zt.renderer.getViewport();
            return vp ? { zoom: vp.zoom, center: vp.center } : undefined;
        });
    const pre = await viewport();
    const head = await framePointOf(page, 'build', 'head');
    await page.mouse.dblclick(head.x, head.y);
    await expect
        .poll(async () => (await viewport())?.center[0], { timeout: 5000 })
        .not.toBe(pre!.center[0]);
    expect(await zt(page, 'back')).toBeUndefined();
    await expect
        .poll(async () => (await viewport())?.center[0], { timeout: 5000 })
        .toBeCloseTo(pre!.center[0], 5);
});

test('a zoomed-out window keeps its head reachable', async ({ page }) => {
    // Below the glyph band the head hides, but the frame (and its areas)
    // must stay live: hover reveals the buttons, and close still works.
    await page.evaluate(() => {
        const vp = window.__zt.renderer.getViewport();
        if (vp) window.__zt.renderer.setViewport({ zoom: 0.2, center: vp.center });
    });
    await page.waitForTimeout(400);
    const close = await framePointOf(page, 'build', 'close');
    await page.mouse.move(close.x, close.y);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__zt.frameHover())).toMatchObject({ key: 'build' });
    await page.mouse.click(close.x, close.y);
    await page.waitForTimeout(400);
    expect((await zt(page, 'defs')).map((def) => def.key)).not.toContain('build');
});

test('clicking an overlapped terminal raises its whole window band', async ({ page }) => {
    const buildBox = await page.evaluate(() => window.__zt.screenBox('build'));
    const shellHead = await framePointOf(page, 'shell', 'head');
    // Park shell over build's screen (shell grabs focus on the way).
    await drag(
        page,
        shellHead,
        { x: buildBox!.x + buildBox!.width * 0.35, y: buildBox!.y + 6 },
        10,
    );
    await page.waitForTimeout(500);
    expect(await zt(page, 'focused')).toBe('shell');

    // Click build's exposed right strip (outside shell's whole plate):
    // focus lands in build and the whole window (screen + frame head)
    // restacks above shell's band.
    await page.mouse.click(buildBox!.x + buildBox!.width - 16, buildBox!.y + buildBox!.height / 2);
    await page.waitForTimeout(500);
    expect(await zt(page, 'focused')).toBe('build');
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
    await expect.poll(() => cursorOf(page)).toBe('grab');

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
    await expect.poll(() => cursorOf(page)).toBe('pointer');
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

test('dragging a head moves the terminal in world space', async ({ page }) => {
    const before = (await defOf(page, 'build')).offset;
    const head = await framePointOf(page, 'build', 'head');
    await drag(page, head, { x: head.x + 180, y: head.y + 90 }, 12);
    await page.waitForTimeout(400);
    const after = (await defOf(page, 'build')).offset;
    expect(Math.abs(after[0] - before[0])).toBeGreaterThan(80);
    expect(Math.abs(after[1] - before[1])).toBeGreaterThan(30);
});

test('pulling the corner resizes the shell grid', async ({ page }) => {
    const before = await defOf(page, 'shell');
    const grip = await framePointOf(page, 'shell', 'grip');
    await drag(page, grip, { x: grip.x + 300, y: grip.y + 150 }, 20);
    await page.waitForTimeout(500);
    const after = await defOf(page, 'shell');
    expect(after.columns).toBeGreaterThan(before.columns + 4);
    expect(after.rows).toBeGreaterThan(before.rows);
    await typeIn(page, 'shell', 'echo ZT_RESIZED_OK');
    await page.waitForTimeout(600);
    expect(await zt(page, 'text', 'shell')).toContain('ZT_RESIZED_OK');
});

test('add terminal spawns a fifth shell', async ({ page }) => {
    await menuClick(page, 'add-terminal');
    await page.waitForTimeout(500);
    const defs = await zt(page, 'defs');
    expect(defs).toHaveLength(5);
    expect(await zt(page, 'focused')).toBe(defs.at(-1)!.key);
});

test('a window that printed while unfocused stays marked until focused', async ({ page }) => {
    await typeIn(page, 'shell', 'echo quiet');
    await page.waitForTimeout(400);
    // Writes after a delay, so the window is unfocused when its output lands.
    await typeIn(page, 'logs', 'sleep 1; echo hello-from-logs');
    await zt(page, 'setFocused', 'build');
    await page.waitForTimeout(1600);
    expect((await zt(page, 'status', 'logs')).unread).toBe(true);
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
    expect((await zt(page, 'status', 'logs')).unread).toBe(false);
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
    await zt(page, 'setFocused', 'build');
    await page.waitForTimeout(5500);
    const status = await zt(page, 'status', 'build');
    expect(status.busy).toBe(false);
    expect(status.idle).toMatch(/^\d+[smh]$/);
});

test('a new terminal opens in the focused terminal directory', async ({ page }) => {
    await typeIn(page, 'shell', 'cd /tmp');
    await page.waitForTimeout(700);
    await page.keyboard.press('Control+Shift+KeyT');
    await page.waitForTimeout(1200);
    const key = (await zt(page, 'defs')).at(-1)!.key;
    await expect.poll(() => frameLabelOf(page, key)).toBe('term 5');
    expect(await zt(page, 'text', key)).toContain('/tmp');
    expect(await zt(page, 'cwd', key)).toBe('/tmp');
});

test('a window whose program exits closes itself', async ({ page }) => {
    await typeIn(page, 'notes', 'exit');
    await page.waitForTimeout(900);
    expect((await zt(page, 'defs')).map((def) => def.key)).toEqual(['build', 'shell', 'logs']);
    await expect(page.locator('#status')).toContainText('exited');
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
    expect(await zt(page, 'text', 'shell')).toContain('STEPPED_FONT');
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
    expect(await zt(page, 'focused')).toBe('build');
});

test('a title bar grab focuses that window', async ({ page }) => {
    await zt(page, 'setFocused', 'build');
    const head = await framePointOf(page, 'shell', 'head');
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(250);
    expect(await zt(page, 'focused')).toBe('shell');
});

test('Ctrl+Shift+G tiles every window into a grid', async ({ page }) => {
    const before = (await zt(page, 'defs')).map((def) => def.offset);
    await page.keyboard.press('Control+Shift+KeyG');
    await page.waitForTimeout(500);
    const after = (await zt(page, 'defs')).map((def) => def.offset);
    expect(after).not.toEqual(before);
    expect(new Set(after.map(([x, y]) => `${x},${y}`)).size).toBe(after.length);
    expect(await page.locator('#status').textContent()).toContain('tiled 4 terminals');
});

test('an unread window shows a pip at rest; clicking it focuses', async ({ page }) => {
    await typeIn(page, 'logs', 'sleep 1; echo pip-hello');
    await zt(page, 'setFocused', 'build');
    await page.waitForFunction(() => window.__zt.status('logs').unread === true, undefined, {
        timeout: 8000,
    });
    await page.mouse.move(1, 1);
    await expect.poll(() => page.evaluate(() => window.__zt.frameHover())).toBeUndefined();
    await expect
        .poll(async () => (await frameDataOf(page, 'logs'))?.['pip'])
        .toEqual({ tone: 'unread' });

    const pip = await framePointOf(page, 'logs', 'pip');
    await page.mouse.click(pip.x, pip.y);
    await page.waitForTimeout(300);
    expect(await zt(page, 'focused')).toBe('logs');
    expect((await zt(page, 'status', 'logs')).unread).toBe(false);
});

test('Ctrl+Shift+U jumps to the next unread window', async ({ page }) => {
    // Sim windows only print on command or from the log worker, so the
    // target's unread mark is the only one in play.
    await bootAt(page, '/?mode=sim');
    for (const key of ['build', 'shell', 'logs', 'notes']) await zt(page, 'setFocused', key);
    await zt(page, 'setFocused', 'build');
    await page.waitForFunction(() => window.__zt.status('logs').unread === true, undefined, {
        timeout: 8000,
    });

    await page.keyboard.press('Control+Shift+KeyU');
    await page.waitForTimeout(300);
    expect(await zt(page, 'focused')).toBe('logs');
    expect((await zt(page, 'status', 'logs')).unread).toBe(false);

    // With nothing unread, the chord reports that instead of moving focus.
    await page.keyboard.press('Control+Shift+KeyU');
    await expect(page.locator('#status')).toContainText('no unread output');
});

test('a program-set window title names the window head', async ({ page }) => {
    const code =
        "import sys,time;sys.stdout.write(chr(27)+']2;ZT_TITLE'+chr(7));sys.stdout.flush();time.sleep(30)";
    await bootAt(
        page,
        `/?mode=pty&program=/usr/bin/python3&args=${encodeURIComponent(JSON.stringify(['-c', code]))}`,
    );
    await page.waitForTimeout(1500);
    expect((await zt(page, 'defs')).find((def) => def.key === 'build')?.title).toBe('ZT_TITLE');
});

test('duplicate clones the focused terminal and focuses the copy', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    const source = await defOf(page, 'shell');
    await zt(page, 'setFocused', 'shell');
    await page.keyboard.press('Control+Shift+KeyD');
    await page.waitForTimeout(600);
    const defs = await zt(page, 'defs');
    expect(defs).toHaveLength(5);
    const copy = defs.at(-1)!;
    expect(copy.title).toBe('shell copy');
    expect(copy.columns).toBe(source.columns);
    expect(copy.rows).toBe(source.rows);
    expect(copy.scale).toBeCloseTo(source.scale, 2);
    expect(copy.offset).not.toEqual(source.offset);
    expect(await zt(page, 'panelOpen', copy.key)).toBe(false);
    expect(await zt(page, 'focused')).toBe(copy.key);
    await typeIn(page, copy.key, 'echo ZT_DUP_OK');
    await page.waitForTimeout(600);
    expect(await zt(page, 'text', copy.key)).toContain('ZT_DUP_OK');
    expect(await zt(page, 'text', 'shell')).not.toContain('ZT_DUP_OK');

    // The satellite carries the same act.
    await zt(page, 'togglePanel', 'shell');
    await page.waitForTimeout(500);
    await clickDock(page, 'shell:panel', 'duplicate');
    await page.waitForTimeout(600);
    expect(await zt(page, 'defs')).toHaveLength(6);
});

test('rename updates the def, the pane head, and the satellite header', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await zt(page, 'setFocused', 'shell');
    await page.keyboard.press('Control+Shift+KeyR');
    await page.waitForTimeout(300);
    await expect(page.locator('#renamebar')).toBeVisible();
    await page.keyboard.type('workbench');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await expect(page.locator('#renamebar')).toBeHidden();
    expect((await defOf(page, 'shell')).title).toBe('workbench');
    await expect.poll(() => frameLabelOf(page, 'shell')).toBe('workbench');

    await zt(page, 'togglePanel', 'shell');
    await page.waitForTimeout(500);
    await expect
        .poll(async () => (await modelNodeOf(page, 'shell:panel'))?.label, { timeout: 5000 })
        .toBe('workbench controls');

    // Esc cancels a later rename instead of committing it.
    await zt(page, 'setFocused', 'shell');
    await page.keyboard.press('Control+Shift+KeyR');
    await page.waitForTimeout(300);
    await page.keyboard.type('nope');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'shell')).title).toBe('workbench');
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
    await drag(page, shellHead, { x: buildHead.x, y: buildHead.y }, 12);
    await page.waitForTimeout(500);
    expect((await orderOf()).indexOf('build:screen')).toBeLessThan(
        (await orderOf()).indexOf('shell:screen'),
    );

    await zt(page, 'setFocused', 'build');
    await page.waitForTimeout(400);
    const order = await orderOf();
    expect(order.indexOf('build:screen')).toBeGreaterThan(order.indexOf('shell:screen'));

    const buildBox = (await matrixOf(page, 'build')).box;
    const buildCentre = { x: buildBox.x + buildBox.width / 2, y: buildBox.y + buildBox.height / 2 };
    await page.mouse.click(buildCentre.x, buildCentre.y);
    await page.waitForTimeout(300);
    expect(await zt(page, 'focused')).toBe('build');
});

test('the Terminal menu duplicates, renames and closes the focused window', async ({ page }) => {
    await zt(page, 'setFocused', 'shell');
    await menuClick(page, 'duplicate-terminal');
    await expect
        .poll(async () => (await zt(page, 'defs')).some((def) => def.title === 'shell copy'))
        .toBe(true);

    await menuClick(page, 'rename-terminal');
    await page.locator('#rename-input').fill('menu-renamed');
    await page.keyboard.press('Enter');
    await expect
        .poll(async () => (await zt(page, 'defs')).some((def) => def.title === 'menu-renamed'))
        .toBe(true);

    await menuClick(page, 'close-terminal');
    await expect
        .poll(async () => (await zt(page, 'defs')).some((def) => def.title === 'menu-renamed'))
        .toBe(false);
});
