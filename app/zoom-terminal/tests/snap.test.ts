import { describe, expect, test } from 'vitest';
import { guideQuads, snapTo, type SnapTolerance } from '../src/snap';
import type { Rect } from '../src/util';

const tolerance: SnapTolerance = { x: 8, y: 8 };
const box = (x: number, y: number, width = 100, height = 60): Rect => ({
    x,
    y,
    width,
    height,
});
const edge = (): Rect => ({ x: 500, y: 300, width: 120, height: 80 });

describe('snapTo', () => {
    test('pulls a within-tolerance edge flush and marks the line', () => {
        const snap = snapTo(box(404, 300, 90), [edge()], tolerance);
        expect(snap.dx).toBe(6);
        expect(snap.dy).toBe(0);
        expect(snap.guides).toEqual([
            { axis: 'x', at: 500, from: 300, to: 380 },
            { axis: 'y', at: 300, from: 410, to: 620 },
        ]);
    });

    test('ignores a target beyond the tolerance', () => {
        expect(snapTo(box(300, 100), [edge()], tolerance)).toEqual({
            dx: 0,
            dy: 0,
            guides: [],
        });
    });

    test('aligns both axes and keeps the nearest edge', () => {
        const snap = snapTo(box(394, 328), [edge()], tolerance);
        expect(snap.dx).toBe(6);
        expect(snap.dy).toBe(-8);
        expect(snap.guides.map((guide) => [guide.axis, guide.at])).toEqual([
            ['x', 500],
            ['y', 380],
        ]);
    });

    test('snaps centres, not only outer edges', () => {
        const snap = snapTo(box(143, 143, 10, 10), [box(100, 100, 100, 100)], tolerance);
        expect(snap).toMatchObject({ dx: 2, dy: 2 });
        expect(snap.guides.map((guide) => guide.at)).toEqual([150, 150]);
    });

    test('marks the span across every aligned box', () => {
        const snap = snapTo(box(404, 300, 90), [edge(), box(500, 500)], tolerance);
        expect(snap.guides[0]).toEqual({ axis: 'x', at: 500, from: 300, to: 560 });
    });

    test('turns guides into one-screen-pixel overlay quads', () => {
        expect(
            guideQuads(
                [
                    { axis: 'x', at: 500, from: 300, to: 380 },
                    { axis: 'y', at: 300, from: 500, to: 620 },
                ],
                2,
                '#abc',
            ),
        ).toEqual([
            { x: 499, y: 300, width: 2, height: 80, fill: '#abc' },
            { x: 500, y: 299, width: 120, height: 2, fill: '#abc' },
        ]);
    });
});
