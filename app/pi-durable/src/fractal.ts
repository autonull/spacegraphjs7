import '@spacegraphjs/fractal-workspace/fractal.css';
import type { Kernel } from '@spacegraphjs/kernel';
import {
    cameraFromAddress,
    type FractalVerb,
} from '@spacegraphjs/fractal-workspace';
import { mountFractalBridge } from 'pi-kit';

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
    readonly replLines?: () => readonly {
        readonly id: string;
        readonly role?: string;
        readonly text: string;
        readonly status: string;
    }[];
};

const api = (window as unknown as { __durable: DurableAPI }).__durable;
const app = mountFractalBridge({
    seed: 'pi-durable',
    kernel: api.kernel,
    reveal: api.reveal,
    catalog: () => api.consoleCommands()
        .filter((command) => command.run && !command.disabledReason),
    runVerb: (id) => { api.consoleCommand(id); },
    onKernelChange: api.onKernelChange,
    onSelection: api.onSelection,
    ...(api.replLines
        ? {
              scrollback: () => api.replLines!().slice(-8),
              onLineActivate: (id: string) => { api.reveal(id); },
          }
        : {}),
    camera: () => cameraFromAddress(api.address()),
});

export const activate = app.activate;
export const deactivate = app.deactivate;
export const toggle = app.toggle;
