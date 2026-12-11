import { boot, defOf, expect, framePointOf, glyphsPaintedIn, test, typeIn, zt } from './support';
import { cellCenter, matrixOf, readyOf } from '../scripts/harness';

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
        await expect
            .poll(async () => (await zt(page, 'text', 'build')).includes('DPR2_OK'))
            .toBe(true);
    } finally {
        await context.close();
    }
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
                dw: Math.abs(a.size![0] - b.size![0]),
                dh: Math.abs(a.size![1] - b.size![1]),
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
    expect(await zt(page, 'text', 'shell')).toContain('FONT_ONLY');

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

test('reduced motion frames the terminal in one jump', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await readyOf(page);
    const viewportOf = () => page.evaluate(() => window.__zt.renderer.getViewport());
    await zt(page, 'fitAll');
    await page.waitForTimeout(50);
    const home = await viewportOf();
    await zt(page, 'fitTerminal', 'build');
    await page.waitForTimeout(50);
    const first = await viewportOf();
    await page.waitForTimeout(500);
    const settled = await viewportOf();
    expect(first.zoom).toBe(settled.zoom);
    expect(first.zoom).toBeGreaterThan(home.zoom);
});
