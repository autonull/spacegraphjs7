/**
 * One camera model for the app: fit gestures and the trail behind them. The
 * renderer owns the flight; this module only decides the targets, remembers
 * where the eye was, and returns there.
 */

import type { FitInsets, GraphRenderer } from '@spacegraphjs/renderer';
import type { Rect, SurfacesHandle } from './surfaces';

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
    /** Fly to frame an arbitrary world rect, forcing zoom to fit at 92% fill. */
    fitRect(rect: Rect, duration?: number): void;
};

export const mountZoom = (
    renderer: GraphRenderer,
    surfaces: SurfacesHandle,
    duration = FLIGHT_SECONDS,
): ZoomHandle => {
    const trail: ZoomView[] = [];
    let cursor = -1;
    let forwardTarget: ZoomView | undefined;

    const remember = (): void => {
        const viewport = renderer.getViewport?.();
        if (!viewport) return;
        trail.splice(cursor + 1);
        trail.push({ center: [...viewport.center], zoom: viewport.zoom });
        if (trail.length > TRAIL_LIMIT) trail.splice(0, trail.length - TRAIL_LIMIT);
        cursor = trail.length - 1;
    };

    const setForwardTarget = (viewport: ZoomView): void => {
        forwardTarget = viewport;
    };

    const clearForwardTarget = (): void => {
        forwardTarget = undefined;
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
        if (!bounds || bounds.width <= 0 || bounds.height <= 0) return undefined;
        const viewport = renderer.getViewport?.();
        if (!viewport?.extent?.width || !viewport.zoom) return undefined;
        return (
            Math.min(viewport.extent.width / bounds.width, viewport.extent.height / bounds.height) *
            viewport.zoom *
            0.8
        );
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
        if (step < 0) {
            // Back: save current viewport as forward target, then go to previous
            const viewport = renderer.getViewport?.();
            if (viewport) setForwardTarget({ center: [...viewport.center], zoom: viewport.zoom });
            if (cursor < 0) return false;
            const view = trail[cursor];
            cursor--;
            renderer.flyToViewport(view, { duration });
            return true;
        } else {
            // Forward: use saved forward target if available, else trail
            if (forwardTarget) {
                renderer.flyToViewport(forwardTarget, { duration });
                clearForwardTarget();
                cursor++;
                return true;
            }
            const index = cursor + 1;
            if (index >= trail.length) return false;
            cursor = index;
            renderer.flyToViewport(trail[index]!, { duration });
            return true;
        }
    };

    /** Fly to frame an arbitrary world rect, forcing zoom to fit at 92% fill. */
    const fitRect = (rect: Rect, flight?: number): void => {
        const zoom = fitZoomOf(rect.width, rect.height, 0.92);
        if (zoom === undefined) return;
        console.log('[zoom] fitRect called:', { rect, zoom, flight });
        remember();
        renderer.flyToViewport(
            { center: [rect.x + rect.width / 2, rect.y + rect.height / 2, 0], zoom },
            { duration: flight ?? duration },
        );
    };

    return {
        fitAll: (ids, flight) =>
            frame({
                ids,
                padding: 16,
                insets: FIT_ALL_INSETS,
                ...(flight !== undefined ? { duration: flight } : {}),
            }),
        fitTerminal: (key, flight) => {
            console.log('[zoom] fitTerminal called for', key);
            console.log('[zoom] surfaces keys:', surfaces.keys());
            const surface = surfaces.get(key);
            if (!surface) { console.log('[zoom] no surface for', key); return; }
            const { x, y, width, height } = surface.world;
            console.log('[zoom] fitRect called with', { x, y, width, height });
            fitRect({ x, y, width, height }, flight);
        },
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
        fitRect,
    };
};