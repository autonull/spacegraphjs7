import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventEmitter } from '../src/core/EventEmitter';
import { HUDPlugin } from '../src/plugins/HUDPlugin';
import { MinimapPlugin } from '../src/plugins/MinimapPlugin';
import { ZoomBandsPlugin } from '../src/plugins/ZoomBandsPlugin';
import { ZoomUIPlugin } from '../src/plugins/ZoomUIPlugin';
import type { SpaceGraphEvents } from '../src/types/events';

interface FakeRenderer {
    domElement: HTMLCanvasElement;
    getPixelRatio(): number;
    setViewport(): void;
    setScissor(): void;
    setScissorTest(): void;
    setClearColor(): void;
    clear(): void;
    render(): void;
}

function makeCanvas(width = 800, height = 600) {
    const el = document.createElement('canvas');
    Object.defineProperty(el, 'clientWidth', { value: width });
    Object.defineProperty(el, 'clientHeight', { value: height });
    return el;
}

/** The canvas page offset the minimap hit-test subtracts: left 100, top 50. */
function canvasRect(sg: ReturnType<typeof fakeSg>) {
    sg.renderer.renderer.domElement.getBoundingClientRect = () =>
        ({ left: 100, top: 50, width: 800, height: 600 }) as DOMRect;
}

function fakeSg() {
    const container = document.createElement('div');
    const domElement = makeCanvas();
    const renderer: FakeRenderer = {
        domElement,
        getPixelRatio: () => 1,
        setViewport: () => {},
        setScissor: () => {},
        setScissorTest: () => {},
        setClearColor: () => {},
        clear: () => {},
        render: () => {},
    };
    const sg = {
        container,
        renderer: {
            container,
            renderer,
            scene: new THREE.Scene(),
            camera: new THREE.PerspectiveCamera(75, 4 / 3, 0.1, 10000),
        },
        cameraControls: {
            target: new THREE.Vector3(),
            enabled: true,
            setTarget: (_x: number, _y: number, _z: number) => {},
        },
        events: new EventEmitter<SpaceGraphEvents>(),
        graph: { nodes: new Map<string, unknown>(), edges: new Map<string, unknown>() },
        requestFrame: () => {},
    };
    return sg;
}

describe('L1.27 MinimapPlugin embedding', () => {
    it('scopes the overlay to the container, honours enable/disable, and cleans up on dispose', () => {
        const sg = fakeSg();
        const plugin = new MinimapPlugin();
        plugin.init(sg as never, sg.graph as never, sg.events as never);

        plugin.onPostRender(1);
        const overlay = sg.renderer.container.querySelector('div');
        expect(overlay).not.toBeNull();

        plugin.setEnabled(false);
        expect((overlay as HTMLElement).style.display).toBe('none');
        plugin.setEnabled(true);
        expect((overlay as HTMLElement).style.display).toBe('');

        plugin.dispose();
        expect(sg.renderer.container.querySelector('div')).toBeNull();
        expect(() => plugin.onPostRender(1)).not.toThrow();
    });

    it('hit-tests the minimap in canvas-local coordinates', () => {
        const sg = fakeSg();
        const canvas = sg.renderer.renderer.domElement;
        canvas.getBoundingClientRect = () =>
            ({ left: 100, top: 50, width: 800, height: 600 }) as DOMRect;
        const targets: number[][] = [];
        sg.cameraControls.setTarget = (x: number, y: number, z: number) => targets.push([x, y, z]);
        const plugin = new MinimapPlugin();
        plugin.settings.size = 160;
        plugin.settings.margin = 12;
        plugin.init(sg as never, sg.graph as never, sg.events as never);
        plugin.onPostRender(1);
        const overlay = sg.renderer.container.querySelector('.sg-minimap')!;
        expect(overlay).not.toBeNull();

        // Canvas-local minimap centre (708, 508) plus the canvas page offset (100, 50).
        overlay.dispatchEvent(
            new PointerEvent('pointerdown', { clientX: 808, clientY: 558, bubbles: true }),
        );
        expect(targets).toEqual([[0, 0, 0]]);
        plugin.dispose();
    });

    it('pans and zooms from the keyboard when the minimap is focused', () => {
        const sg = fakeSg();
        sg.renderer.camera.position.set(0, 0, 500);
        canvasRect(sg);
        const targets: number[][] = [];
        sg.cameraControls.setTarget = (x: number, y: number, z: number) => targets.push([x, y, z]);
        let zoom = 0.5;
        Object.defineProperty(sg, 'zoom', { get: () => zoom });
        Object.assign(sg, {
            setZoom: (next: number) => {
                zoom = next;
            },
        });
        const plugin = new MinimapPlugin();
        plugin.init(sg as never, sg.graph as never, sg.events as never);
        plugin.onPostRender(1);
        const overlay = sg.renderer.container.querySelector('.sg-minimap')!;

        overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        expect(targets.at(-1)![0]).toBeGreaterThan(100);
        overlay.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
        expect(zoom).toBeCloseTo(0.6);
        overlay.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true }));
        expect(zoom).toBeCloseTo(0.5);
        plugin.dispose();
    });

    it('zooms about the cursor from the wheel over the minimap', () => {
        const sg = fakeSg();
        sg.renderer.camera.position.set(0, 0, 500);
        canvasRect(sg);
        let zoom = 0.5;
        Object.defineProperty(sg, 'zoom', { get: () => zoom });
        Object.assign(sg, {
            setZoom: (next: number) => {
                zoom = next;
            },
        });
        const plugin = new MinimapPlugin();
        plugin.init(sg as never, sg.graph as never, sg.events as never);
        plugin.onPostRender(1);
        const overlay = sg.renderer.container.querySelector('.sg-minimap')!;

        overlay.dispatchEvent(
            new WheelEvent('wheel', {
                deltaY: -100,
                clientX: 808,
                clientY: 558,
                bubbles: true,
                cancelable: true,
            }),
        );
        expect(zoom).toBeGreaterThan(0.5);
        plugin.dispose();
    });

    it('does no scene work while disabled', () => {
        const sg = fakeSg();
        let renders = 0;
        (sg.renderer.renderer as { render: () => void }).render = () => renders++;
        const plugin = new MinimapPlugin();
        plugin.settings.enabled = false;
        plugin.init(sg as never, sg.graph as never, sg.events as never);
        for (let i = 0; i < 10; i++) plugin.onPostRender(1);
        expect(renders).toBe(0);
    });
});

describe('L1.27 ZoomUIPlugin embedding', () => {
    it('scopes overlays to the container and releases its listener on dispose', () => {
        const sg = fakeSg();
        const plugin = new ZoomUIPlugin({ showHint: false });
        plugin.init(sg as never, sg.graph as never, sg.events as never);

        const indicator = sg.container.querySelector('.fractal-level-indicator');
        expect(indicator).not.toBeNull();
        expect(indicator?.parentElement).toBe(sg.container);

        plugin.dispose();
        expect(sg.container.querySelector('.fractal-level-indicator')).toBeNull();
        expect(() =>
            sg.events.emit('fractal:level-change', {
                from: 0,
                to: 2,
                label: 'Detail',
                timestamp: 0,
            }),
        ).not.toThrow();
    });

    it('reports the band and percent, steps by magnification, and fits', () => {
        const sg = fakeSg();
        let zoom = 0.5;
        const steps: number[] = [];
        let fits = 0;
        Object.defineProperty(sg, 'zoom', { get: () => zoom });
        Object.assign(sg, {
            zoomBy: (factor: number) => {
                steps.push(factor);
                zoom = factor > 1 ? 0.65 : 0.35;
            },
            fitView: () => {
                fits++;
            },
            setZoom: (next: number) => {
                zoom = next;
            },
        });
        const plugin = new ZoomUIPlugin({ showHint: false });
        plugin.init(sg as never, sg.graph as never, sg.events as never);
        const indicator = sg.container.querySelector('.fractal-level-indicator')!;
        const band = indicator.querySelector('[data-zoom-band]') as HTMLElement;
        const percent = indicator.querySelector('.zoom-percent') as HTMLElement;
        const button = (label: string) =>
            indicator.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;

        expect(band.textContent).toBe('Overview');
        expect(percent.textContent).toBe('50%');

        sg.events.emit('fractal:level-change', { from: 0, to: 2, label: 'Detail', timestamp: 0 });
        expect(band.textContent).toBe('Detail');

        sg.events.emit('zoom:change', { zoom: 0.62, previous: 0.5 });
        expect(percent.textContent).toBe('62%');
        const fill = indicator.querySelector('.zoom-position-fill') as HTMLElement;
        expect(fill.style.width).toBe('62%');

        button('Zoom in').click();
        expect(steps).toEqual([1.3]);
        button('Zoom out').click();
        expect(steps).toEqual([1.3, 1 / 1.3]);

        sg.events.emit('zoom:change', { zoom: 1, previous: 0.35 });
        expect(button('Zoom in').disabled).toBe(true);
        expect(button('Zoom out').disabled).toBe(false);

        button('Fit all nodes in view').click();
        expect(fits).toBe(1);
        plugin.dispose();
    });

    it('scrubs the zoom from the track and ticks the band boundaries', () => {
        const sg = fakeSg();
        let zoom = 0.5;
        Object.defineProperty(sg, 'zoom', { get: () => zoom });
        Object.assign(sg, {
            setZoom: (next: number) => {
                zoom = next;
            },
        });
        Object.assign(sg, {
            pluginManager: {
                get: () => ({
                    bands: {
                        bands: [
                            { id: 'overview', min: 0, max: 0.34, label: 'Overview' },
                            { id: 'execution', min: 0.34, max: 0.67, label: 'Execution' },
                            { id: 'detail', min: 0.67, max: 1, label: 'Detail' },
                        ],
                    },
                }),
            },
        });
        const plugin = new ZoomUIPlugin({ showHint: false });
        plugin.init(sg as never, sg.graph as never, sg.events as never);
        const indicator = sg.container.querySelector('.fractal-level-indicator')!;
        const track = indicator.querySelector('.zoom-position-track') as HTMLElement;
        track.getBoundingClientRect = () =>
            ({ left: 0, top: 0, width: 200, height: 14, right: 200, bottom: 14 }) as DOMRect;

        const ticks = [...indicator.querySelectorAll('.zoom-band-tick')] as HTMLElement[];
        expect(ticks.map((tick) => tick.style.left)).toEqual(['34%', '67%']);
        expect(ticks.map((tick) => tick.title)).toEqual(['Execution', 'Detail']);

        track.dispatchEvent(new PointerEvent('pointerdown', { clientX: 150, bubbles: true }));
        expect(zoom).toBeCloseTo(0.75);
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: 50 }));
        expect(zoom).toBeCloseTo(0.25);
        window.dispatchEvent(new PointerEvent('pointerup'));

        track.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        expect(zoom).toBeCloseTo(0.3);
        expect(track.getAttribute('role')).toBe('slider');
        plugin.dispose();
    });
});

describe('flight progress relay', () => {
    it('forwards camera flight progress to the zoom chrome', () => {
        const sg = { ...fakeSg(), zoom: 0 };
        const plugin = new ZoomBandsPlugin();
        plugin.init(sg as never, sg.graph as never, sg.events as never);

        const progress: number[] = [];
        sg.events.on('fractal:transition-progress', (value: number) => progress.push(value));
        sg.events.emit('camera:fly:progress', 0.25);
        sg.events.emit('camera:fly:progress', 1);

        expect(progress).toEqual([0.25, 1]);
        plugin.dispose();
    });
});
describe('HUD flight progress', () => {
    it('shows the progress bar inside the zoom indicator', () => {
        const sg = fakeSg();
        sg.renderer.container.appendChild(sg.renderer.renderer.domElement);
        const indicator = document.createElement('div');
        indicator.className = 'fractal-level-indicator';
        document.body.appendChild(indicator);
        const plugin = new HUDPlugin();
        plugin.init(sg as never, sg.graph as never, sg.events as never);
        sg.events.emit('fractal:transition-progress', 0.4);
        const bar = document.getElementById('fractal-zoom-progress') as HTMLElement;
        expect(bar.parentElement?.parentElement).toBe(indicator);
        expect(bar.style.width).toBe('40%');
        plugin.dispose();
        bar.remove();
        indicator.remove();
    });
});

describe('HUD tooltip and context menu', () => {
    it('shows and hides host tooltips', () => {
        const sg = fakeSg();
        sg.renderer.container.appendChild(sg.renderer.renderer.domElement);
        const plugin = new HUDPlugin();
        plugin.init(sg as never, sg.graph as never, sg.events as never);
        plugin.showTooltip(sg.renderer.renderer.domElement, 'node detail', {
            clientX: 20,
            clientY: 30,
        });
        const tooltip = sg.renderer.container.querySelector('#spacegraph-tooltip') as HTMLElement;
        expect(tooltip.textContent).toBe('node detail');
        expect(tooltip.style.pointerEvents).toBe('none');
        plugin.hideTooltip();
        expect(sg.renderer.container.querySelector('#spacegraph-tooltip')).toBeNull();
        plugin.dispose();
    });

    it('runs a menu action and dismisses the menu', () => {
        const sg = fakeSg();
        sg.renderer.container.appendChild(sg.renderer.renderer.domElement);
        const plugin = new HUDPlugin();
        plugin.init(sg as never, sg.graph as never, sg.events as never);
        let clicks = 0;
        plugin.showContextMenu(10, 20, [{ label: 'Edit', action: () => (clicks += 1) }]);
        const menu = sg.renderer.container.querySelector('#spacegraph-context-menu') as HTMLElement;
        expect(menu.querySelectorAll('button')).toHaveLength(1);
        menu.querySelector('button')!.click();
        expect(clicks).toBe(1);
        expect(sg.renderer.container.querySelector('#spacegraph-context-menu')).toBeNull();

        plugin.showContextMenu(10, 20, [{ label: 'Edit', action: () => {} }]);
        document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
        expect(sg.renderer.container.querySelector('#spacegraph-context-menu')).toBeNull();
        plugin.dispose();
    });
});
