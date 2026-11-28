import '@spacegraphjs/fractal-workspace/fractal.css';
import type { Kernel } from '@spacegraphjs/kernel';
import { DEFAULT_THEME } from '@spacegraphjs/renderer';
import {
    fractalModel,
    mountFractalSurface,
    scaleAtFractal,
    type FractalSurface,
} from '@spacegraphjs/fractal-workspace';
import { el } from 'pi-kit';

type DurableAPI = {
    readonly kernel: () => Kernel;
    readonly reveal: (id: string) => void;
    readonly address: () => { readonly zoom?: number };
};

const mount = async (): Promise<void> => {
    const api = (window as unknown as { __durable: DurableAPI }).__durable;
    const canvas = el('canvas');
    const surfaceHost = document.createElement('div');
    surfaceHost.id = 'fractal-stage';
    surfaceHost.className = 'fractal-workspace';
    canvas.append(surfaceHost);
    canvas.dataset['fractal'] = 'on';
    const surface: FractalSurface = await mountFractalSurface(surfaceHost, {
        theme: DEFAULT_THEME,
        onSelect: (id) => api.reveal(id),
        onZoom: (zoom) => {
            const scale = scaleAtFractal(zoom);
            surfaceHost.dataset['rung'] = scale.rung;
            surfaceHost.dataset['band'] = scale.band;
        },
    });
    const sync = (): void => {
        const { model } = fractalModel(api.kernel(), 'pi-durable');
        surface.setModel(model);
    };
    sync();
    const zoom = api.address().zoom;
    if (zoom !== undefined) surface.setViewport({ zoom, center: [0, 0, 0] });
    Object.assign(window, {
        __fractal: {
            surface,
            sync,
            summary: () => {
                const { model, groups } = fractalModel(api.kernel(), 'pi-durable');
                return {
                    nodes: model.nodes.length,
                    edges: model.edges.length,
                    groups: groups.map((group) => group.id),
                };
            },
            scale: scaleAtFractal,
        },
    });
};

void mount();
