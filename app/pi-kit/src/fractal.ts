import { mountFractalApp, type FractalAppConfig } from '@spacegraphjs/fractal-workspace';

export type FractalBridgeConfig = Omit<FractalAppConfig, 'canvas' | 'reducedMotion'> & {
    readonly canvas?: HTMLElement | null;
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
