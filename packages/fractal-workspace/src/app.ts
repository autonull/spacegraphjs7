import type { Kernel } from '@spacegraphjs/kernel';
import { DEFAULT_THEME } from '@spacegraphjs/renderer';
import { cameraOf, readFractalCamera, writeFractalURL, type FractalCamera } from './camera';
import { mountFractalDetail } from './detail';
import { fractalDetail, fractalModel } from './model';
import { scaleAtFractal } from './scale';
import {
    mountFractalRepl,
    mountFractalScrollback,
    type FractalLine,
    type FractalRepl,
    type FractalScrollback,
    type FractalVerb,
} from './repl';
import { mountFractalSurface, type FractalSurface } from './surface';

export type FractalCatalogVerb = FractalVerb & { readonly disabledReason?: string };

export type FractalAppConfig = {
    readonly canvas: HTMLElement | null;
    readonly seed: string;
    readonly reducedMotion: boolean;
    readonly kernel: () => Kernel;
    readonly reveal: (id: string) => void;
    readonly catalog: () => readonly FractalCatalogVerb[];
    readonly runVerb: (id: string) => void;
    /** Optional read-only conversation lines, projected from the host's one kernel fold. */
    readonly scrollback?: () => readonly FractalLine[];
    readonly onLineActivate?: (id: string) => void;
    readonly onKernelChange: (listener: () => void) => () => void;
    readonly onSelection: (listener: (id: string) => void) => () => void;
    /** Host address fallback when the URL carries no camera. */
    readonly camera?: () => FractalCamera | undefined;
};

export type FractalAppSummary = {
    readonly nodes: number;
    readonly edges: number;
    readonly groups: readonly string[];
};

export type FractalApp = {
    activate(): Promise<boolean>;
    deactivate(): boolean;
    dispose(): void;
    toggle(): Promise<boolean>;
    isActive(): boolean;
    camera(): FractalCamera | undefined;
    surface(): FractalSurface | undefined;
    sync(): void;
    summary(): FractalAppSummary;
    readonly scale: typeof scaleAtFractal;
};

/** The one mount, toggle, camera and a11y path shared by both Pi hosts. */
export const mountFractalApp = (config: FractalAppConfig): FractalApp => {
    const host = document.createElement('div');
    host.id = 'fractal-stage';
    host.className = 'fractal-workspace';
    const detail = mountFractalDetail(host);
    const keys = document.createElement('p');
    keys.id = 'fractal-keys';
    keys.className = 'fractal-sr-only';
    keys.textContent = 'Zoom with plus and minus, fit with Alt+0, pan with arrow keys.';
    let surface: FractalSurface | undefined;
    let repl: FractalRepl | undefined;
    let scrollback: FractalScrollback | undefined;
    let offKernel: (() => void) | undefined;
    let offSelection: (() => void) | undefined;
    let writeTimer = 0;

    const syncControls = (active: boolean): void => {
        for (const control of document.querySelectorAll<HTMLElement>(
            '[data-action="fractal"], #surface-fractal',
        ))
            control.setAttribute('aria-pressed', String(active));
    };
    const writeAddress = (): void => {
        const url = new URL(location.href);
        if (writeFractalURL(url, Boolean(surface), cameraOf(surface?.getViewport())))
            history.replaceState(null, '', url);
    };
    const queueWrite = (): void => {
        clearTimeout(writeTimer);
        writeTimer = window.setTimeout(() => {
            writeTimer = 0;
            writeAddress();
        }, 120);
    };
    const projectVerbs = (): readonly FractalVerb[] =>
        config
            .catalog()
            .filter((verb) => !verb.disabledReason)
            .map(({ id, label, hint }) => ({ id, label, ...(hint ? { hint } : {}) }));

    const sync = (): void => {
        if (!surface) return;
        const { model } = fractalModel(config.kernel(), config.seed);
        surface.setModel(model);
        repl?.setVerbs(projectVerbs());
        scrollback?.render(config.scrollback?.() ?? []);
    };

    const activate = async (): Promise<boolean> => {
        if (surface) {
            syncControls(true);
            return true;
        }
        if (!config.canvas) return false;
        config.canvas.append(host);
        host.dataset['fractal'] = 'on';
        host.dataset['reducedMotion'] = String(config.reducedMotion ?? false);
        host.append(keys);
        surface = await mountFractalSurface(host, {
            theme: DEFAULT_THEME,
            reducedMotion: config.reducedMotion,
            onSelect: (id) => {
                detail.show(fractalDetail(config.kernel(), id));
                config.reveal(id);
            },
            onZoom: (zoom) => {
                const scale = scaleAtFractal(zoom);
                host.dataset['rung'] = scale.rung;
                host.dataset['band'] = scale.band;
            },
            onViewport: queueWrite,
        });
        const canvas = host.querySelector('canvas');
        canvas?.setAttribute('aria-label', 'Fractal workspace canvas');
        canvas?.setAttribute('aria-describedby', keys.id);
        offKernel = config.onKernelChange(sync);
        offSelection = config.onSelection((id) => {
            surface?.setSelection([id]);
            detail.show(fractalDetail(config.kernel(), id));
            repl?.setVerbs(projectVerbs());
            scrollback?.setActive(id);
        });
        sync();
        const camera = readFractalCamera(new URL(location.href).searchParams) ?? config.camera?.();
        if (camera) surface.setViewport({ zoom: camera.zoom, center: [...camera.center] });
        else surface.fit();
        const composer = document.getElementById('prompt-form');
        const promptError = document.getElementById('prompt-error');
        if (composer)
            repl = mountFractalRepl(host, {
                composer,
                verbs: projectVerbs(),
                runVerb: config.runVerb,
                ...(promptError ? { companions: [promptError] } : {}),
            });
        if (config.scrollback) {
            const panel = mountFractalScrollback(repl?.element ?? host, {
                lines: config.scrollback(),
                onActivate: (id) => {
                    config.onLineActivate?.(id);
                    const position = surface
                        ?.model()
                        ?.nodes.find(
                            (node) => node.id === id || node.id === `${config.seed}:${id}`,
                        )?.position;
                    const viewport = surface?.getViewport();
                    if (position && viewport)
                        surface?.setViewport({
                            ...viewport,
                            center: [position[0], position[1], position[2]],
                        });
                },
            });
            scrollback = panel;
            repl?.element.prepend(panel.element);
        }
        writeAddress();
        syncControls(true);
        return true;
    };

    const deactivate = (): boolean => {
        clearTimeout(writeTimer);
        writeTimer = 0;
        if (!surface) {
            syncControls(false);
            return false;
        }
        scrollback?.dispose();
        scrollback = undefined;
        repl?.dispose();
        repl = undefined;
        offKernel?.();
        offSelection?.();
        surface.dispose();
        surface = undefined;
        host.remove();
        detail.hide();
        delete config.canvas?.dataset['fractal'];
        writeAddress();
        syncControls(false);
        return false;
    };

    const pan = (dx: number, dy: number): void => {
        const viewport = surface?.getViewport();
        if (!viewport) return;
        const scale = 1 / Math.max(0.01, viewport.zoom);
        const flip = getComputedStyle(host).direction === 'rtl' ? -1 : 1;
        dx *= flip;
        surface?.setViewport({
            ...viewport,
            center: [
                viewport.center[0] + dx * scale,
                viewport.center[1] - dy * scale,
                viewport.center[2],
            ],
        });
    };

    const onKeydown = (event: KeyboardEvent): void => {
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
    };
    document.addEventListener('keydown', onKeydown);

    return {
        activate,
        deactivate,
        dispose: () => {
            deactivate();
            document.removeEventListener('keydown', onKeydown);
        },
        toggle: async () => (surface ? deactivate() : activate()),
        isActive: () => Boolean(surface),
        camera: () => cameraOf(surface?.getViewport()),
        surface: () => surface,
        sync,
        summary: () => {
            if (!surface) return { nodes: 0, edges: 0, groups: [] };
            const { model, groups } = fractalModel(config.kernel(), config.seed);
            return {
                nodes: model.nodes.length,
                edges: model.edges.length,
                groups: groups.map((group) => group.id),
            };
        },
        scale: scaleAtFractal,
    };
};
