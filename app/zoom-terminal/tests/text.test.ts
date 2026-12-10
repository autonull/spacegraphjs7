import { describe, expect, test } from 'vitest';
import {
    findMatches,
    sanitizeSavedTerms,
    selectionOrder,
    selectionText,
    urlRuns,
    wordAt,
} from '../src/text';

describe('wordAt', () => {
    test('a path stays one word', () => {
        expect(wordAt('cat ../README.md end', 7)).toEqual({ from: 4, to: 16 });
    });

    test('a non-word character selects itself', () => {
        expect(wordAt('a + b', 2)).toEqual({ from: 2, to: 3 });
    });

    test('clamps out-of-range columns, then expands the word there', () => {
        expect(wordAt('abc', 99)).toEqual({ from: 0, to: 3 });
        expect(wordAt('', 0)).toEqual({ from: 0, to: 0 });
    });
});

describe('selection', () => {
    test('reading order puts the earlier cell first, whichever end was dragged', () => {
        expect(
            selectionOrder({ anchor: { x: 2, y: 3 }, focus: { x: 5, y: 1 } }),
        ).toEqual({
            from: { x: 5, y: 1 },
            to: { x: 2, y: 3 },
        });
        expect(
            selectionOrder({ anchor: { x: 5, y: 1 }, focus: { x: 5, y: 1 } }).from,
        ).toEqual({ x: 5, y: 1 });
    });

    test('text covers the tail of the first row through the head of the last', () => {
        const lines = ['hello world', 'second line', 'third'];
        expect(
            selectionText(lines, { anchor: { x: 6, y: 0 }, focus: { x: 5, y: 2 } }),
        ).toBe('world\nsecond line\nthird');
    });

    test('a single-cell selection is that cell, trailing blanks trimmed', () => {
        expect(selectionText(['abc  '], { anchor: { x: 2, y: 0 }, focus: { x: 4, y: 0 } })).toBe(
            'c',
        );
    });
});

describe('findMatches', () => {
    test('finds every non-overlapping occurrence in reading order', () => {
        expect(findMatches(['a7b7', '77'], '7')).toEqual([
            { x: 1, y: 0, len: 1 },
            { x: 3, y: 0, len: 1 },
            { x: 0, y: 1, len: 1 },
            { x: 1, y: 1, len: 1 },
        ]);
    });

    test('empty query and no hit both yield no matches', () => {
        expect(findMatches(['abc'], '')).toEqual([]);
        expect(findMatches(['abc', 'def'], 'z')).toEqual([]);
    });

    test('case-insensitive matching folds both sides', () => {
        expect(findMatches(['AbC aBc'], 'abc', true)).toEqual([
            { x: 0, y: 0, len: 3 },
            { x: 4, y: 0, len: 3 },
        ]);
        expect(findMatches(['AbC'], 'abc')).toEqual([]);
    });
});

describe('urlRuns', () => {
    test('links an http run and trims sentence punctuation', () => {
        expect(urlRuns('see https://example.com/a?b=1, then go')).toEqual([
            { start: 4, end: 29, text: 'https://example.com/a?b=1' },
        ]);
    });

    test('an unbalanced closer is not part of the URL', () => {
        expect(urlRuns('(see http://x.test/p)')).toEqual([
            { start: 5, end: 20, text: 'http://x.test/p' },
        ]);
        expect(urlRuns('http://x.test/a_(b) end')[0]?.text).toBe('http://x.test/a_(b)');
    });

    test('plain text yields no runs', () => {
        expect(urlRuns('no links here, just words.')).toEqual([]);
    });
});

describe('sanitizeSavedTerms', () => {
    test('legacy pre-v2 entries survive with dead fields stripped', () => {
        const legacy = [
            {
                key: 'shell',
                title: 'shell',
                columns: 60,
                rows: 15,
                scale: 1,
                // Pre-v2 shape: centre-based offset plus dead fields.
                offset: [100, 200],
                center: [100, 200],
                width: 480,
                junk: true,
            },
        ];
        expect(sanitizeSavedTerms(legacy)).toEqual([
            {
                key: 'shell',
                title: 'shell',
                columns: 60,
                rows: 15,
                scale: 1,
                offset: [100, 200],
            },
        ]);
    });

    test('entries missing usable fields are dropped, valid ones kept', () => {
        const mixed = [
            { key: 'broken', title: 'broken' },
            { key: 'ok', title: 'ok', columns: 40, rows: 10, scale: 1.2, offset: [0, 0], panelSide: 'left' },
            'garbage',
            null,
            { key: 'bad-offset', title: 'x', columns: 40, rows: 10, scale: 1, offset: 'no' },
        ];
        expect(sanitizeSavedTerms(mixed)).toEqual([
            {
                key: 'ok',
                title: 'ok',
                columns: 40,
                rows: 10,
                scale: 1.2,
                offset: [0, 0],
                panelSide: 'left',
            },
        ]);
    });

    test('a parked satellite offset survives; a malformed one is dropped', () => {
        const base = { key: 'ok', title: 'ok', columns: 40, rows: 10, scale: 1, offset: [0, 0] };
        expect(sanitizeSavedTerms([{ ...base, panelOffset: [12, -30] }])?.[0]?.panelOffset).toEqual(
            [12, -30],
        );
        expect(sanitizeSavedTerms([{ ...base, panelOffset: [12] }])?.[0]?.panelOffset).toBeUndefined();
        expect(
            sanitizeSavedTerms([{ ...base, panelOffset: ['x', 1] }])?.[0]?.panelOffset,
        ).toBeUndefined();
    });

    test('duplicate and colon-bearing keys are dropped, first wins', () => {
        const base = { title: 'ok', columns: 40, rows: 10, scale: 1, offset: [0, 0] };
        const terms = sanitizeSavedTerms([
            { ...base, key: 'ok', panelOffset: [1, 2] },
            { ...base, key: 'ok', title: 'second' },
            { ...base, key: 'has:colon' },
        ]);
        expect(terms).toHaveLength(1);
        expect(terms?.[0]).toMatchObject({ key: 'ok', title: 'ok', panelOffset: [1, 2] });
    });

    test('out-of-range grids clamp to the mirror bounds', () => {
        const [term] = sanitizeSavedTerms([
            { key: 'big', title: 'big', columns: 9999, rows: 999, scale: 99, offset: [0, 0] },
        ])!;
        expect(term).toMatchObject({ columns: 400, rows: 200, scale: 2.5 });
    });

    test('command, args and titleCustom survive; junk in them is stripped', () => {
        const [term] = sanitizeSavedTerms([
            {
                key: 'py',
                title: 'py',
                columns: 68,
                rows: 20,
                scale: 1,
                offset: [0, 0],
                command: '/usr/bin/python3',
                args: ['-u', 42, null],
                titleCustom: true,
            },
        ])!;
        expect(term).toMatchObject({
            command: '/usr/bin/python3',
            args: ['-u'],
            titleCustom: true,
        });
        const [plain] = sanitizeSavedTerms([
            {
                key: 'sh',
                title: 'sh',
                columns: 68,
                rows: 20,
                scale: 1,
                offset: [0, 0],
                command: 42,
                args: 'nope',
                titleCustom: 'yes',
            },
        ])!;
        expect(plain).toMatchObject({ key: 'sh' });
        expect(plain?.command).toBeUndefined();
        expect(plain?.args).toBeUndefined();
        expect(plain?.titleCustom).toBeUndefined();
    });

    test('non-array and all-invalid values yield undefined', () => {
        expect(sanitizeSavedTerms('nope')).toBeUndefined();
        expect(sanitizeSavedTerms(null)).toBeUndefined();
        expect(sanitizeSavedTerms([{ key: 1 }])).toBeUndefined();
    });
});
