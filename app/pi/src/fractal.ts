import '@spacegraphjs/fractal-workspace/fractal.css';
import type { Kernel } from '@spacegraphjs/kernel';
import { cameraFromAddress, mountFractalApp, type FractalVerb } from '@spacegraphjs/fractal-workspace';
import { decodePermalink } from './permalink';

type CatalogCommand = FractalVerb & { readonly disabledReason?: string };

type PiAPI = {
    readonly kernel: () => Kernel;
    readonly reveal: (id: string) => void;
    readonly commandList: () => readonly CatalogCommand[];
    readonly runCommand: (id: string) => boolean;
    readonly onKernelChange: (listener: () => void) => () => void;
    readonly onSelection: (listener: (id: string) => void) => () => void;
};

const api = (window as unknown as { __pi: PiAPI }).__pi;
const app = mountFractalApp({
    canvas: document.getElementById('canvas'),
    seed: 'pi',
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    kernel: api.kernel,
    reveal: api.reveal,
    catalog: api.commandList,
    runVerb: (id) => { api.runCommand(id); },
    onKernelChange: api.onKernelChange,
    onSelection: api.onSelection,
    camera: () => {
        const state = decodePermalink(location.hash);
        return cameraFromAddress({ fzoom: state?.fzoom, fcenter: state?.fcenter });
    },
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
