/**
 * One camera model for the app: fit gestures and the trail behind them. The
 * renderer owns the flight; this module only decides the targets, remembers
 * where the eye was, and returns there.
 */

import type { FitInsets, GraphRenderer, RendererViewport } from '@spacegraphjs/renderer';
import type { Surface, SurfacesHandle } from './surfaces';

export type ZoomView = {
    readonly center: [number, number, number];
    readonly zoom: number;
};

export const TRAIL_LIMIT = 50;
export const FLIGHT_SECONDS = 0.45;

const FIT_ALL_INSETS: FitInsets = { top: 44, right: 24, bottom: 24, left: 24 };
const FIT_TERMINAL_INSETS: FitInsets = { top: 40, right: 16, bottom: 16, left: 16 };

type Frame = {
    readonly ids?: readonly string[];
    readonly padding: number;
    readonly insets?: FitInsets;
    readonly duration?: number;
    readonly zoomRangeFit?: number;
};

export type ZoomHandle = {
    fitAll(ids: readonly string[], duration?: number): void;
    fitTerminal(key: string, duration?: number): void;
    fitKey(key: string, padding?: number): void;
    back(): boolean;
    forward(): boolean;
    /** The zoom that fits the entire wall (all world surfaces). */
    wallFitZoom(): number | undefined;
    /** Apply the wall zoom range: [wallFit/3, wallFit*2.5]. */
    applyWallRange(): void;
    /** Reset the navigation trail (used after initial layout). */
    resetTrail(): void;
};

export const mountZoom = (
    renderer: GraphRenderer,
    surfaces: SurfacesHandle,
    pxPerUnit: () => { readonly sx: number; readonly sy: number } | undefined,
    duration = FLIGHT_SECONDS,
): ZoomHandle => {
    const trail: ZoomView[] = [];
    let cursor = -1;

    const remember = (): void => {
        const viewport = renderer.getViewport?.();
        if (!viewport) return;
        trail.splice(cursor + 1);
        trail.push({ center: [...viewport.center], zoom: viewport.zoom });
        if (trail.length > TRAIL_LIMIT) trail.splice(0, trail.length - TRAIL_LIMIT);
        cursor = trail.length - 1;
    };

    /** Calculate the zoom that fits the entire wall (all world surfaces). */
    const wallFitZoom = (): number | undefined => {
        const bounds = surfaces.worldBounds();
        const viewport = renderer.getViewport?.();
        const scale = pxPerUnit();
        if (!bounds || !viewport?.extent || !scale || !viewport.zoom) return undefined;
        const wallW = bounds.width;
        const wallH = bounds.height;
        const extentW = viewport.extent.width;
        const extentH = viewport.extent.height;
        const currentZoom = viewport.zoom;
        if (wallW <= 0 || wallH <= 0) return undefined;
        // The wall fits when its world size equals the viewport extent at that zoom.
        // viewport.extent = screenSize / (basePixelsPerWorldUnit * zoom)
        // wallW = extentW_at_Z * 0.8  =>  wallW = (screenW / (baseSx * Z)) * 0.8
        // Z = (screenW * 0.8) / (wallW * baseSx)
        // screenW = extentW * sx, baseSx = sx / currentZoom
        // Z = (extentW * sx * 0.8) / (wallW * (sx / currentZoom)) = (extentW * 0.8 * currentZoom) / wallW
        const fitZoom = Math.min(
            (extentW / wallW) * currentZoom * 0.8,
            (extentH / wallH) * currentZoom * 0.8,
        );
        return fitZoom;
    };

    const applyWallRange = (): void => {
        const fit = wallFitZoom();
        if (fit !== undefined && renderer.setZoomRange) {
            renderer.setZoomRange({ min: fit / 3, max: fit * 2.5 });
        }
    };

    const frame = (target: Frame): void => {
        // Store the viewport BEFORE the fit (classic browser history model).
        // The result of this fit will be the viewport before the NEXT fit.
        remember();
        renderer.fit(target.ids, {
            padding: target.padding,
            ...(target.insets ? { insets: target.insets } : {}),
            duration: target.duration ?? duration,
            ...(target.zoomRangeFit !== undefined ? { zoomRangeFit: target.zoomRangeFit } : {}),
        });
    };

    const travel = (step: number): boolean => {
        // trail stores viewports BEFORE each fit: [before_fit1, before_fit2, before_fit3]
        // cursor points to the viewport before the CURRENT fit.
        // Current viewport = result of last fit (not in trail).
        // Result of fit N = trail[N] (viewport before fit N+1).
        // back (step=-1): go to result of previous fit = trail[cursor], then cursor--.
        // forward (step=1): go to result of next fit = trail[cursor+1], then cursor++.
        if (step < 0) {
            // back
            if (cursor < 0) return false;
            const view = trail[cursor];
            cursor--;
            renderer.flyToViewport(view, { duration });
            return true;
        } else {
            // forward
            const next = cursor + 1;
            if (next >= trail.length) return false;
            cursor = next;
            const view = trail[cursor];
            renderer.flyToViewport(view, { duration });
            return true;
        }
    };

    return {
        fitAll: (ids, flight) =>
            frame({
                ids,
                padding: 16,
                insets: FIT_ALL_INSETS,
                ...(flight !== undefined ? { duration: flight } : {}),
            }),
        fitTerminal: (key, flight) =>
            frame({
                ids: [`${key}:screen`],
                padding: 16,
                insets: FIT_TERMINAL_INSETS,
                ...(flight !== undefined ? { duration: flight } : {}),
            }),
        fitKey: (key, padding = 48) =>
            frame({
                ids: [key],
                padding,
            }),
        back: () => travel(-1),
        forward: () => travel(1),
        wallFitZoom,
        applyWallRange,
        resetTrail: () => {
            trail.length = 0;
            cursor = -1;
        },
    };
};
