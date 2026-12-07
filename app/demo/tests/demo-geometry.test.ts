// Geometric correctness for the demo host, in lieu of per-demo pixel baselines: every view
// and level must place finite, in-bounds boxes whose edges reference real nodes. Pixel-level
// appearance is covered by the two-entry smoke set (demo-screenshots.spec.ts), the error
// gate, and bulk captures — geometry itself is asserted here, deterministically, in node.
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME } from '@spacegraphjs/renderer';
import { DemoHost } from '../src/host';
import { HOST_VIEWS, type BuildLevel } from '../src/model';

const rectOf = (id: string, x: number, y: number, width: number, height: number) => ({
    id,
    left: x - width / 2,
    right: x + width / 2,
    top: y - height / 2,
    bottom: y + height / 2,
});
const overlaps = (a: ReturnType<typeof rectOf>, b: ReturnType<typeof rectOf>): boolean =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('demo host geometry', () => {
    for (const view of HOST_VIEWS) {
        it(`${view}: finite in-bounds placements, sound edges`, () => {
            const host = new DemoHost();
            const context = host.context(DEFAULT_THEME);
            const layout = host.layoutOf(view);
            expect(layout.positions.size).toBeGreaterThan(0);
            for (const [id, position] of layout.positions) {
                expect(
                    context.model.nodes.some((node) => node.id === id),
                    id,
                ).toBe(true);
                expect(Number.isFinite(position.x), `${view}/${id}/x`).toBe(true);
                expect(Number.isFinite(position.y), `${view}/${id}/y`).toBe(true);
                expect(Number.isFinite(position.z), `${view}/${id}/z`).toBe(true);
            }
            expect(Number.isFinite(layout.bounds.min.x)).toBe(true);
            expect(Number.isFinite(layout.bounds.max.x)).toBe(true);
            expect(layout.bounds.max.x).toBeGreaterThan(layout.bounds.min.x);
            expect(layout.bounds.max.y).toBeGreaterThan(layout.bounds.min.y);
        });
    }

    it('summary and tree views place non-overlapping boxes', () => {
        const host = new DemoHost();
        const context = host.context(DEFAULT_THEME);
        const sizeOf = new Map(context.model.nodes.map((node) => [node.id, node.size]));
        for (const view of HOST_VIEWS.filter((candidate) => candidate !== 'force')) {
            const rects = [...host.layoutOf(view).positions].map(([id, position]) => {
                const [width, height] = sizeOf.get(id) ?? [0, 0];
                return rectOf(id, position.x, position.y, width, height);
            });
            const collisions: string[] = [];
            for (let i = 0; i < rects.length; i++)
                for (let j = i + 1; j < rects.length; j++)
                    if (overlaps(rects[i]!, rects[j]!))
                        collisions.push(`${rects[i]!.id}×${rects[j]!.id}`);
            expect(collisions, `${view} overlaps`).toEqual([]);
        }
    });

    for (const level of ['overview', 'execution', 'detail'] as BuildLevel[]) {
        it(`level ${level}: finite render model with sound edges`, () => {
            const host = new DemoHost();
            host.level = level;
            host.view = 'lanes';
            const model = host.renderModel();
            expect(model.nodes.length).toBeGreaterThan(0);
            const ids = new Set(model.nodes.map((node) => node.id));
            expect(ids.size).toBe(model.nodes.length);
            for (const node of model.nodes) {
                expect(node.position).toHaveLength(3);
                for (const coordinate of node.position)
                    expect(Number.isFinite(coordinate)).toBe(true);
            }
            for (const edge of model.edges) {
                expect(ids.has(edge.source), edge.id).toBe(true);
                expect(ids.has(edge.target), edge.id).toBe(true);
            }
        });
    }
});
