import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { TermDef } from './layout';
import { cellHeight, cellWidth, type WorldRect } from './render';
import type { CellPoint } from './text';
import { clamp, insideRect } from './util';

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
    overNote(point: CellPoint): boolean;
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
    cellAtPointer(event: PointerEvent | WheelEvent | MouseEvent): {
        x: number;
        y: number;
        key: string;
        target: NonNullable<ReturnType<TerminalTuiSpaceController['controller']>>;
    } | undefined;
    cellScreenRect(
        def: TermDef,
        x: number,
        y: number,
        columns: number,
        rows: number,
    ): { left: number; top: number; width: number; height: number } | undefined;
    cellIn(def: TermDef, clientX: number, clientY: number): CellPoint | undefined;
    worldRectToScreen(rect: WorldRect): {
        left: number;
        top: number;
        width: number;
        height: number;
    } | undefined;
};

export const createGeometry = (host: GeometryHost): Geometry => {
    const pxPerUnit = (): { sx: number; sy: number } | undefined => {
        const origin = host.projectWorld([0, 0, 0]);
        const unitX = host.projectWorld([100, 0, 0]);
        const unitY = host.projectWorld([0, 100, 0]);
        if (!origin || !unitX || !unitY) return undefined;
        const sx = (unitX.x - origin.x) / 100;
        const sy = (unitY.y - origin.y) / 100;
        return sx && sy ? { sx, sy } : undefined;
    };

    /**
     * Screen point → world point, derived from the renderer's own projection
     * (world origin plus unit vectors). No element measurements anywhere.
     */
    const worldAt = (clientX: number, clientY: number) => {
        const origin = host.projectWorld([0, 0, 0]);
        const scale = pxPerUnit();
        if (!origin || !scale) return undefined;
        return { x: (clientX - origin.x) / scale.sx, y: (clientY - origin.y) / scale.sy };
    };

    /** Which terminal's surface holds this point (model-space test, topmost first). */
    const keyAtPointer = (clientX: number, clientY: number): string | undefined => {
        const point = worldAt(clientX, clientY);
        if (!point || host.overNote(point)) return undefined;
        for (const def of host.defsDesc()) {
            const rect = host.worldRects.get(def.key);
            if (rect && insideRect(point.x, point.y, rect)) return def.key;
        }
        return undefined;
    };

    /** The rendered grid of a window: its node rect divided into whole cells. */
    const gridOf = (
        def: TermDef,
        rect = host.worldRects.get(def.key),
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
        point: CellPoint,
    ): CellPoint => ({
        x: clamp(Math.floor((point.x - rect.x) / cellWidth(def.scale)), 0, grid.columns - 1),
        // World Y grows upward; rows run downward from the block's top edge.
        y: clamp(
            Math.floor((rect.y + rect.height - point.y) / cellHeight(def.scale)),
            0,
            grid.rows - 1,
        ),
    });

    const cellAtPointer = (event: PointerEvent | WheelEvent | MouseEvent) => {
        // Window chrome (pills, grips, notes) is not terminal content, even where
        // it floats inside a block's rect.
        const target = event.target as HTMLElement | null;
        if (
            target?.closest?.(
                '.pane-head, .pane-resize, .meta-widget, .metaframe, .zt-satellite, .zt-keyboard, .sg-minimap, header',
            )
        )
            return undefined;
        const point = worldAt(event.clientX, event.clientY);
        if (!point || host.overNote(point)) return undefined;
        for (const def of host.defsDesc()) {
            const rect = host.worldRects.get(def.key);
            const grid = gridOf(def, rect);
            if (!rect || !grid || !insideRect(point.x, point.y, rect)) continue;
            const controller = host.controllerOf(def.key);
            if (!controller) return undefined;
            return { ...cellInRect(def, rect, grid, point), key: def.key, target: controller };
        }
        return undefined;
    };

    /** A cell block's screen rect, from the window's model rect and grid metrics. */
    const cellScreenRect = (def: TermDef, x: number, y: number, columns: number, rows: number) => {
        const rect = host.worldRects.get(def.key);
        if (!rect) return undefined;
        const cellW = cellWidth(def.scale);
        const cellH = cellHeight(def.scale);
        return worldRectToScreen({
            x: rect.x + x * cellW,
            y: rect.y + rect.height - (y + rows) * cellH,
            width: columns * cellW,
            height: rows * cellH,
        });
    };

    /** The cell under a screen point, clamped into the rendered grid. */
    const cellIn = (def: TermDef, clientX: number, clientY: number): CellPoint | undefined => {
        const point = worldAt(clientX, clientY);
        const rect = host.worldRects.get(def.key);
        const grid = gridOf(def, rect);
        return point && rect && grid ? cellInRect(def, rect, grid, point) : undefined;
    };

    const worldRectToScreen = (rect: { x: number; y: number; width: number; height: number }) => {
        const topLeft = host.projectWorld([rect.x, rect.y + rect.height, 0]);
        const bottomRight = host.projectWorld([rect.x + rect.width, rect.y, 0]);
        if (!topLeft || !bottomRight) return undefined;
        return {
            left: Math.min(topLeft.x, bottomRight.x),
            top: Math.min(topLeft.y, bottomRight.y),
            width: Math.abs(bottomRight.x - topLeft.x),
            height: Math.abs(bottomRight.y - topLeft.y),
        };
    };

    return {
        pxPerUnit,
        worldAt,
        keyAtPointer,
        gridOf,
        cellAtPointer,
        cellScreenRect,
        cellIn,
        worldRectToScreen,
    };
};
