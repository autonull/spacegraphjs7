// @vitest-environment jsdom
// SpaceGraphJS - PlateNode chrome plate: layout-generated hit areas for
// head/title/buttons/rows/foot, body backdrop, and spec-update redraws.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PlateNode } from '../src/nodes/PlateNode';
import type { HitArea } from '../src/types';

const plate = (data: Record<string, unknown> = {}) => {
    const node = new PlateNode(undefined, {
        id: 'win:panel',
        type: 'PlateNode',
        label: 'Window controls',
        position: [0, 0, 0],
        data: {
            width: 200,
            height: 150,
            title: 'Window controls',
            titleAct: 'rename',
            headItems: [{ act: 'hide', label: '×', ariaLabel: 'Hide panel' }],
            rows: [
                {
                    items: [
                        { type: 'label', text: 'Font' },
                        { type: 'button', act: 'font-down', label: '−' },
                        { type: 'output', text: '1.00×' },
                        { type: 'button', act: 'font-up', label: '+' },
                    ],
                },
            ],
            foot: [
                { type: 'button', act: 'side', label: 'Side', flex: 1 },
                { type: 'button', act: 'fit', label: 'Fit', flex: 1 },
            ],
            ...data,
        },
    } as any);
    node.object.updateMatrixWorld(true);
    return node;
};

const areasOf = (node: PlateNode): HitArea[] =>
    (node.data as { hitAreas?: HitArea[] }).hitAreas ?? [];

describe('PlateNode hit areas', () => {
    it('generates body, head, title, head-button, row-button, and foot areas', () => {
        const node = plate();
        const areas = areasOf(node);
        expect(areas.map((area) => area.id)).toEqual([
            'body',
            'head',
            'title',
            'hide',
            'font-down',
            'font-up',
            'side',
            'fit',
        ]);
        expect(areas[0]).toMatchObject({ x: -100, y: -75, width: 200, height: 150, act: 'body' });
        const title = areas.find((area) => area.id === 'title')!;
        expect(title).toMatchObject({ act: 'rename', role: 'button', tabIndex: 0 });
        const up = areas.find((area) => area.id === 'font-up')!;
        expect(up).toMatchObject({ act: 'font-up', role: 'button', ariaLabel: '+' });
        expect(node.hitAreaAt({ x: up.x + 1, y: up.y + 1 })?.id).toBe('font-up');
        // A point on empty body wins only the backdrop area.
        expect(node.hitAreaAt({ x: 0, y: -70 })?.id).toBe('body');
        // Later areas win over the head strip they sit in.
        const hide = areas.find((area) => area.id === 'hide')!;
        expect(node.hitAreaAt({ x: hide.x + 1, y: hide.y + 1 })?.id).toBe('hide');
    });

    it('lays flex rows and wide keys across the body', () => {
        const node = plate({
            title: undefined,
            titleAct: undefined,
            headItems: [],
            rows: [
                {
                    flex: 1,
                    items: [
                        { type: 'button', act: 'a', label: 'a', flex: 1 },
                        { type: 'button', act: 'Space', label: '␣', flex: 5 },
                    ],
                },
            ],
            foot: undefined,
        });
        const a = areasOf(node).find((area) => area.id === 'a')!;
        const space = areasOf(node).find((area) => area.id === 'Space')!;
        expect(space.width).toBeGreaterThan(a.width * 3);
        expect(a.x).toBeLessThan(space.x);
        expect(space.x + space.width).toBeLessThanOrEqual(100);
    });

    it('skips the redraw when a spec update changes nothing', () => {
        const node = plate();
        const canvas = node.canvas;
        node.updateSpec({ data: { title: 'Window controls' } } as any);
        expect(node.canvas).toBe(canvas);
        node.updateSpec({ data: { title: 'Renamed' } } as any);
        expect(node.canvas).not.toBe(canvas);
    });

    it('regenerates areas on spec update', () => {
        const node = plate();
        node.updateSpec({
            data: { foot: [{ type: 'button', act: 'reset', label: 'Reset', flex: 1 }] },
        } as any);
        expect(areasOf(node).map((area) => area.id)).toContain('reset');
        expect(areasOf(node).map((area) => area.id)).not.toContain('side');
    });

    it('hit-tests through the mesh raycast path', () => {
        const node = plate();
        const up = areasOf(node).find((area) => area.id === 'font-up')!;
        const raycaster = new THREE.Raycaster(
            new THREE.Vector3(up.x + up.width / 2, up.y + up.height / 2, 100),
            new THREE.Vector3(0, 0, -1),
        );
        const hit = node.hitTest(raycaster);
        expect(hit).not.toBeNull();
        expect(hit && node.hitAreaAt(hit.localPoint)?.id).toBe('font-up');
    });
});
