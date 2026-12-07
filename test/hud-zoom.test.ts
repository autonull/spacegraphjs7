// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EventEmitter } from '../src/core/EventEmitter';
import { createZoomControls } from '../src/core/SpaceGraphAppHUD';
import type { SpaceGraphApp } from '../src/core/SpaceGraphApp';
import type { SpaceGraphEvents } from '../src/types';

function host(initial: number) {
    let value = initial;
    let fits = 0;
    const events = new EventEmitter<SpaceGraphEvents>();
    const clamp = (next: number) => Math.min(1, Math.max(0, next));
    const sg = {
        events,
        get zoom() {
            return value;
        },
        setZoom(next: number) {
            const previous = value;
            value = next;
            events.emit('zoom:change', { zoom: next, previous });
            return sg;
        },
        // A magnification step on the fake's normalized scale: a fixed step either way, so the
        // button behaviour (in raises, out lowers, ends clamp) is what the assertions pin.
        zoomBy(factor: number) {
            return sg.setZoom(clamp(value + (factor > 1 ? 0.1 : -0.1)));
        },
        fitView() {
            fits++;
            return sg;
        },
    };
    const app = { sg, _zoomSliderHandler: undefined } as unknown as SpaceGraphApp;
    return { app, events, current: () => value, fits: () => fits };
}

describe('HUD zoom controls', () => {
    it('uses the normalized zoom range and follows zoom changes', () => {
        const { app } = host(0.5);
        const controls = createZoomControls(app);
        const slider = controls.querySelector<HTMLInputElement>('#sg-app-zoom-slider')!;
        expect([slider.min, slider.max, slider.step, slider.value]).toEqual([
            '0',
            '1',
            '0.01',
            '0.50',
        ]);
        expect(slider.getAttribute('aria-label')).toBe('Zoom level');
        const readout = controls.querySelector<HTMLElement>('#sg-app-zoom-value')!;
        expect(readout.textContent).toBe('50%');
        const byLabel = (label: string) =>
            controls.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
        const zoomOut = byLabel('Zoom out');
        const zoomIn = byLabel('Zoom in');
        expect(zoomOut).not.toBeNull();
        expect(zoomIn).not.toBeNull();

        slider.value = '0.2';
        slider.oninput?.(new InputEvent('input'));
        expect(app.sg.zoom).toBeCloseTo(0.2);

        zoomIn.click();
        expect(app.sg.zoom).toBeCloseTo(0.3);
        zoomOut.click();
        expect(app.sg.zoom).toBeCloseTo(0.2);

        app.sg.setZoom(0.8);
        expect(slider.value).toBe('0.80');
        expect(slider.getAttribute('aria-valuetext')).toBe('80 percent');
        expect(readout.textContent).toBe('80%');
    });

    it('clamps zoom at both ends and disables the step buttons there', () => {
        const { app } = host(0.95);
        const controls = createZoomControls(app);
        const byLabel = (label: string) =>
            controls.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
        const zoomOut = byLabel('Zoom out');
        const zoomIn = byLabel('Zoom in');
        for (let index = 0; index < 3; index++) zoomIn.click();
        expect(app.sg.zoom).toBe(1);
        expect(zoomIn.disabled).toBe(true);
        expect(zoomOut.disabled).toBe(false);

        app.sg.setZoom(0);
        expect(zoomOut.disabled).toBe(true);
        expect(zoomIn.disabled).toBe(false);
    });

    it('fits all nodes when the readout is activated', () => {
        const { app, fits } = host(0.5);
        const controls = createZoomControls(app);
        const readout = controls.querySelector<HTMLButtonElement>('#sg-app-zoom-value')!;
        expect(readout.getAttribute('aria-label')).toContain('fit all nodes');
        readout.click();
        expect(fits()).toBe(1);
    });
});
