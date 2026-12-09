import { describe, expect, it } from 'vitest';
import { mountSurfaces, topOf, type Surface } from '../src/surfaces';

/** Screen y grows downward; world y grows upward. */
const host = {
    project: ([x, y]: readonly [number, number, number]) => ({ x: 10 + x * 2, y: 100 - y * 2 }),
    pxPerUnit: () => ({ sx: 2, sy: -2 }),
};

const world = (overrides: Partial<Surface> = {}): Surface => ({
    key: 'shell',
    kind: 'terminal',
    home: 'world',
    world: { x: 0, y: 0, width: 100, height: 50 },
    columns: 10,
    rows: 5,
    scale: 1,
    cellW: 10,
    cellH: 10,
    ...overrides,
});

const screen = (overrides: Partial<Surface> = {}): Surface => ({
    key: 'pinned',
    kind: 'terminal',
    home: 'screen',
    world: { x: 0, y: 0, width: 100, height: 50 },
    screen: { left: 10, top: 20, width: 100, height: 50 },
    columns: 10,
    rows: 5,
    scale: 1,
    cellW: 10,
    cellH: 10,
    ...overrides,
});

describe('topOf', () => {
    it('is the first visible buffer row, and the screen when there is no history', () => {
        expect(topOf({ offset: 3, total: 20 })).toBe(17);
        expect(topOf({ offset: 20, total: 20 })).toBe(0);
        expect(topOf(undefined)).toBe(0);
    });
});

describe('surfaces', () => {
    it('resolves a cell on a world surface and projects its screen rect', () => {
        const surfaces = mountSurfaces(host);
        surfaces.sync([world()]);
        expect(surfaces.cellAt('shell', 80, 50)).toEqual({ x: 3, y: 2 });
        expect(surfaces.cellScreenRect('shell', 0, 0, 2, 2)).toEqual({
            left: 10,
            top: 0,
            width: 40,
            height: 40,
        });
        expect(surfaces.screen('shell')).toEqual({ left: 10, top: 0, width: 200, height: 100 });
        expect(surfaces.hit(80, 50)?.key).toBe('shell');
        expect(surfaces.hit(5, 50)).toBeUndefined();
    });

    it('resolves a cell on a screen surface without projecting it', () => {
        const surfaces = mountSurfaces(host);
        surfaces.sync([screen()]);
        expect(surfaces.cellAt('pinned', 45, 45)).toEqual({ x: 3, y: 2 });
        expect(surfaces.cellScreenRect('pinned', 0, 0, 2, 2)).toEqual({
            left: 10,
            top: 20,
            width: 20,
            height: 20,
        });
        expect(surfaces.screen('pinned')).toEqual({ left: 10, top: 20, width: 100, height: 50 });
        expect(surfaces.hit(45, 45)?.key).toBe('pinned');
        expect(surfaces.hit(45, 5)).toBeUndefined();
    });

    it('bounds the world surfaces and drops the ones that left', () => {
        const surfaces = mountSurfaces(host);
        surfaces.sync([
            world(),
            world({ key: 'logs', world: { x: 120, y: -20, width: 50, height: 40 } }),
        ]);
        expect(surfaces.worldBounds()).toEqual({ x: 0, y: -20, width: 170, height: 70 });
        surfaces.sync([]);
        expect(surfaces.keys()).toEqual([]);
        expect(surfaces.worldBounds()).toBeUndefined();
    });
});
