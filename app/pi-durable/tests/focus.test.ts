import { describe, expect, it } from 'vitest';
import { focusDistances, focusRingLens } from '../src/focus';

describe('focus rings', () => {
    it('measures undirected distance from the root', () => {
        const distances = focusDistances(
            ['a', 'b', 'c', 'd'],
            [
                { source: 'a', target: 'b' },
                { source: 'b', target: 'c' },
                { source: 'x', target: 'd' },
            ],
            'a',
            2,
        );
        expect([...distances]).toEqual([
            ['a', 0],
            ['b', 1],
            ['c', 2],
        ]);
    });

    it('keeps every id and mutes only the outside', () => {
        const octaves = new Map([
            ['a', 3],
            ['b', 2],
            ['d', 2],
        ]);
        const weights = new Map([
            ['a', 0.5],
            ['b', 0.1],
            ['d', 0.4],
        ]);
        const lens = focusRingLens(
            octaves,
            weights,
            new Map([
                ['a', 0],
                ['b', 1],
            ]),
            2,
        );
        expect([...lens.octaves.keys()]).toEqual(['a', 'b', 'd']);
        expect(lens.muted.has('d')).toBe(true);
        expect(lens.muted.has('a')).toBe(false);
        expect(lens.weights.get('a')!).toBeGreaterThan(0.5);
        expect(lens.weights.get('a')!).toBeGreaterThan(lens.weights.get('b')!);
    });
});
