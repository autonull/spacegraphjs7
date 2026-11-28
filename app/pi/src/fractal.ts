import '@spacegraphjs/fractal-workspace/fractal.css';
import type { Kernel } from '@spacegraphjs/kernel';
import { DEFAULT_THEME } from '@spacegraphjs/renderer';
import {
    fractalModel,
    mountFractalSurface,
    scaleAtFractal,
    type FractalSurface,
} from '@spacegraphjs/fractal-workspace';

type PiAPI = {
    readonly kernel: () => Kernel;
    readonly reveal: (id: string) => void;
    readonly onKernelChange: (listener: () => void) => () => void;
    readonly onSelection: (listener: (id: string) => void) => () => void;
};

const api = (window as unknown as { __pi: PiAPI }).__pi;
const canvas = document.getElementById('canvas');
const host = document.createElement('div');
host.id = 'fractal-stage';
host.className = 'fractal-workspace';
let surface: FractalSurface | undefined;
let offKernel: (() => void) | undefined;
let offSelection: (() => void) | undefined;

const sync = (): void => {
    if (!surface) return;
    const { model } = fractalModel(api.kernel(), 'pi');
    surface.setModel(model);
};

const setFlag = (on: boolean): void => {
    const url = new URL(location.href);
    if (on) url.searchParams.set('fractal', '1');
    else url.searchParams.delete('fractal');
    history.replaceState(null, '', url);
};

export const activate = async (): Promise<boolean> => {
    if (!canvas || surface) return Boolean(surface);
    canvas.append(host);
    canvas.dataset['fractal'] = 'on';
    surface = await mountFractalSurface(host, {
        theme: DEFAULT_THEME,
        onSelect: (id) => api.reveal(id),
        onZoom: (zoom) => {
            const scale = scaleAtFractal(zoom);
            host.dataset['rung'] = scale.rung;
            host.dataset['band'] = scale.band;
        },
    });
    offKernel = api.onKernelChange(sync);
    offSelection = api.onSelection((id) => surface?.setSelection([id]));
    sync();
    surface.fit();
    setFlag(true);
    return true;
};

export const deactivate = (): boolean => {
    if (!surface) return false;
    offKernel?.();
    offSelection?.();
    surface.dispose();
    surface = undefined;
    host.remove();
    if (canvas) delete canvas.dataset['fractal'];
    setFlag(false);
    return false;
};

export const toggle = (): boolean => {
    if (surface) return deactivate();
    void activate();
    return true;
};

document.addEventListener('keydown', (event) => {
    if (!surface || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    if (event.key === '+' || event.key === '=') surface.zoomBy(0.1);
    else if (event.key === '-') surface.zoomBy(-0.1);
    else if (event.altKey && event.key === '0') surface.fit();
});

Object.assign(window, {
    __fractal: {
        activate,
        deactivate,
        toggle,
        sync,
        surface: () => surface,
        summary: () => {
            if (!surface) return { nodes: 0, edges: 0, groups: [] };
            const { model, groups } = fractalModel(api.kernel(), 'pi');
            return {
                nodes: model.nodes.length,
                edges: model.edges.length,
                groups: groups.map((group) => group.id),
            };
        },
        scale: scaleAtFractal,
    },
});
