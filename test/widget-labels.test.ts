// @vitest-environment jsdom
// SpaceGraphJS - WidgetNode label textures
// Labels draw at a quantized supersample of the widget size and regenerate
// when the zoom band outgrows the current texture.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventEmitter } from '../src/core/EventEmitter';
import { ButtonNode } from '../src/nodes/ButtonNode';
import { SliderNode } from '../src/nodes/SliderNode';
import { ToggleNode } from '../src/nodes/ToggleNode';
import { labelScaleFor } from '../src/nodes/WidgetNode';

describe('labelScaleFor', () => {
    it('picks the smallest supersample covering the on-screen size', () => {
        expect(labelScaleFor(0.5)).toBe(2);
        expect(labelScaleFor(2)).toBe(2);
        expect(labelScaleFor(2.1)).toBe(4);
        expect(labelScaleFor(8)).toBe(8);
        expect(labelScaleFor(30)).toBe(16);
        expect(labelScaleFor(0)).toBe(2);
        expect(labelScaleFor(Number.NaN)).toBe(2);
    });

    it('accounts for device pixel ratio', () => {
        expect(labelScaleFor(1.5, 2)).toBe(4);
        expect(labelScaleFor(1.5, 1)).toBe(2);
    });
});

function fakeWorld() {
    const events = new EventEmitter<any>();
    const camera = new THREE.PerspectiveCamera(50, 1200 / 900, 0.1, 10000);
    camera.position.set(0, 0, 1000);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const domElement = { clientWidth: 1200, clientHeight: 900 };
    const sg = {
        events,
        options: {},
        renderer: { camera, renderer: { domElement } },
    } as any;
    return { events, camera, sg };
}

const labelCanvasOf = (node: ButtonNode) =>
    (node as any).labelMaterial?.map?.image as HTMLCanvasElement | undefined;

describe('WidgetNode label band regeneration', () => {
    it('draws the initial label and regenerates it at a larger supersample after zooming in', () => {
        const { events, camera, sg } = fakeWorld();
        const button = new ButtonNode(sg, {
            id: 'btn',
            type: 'ButtonNode',
            position: [0, 0, 0],
            data: { label: 'Run', width: 100, height: 40 },
        });

        // At 1000 units with a 900px viewport the widget is ~1px per world
        // unit on screen, so the base 2x supersample covers it.
        expect(labelCanvasOf(button)?.width).toBe(200);

        // Zoom in hard: ~4.8px per world unit needs the 8x supersample.
        camera.position.set(0, 0, 200);
        camera.updateMatrixWorld();
        events.emit('zoom:change', { zoom: 0.5, previous: 0.1 });
        expect(labelCanvasOf(button)?.width).toBe(800);

        // Unsubscribed on dispose: later zooms leave the texture alone.
        button.dispose();
        camera.position.set(0, 0, 50);
        camera.updateMatrixWorld();
        events.emit('zoom:change', { zoom: 0.9, previous: 0.5 });
        expect(labelCanvasOf(button)?.width).toBe(800);
    });

    it('initialises labels on toggle and slider widgets too', () => {
        const { sg } = fakeWorld();
        const toggle = new ToggleNode(sg, {
            id: 'tgl',
            type: 'ToggleNode',
            position: [0, 0, 0],
            data: { value: true, width: 100, height: 40 },
        });
        expect((toggle as any).labelMaterial?.map?.image?.width).toBe(200);
        const slider = new SliderNode(sg, {
            id: 'sld',
            type: 'SliderNode',
            position: [0, 0, 0],
            data: { min: 0, max: 10, value: 4, width: 100, height: 40 },
        });
        expect((slider as any).labelMaterial?.map?.image?.width).toBe(200);
        toggle.dispose();
        slider.dispose();
    });

    it('keeps the supersample when the zoom move is small', () => {
        const { events, camera, sg } = fakeWorld();
        const button = new ButtonNode(sg, {
            id: 'btn',
            type: 'ButtonNode',
            position: [0, 0, 0],
            data: { label: 'Run', width: 100, height: 40 },
        });
        // Baseline measure at the far camera, then move in close: the
        // normalized 0.1 -> 0.12 step is within the re-measure gate, so no
        // regeneration happens yet despite the closer camera.
        events.emit('zoom:change', { zoom: 0.1, previous: 0 });
        camera.position.set(0, 0, 100);
        camera.updateMatrixWorld();
        events.emit('zoom:change', { zoom: 0.12, previous: 0.1 });
        expect(labelCanvasOf(button)?.width).toBe(200);
        button.dispose();
    });

    it('regenerates after a smooth flight whose small steps cumulatively cross the gate', () => {
        const { events, camera, sg } = fakeWorld();
        const button = new ButtonNode(sg, {
            id: 'btn',
            type: 'ButtonNode',
            position: [0, 0, 0],
            data: { label: 'Run', width: 100, height: 40 },
        });
        expect(labelCanvasOf(button)?.width).toBe(200);
        // Each step is within ±40% of the previous one (a smooth flight), but
        // the cumulative move from the baseline crosses it: regeneration must
        // still happen, or pinch/wheel zoom would never refresh the texture.
        events.emit('zoom:change', { zoom: 0.1, previous: 0 });
        for (const [distance, zoom] of [
            [700, 0.12],
            [500, 0.139],
            [350, 0.16],
            [200, 0.2],
        ] as const) {
            camera.position.set(0, 0, distance);
            camera.updateMatrixWorld();
            events.emit('zoom:change', { zoom, previous: zoom });
        }
        // ~2.8px/unit at the crossing (350) needs the 4x supersample; the
        // last step to 200 (~4.8px/unit) is within the new baseline's gate.
        expect(labelCanvasOf(button)?.width).toBe(400);
        button.dispose();
    });
});
