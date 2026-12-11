import type { RenderModel, RendererEventMap } from '@spacegraphjs/renderer';
import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import type { TerminalSink } from 'spacegraphjs/terminal';
import { FRAME_SUFFIX, KEYBOARD_SUFFIX, PANEL_SUFFIX } from './node-ids';

/**
 * The host's renderer sink: model projection, frame/docked chrome click
 * forwarding, and the zoom band the host reacts to. Nothing reaches past the
 * renderer's own events.
 */

export const createPageSink = (renderer: SpaceGraphRenderer): TerminalSink<RenderModel> => ({
    render: (model) => renderer.setModel(model),
    show: () => undefined,
    select: () => undefined,
    onNodeClick: (callback) => {
        // Frame/docked chrome clicks are frames.ts/docked.ts business;
        // forwarding them to the space would blur typing focus.
        const off = renderer.on('nodeClick', ({ id }) => {
            if (
                !id.endsWith(FRAME_SUFFIX) &&
                !id.endsWith(PANEL_SUFFIX) &&
                !id.endsWith(KEYBOARD_SUFFIX)
            )
                callback(id);
        });
        return () => off();
    },
    onZoomBand: (callback) => {
        let last = '';
        const off = renderer.on('viewportChange', ({ zoom }) => {
            const band = zoom < 0.3 ? 'dot' : zoom < 0.45 ? 'glyph' : 'card';
            if (band === last) return;
            last = band;
            callback(band);
        });
        return () => off();
    },
});

/** One renderer event as a typed subscribe adapter. */
export const rendererEvent =
    <K extends keyof RendererEventMap>(renderer: SpaceGraphRenderer, event: K) =>
    (handler: (payload: RendererEventMap[K]) => void) =>
        renderer.on(event, handler);
