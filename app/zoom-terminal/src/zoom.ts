/**
 * One camera model for the app: fit gestures and the trail behind them. The
 * renderer owns the flight; this module only decides the targets, remembers
 * where the eye was, and returns there.
 */

import type { FitInsets, GraphRenderer } from '@spacegraphjs/renderer';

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
};

export type ZoomHandle = {
    fitAll(ids: readonly string[], duration?: number): void;
    fitTerminal(key: string, duration?: number): void;
    fitKey(key: string, padding?: number): void;
    back(): boolean;
    forward(): boolean;
};

export const mountZoom = (renderer: GraphRenderer, duration = FLIGHT_SECONDS): ZoomHandle => {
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

    const frame = (target: Frame): void => {
        remember();
        renderer.fit(target.ids, {
            padding: target.padding,
            ...(target.insets ? { insets: target.insets } : {}),
            duration: target.duration ?? duration,
        });
    };

    const travel = (step: number): boolean => {
        const next = cursor + step;
        const view = trail[next];
        if (!view || next < 0) return false;
        cursor = next;
        renderer.flyToViewport(view, { duration });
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
        fitTerminal: (key, flight) =>
            frame({
                ids: [`${key}:screen`],
                padding: 16,
                insets: FIT_TERMINAL_INSETS,
                ...(flight !== undefined ? { duration: flight } : {}),
            }),
        fitKey: (key, padding = 48) => frame({ ids: [key], padding }),
        back: () => travel(-1),
        forward: () => travel(1),
    };
};
