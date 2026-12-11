import { describe, expect, test } from 'vitest';
import {
    terminalMirrorSnapshot,
    type TerminalMirrorCell,
    type TerminalMirrorLine,
    type TerminalMirrorTerminal,
} from '../src/terminal';

const cell = (
    over: Partial<TerminalMirrorCell> & { chars?: string; width?: number } = {},
): TerminalMirrorCell => ({
    getChars: () => over.chars ?? ' ',
    getWidth: () => over.width ?? 1,
    isFgDefault: () => over.isFgDefault?.() ?? true,
    isFgPalette: () => over.isFgPalette?.() ?? false,
    getFgColor: () => over.getFgColor?.() ?? 0,
    isBgDefault: () => over.isBgDefault?.() ?? true,
    isBgPalette: () => over.isBgPalette?.() ?? false,
    getBgColor: () => over.getBgColor?.() ?? 0,
    isBold: () => over.isBold?.() ?? 0,
    isDim: () => over.isDim?.() ?? 0,
    isItalic: () => over.isItalic?.() ?? 0,
    isUnderline: () => over.isUnderline?.() ?? 0,
    isInverse: () => over.isInverse?.() ?? 0,
    isStrikethrough: () => over.isStrikethrough?.() ?? 0,
});

const paletted = (fg: number, chars: string): TerminalMirrorCell =>
    cell({ chars, isFgDefault: () => false, isFgPalette: () => true, getFgColor: () => fg });

const line = (
    cells: readonly (TerminalMirrorCell | undefined)[],
    text: string,
): TerminalMirrorLine => ({
    getCell: (x) => cells[x],
    translateToString: () => text,
});

/** A 4x2 mirror whose buffer holds 5 scrolled-off lines (baseY 5) plus the live two. */
const fakeTerm = (over: Partial<TerminalMirrorTerminal> = {}): TerminalMirrorTerminal => {
    const live = [
        line(
            [
                paletted(9, 'a'),
                paletted(9, 'b'),
                cell({ chars: ' ' }),
                cell({ chars: 'x', width: 0 }),
            ],
            'ab x',
        ),
        line([cell({ chars: 'y' })], 'y'),
    ];
    const history = Array.from({ length: 5 }, (_, i) => line([cell({ chars: `${i}` })], `${i}`));
    return {
        cols: 4,
        rows: 2,
        buffer: {
            active: {
                type: 'normal',
                baseY: 5,
                cursorX: 2,
                cursorY: 1,
                getLine: (y) => [...history, ...live][y],
            },
        },
        modes: {
            mouseTrackingMode: 'none',
            bracketedPasteMode: true,
            applicationCursorKeysMode: false,
        },
        ...over,
    };
};

describe('terminalMirrorSnapshot', () => {
    test('following the live screen: top is baseY, cursor present, runs coalesce per style', () => {
        const snap = terminalMirrorSnapshot(fakeTerm(), undefined);
        expect(snap.top).toBe(5);
        expect(snap.history).toBe(5);
        expect(snap.cursor).toEqual({ x: 2, y: 1 });
        expect(snap.lines[0]?.text).toBe('ab x');
        // 'a'+'b' share palette colour 9 and coalesce; the blank default cell
        // is its own run; the width-0 cell is skipped entirely.
        expect(snap.lines[0]?.runs).toEqual([
            expect.objectContaining({ start: 0, end: 2, text: 'ab', fg: '#ff0000', bg: 'default' }),
            expect.objectContaining({ start: 2, end: 3, text: ' ', fg: 'default' }),
        ]);
        expect(snap.bracketedPaste).toBe(true);
        expect(snap.mouse).toBe(false);
        expect(snap.altScreen).toBe(false);
    });

    test('scrolled back: top follows the view, cursor is gone, mouse mode reports', () => {
        const term = fakeTerm({
            modes: {
                mouseTrackingMode: 'x10',
                bracketedPasteMode: false,
                applicationCursorKeysMode: true,
            },
        });
        const snap = terminalMirrorSnapshot(term, 3);
        expect(snap.top).toBe(3);
        expect(snap.cursor).toBeNull();
        expect(snap.mouse).toBe(true);
        expect(snap.appCursor).toBe(true);
        expect(snap.lines.map((entry) => entry.text)).toEqual(['3', '4']);
    });

    test('a viewTop past the live screen clamps to following', () => {
        const snap = terminalMirrorSnapshot(fakeTerm(), 99);
        expect(snap.top).toBe(5);
        expect(snap.cursor).toEqual({ x: 2, y: 1 });
    });

    test('palette greys and truecolour resolve to CSS colours', () => {
        const grey = line([paletted(232, 'g'), paletted(255, 'w')], 'gw');
        const rgb = line(
            [cell({ chars: 'r', isFgDefault: () => false, getFgColor: () => 0x112233 })],
            'r',
        );
        const term = fakeTerm({
            buffer: {
                active: {
                    type: 'alternate',
                    baseY: 0,
                    cursorX: 0,
                    cursorY: 0,
                    getLine: (y) => [grey, rgb][y],
                },
            },
        });
        const snap = terminalMirrorSnapshot(term, undefined);
        expect(snap.altScreen).toBe(true);
        expect(snap.lines[0]?.runs.map((run) => run.fg)).toEqual([
            'rgb(8,8,8)',
            'rgb(238,238,238)',
        ]);
        expect(snap.lines[1]?.runs[0]?.fg).toBe('rgb(17,34,51)');
    });
});
