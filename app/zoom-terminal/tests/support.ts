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
    const size = await page.evaluate(
        (nodeId) => window.__zt.renderer.getModel()?.nodes.find((n) => n.id === nodeId)?.size,
        id,
    );
    if (!size) throw new Error(`no node size ${id}`);
    return size;
};

/**
 * Whether the adapter's overlay canvas painted inside a screen box (selection
 * and find highlights are canvas quads now, not DOM blocks). The probe insets
 * by a pixel so a hairline outline on the box edge cannot satisfy it.
 */
export const overlayPaintedIn = (page: Page, box: Box): Promise<boolean> =>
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
export const glyphsPaintedIn = (page: Page, box: Box): Promise<boolean> =>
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

export const typeIn = async (page: Page, key: string, text: string): Promise<void> => {
    const row = await cellCenter(page, key, 0, 2);
    await page.mouse.click(row.x, row.y);
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
};

/**
 * One booted page per test: `localStorage` is cleared once per tab (a reload
 * inside a test keeps the layout it saved) and the four seed windows are ready.
 */
export const test = base.extend({
    page: async ({ page }, use) => {
        await page.addInitScript(() => {
            if (!sessionStorage.getItem('zt-init')) {
                localStorage.clear();
                sessionStorage.setItem('zt-init', '1');
            }
        });
        await boot(page);
        await use(page);
    },
});

export { expect };
