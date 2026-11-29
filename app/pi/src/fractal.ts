import '@spacegraphjs/fractal-workspace/fractal.css';
import type { Kernel } from '@spacegraphjs/kernel';
import { DEFAULT_THEME } from '@spacegraphjs/renderer';
import {
    fractalDetail,
    fractalDetailHTML,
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
const detail = document.createElement('aside');
detail.id = 'fractal-detail';
detail.className = 'fractal-detail';
detail.setAttribute('aria-label', 'Selected committed facts');
detail.hidden = true;
const showDetail = (id: string): void => {
    detail.innerHTML = fractalDetailHTML(fractalDetail(api.kernel(), id));
    detail.hidden = false;
};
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
        onSelect: (id) => {
            showDetail(id);
            api.reveal(id);
        },
        onZoom: (zoom) => {
            const scale = scaleAtFractal(zoom);
            host.dataset['rung'] = scale.rung;
            host.dataset['band'] = scale.band;
        },
    });
    host.append(detail);
    offKernel = api.onKernelChange(sync);
    offSelection = api.onSelection((id) => {
        surface?.setSelection([id]);
        showDetail(id);
    });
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
    detail.hidden = true;
    if (canvas) delete canvas.dataset['fractal'];
    setFlag(false);
    return false;
};

export const toggle = (): boolean => {
    if (surface) return deactivate();
    void activate();
    return true;
};

const pan = (dx: number, dy: number): void => {
    const viewport = surface?.getViewport();
    if (!viewport) return;
    const scale = 1 / Math.max(0.01, viewport.zoom);
    surface?.setViewport({
        ...viewport,
        center: [viewport.center[0] + dx * scale, viewport.center[1] - dy * scale, viewport.center[2]],
    });
};

document.addEventListener('keydown', (event) => {
    if (!surface || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    if (event.key === '+' || event.key === '=') surface.zoomBy(0.1);
    else if (event.key === '-') surface.zoomBy(-0.1);
    else if (event.altKey && event.key === '0') surface.fit();
    else if (event.key.startsWith('Arrow')) {
        const step = 60;
        event.preventDefault();
        if (event.key === 'ArrowLeft') pan(-step, 0);
        else if (event.key === 'ArrowRight') pan(step, 0);
        else if (event.key === 'ArrowUp') pan(0, -step);
        else pan(0, step);
    }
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
