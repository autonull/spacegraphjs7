import type { TerminalCell, TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { TermDef } from './layout';
import { cellHeight, cellWidth, type WorldRect } from './render';
import { clamp, invertProjectWorld, pixelsPerUnit, projectWorldRect } from '@spacegraphjs/renderer';
import { insideEvent, insideRect } from './util';

/**
 * World/screen geometry for the host: the renderer's projection becomes
 * pixels-per-unit and screen points, model rects become cell coordinates,
 * and pointer events resolve to the cell under them. Pure arithmetic over
 * the projection the host lends in — no element measurements anywhere.
 */

export type GeometryHost = {
    projectWorld(point: readonly [number, number, number]): { x: number; y: number } | undefined;
    /** Model-space bounds per terminal, filled by each projection. */
    worldRects: Map<string, WorldRect>;
    /** Terminals topmost-first (raise-on-focus stacking). */
    defsDesc(): readonly TermDef[];
    /** Notes stack above every terminal: a point on a note belongs to the note. */
    overNote(point: TerminalCell): boolean;
    /** Frame chrome (head strip, grip, pip) in world rects: not terminal content. */
    inFrameChrome?(point: TerminalCell): boolean;
    /** Head strip height in world units: points there belong to the window. */
    headHeight?: number;
    controllerOf(key: string): ReturnType<TerminalTuiSpaceController['controller']>;
};

export type Geometry = {
    pxPerUnit(): { sx: number; sy: number } | undefined;
    worldAt(clientX: number, clientY: number): { x: number; y: number } | undefined;
    keyAtPointer(clientX: number, clientY: number): string | undefined;
    gridOf(
        def: TermDef,
        rect?: WorldRect,
    ): { readonly columns: number; readonly rows: number } | undefined;
    cellAtPointer(event: PointerEvent | WheelEvent | MouseEvent):
        | {
              x: number;
              y: number;
              key: string;
              target: NonNullable<ReturnType<TerminalTuiSpaceController['controller']>>;
          }
        | undefined;
    cellWorldRect(
        def: TermDef,
        x: number,
        y: number,
        columns: number,
        rows: number,
    ): WorldRect | undefined;
    cellScreenRect(
        def: TermDef,
        x: number,
        y: number,
        columns: number,
        rows: number,
    ): { left: number; top: number; width: number; height: number } | undefined;
    cellIn(def: TermDef, clientX: number, clientY: number): TerminalCell | undefined;
    worldRectToScreen(rect: WorldRect):
        | {
              left: number;
              top: number;
              width: number;
              height: number;
          }
        | undefined;
};

/** DOM window chrome (satellite/keyboard pills, notes) is not terminal
 * content, even inside a rect. Frame chrome is native now and excluded in
 * world space via `inFrameChrome` below. */
const CHROME_SELECTOR =
    '.meta-widget, .metaframe, .zt-satellite, .zt-keyboard, .sg-minimap, header';

export const createGeometry = (host: GeometryHost): Geometry => {
    const rectOf = (key: string): WorldRect | undefined => host.worldRects.get(key);
    const invert = invertProjectWorld(host.projectWorld);
    const pxPerUnit = (): { sx: number; sy: number } | undefined =>
        pixelsPerUnit(host.projectWorld);

    /** Screen point → world point, through the renderer's own projection. */
    const worldAt = (clientX: number, clientY: number) => invert(clientX, clientY);

    /** Which terminal's surface holds this point (model-space test, topmost first). */
    const keyAtPointer = (clientX: number, clientY: number): string | undefined => {
        const point = worldAt(clientX, clientY);
        if (!point || host.overNote(point)) return undefined;
        for (const def of host.defsDesc()) {
            const rect = rectOf(def.key);
            if (!rect) continue;
            if (insideRect(point.x, point.y, rect)) return def.key;
            // The head strip rides above the plate: still this window's click.
            if (
                host.headHeight &&
                point.x >= rect.x &&
                point.x <= rect.x + rect.width &&
                point.y >= rect.y + rect.height &&
                point.y <= rect.y + rect.height + host.headHeight
            )
                return def.key;
        }
        return undefined;
    };

    /** The rendered grid of a window: its node rect divided into whole cells. */
    const gridOf = (
        def: TermDef,
        rect = rectOf(def.key),
    ): { readonly columns: number; readonly rows: number } | undefined =>
        rect
            ? {
                  columns: Math.max(1, Math.round(rect.width / cellWidth(def.scale))),
                  rows: Math.max(1, Math.round(rect.height / cellHeight(def.scale))),
              }
            : undefined;

    /** The cell a world point falls in, clamped into the rendered grid. */
    const cellInRect = (
        def: TermDef,
        rect: { x: number; y: number; width: number; height: number },
        grid: { readonly columns: number; readonly rows: number },
        point: TerminalCell,
    ): TerminalCell => ({
        x: clamp(Math.floor((point.x - rect.x) / cellWidth(def.scale)), 0, grid.columns - 1),
        // World Y grows upward; rows run downward from the block's top edge.
        y: clamp(
            Math.floor((rect.y + rect.height - point.y) / cellHeight(def.scale)),
            0,
            grid.rows - 1,
        ),
    });

    const cellAtPointer = (event: PointerEvent | WheelEvent | MouseEvent) => {
        if (insideEvent(event, CHROME_SELECTOR)) return undefined;
        const point = worldAt(event.clientX, event.clientY);
        if (!point || host.overNote(point) || host.inFrameChrome?.(point)) return undefined;
        for (const def of host.defsDesc()) {
            const rect = rectOf(def.key);
            const grid = gridOf(def, rect);
            if (!rect || !grid || !insideRect(point.x, point.y, rect)) continue;
            const controller = host.controllerOf(def.key);
            if (!controller) return undefined;
            return { ...cellInRect(def, rect, grid, point), key: def.key, target: controller };
        }
        return undefined;
    };

    /** A cell block's world rect, from the window's model rect and grid metrics. */
    const cellWorldRect = (def: TermDef, x: number, y: number, columns: number, rows: number) => {
        const rect = rectOf(def.key);
        if (!rect) return undefined;
        const cellW = cellWidth(def.scale);
        const cellH = cellHeight(def.scale);
        return {
            x: rect.x + x * cellW,
            y: rect.y + rect.height - (y + rows) * cellH,
            width: columns * cellW,
            height: rows * cellH,
        };
    };

    /** A cell block's screen rect (the IME anchor's DOM boundary). */
    const cellScreenRect = (def: TermDef, x: number, y: number, columns: number, rows: number) => {
        const rect = cellWorldRect(def, x, y, columns, rows);
        return rect ? worldRectToScreen(rect) : undefined;
    };

    /** The cell under a screen point, clamped into the rendered grid. */
    const cellIn = (def: TermDef, clientX: number, clientY: number): TerminalCell | undefined => {
        const point = worldAt(clientX, clientY);
        const rect = rectOf(def.key);
        const grid = gridOf(def, rect);
        return point && rect && grid ? cellInRect(def, rect, grid, point) : undefined;
    };

    const worldRectToScreen = (rect: { x: number; y: number; width: number; height: number }) =>
        projectWorldRect(host.projectWorld, rect);

    return {
        pxPerUnit,
        worldAt,
        keyAtPointer,
        gridOf,
        cellAtPointer,
        cellWorldRect,
        cellScreenRect,
        cellIn,
        worldRectToScreen,
    };
};
