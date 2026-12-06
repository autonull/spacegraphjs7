/** Pure capture declarations; safe to import from scripts without the host runtime. */
export type ConsoleShotMeta = {
    readonly id: string;
    readonly source: string;
    readonly palette?: string;
    readonly selection?: readonly [number, number];
    readonly zoomOut?: number;
    readonly detailMode?: 'inline' | 'popup' | 'rail';
    readonly detailLine?: number;
    readonly query?: string;
    readonly rtl?: boolean;
    readonly regions?: boolean;
    readonly profile?: string;
    /** Presentation key applied through the address codec, e.g. `wn` for wrap + line numbers. */
    readonly chrome?: string;
    /** Projection to capture; defaults to `transcript`. */
    readonly view?: 'graph' | 'transcript';
    /** Opt into the embedded transcript fragments before capture. */
    readonly viewChapters?: readonly number[];
    /** Focus this console line before applying a mode. */
    readonly focusLine?: number;
    /** Apply one catalogue mode before capture. */
    readonly mode?: string;
    /** Open the mode gallery, optionally filtered. */
    readonly gallery?: boolean | string;
    readonly viewport?: { readonly width: number; readonly height: number };
};

export const CONSOLE_SHOT_META: readonly ConsoleShotMeta[] = [
    { id: 'console-turn', source: 'basic-turn' },
    { id: 'console-selection', source: 'basic-turn', selection: [0, 3] },
    { id: 'console-retro', source: 'basic-turn', palette: 'retro', selection: [1, 4] },
    { id: 'console-history', source: 'basic-turn', query: 'asOf=2' },
    { id: 'console-approval', source: 'sleeping-approval', palette: 'amber' },
    { id: 'console-fork', source: 'fork-tabs', selection: [0, 2] },
    {
        id: 'console-narrow',
        source: 'basic-turn',
        viewport: { width: 1000, height: 700 },
        selection: [0, 2],
    },
    { id: 'console-rtl', source: 'basic-turn', rtl: true },
    { id: 'console-zoom', source: 'basic-turn', zoomOut: 0.38 },
    { id: 'console-detail-inline', source: 'basic-turn', detailMode: 'inline', detailLine: 1 },
    { id: 'console-detail-popup', source: 'basic-turn', detailMode: 'popup', detailLine: 1 },
    { id: 'console-detail-rail', source: 'basic-turn', detailMode: 'rail', detailLine: 1 },
    { id: 'console-code-block', source: 'code-mode', detailMode: 'popup', detailLine: 1 },
    { id: 'console-search', source: 'basic-turn', query: 'q=France' },
    { id: 'console-regions', source: 'basic-turn', regions: true },
    { id: 'console-fractal', source: 'basic-turn', profile: 'fractal' },
    { id: 'console-chrome', source: 'basic-turn', chrome: 'wn' },
    { id: 'console-chapters', source: 'basic-turn', chrome: 'g' },
    { id: 'console-fragments', source: 'basic-turn', view: 'graph', viewChapters: [2, 3] },
    { id: 'console-gallery', source: 'basic-turn', view: 'graph', gallery: true },
    { id: 'console-gallery-scopes', source: 'basic-turn', view: 'graph', gallery: 'focus' },
    {
        id: 'console-scope-turn',
        source: 'basic-turn',
        view: 'graph',
        focusLine: 1,
        mode: 'scope:turn',
    },
    {
        id: 'console-focus-ring',
        source: 'basic-turn',
        view: 'graph',
        focusLine: 1,
        mode: 'focus:1',
    },
];
