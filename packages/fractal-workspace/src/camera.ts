import type { RendererViewport } from '@spacegraphjs/renderer';
import { formatViewCenter, parseViewCenter } from 'spacegraphjs/view-state';

export type FractalCamera = {
    readonly zoom: number;
    readonly center: readonly [number, number, number];
};

export const FRACTAL_URL_KEYS = ['fractal', 'fzoom', 'fcenter'] as const;

/** Read the one shared camera projection; missing or malformed fields restore nothing. */
export const readFractalCamera = (params: URLSearchParams): FractalCamera | undefined => {
    const zoom = Number(params.get('fzoom'));
    const center = parseViewCenter(params.get('fcenter'));
    return Number.isFinite(zoom) && zoom > 0 && center ? { zoom, center } : undefined;
};

export const cameraOf = (viewport: RendererViewport | undefined): FractalCamera | undefined =>
    viewport
        ? { zoom: viewport.zoom, center: [viewport.center[0], viewport.center[1], viewport.center[2]] }
        : undefined;

/** One writer for the opt-in flag and camera; returns whether the URL changed. */
export const writeFractalURL = (
    url: URL,
    active: boolean,
    camera?: FractalCamera,
): boolean => {
    const before = url.href;
    if (!active) {
        for (const key of FRACTAL_URL_KEYS) url.searchParams.delete(key);
        return url.href !== before;
    }
    url.searchParams.set('fractal', '1');
    if (camera && Number.isFinite(camera.zoom) && camera.zoom > 0) {
        url.searchParams.set('fzoom', String(camera.zoom));
        url.searchParams.set('fcenter', formatViewCenter(camera.center));
    } else {
        url.searchParams.delete('fzoom');
        url.searchParams.delete('fcenter');
    }
    return url.href !== before;
};
