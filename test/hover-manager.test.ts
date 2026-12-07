// SpaceGraphJS - HoverManager per-pointer tests
// Simultaneous pointers (mouse + pen + touch fingers) track hover targets
// independently; node side effects are refcounted across pointers.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { HoverManager } from '../src/plugins/interaction/HoverManager';

function fakeNode(id: string) {
    return {
        id,
        position: new THREE.Vector3(),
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

describe('HoverManager per-pointer hover', () => {
    it('tracks different nodes for simultaneous pointers', () => {
        const { sg, hover } = createManager();
        const a = fakeNode('a');
        const b = fakeNode('b');

        hover.updateHover(a, null, { pointerId: 1 });
        hover.updateHover(b, null, { pointerId: 2 });

        expect(hover.getHoveredNode()).toBe(b);
        expect(emitted(sg, 'node:pointerenter').map((p: any) => p.pointerId)).toEqual([1, 2]);
        expect(a.object.scale.multiplyScalar).toHaveBeenCalledTimes(1);
        expect(b.object.scale.multiplyScalar).toHaveBeenCalledTimes(1);
    });

    it('refcounts node side effects when two pointers share a node', () => {
        const { sg, hover } = createManager();
        const node = fakeNode('shared');

        hover.updateHover(node, null, { pointerId: 1 });
        hover.updateHover(node, null, { pointerId: 2 });

        // Scaled/state/callback fire once; the event fires per pointer.
        expect(node.object.scale.multiplyScalar).toHaveBeenCalledTimes(1);
        expect(node.setControlState).toHaveBeenCalledTimes(1);
        expect(node.callbacks.onPointerEnter).toHaveBeenCalledTimes(1);
        expect(emitted(sg, 'node:pointerenter')).toHaveLength(2);

        hover.clearPointer(1);
        expect(node.object.scale.divideScalar).not.toHaveBeenCalled();
        expect(node.callbacks.onPointerLeave).not.toHaveBeenCalled();
        expect(hover.getHoveredNode()).toBe(node);

        hover.clearPointer(2);
        expect(node.object.scale.divideScalar).toHaveBeenCalledTimes(1);
        expect(node.callbacks.onPointerLeave).toHaveBeenCalledTimes(1);
        expect(hover.getHoveredNode()).toBeNull();
    });

    it('passes the originating event through and clears one pointer only', () => {
        const { hover } = createManager();
        const a = fakeNode('a');
        const b = fakeNode('b');
        const event = { pointerId: 7 } as any;

        hover.updateHover(a, null, { pointerId: 7, event });
        hover.updateHover(b, null, { pointerId: 8 });

        hover.clearPointer(7);
        expect(hover.getHoveredNode()).toBe(b);
    });

    it('legacy calls without a pointer land on pointer 0 and clear() empties all', () => {
        const { sg, hover } = createManager();
        const a = fakeNode('a');
        const b = fakeNode('b');

        hover.updateHover(a, null);
        hover.updateHover(b, null, { pointerId: 3 });
        expect(hover.getHoveredNode()).toBe(b);

        hover.clear();
        expect(hover.getHoveredNode()).toBeNull();
        expect(emitted(sg, 'node:pointerleave').map((p: any) => p.pointerId)).toEqual([0, 3]);
    });

    it('moving a pointer between nodes leaves the old target for that pointer only', () => {
        const { sg, hover } = createManager();
        const a = fakeNode('a');
        const b = fakeNode('b');

        hover.updateHover(a, null, { pointerId: 1 });
        hover.updateHover(b, null, { pointerId: 1 });

        expect(emitted(sg, 'node:pointerleave').map((p: any) => p.node.id)).toEqual(['a']);
        expect(a.object.scale.divideScalar).toHaveBeenCalledTimes(1);
        expect(hover.getHoveredNode()).toBe(b);
    });
});
