import type { Points } from 'three';
import { describe, expect, it } from 'vitest';
import { ParticleNode } from '../src/nodes/ParticleNode';
import type { SpaceGraph } from '../src/SpaceGraph';

const fakeSg = () => ({ options: {} }) as unknown as SpaceGraph;

const node = (data: Record<string, unknown> = {}) =>
    new ParticleNode(fakeSg(), { id: 'p', type: 'ParticleNode', data });

describe('ParticleNode', () => {
    it('creates the requested particle count', () => {
        expect(node({ count: 25 }).particleCount).toBe(25);
        expect(node().particleCount).toBe(200);
        expect(node({ count: 0 }).particleCount).toBe(1);
    });

    it('is deterministic in (seed, time) and wraps inside the volume', () => {
        const a = node({ count: 10, seed: 7, spread: 100, speed: 10 });
        const b = node({ count: 10, seed: 7, spread: 100, speed: 10 });
        const other = node({ count: 10, seed: 8, spread: 100, speed: 10 });
        for (const t of [0, 0.5, 3.25, 100]) {
            expect(a.positionAt(3, t)).toEqual(b.positionAt(3, t));
            for (const axis of a.positionAt(3, t)) {
                expect(axis).toBeGreaterThanOrEqual(-50);
                expect(axis).toBeLessThanOrEqual(50);
            }
        }
        expect(a.positionAt(3, 1)).not.toEqual(other.positionAt(3, 1));
        expect(a.positionAt(3, 0)).not.toEqual(a.positionAt(3, 1));
    });

    it('setTime writes the pure positions into the geometry', () => {
        const p = node({ count: 4, seed: 3, spread: 80, speed: 5 });
        p.setTime(2);
        const values = (
            (p.object.children[0] as Points).geometry.getAttribute('position').array as Float32Array
        ).slice(0, 3);
        const expected = p.positionAt(0, 2);
        values.forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 5));
    });

    it('applyNodeSpec updates spread/speed live', () => {
        const p = node({ count: 4, seed: 3, spread: 80, speed: 5 });
        const before = p.positionAt(1, 1);
        p.updateSpec({ data: { spread: 40, speed: 20 } });
        expect(p.positionAt(1, 1)).not.toEqual(before);
        for (const axis of p.positionAt(1, 1)) expect(Math.abs(axis)).toBeLessThanOrEqual(20);
    });
});
