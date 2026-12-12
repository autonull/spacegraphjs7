import { expect, test as base, type Page } from '@playwright/test';
import { cellCenter, matrixOf, readyOf, type Def, type Zt } from '../scripts/harness';

/** Call the `__zt` surface by name; the return type follows the method. */
type ZtMethod<K extends keyof Zt = keyof Zt> = Extract<Zt[K], (...args: never[]) => unknown>;

export const zt = <K extends keyof Zt>(
    page: Page,
    name: K,
    ...args: Parameters<ZtMethod<K>>
): Promise<ReturnType<ZtMethod<K>>> =>
    page.evaluate(
        ({ name, args }) => (window.__zt[name] as (...rest: unknown[]) => unknown)(...args),
        { name, args },
    ) as Promise<ReturnType<ZtMethod<K>>>;

/** Open the pulldown that owns `id`, then click its item. */
export const menuClick = async (page: Page, id: string): Promise<void> => {
    const menu = await page
        .locator(`#${id}`)
        .evaluate((el) => (el.closest('.menu') as HTMLElement | null)?.dataset['menu']);
    if (menu) await page.locator(`[data-menu-trigger="${menu}"]`).click();
    await page.locator(`#${id}`).click();
};

/** Grant clipboard read/write so a copy affordance can be asserted. */
export const allowClipboard = (page: Page): Promise<void> =>
    page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

export const defOf = async (page: Page, key: string): Promise<Def> => {
    const def = (await zt(page, 'defs')).find((candidate) => candidate.key === key);
    if (!def) throw new Error(`no def ${key}`);
    return def;
};

export const boot = async (page: Page): Promise<void> => {
    await page.goto('/');
    await readyOf(page);
};

export type Box = { x: number; y: number; width: number; height: number };

/** Boot a mode probe (or other URL) and wait for the host. */
export const bootAt = async (page: Page, url: string): Promise<void> => {
    await page.goto(url);
    await readyOf(page);
};

/** Reload and wait for the host to boot the saved layout. */
export const reload = async (page: Page): Promise<void> => {
    await page.reload();
    await readyOf(page);
};

/** Wait until a projected node exists (a satellite opens, a note pins). */
export const waitNode = async (page: Page, id: string): Promise<void> => {
    await page.waitForFunction(
        (nodeId) => window.__zt.renderer.getModel()?.nodes.some((node) => node.id === nodeId),
        id,
    );
};

/** A projected node's world size, once it exists. */
export const nodeSizeOf = async (page: Page, id: string) => {
    const size = (await modelNodeOf(page, id))?.size;
    if (!size) throw new Error(`no node size ${id}`);
    return size;
};

/**
 * Whether a canvas painted inside a client `box`, inset so a hairline on the
 * box edge cannot satisfy it. Overlay quads read back directly; the GL scene
 * goes through an <img> (headless SwiftShader tile lag) and counts pixels
 * that differ from the matrix background as glyphs.
 */
const paintedIn = (page: Page, box: Box, mode: 'overlay' | 'glyph'): Promise<boolean> =>
    page.evaluate(
        async ({ rect, mode }) => {
            const overlay = mode === 'overlay';
            const source = document.querySelector<HTMLCanvasElement>(
                overlay
                    ? 'canvas[data-sg-affordance-overlay]'
                    : 'canvas:not([data-sg-affordance-overlay])',
            );
            if (!source?.width || !source.height) return false;
            const bounds = source.getBoundingClientRect();
            const canvas = overlay ? source : document.createElement('canvas');
            if (!overlay) {
                const img = new Image();
                await new Promise<void>((resolve) => {
                    img.onload = () => resolve();
                    img.src = source.toDataURL('image/png');
                });
                canvas.width = img.width;
                canvas.height = img.height;
                canvas.getContext('2d')!.drawImage(img, 0, 0);
            }
            const scaleX = canvas.width / bounds.width;
            const scaleY = canvas.height / bounds.height;
            const inset = overlay ? 1 : 2;
            const left = Math.max(0, Math.floor((rect.x + inset - bounds.left) * scaleX));
            const top = Math.max(0, Math.floor((rect.y + inset - bounds.top) * scaleY));
            const width = Math.max(
                0,
                Math.min(canvas.width - left, Math.floor((rect.width - inset * 2) * scaleX)),
            );
            const height = Math.max(
                0,
                Math.min(canvas.height - top, Math.floor((rect.height - inset * 2) * scaleY)),
            );
            if (!width || !height) return false;
            const data = canvas.getContext('2d')!.getImageData(left, top, width, height).data;
            if (overlay) {
                for (let index = 3; index < data.length; index += 4)
                    if (data[index]! > 0) return true;
                return false;
            }
            const bgHex = (
                (window.__zt.renderer
                    .getModel()
                    ?.nodes.find((candidate) => candidate.id.endsWith(':screen'))?.data?.[
                    'background'
                ] as string | undefined) ?? '#16191d'
            ).replace('#', '');
            const bg = [0, 2, 4].map((at) => Number.parseInt(bgHex.slice(at, at + 2), 16));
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
        },
        { rect: box, mode },
    );

export const overlayPaintedIn = (page: Page, box: Box) => paintedIn(page, box, 'overlay');

export const glyphsPaintedIn = (page: Page, box: Box) => paintedIn(page, box, 'glyph');

/** A frame anchor's screen point (head centre, grip centre, or a named area). */
export const framePointOf = async (page: Page, key: string, areaId: string) => {
    const point = await page.evaluate(([k, area]) => window.__zt.framePoint(k, area), [
        key,
        areaId,
    ] as const);
    if (!point) throw new Error(`no frame point ${areaId} for ${key}`);
    return point;
};

/** A projected node by id, once it exists. */
export const modelNodeOf = (page: Page, id: string) =>
    page.evaluate((i) => window.__zt.renderer.getModel()?.nodes.find((n) => n.id === i), id);

/** A frame node's render-model data field (title chips, pip, buttons). */
export const frameDataOf = async (page: Page, key: string) =>
    (await modelNodeOf(page, `${key}:frame`))?.data;

export const frameLabelOf = async (page: Page, key: string) =>
    (await modelNodeOf(page, `${key}:frame`))?.label;

/** A docked plate area's screen box (core-generated areas, resolved live). */
export const dockAreaOf = async (page: Page, id: string, areaId: string) => {
    const box = await page.evaluate(([i, area]) => window.__zt.dockArea(i, area), [
        id,
        areaId,
    ] as const);
    if (!box) throw new Error(`no dock area ${areaId} for ${id}`);
    return box;
};

export const dockPointOf = async (page: Page, id: string, areaId: string) => {
    const point = await page.evaluate(([i, area]) => window.__zt.dockPoint(i, area), [
        id,
        areaId,
    ] as const);
    if (!point) throw new Error(`no dock point ${areaId} for ${id}`);
    return point;
};

/** Click a docked plate area (stepper, key, foot button) at its live centre. */
export const clickDock = async (page: Page, id: string, areaId: string): Promise<void> => {
    const box = await dockAreaOf(page, id, areaId);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(200);
};

/** The app mirror's item text for the item starting with `prefix` ('' while absent). */
export const mirrorTextOf = (page: Page, prefix: string): Promise<string> =>
    page.evaluate(
        (s) =>
            [...document.querySelectorAll('[data-sg-a11y-mirror] li')]
                .map((li) => li.textContent ?? '')
                .find((text) => text.startsWith(s)) ?? '',
        prefix,
    );

/** The index of a window line whose text contains `text` (or equals it when `exact`). */
export const lineIndexOf = async (
    page: Page,
    key: string,
    text: string,
    exact = false,
): Promise<number> => {
    const lines = await page.evaluate((k) => window.__zt.text(k).split('\n'), key);
    const line = lines.findIndex((entry) => (exact ? entry.trim() === text : entry.includes(text)));
    if (line < 0) throw new Error(`no line ${text} in ${key}`);
    return line;
};

/** Open the find bar over a terminal, ready for a query. */
export const openFind = async (page: Page, key: string): Promise<void> => {
    await zt(page, 'setFocused', key);
    await page.keyboard.press('Control+Shift+KeyF');
    await expect(page.locator('#findbar')).toBeVisible();
    await page.waitForTimeout(200);
};

/** A row's screen box, from the matrix's own pitch. */
export const rowBox = async (page: Page, key: string, y: number) => {
    const matrix = await matrixOf(page, key);
    return {
        x: matrix.box.x,
        y: matrix.box.y + y * matrix.height,
        width: matrix.box.width,
        height: matrix.height,
    };
};

/** Press at `from`, move to `to` in steps, and release (a drag gesture). */
export const drag = async (
    page: Page,
    from: { readonly x: number; readonly y: number },
    to: { readonly x: number; readonly y: number },
    steps = 10,
): Promise<void> => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps });
    await page.mouse.up();
};

/** The renderer's live viewport (camera zoom and centre). */
export const viewportOf = (page: Page) => page.evaluate(() => window.__zt.renderer.getViewport());

/** The canvas element's CSS cursor: the face of the hovered affordance. */
export const cursorOf = (page: Page) =>
    page.evaluate(() => {
        const renderer = window.__zt.renderer as unknown as {
            getSpaceGraph(): { renderer: { renderer: { domElement: HTMLElement } } } | null;
        };
        return renderer.getSpaceGraph()?.renderer.renderer.domElement.style.cursor;
    });

export const typeIn = async (page: Page, key: string, text: string): Promise<void> => {
    const row = await cellCenter(page, key, 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
};

const PORT = Number(process.env.ZOOM_TERMINAL_PORT ?? 5188);

/** The PTY host's live counters, through the dev server's proxy. */
const ptyStats = async (): Promise<{ sessions: number } | undefined> => {
    try {
        const res = await fetch(`http://localhost:${PORT}/pty-stats`);
        return res.ok ? ((await res.json()) as { sessions: number }) : undefined;
    } catch {
        return undefined;
    }
};

/**
 * The suite owns the PTY host: every spec leaves zero live sessions, so a
 * leaked shell fails here instead of in a later spec. The host retires a
 * detached session after `ZOOM_TERMINAL_SESSION_TTL` (2.5 s in this suite).
 */
const zeroSessions = async (): Promise<void> => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
        if ((await ptyStats())?.sessions === 0) return;
        await new Promise((resolve) => setTimeout(resolve, 200));
    }
    expect((await ptyStats())?.sessions).toBe(0);
};

/**
 * One booted page per test: `localStorage` is cleared once per browser
 * context (a reload or a second tab of the same test keeps the layout it
 * saved) and the four seed windows are ready.
 */
export const test = base.extend({
    page: async ({ page }, use) => {
        await page.addInitScript(() => {
            if (!localStorage.getItem('zt-init')) {
                localStorage.clear();
                localStorage.setItem('zt-init', '1');
            }
        });
        await boot(page);
        await use(page);
        // Close this tab so its sockets detach, then prove the host retired
        // every session the spec opened.
        await page.close().catch(() => undefined);
        await zeroSessions();
    },
});

export { expect };
