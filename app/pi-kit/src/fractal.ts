import { mountFractalApp, type FractalAppConfig } from '@spacegraphjs/fractal-workspace';

export type FractalBridgeConfig = Omit<FractalAppConfig, 'canvas' | 'reducedMotion'> & {
    readonly canvas?: HTMLElement | null;
};

/** The toggle/camera slice of the window bridge both Pi clients drive. */
export type FractalHandle = {
    readonly toggle: () => Promise<boolean>;
    readonly isActive: () => boolean;
    readonly camera: () =>
        { readonly zoom: number; readonly center: readonly [number, number, number] } | undefined;
};

export const fractalWindowHandle = (): FractalHandle | undefined =>
    (window as unknown as { __fractal?: FractalHandle }).__fractal;

/** Toggle via the mounted bridge, lazily importing the app's fractal module when absent. */
export const toggleFractalSurface = (load: () => Promise<{ toggle: () => unknown }>): void => {
    const api = fractalWindowHandle();
    if (api) void api.toggle();
    else void load().then((module) => void module.toggle());
};

/** The one window bridge, reduced-motion probe and mount path both Pi hosts share. */
export const mountFractalBridge = (
    config: FractalBridgeConfig,
): ReturnType<typeof mountFractalApp> => {
    const app = mountFractalApp({
        ...config,
        canvas: config.canvas ?? document.getElementById('canvas'),
        reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    });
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
    return app;
};
