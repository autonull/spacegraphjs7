import { describe, expect, it } from 'vitest';
import { scaleAtFractal } from '../src/scale';

describe('scaleAtFractal', () => {
    it('maps the six continuum stops to the recorded rung vocabulary', () => {
        const expected = [
            [0, 'cosmos', 'dot', 0],
            [0.08, 'cosmos', 'chip', 1],
            [0.25, 'territory', 'chip', 2],
            [0.6, 'passage', 'card', 3],
            [1.2, 'fact', 'panel', 4],
            [3, 'grain', 'monument', 5],
        ] as const;

        for (const [zoom, rung, band, depth] of expected) {
            expect(scaleAtFractal(zoom)).toEqual({ rung, band, depth });
        }
    });

    it('is monotonic in depth across a continuous zoom sweep', () => {
        let previous = -1;
        for (let step = 0; step <= 1000; step += 1) {
            const depth = scaleAtFractal(-5 + step * 0.02).depth;
            expect(depth).toBeGreaterThanOrEqual(previous);
            previous = depth;
        }
        expect(previous).toBe(5);
    });

    it('is pure: the same zoom always yields the same landmarks', () => {
        expect(scaleAtFractal(0.61)).toEqual(scaleAtFractal(0.61));
    });
});
