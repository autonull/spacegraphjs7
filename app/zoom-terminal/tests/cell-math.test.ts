import { describe, expect, test } from 'vitest';
import { cellBlockRect, cellInGrid, selectionRuns, wheelLines } from '../src/cell-math';

/** A 10×4 window at the origin: one cell is 10 wide and 5 tall (y grows up). */
const rect = { x: 0, y: 0, width: 100, height: 20 };
const cell = { width: 10, height: 5 };
const grid = { columns: 10, rows: 4 };

describe('cellInGrid', () => {
    test('maps the block top-left to cell 0,0 and its bottom-right to the last cell', () => {
        expect(cellInGrid(rect, cell, grid, { x: 0, y: 20 })).toEqual({ x: 0, y: 0 });
        expect(cellInGrid(rect, cell, grid, { x: 99.9, y: 0.1 })).toEqual({ x: 9, y: 3 });
    });

    test('clamps points outside the block into the rendered grid', () => {
        expect(cellInGrid(rect, cell, grid, { x: -40, y: 99 })).toEqual({ x: 0, y: 0 });
        expect(cellInGrid(rect, cell, grid, { x: 400, y: -40 })).toEqual({ x: 9, y: 3 });
    });
});

describe('cellBlockRect', () => {
    test('a one-row block hangs below its row from the top edge', () => {
        expect(cellBlockRect(rect, cell, 2, 1, 3, 1)).toEqual({
            x: 20,
            y: 20 - 2 * 5,
            width: 30,
            height: 5,
        });
    });

    test('a multi-row block covers rows upward to its top edge', () => {
        expect(cellBlockRect(rect, cell, 0, 0, 10, 4)).toEqual(rect);
    });
});

describe('selectionRuns', () => {
    test('a single row is one run from its start to its end cell', () => {
        expect(selectionRuns({ anchor: { x: 2, y: 1 }, focus: { x: 5, y: 1 } }, 10)).toEqual([
            { y: 1, from: 2, to: 6 },
        ]);
    });

    test('a multi-row selection keeps the first tail, whole middles and last head', () => {
        expect(selectionRuns({ anchor: { x: 3, y: 1 }, focus: { x: 4, y: 3 } }, 10)).toEqual([
            { y: 1, from: 3, to: 10 },
            { y: 2, from: 0, to: 10 },
            { y: 3, from: 0, to: 5 },
        ]);
    });

    test('a reverse selection reads top-down, and an empty run is dropped', () => {
        expect(selectionRuns({ anchor: { x: 6, y: 2 }, focus: { x: 2, y: 2 } }, 10)).toEqual([
            { y: 2, from: 2, to: 7 },
        ]);
        expect(selectionRuns({ anchor: { x: 4, y: 1 }, focus: { x: 3, y: 1 } }, 10)).toEqual([
            { y: 1, from: 3, to: 5 },
        ]);
    });
});

describe('wheelLines', () => {
    test('a wheel notch moves three lines and Shift pages the view', () => {
        expect(wheelLines(-100, 20, false)).toBe(3);
        expect(wheelLines(-240, 20, true)).toBe(18);
    });

    test('a small flick still moves one line, and no flick never pages over', () => {
        expect(wheelLines(-2, 20, false)).toBe(1);
        expect(wheelLines(-100, 4, false)).toBe(2);
        expect(wheelLines(-100, 4, true)).toBe(2);
    });
});
