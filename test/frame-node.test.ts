// @vitest-environment jsdom
// SpaceGraphJS - FrameNode chrome plate: layout-generated hit areas, pip,
// grip overhang past the mesh, and spec-update redraws.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FrameNode } from '../src/nodes/FrameNode';
import type { HitArea } from '../src/types';

const frame = (data: Record<string, unknown> = {}) => {
    const node = new FrameNode(undefined, {
        id: 'win:frame',
        type: 'FrameNode',
        label: 'Window',
        position: [0, 0, 0],
        data: {
            width: 200,
            height: 100,
            headH: 24,
            title: 'Window',
            left: [{ type: 'chip', id: 'size', text: '80×24', tone: 'muted' }],
            right: [
                { type: 'button', act: 'panel', label: '⚙', ariaLabel: 'Toggle panel' },
                { type: 'button', act: 'close', label: '×', ariaLabel: 'Close' },
            ],
            ...data,
        },
    } as any);
    node.object.updateMatrixWorld(true);
    return node;
};

const areasOf = (node: FrameNode): HitArea[] =>
    (node.data as { hitAreas?: HitArea[] }).hitAreas ?? [];

describe('FrameNode hit areas', () => {
    it('generates move, button, and resize areas from the layout', () => {
        const node = frame();
        const areas = areasOf(node);
        expect(areas.map((area) => area.id)).toEqual(['move', 'panel', 'close', 'resize']);
        const close = areas.find((area) => area.id === 'close')!;
        expect(close).toMatchObject({
            act: 'close',
            role: 'button',
            tabIndex: 0,
            affordance: 'activate',
        });
        expect(close.x).toBeGreaterThan(0);
        // The move area is the whole head strip (total height 124, centred).
        const move = areas.find((area) => area.id === 'move')!;
        expect(move).toMatchObject({ y: 62 - 24, height: 24, act: 'move', affordance: 'move' });
        expect(areas.find((area) => area.id === 'resize')).toMatchObject({
            affordance: 'resize',
        });
        expect(node.hitAreaAt({ x: close.x + 1, y: close.y + 1 })?.id).toBe('close');
        expect(node.hitAreaAt({ x: 0, y: 0 })).toBeUndefined();
    });

    it('hits the grip overhang past the mesh corner', () => {
        const node = frame();
        const raycaster = new THREE.Raycaster(
            new THREE.Vector3(104, -58, 100),
            new THREE.Vector3(0, 0, -1),
        );
        const hit = node.hitTest(raycaster);
        expect(hit).not.toBeNull();
        expect(hit && node.hitAreaAt(hit.localPoint)?.id).toBe('resize');
    });

    it('adds a pip area only when a pip is present', () => {
        expect(areasOf(frame()).some((area) => area.id === 'pip')).toBe(false);
        const node = frame({ pip: { tone: 'back', text: '↑12' } });
        const pip = areasOf(node).find((area) => area.id === 'pip')!;
        expect(pip).toMatchObject({ act: 'pip', role: 'button' });
        expect(pip.x + pip.width).toBeLessThanOrEqual(100);
    });

    it('skips the redraw when a spec update changes nothing', () => {
        const node = frame();
        const canvas = node.canvas;
        node.updateSpec({ data: { title: 'Window' } as any });
        expect(node.canvas).toBe(canvas);
        node.updateSpec({ data: { title: 'Renamed' } as any });
        // Same-size redraws repaint in place (texture version bump).
        expect(node.canvas).toBe(canvas);
    });

    it('toggles head visibility by mesh, without repainting', () => {
        const node = frame();
        const headMesh = node.object.children.find(
            (child) =>
                (child as THREE.Mesh<THREE.PlaneGeometry>).geometry?.parameters?.height === 24,
        )!;
        expect(headMesh.visible).toBe(false);
        node.updateSpec({ data: { focused: true } as any });
        expect(headMesh.visible).toBe(true);
    });

    it('regenerates areas on spec update', () => {
        const node = frame();
        node.updateSpec({
            data: {
                right: [{ type: 'button', act: 'close', label: '×' }],
            } as any,
        });
        expect(areasOf(node).map((area) => area.id)).toEqual(['move', 'close', 'resize']);
    });
});
