import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { createArrowheads, updateArrowheads } from '../src/edges/EdgeArrowheads';

describe('edge arrowheads', () => {
    it('pulls the arrow back from the target without overshooting a short edge', () => {
        const pair = createArrowheads(
            { arrowhead: 'target', arrowheadInset: 600, arrowheadSize: 20 },
            'edge:1',
            0,
            1,
        );
        const target = new Vector3(100, 0, 0);
        updateArrowheads(pair, undefined, new Vector3(0, 0, 0), target);
        expect(pair.target!.position.x).toBeCloseTo(50);
    });

    it('honours a small inset on a long edge', () => {
        const pair = createArrowheads(
            { arrowhead: 'target', arrowheadInset: 10, arrowheadSize: 20 },
            'edge:2',
            0,
            1,
        );
        const target = new Vector3(100, 0, 0);
        updateArrowheads(pair, undefined, new Vector3(0, 0, 0), target);
        expect(pair.target!.position.x).toBeCloseTo(90);
    });
});
