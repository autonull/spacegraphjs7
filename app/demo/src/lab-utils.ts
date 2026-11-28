import { drivePlayback, type RepresentationPlayback } from 'spacegraphjs/representations';
import {
    escapeHtml,
    isEditableTarget,
    prefersReducedMotion,
    requireElement,
    svgElement,
    worldToScreen,
} from 'spacegraphjs/utils';

/** Page-local lookup; returns null so optional controls keep working. */
export const el = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
    document.getElementById(id) as T | null;

export const requireEl = requireElement;
export const escape = escapeHtml;
export const svg = svgElement;
export const editableTarget = isEditableTarget;
export const reducedMotion = prefersReducedMotion;

export const LADDER = ['dot', 'glyph', 'card', 'detail'] as const;

export const announce = (message: string, id = 'announcer'): void => {
    const region = el(id);
    if (region) region.textContent = message;
};

export const eventID = (event: {
    readonly id?: unknown;
    readonly node?: { readonly id?: unknown };
}): string | undefined => {
    const id = 'id' in event ? event.id : event.node?.id;
    return typeof id === 'string' ? id : undefined;
};

/** Project a prepared world point through a current camera into viewport pixels. */
export const screenPoint = (
    camera: Parameters<typeof worldToScreen>[1],
    point: Parameters<typeof worldToScreen>[0],
): { x: number; y: number } => {
    camera.updateMatrixWorld();
    return worldToScreen(point, camera, {
        clientWidth: window.innerWidth,
        clientHeight: window.innerHeight,
    });
};

/** Drives a representation playback from the shared clock; hosts own the playback variable. */
export const runPlayback = (
    get: () => RepresentationPlayback | undefined,
    set: (playback: RepresentationPlayback | undefined) => void,
    onDone?: () => void,
): void => {
    drivePlayback(get, set, onDone ? { onDone } : {});
};
