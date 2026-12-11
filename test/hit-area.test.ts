// @vitest-environment jsdom
// SpaceGraphJS - hit-area resolution + HoverManager area attribution
// Areas are node-local rects tested before the node body (last declared wins);
// the winning area rides pointerenter/leave as areaId per pointer. Areas may
// also extend past the mesh: the node's content plane is tested on a miss.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { hitAreaAt } from '../src/nodes/hitArea';
import { HoverManager } from '../src/plugins/interaction/HoverManager';
import type { HitArea } from '../src/types';

const AREAS: readonly HitArea[] = [
    { id: 'head', x: -100, y: 30, width: 200, height: 20 },
    { id: 'grip', x: 80, y: -50, width: 20, height: 20, act: 'resize' },
    { id: 'corner-chip', x: 85, y: -45, width: 10, height: 10 },
];

describe('hitAreaAt', () => {
    it('resolves the area containing the point, inclusive of the minimum corner', () => {
        expect(hitAreaAt(AREAS, { x: -100, y: 30 })?.id).toBe('head');
        expect(hitAreaAt(AREAS, { x: 0, y: 40 })?.id).toBe('head');
        expect(hitAreaAt(AREAS, { x: 82, y: -32 })?.id).toBe('grip');
    });

    it('lets the last declared area win where areas overlap', () => {
        expect(hitAreaAt(AREAS, { x: 90, y: -40 })?.act).toBeUndefined();
        expect(hitAreaAt(AREAS, { x: 90, y: -40 })?.id).toBe('corner-chip');
    });

    it('answers undefined outside every area and for area-less nodes', () => {
        expect(hitAreaAt(AREAS, { x: 0, y: 0 })).toBeUndefined();
        expect(hitAreaAt(AREAS, { x: -101, y: 40 })).toBeUndefined();
        expect(hitAreaAt(undefined, { x: 0, y: 40 })).toBeUndefined();
        expect(hitAreaAt([], { x: 0, y: 40 })).toBeUndefined();
    });
});

function fakeNode(id: string) {
    return {
        id,
        object: {
            scale: {
                multiplyScalar: vi.fn(),
                divideScalar: vi.fn(),
            },
        },
        scalesOnHover: true,
        setControlState: vi.fn(),
        callbacks: {
            onPointerEnter: vi.fn(),
            onPointerLeave: vi.fn(),
        },
        data: {},
    } as any;
}

function createManager() {
    const sg = { events: { emit: vi.fn() } } as any;
    return { sg, hover: new HoverManager(sg) };
}

const emitted = (sg: any, type: string) =>
    sg.events.emit.mock.calls.filter(([name]: [string]) => name === type).map(([, p]: any) => p);

describe('HoverManager hit-area attribution', () => {
    it('carries areaId on pointerenter and the leaving area on pointerleave', () => {
        const { sg, hover } = createManager();
        const node = fakeNode('n1');

        hover.updateNodeHover(node, { pointerId: 1, areaId: 'grip' });
        expect(emitted(sg, 'node:pointerenter')[0].areaId).toBe('grip');
        expect(hover.getHoveredAreaId(1)).toBe('grip');

        hover.updateNodeHover(null, { pointerId: 1 });
        expect(emitted(sg, 'node:pointerleave')[0].areaId).toBe('grip');
        expect(hover.getHoveredAreaId(1)).toBeUndefined();
    });

    it('re-emits pointerenter on an area change without refiring node side effects', () => {
        const { sg, hover } = createManager();
        const node = fakeNode('n1');

        hover.updateNodeHover(node, { pointerId: 1, areaId: 'head' });
        hover.updateNodeHover(node, { pointerId: 1, areaId: 'grip' });

        expect(emitted(sg, 'node:pointerenter').map((p: any) => p.areaId)).toEqual([
            'head',
            'grip',
        ]);
        expect(node.object.scale.multiplyScalar).toHaveBeenCalledTimes(1);
        expect(node.callbacks.onPointerEnter).toHaveBeenCalledTimes(1);
        expect(emitted(sg, 'node:pointerleave')).toHaveLength(0);

        // Same area again: no further event.
        hover.updateNodeHover(node, { pointerId: 1, areaId: 'grip' });
        expect(emitted(sg, 'node:pointerenter')).toHaveLength(2);
    });

    it('tracks areas independently per pointer', () => {
        const { hover } = createManager();
        const a = fakeNode('a');
        const b = fakeNode('b');

        hover.updateNodeHover(a, { pointerId: 1, areaId: 'head' });
        hover.updateNodeHover(b, { pointerId: 2, areaId: 'grip' });

        expect(hover.getHoveredAreaId(1)).toBe('head');
        expect(hover.getHoveredAreaId(2)).toBe('grip');
        expect(hover.getHoveredAreaId()).toBe('grip');
    });

    it('omits areaId from payloads for body hovers', () => {
        const { sg, hover } = createManager();
        const node = fakeNode('n1');

        hover.updateNodeHover(node, { pointerId: 1 });
        expect(emitted(sg, 'node:pointerenter')[0]).not.toHaveProperty('areaId');
        expect(hover.getHoveredAreaId(1)).toBeUndefined();
    });
});

const OVERHANG_AREAS: readonly HitArea[] = [
    ...AREAS,
    { id: 'tab', x: 350, y: 250, width: 100, height: 80, act: 'resize' },
];

const rayAt = (x: number, y: number, fromPositiveZ = true) =>
    new THREE.Raycaster(
        new THREE.Vector3(x, y, fromPositiveZ ? 100 : -100),
        new THREE.Vector3(0, 0, fromPositiveZ ? -1 : 1),
    );

describe('Node.hitTest outside-mesh areas', () => {
    const shapeNode = async (areas: readonly HitArea[]) => {
        const { ShapeNode } = await import('../src/nodes/ShapeNode');
        const node = new ShapeNode(undefined, {
            id: 'shape-1',
            type: 'ShapeNode',
            position: [0, 0, 0],
            data: { hitAreas: areas },
        } as any);
        node.object.updateMatrixWorld(true);
        return node;
    };

    it('hits an area extending past the mesh through the content plane', async () => {
        const node = await shapeNode(OVERHANG_AREAS);
        const hit = node.hitTest(rayAt(400, 290));
        expect(hit?.surface).toBe(node);
        expect(hit && node.hitAreaAt(hit.localPoint)?.id).toBe('tab');
        expect(hit!.localPoint.x).toBeCloseTo(400);
        expect(hit!.localPoint.y).toBeCloseTo(290);
    });

    it('misses outside every area, from behind the plane, and when invisible', async () => {
        const node = await shapeNode(OVERHANG_AREAS);
        expect(node.hitTest(rayAt(400, 100))).toBeNull();
        expect(node.hitTest(rayAt(400, 290, false))).toBeNull();
        node.visible = false;
        expect(node.hitTest(rayAt(400, 290))).toBeNull();
    });

    it('resolves widget overhangs past the widget mesh', async () => {
        const { ButtonNode } = await import('../src/nodes/ButtonNode');
        const button = new ButtonNode(undefined, {
            id: 'btn',
            type: 'ButtonNode',
            position: [0, 0, 0],
            data: {
                label: 'Run',
                width: 100,
                height: 40,
                hitAreas: [{ id: 'pad', x: 50, y: -20, width: 80, height: 40 }],
            },
        } as any);
        button.object.updateMatrixWorld(true);
        const hit = button.hitTest(rayAt(90, 0));
        expect(hit && button.hitAreaAt(hit.localPoint)?.id).toBe('pad');
    });
});

describe('Node.hitAreaAt', () => {
    it('resolves against the node data areas', async () => {
        const { ShapeNode } = await import('../src/nodes/ShapeNode');
        const node = new ShapeNode(undefined, {
            id: 'shape-1',
            type: 'ShapeNode',
            position: [0, 0, 0],
            data: { hitAreas: AREAS },
        } as any);
        expect(node.hitAreaAt({ x: 90, y: -40 })?.id).toBe('corner-chip');
        expect(node.hitAreaAt({ x: 0, y: 0 })).toBeUndefined();
        expect(new THREE.Vector3().x).toBe(0);
    });
});

describe('InteractionRaycaster area claims', () => {
    const fakeSurface = (id: string, distance: number, areaId?: string) => {
        const node = {
            id,
            hitTest: () =>
                ({
                    surface: node,
                    point: new THREE.Vector3(0, 0, 0),
                    localPoint: new THREE.Vector3(0, 0, 0),
                    distance,
                }) as any,
            hitAreaAt: () => (areaId ? ({ id: areaId } as HitArea) : undefined),
        } as any;
        return node;
    };

    it('lets a near behind-area claim the point over a closer area-less hit', async () => {
        const { InteractionRaycaster } = await import('../src/plugins/interaction/RaycasterHelper');
        const sg = {
            graph: {
                nodes: new Map([
                    ['screen', fakeSurface('screen', 100)],
                    ['frame', fakeSurface('frame', 100.5, 'resize')],
                ]),
            },
            renderer: {
                renderer: { domElement: document.createElement('canvas') },
                camera: (() => {
                    const camera = new THREE.PerspectiveCamera();
                    camera.position.set(0, 0, 1000);
                    camera.lookAt(0, 0, 0);
                    camera.updateMatrixWorld(true);
                    return camera;
                })(),
            },
        } as any;
        const hit = new InteractionRaycaster(sg).raycastNode();
        expect(hit?.node.id).toBe('frame');
        expect(hit?.areaId).toBe('resize');
    });

    it('keeps the closest hit when no area claims the point', async () => {
        const { InteractionRaycaster } = await import('../src/plugins/interaction/RaycasterHelper');
        const mk = (nodes: [string, unknown][]) => {
            const camera = new THREE.PerspectiveCamera();
            camera.position.set(0, 0, 1000);
            camera.lookAt(0, 0, 0);
            camera.updateMatrixWorld(true);
            return new InteractionRaycaster({
                graph: { nodes: new Map(nodes) },
                renderer: {
                    renderer: { domElement: document.createElement('canvas') },
                    camera,
                },
            } as any);
        };
        const body = mk([
            ['screen', fakeSurface('screen', 100)],
            ['frame', fakeSurface('frame', 100.5)],
        ]).raycastNode();
        expect(body?.node.id).toBe('screen');
        expect(body?.areaId).toBeUndefined();
        const far = mk([
            ['screen', fakeSurface('screen', 100)],
            ['frame', fakeSurface('frame', 105, 'resize')],
        ]).raycastNode();
        expect(far?.node.id).toBe('screen');
        expect(far?.areaId).toBeUndefined();
    });
});
