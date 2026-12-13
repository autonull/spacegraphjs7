import { describe, expect, test } from 'vitest';
import { sanitizeSavedTerms } from '../src/workspace';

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
            {
                key: 'ok',
                title: 'ok',
                columns: 40,
                rows: 10,
                scale: 1.2,
                offset: [0, 0],
                panelSide: 'left',
            },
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
        expect(
            sanitizeSavedTerms([{ ...base, panelOffset: [12] }])?.[0]?.panelOffset,
        ).toBeUndefined();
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
        // A loaded value clamps to the interactive bounds, not the mirror's.
        expect(term).toMatchObject({ columns: 180, rows: 60, scale: 1.9 });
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

    test('a background worker flag survives; other values do not', () => {
        const base = {
            key: 'logs',
            title: 'logs',
            columns: 84,
            rows: 16,
            scale: 1,
            offset: [0, 0],
        };
        expect(sanitizeSavedTerms([{ ...base, worker: true }])?.[0]?.worker).toBe(true);
        expect(sanitizeSavedTerms([{ ...base, worker: 'yes' }])?.[0]?.worker).toBeUndefined();
    });

    test('non-array and all-invalid values yield undefined', () => {
        expect(sanitizeSavedTerms('nope')).toBeUndefined();
        expect(sanitizeSavedTerms(null)).toBeUndefined();
        expect(sanitizeSavedTerms([{ key: 1 }])).toBeUndefined();
    });
});
