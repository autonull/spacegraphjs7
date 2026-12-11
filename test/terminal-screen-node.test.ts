// @vitest-environment jsdom
// SpaceGraphJS - TerminalScreenNode: canvas-texture glyph grid sized in
// world units, redrawn only when the screen content key changes.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TerminalScreenNode } from '../src/nodes/TerminalScreenNode';

const screen = (data: Record<string, unknown> = {}) => {
    const node = new TerminalScreenNode(undefined, {
        id: 'shell:screen',
        type: 'TerminalScreenNode',
        label: 'shell',
        position: [40, -32, 0],
        data: {
            width: 80,
            height: 64,
            cellWidth: 10,
            cellHeight: 16,
            fontSize: 13,
            fontFamily: 'ui-monospace, monospace',
            fingerprint: 'screen-a',
            rows: [
                {
                    y: 0,
                    runs: [
                        { start: 0, end: 2, text: 'hi', bg: '#ff0000' },
                        { start: 2, end: 3, text: '!', cursor: true },
                    ],
                },
                {
                    y: 1,
                    runs: [{ start: 0, end: 4, text: 'http', link: 'https://example.com/' }],
                },
            ],
            ...data,
        },
    } as any);
    node.object.updateMatrixWorld(true);
    return node;
};

describe('TerminalScreenNode', () => {
    it('sizes its canvas in world units at the fallback supersample', () => {
        const node = screen();
        expect(node.canvas.width).toBe(160);
        expect(node.canvas.height).toBe(128);
        expect(node.scalesOnHover).toBe(false);
        expect(node.focusable).toBe(false);
        expect(node.isDraggable()).toBe(false);
        node.dispose();
    });

    it('skips the redraw while the content fingerprint is unchanged', () => {
        const node = screen();
        const canvas = node.canvas;
        node.updateSpec({ data: { fingerprint: 'screen-a' } } as any);
        expect(node.canvas).toBe(canvas);
        node.updateSpec({ data: { fingerprint: 'screen-b' } } as any);
        expect(node.canvas).not.toBe(canvas);
        node.dispose();
    });

    it('rebuilds the plane when the screen size changes', () => {
        const node = screen();
        node.updateSpec({ data: { width: 160, fingerprint: 'screen-b' } } as any);
        expect(node.canvas.width).toBe(320);
        const geometry = (node.object.children[0] as THREE.Mesh).geometry as THREE.PlaneGeometry;
        expect(geometry.parameters.width).toBe(160);
        node.dispose();
    });

    it('hit-tests through the mesh raycast path', () => {
        const node = screen();
        const raycaster = new THREE.Raycaster(
            new THREE.Vector3(35, -45, 100),
            new THREE.Vector3(0, 0, -1),
        );
        expect(node.hitTest(raycaster)).not.toBeNull();
        node.dispose();
    });
});
