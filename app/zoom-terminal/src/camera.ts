import type { RendererViewport } from '@spacegraphjs/renderer';
import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import type { DefSeam } from './host';
import type { TermDef } from './layout';
import { keyboardId, panelId, screenId } from './node-ids';

/**
 * Camera fits: frame exactly the windows that exist (matrix, open
 * satellites, notes). A stale node left in the graph would inflate the
 * box and pin the camera at a too-far zoom; insets keep the title bars
 * (which sit above each surface) clear of the menubar. Flights glide —
 * the core snaps them under reduced motion; boot passes 0.
 */

type CameraHost = Pick<DefSeam, 'defs'> & {
    readonly renderer: SpaceGraphRenderer;
    noteKeys(): readonly string[];
};

export type Camera = {
    fitAll(duration?: number): void;
    fitTerminal(key: string): void;
    fitPanel(key: string): void;
    /** Frame one note (its graph node is the note key). */
    fitNote(key: string): void;
    /** World point at the centre of the visible region (note spawn anchor). */
    centre(): { x: number; y: number };
    /** Remember the current frame before a dive or a palette jump. */
    remember(): void;
    /** Fly back to the last remembered frame; false when there is none. */
    back(): boolean;
};

/** A terminal's live node ids: its matrix plus whichever docked satellites are open. */
const dockIds = (def: TermDef): readonly string[] => [
    screenId(def.key),
    ...(def.panelOpen ? [panelId(def.key)] : []),
    ...(def.keyboardOpen ? [keyboardId(def.key)] : []),
];

/** One camera frame, compared by its centre and zoom. */
const sameFrame = (a: RendererViewport, b: RendererViewport | undefined): boolean =>
    !!b && a.zoom === b.zoom && a.center[0] === b.center[0] && a.center[1] === b.center[1];
export const createCamera = (host: CameraHost): Camera => {
    const frames: RendererViewport[] = [];
    const fitIds = (
        ids: readonly string[],
        insets = { top: 40, right: 16, bottom: 16, left: 16 },
        duration = 0.45,
    ): void => host.renderer.fit(ids, { padding: 16, insets, duration });

    const fitTerminal = (key: string): void => fitIds([screenId(key)]);

    return {
        fitAll: (duration = 0.45) =>
            fitIds(
                [...host.defs().flatMap(dockIds), ...host.noteKeys()],
                { top: 44, right: 24, bottom: 24, left: 24 },
                duration,
            ),
        fitTerminal,
        fitNote: (key) => fitIds([key]),
        fitPanel: (key) => {
            const def = host.defs().find((entry) => entry.key === key);
            fitIds(def ? dockIds(def) : [screenId(key)]);
        },
        centre: () => {
            const centre = host.renderer.getViewport?.()?.center;
            return centre ? { x: centre[0], y: centre[1] } : { x: 0, y: 0 };
        },
        remember: () => {
            const frame = host.renderer.getViewport?.();
            if (!frame || sameFrame(frame, frames.at(-1))) return;
            frames.push(frame);
            if (frames.length > 20) frames.shift();
        },
        back: () => {
            let frame = frames.pop();
            while (frame && sameFrame(frame, host.renderer.getViewport?.())) frame = frames.pop();
            if (!frame) return false;
            host.renderer.flyToViewport?.(frame, { duration: 0.35 });
            return true;
        },
    };
};
