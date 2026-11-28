import { describe, expect, it } from 'vitest';
import { groupFrame } from 'spacegraphjs/layout';

const items = [
    { id: 'a', position: [0, 0, 0] as const, size: [10, 10] as const },
    { id: 'b', position: [20, 10, 0] as const, size: [10, 10] as const },
];

describe('groupFrame', () => {
    it('frames selected items with caller-owned padding and a stable id', () => {
        expect(groupFrame(items, ['a', 'b'], { id: 'team', padding: [4, 2] })).toEqual({
            id: 'team',
            members: ['a', 'b'],
            position: [10, 5, 0],
            size: [34, 22],
        });
    });

    it('ignores unknown ids and returns undefined for an empty selection', () => {
        expect(groupFrame(items, ['missing'])).toBeUndefined();
        expect(groupFrame(items, ['a', 'missing'])?.members).toEqual(['a']);
    });
});
