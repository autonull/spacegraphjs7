import '@spacegraphjs/fractal-workspace/fractal.css';
import type { Kernel } from '@spacegraphjs/kernel';
import {
    cameraFromAddress,
    mountFractalApp,
    type FractalVerb,
} from '@spacegraphjs/fractal-workspace';

type CatalogCommand = FractalVerb & {
    readonly run?: () => void;
    readonly disabledReason?: string;
};

type DurableAddress = {
    readonly zoom?: number;
    readonly fzoom?: number;
    readonly fcenter?: string;
};

type DurableAPI = {
    readonly kernel: () => Kernel;
    readonly reveal: (id: string) => void;
    readonly address: () => DurableAddress;
    readonly consoleCommands: () => readonly CatalogCommand[];
    readonly consoleCommand: (id: string) => boolean;
    readonly onKernelChange: (listener: () => void) => () => void;
    readonly onSelection: (listener: (id: string) => void) => () => void;
};

const api = (window as unknown as { __durable: DurableAPI }).__durable;
const app = mountFractalApp({
    canvas: document.getElementById('canvas'),
    seed: 'pi-durable',
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    kernel: api.kernel,
    reveal: api.reveal,
    catalog: () => api.consoleCommands()
        .filter((command) => command.run && !command.disabledReason),
    runVerb: (id) => { api.consoleCommand(id); },
    onKernelChange: api.onKernelChange,
    onSelection: api.onSelection,
    camera: () => cameraFromAddress(api.address()),
});

export const activate = app.activate;
export const deactivate = app.deactivate;
export const toggle = app.toggle;

Object.assign(window, {
    __fractal: {
        activate: app.activate,
        deactivate: app.deactivate,
        toggle: app.toggle,
        sync: app.sync,
        isActive: app.isActive,
        camera: app.camera,
        surface: app.surface,
        summary: app.summary,
        scale: app.scale,
    },
});
