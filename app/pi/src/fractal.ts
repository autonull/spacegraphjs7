import '@spacegraphjs/fractal-workspace/fractal.css';
import type { Kernel } from '@spacegraphjs/kernel';
import { cameraFromAddress, type FractalVerb } from '@spacegraphjs/fractal-workspace';
import { mountFractalBridge } from 'pi-kit';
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
const app = mountFractalBridge({
    seed: 'pi',
    kernel: api.kernel,
    reveal: api.reveal,
    catalog: api.commandList,
    runVerb: (id) => {
        api.runCommand(id);
    },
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
