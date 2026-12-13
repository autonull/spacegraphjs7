import { clamp } from '@spacegraphjs/renderer';
import { formatViewCenter, parseViewCenter, viewStateCodec } from 'spacegraphjs/view-state';

/**
 * A permalink is the wall at one view: the workspace, the camera and the
 * focused card, framed by the library's versioned compact `?at=` codec.
 * Sharing a link is read-only; a document operation drops it, so a switch
 * is never pulled back by an old link.
 */

const BANDS = ['dot', 'glyph', 'card'] as const;
export type Band = (typeof BANDS)[number];

export type View = {
    readonly slug: string;
    readonly zoom: number;
    readonly center: readonly [number, number, number];
    readonly focus?: string;
};

/** The band a camera zoom shows (page-sink's thresholds). */
export const bandOf = (zoom: number): Band => (zoom < 0.3 ? 'dot' : zoom < 0.45 ? 'glyph' : 'card');

const codec = viewStateCodec<View>({
    format: 'compact',
    keys: ['version', 'layout', 'band', 'zoom', 'fcenter', 'focus'],
    flatten: (view) => ({
        layout: view.slug,
        band: bandOf(view.zoom),
        zoom: view.zoom,
        fcenter: formatViewCenter(view.center),
        ...(view.focus ? { focus: view.focus } : {}),
    }),
    parse: (record) => {
        const center = parseViewCenter(record.fcenter);
        if (!record.layout || !center || typeof record.zoom !== 'number') return undefined;
        return {
            slug: record.layout,
            // A link can be old or hand-edited: clamp what the camera takes.
            zoom: clamp(record.zoom, 0.02, 8),
            center: [center[0], center[1], center[2]],
            ...(record.focus ? { focus: record.focus } : {}),
        };
    },
});

/** The permalink for a view: the page's URL with `?at=` and the view. */
export const permalinkOf = (view: View): string => {
    const url = new URL(location.href);
    url.searchParams.delete('workspace');
    url.searchParams.set('at', codec.encode(view));
    return url.toString();
};

/** The view a URL asks for: `?at=` decoded whole, or nothing. */
export const viewAt = (search: string): View | undefined => {
    const at = new URLSearchParams(search).get('at');
    return at ? codec.decode(at) : undefined;
};

/** A document operation replaces the view: drop a stale permalink. */
export const dropView = (): void => {
    const url = new URL(location.href);
    if (!url.searchParams.has('at')) return;
    url.searchParams.delete('at');
    history.replaceState(null, '', url);
};
