/**
 * One camera model for the app: fit gestures and the trail behind them. The
 * renderer owns the flight; this module only decides the targets, remembers
 * where the eye was, and returns there.
 */

import type { FitInsets, GraphRenderer } from '@spacegraphjs/renderer';
import type { SurfacesHandle } from './surfaces';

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
    duration = FLIGHT_SECONDS,
): ZoomHandle => {
    // Fit a terminal by its world rect (more reliable than renderer.fit for single nodes).
    const fitTerminalByRect = (key: string, flight?: number): void => {
        const surface = surfaces.get(`${key}:screen`);
        if (!surface) return;
        const { x, y, width, height } = surface.world;
        fitRect({ x, y, width, height }, flight);
    };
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

    /** Zoom framing a world rect at `fill` of the viewport, from the current extent. */
    const fitZoomOf = (width: number, height: number, fill: number): number | undefined => {
        const viewport = renderer.getViewport?.();
        if (width <= 0 || height <= 0 || !viewport?.extent?.width || !viewport.extent.height || !viewport.zoom)
            return undefined;
        return (
            Math.min(viewport.extent.width / width, viewport.extent.height / height) *
            viewport.zoom *
            fill
        );
    };

    /** The zoom fitting the whole wall at 80% of the viewport. */
    const wallFitZoom = (): number | undefined => {
        const bounds = surfaces.worldBounds();
        return bounds ? fitZoomOf(bounds.width, bounds.height, 0.8) : undefined;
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

    // The trail stores the viewport before each fit, so back lands on
    // trail[cursor] and forward on trail[cursor + 1]; the current view is the
    // result of the last fit and is never stored.
    const travel = (step: number): boolean => {
        const index = step < 0 ? cursor : cursor + 1;
        if (index < 0 || index >= trail.length) return false;
        cursor = step < 0 ? index - 1 : index;
        renderer.flyToViewport(trail[index]!, { duration });
        return true;
    };

    return {
        fitAll: (ids, flight) =>
            frame({
                ids,
                padding: 16,
                insets: FIT_ALL_INSETS,
                ...(flight !== undefined ? { duration: flight } : {}),
            }),
        fitTerminal: (key, flight) => fitTerminalByRect(key, flight),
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
