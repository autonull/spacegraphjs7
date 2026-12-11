/** Pure grid arithmetic: world rects → cells, cell blocks → rects, wheel steps. */

import { clamp } from '@spacegraphjs/renderer';
import { terminalCellSelectionOrder, type TerminalCell } from 'spacegraphjs/terminal';
import type { Rect } from './util';

/** A window's rendered grid: whole cells filling its model rect. */
export type Grid = { readonly columns: number; readonly rows: number };

/** One rendered cell's size in world units. */
export type CellSize = { readonly width: number; readonly height: number };

/**
 * The cell a world point falls in, clamped into the rendered grid. World Y
 * grows upward; rows run downward from the block's top edge.
 */
export const cellInGrid = (
    rect: Rect,
    cell: CellSize,
    grid: Grid,
    point: TerminalCell,
): TerminalCell => ({
    x: clamp(Math.floor((point.x - rect.x) / cell.width), 0, grid.columns - 1),
    y: clamp(Math.floor((rect.y + rect.height - point.y) / cell.height), 0, grid.rows - 1),
});

/** A cell block's world rect, inside a window's model rect. */
export const cellBlockRect = (
    rect: Rect,
    cell: CellSize,
    x: number,
    y: number,
    columns: number,
    rows: number,
): Rect => ({
    x: rect.x + x * cell.width,
    y: rect.y + rect.height - (y + rows) * cell.height,
    width: columns * cell.width,
    height: rows * cell.height,
});

/** One selected row: its first cell and its end (exclusive). */
export type CellRun = { readonly y: number; readonly from: number; readonly to: number };

/**
 * A selection as its covered rows: the tail of the first, whole middle rows,
 * and the head of the last — reading order, not a block.
 */
export const selectionRuns = (
    selection: { readonly anchor: TerminalCell; readonly focus: TerminalCell },
    columns: number,
): CellRun[] => {
    const { from, to } = terminalCellSelectionOrder(selection);
    const runs: CellRun[] = [];
    for (let y = from.y; y <= to.y; y += 1) {
        const start = y === from.y ? from.x : 0;
        const end = y === to.y ? to.x + 1 : columns;
        if (end > start) runs.push({ y, from: start, to: end });
    }
    return runs;
};

/** Wheel pixels → history lines: one notch is three lines, a flick moves more. */
export const wheelLines = (deltaY: number, rows: number, page: boolean): number => {
    const pageLines = Math.max(1, rows - 2);
    return page
        ? pageLines
        : Math.min(pageLines, Math.max(1, Math.round((Math.abs(deltaY) / 100) * 3)));
};
