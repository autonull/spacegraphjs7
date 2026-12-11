import { describe, expect, test } from 'vitest';
import {
    TERMINAL_FONT_FAMILY,
    TERMINAL_LEADING,
    terminalAdvanceEm,
    terminalCellSelectionOrder,
    terminalCellSelectionText,
    terminalEm,
    terminalFindInLines,
    terminalWordAt,
} from '../src/terminal';

describe('terminalWordAt', () => {
    test('a path stays one word', () => {
        expect(terminalWordAt('cat ../README.md end', 7)).toEqual({ from: 4, to: 16 });
    });

    test('a non-word character selects itself', () => {
        expect(terminalWordAt('a + b', 2)).toEqual({ from: 2, to: 3 });
    });

    test('clamps out-of-range columns, then expands the word there', () => {
        expect(terminalWordAt('abc', 99)).toEqual({ from: 0, to: 3 });
        expect(terminalWordAt('', 0)).toEqual({ from: 0, to: 0 });
    });
});

describe('terminalCellSelection', () => {
    test('reading order puts the earlier cell first, whichever end was dragged', () => {
        expect(
            terminalCellSelectionOrder({ anchor: { x: 2, y: 3 }, focus: { x: 5, y: 1 } }),
        ).toEqual({
            from: { x: 5, y: 1 },
            to: { x: 2, y: 3 },
        });
        expect(
            terminalCellSelectionOrder({ anchor: { x: 5, y: 1 }, focus: { x: 5, y: 1 } }).from,
        ).toEqual({
            x: 5,
            y: 1,
        });
    });

    test('text covers the tail of the first row through the head of the last', () => {
        const lines = ['hello world', 'second line', 'third'];
        expect(
            terminalCellSelectionText(lines, { anchor: { x: 6, y: 0 }, focus: { x: 5, y: 2 } }),
        ).toBe('world\nsecond line\nthird');
    });

    test('a single-cell selection is that cell, trailing blanks trimmed', () => {
        expect(
            terminalCellSelectionText(['abc  '], { anchor: { x: 2, y: 0 }, focus: { x: 4, y: 0 } }),
        ).toBe('c');
    });
});

describe('terminalFindInLines', () => {
    test('finds every non-overlapping occurrence in reading order', () => {
        expect(terminalFindInLines(['a7b7', '77'], '7')).toEqual([
            { x: 1, y: 0, len: 1 },
            { x: 3, y: 0, len: 1 },
            { x: 0, y: 1, len: 1 },
            { x: 1, y: 1, len: 1 },
        ]);
    });

    test('empty query and no hit both yield no matches', () => {
        expect(terminalFindInLines(['abc'], '')).toEqual([]);
        expect(terminalFindInLines(['abc', 'def'], 'z')).toEqual([]);
    });

    test('case-insensitive matching folds both sides', () => {
        expect(terminalFindInLines(['AbC aBc'], 'abc', true)).toEqual([
            { x: 0, y: 0, len: 3 },
            { x: 4, y: 0, len: 3 },
        ]);
        expect(terminalFindInLines(['AbC'], 'abc')).toEqual([]);
    });
});

describe('terminal cell metrics', () => {
    test('the em and the advance measure positive, sane cell ratios', () => {
        expect(terminalEm()).toBeGreaterThan(0);
        expect(terminalAdvanceEm()).toBeGreaterThan(0);
        expect(terminalAdvanceEm()).toBeLessThan(2);
        expect(terminalAdvanceEm('monospace')).toBeGreaterThan(0);
    });

    test('measurements are cached per font stack', () => {
        expect(terminalAdvanceEm()).toBe(terminalAdvanceEm());
        expect(terminalEm()).toBe(terminalEm());
    });

    test('the measured stack is the monospace terminal stack at a 1.3 leading', () => {
        expect(TERMINAL_FONT_FAMILY).toContain('ui-monospace');
        expect(TERMINAL_LEADING).toBe(1.3);
    });
});
