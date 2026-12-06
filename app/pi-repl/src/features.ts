/**
 * Granular feature registry for the hybrid surface. Every experiment and
 * subsystem is an individual, independently switchable part: layouts,
 * expansion styles, presentation modes, overlays, interactions, and each
 * metaframe affordance. State persists under `pi-repl:hybrid-features`;
 * missing ids default to on, so new parts ship enabled and old profiles
 * keep working.
 */
export type FeatureDef = {
    readonly id: string;
    readonly label: string;
    readonly group: string;
    readonly hint?: string;
};

const group = (name: string, parts: ReadonlyArray<readonly [string, string, (string | undefined)?]>): FeatureDef[] =>
    parts.map(([id, label, hint]) => ({ id, label, group: name, hint }));

export const FEATURES: readonly FeatureDef[] = [
    ...group('Metaframes', [
        ['metaframes', 'Metaframes', 'master switch'],
        ['affordance-select', '👆 Select'],
        ['affordance-zoom', '🔍 Zoom'],
        ['affordance-move', '✋ Move'],
        ['affordance-resize', '🤏 Resize'],
        ['affordance-activate', '🔘 Activate'],
        ['pinch-zoom', 'Pinch-to-frame zoom'],
    ]),
    ...group('Frames', [
        ['transcript-frame', 'Transcript frame', 'move/resize/font chrome'],
        ['sheet-widget', 'Sheet MetaWidget', 'drag/resize/font on the sheet'],
        ['pane-split', 'Split pane', 'divide a pane at the selection'],
        ['pane-merge', 'Merge panes', 'join with the next pane'],
    ]),
    ...group('Layouts', [
        ['layout-spine', 'Spine'],
        ['layout-segments', 'Segments'],
        ['layout-organic', 'Organic'],
        ['layout-focus', 'Focus'],
        ['layout-lanes', 'Lanes'],
        ['layout-radial', 'Radial'],
        ['layout-composite', 'Composite'],
    ]),
    ...group('Expansions', [
        ['expand-inline', 'Inline'],
        ['expand-below', 'Below line'],
        ['expand-column', 'Side column'],
        ['expand-sheet', 'Bottom sheet'],
        ['expand-satellites', 'Satellites'],
    ]),
    ...group('Overlays', [
        ['ghost-future', 'Ghost future'],
        ['all-tabs', 'All tabs'],
        ['orbit', 'Orbit'],
        ['timeline', 'Timeline ruler'],
        ['chapter-bar', 'Chapter bar'],
        ['lineage', 'Lineage strip'],
    ]),
    ...group('Interactions', [
        ['context-menu', 'Right-click menu'],
        ['peek', 'Hover peek'],
        ['pins', 'Pin tray'],
        ['multi-select', 'Shift multi-select'],
        ['hover-zoom', 'Wheel zoom to target', 'scroll over a node to dive into it'],
        ['dive', 'Double-click dive', 'zoom + expand in one gesture'],
    ]),
    ...group('Presentation', [
        ['density-compact', 'Density · Compact'],
        ['density-comfortable', 'Density · Comfortable'],
        ['density-roomy', 'Density · Roomy'],
        ['nodes-rows', 'Nodes · Rows'],
        ['nodes-cards', 'Nodes · Cards'],
        ['nodes-minimal', 'Nodes · Minimal'],
        ['depth-facts', 'Depth · Facts'],
        ['depth-neighbours', 'Depth · Neighbours'],
        ['depth-deep', 'Depth · Deep'],
        ['salience-uniform', 'Salience · Uniform'],
        ['salience-role', 'Salience · Role'],
        ['salience-wrapped', 'Salience · Wrapped'],
        ['edges-relations', 'Edges · Relations'],
        ['edges-all', 'Edges · All'],
        ['edges-none', 'Edges · None'],
        ['theme-midnight', 'Theme · Midnight'],
        ['theme-paper', 'Theme · Paper'],
        ['theme-mono', 'Theme · Mono'],
        ['fade-uniform', 'Fade · Uniform'],
        ['fade-age', 'Fade · By age'],
    ]),
];

const STORAGE_KEY = 'pi-repl:hybrid-features';

export type FeatureState = Record<string, boolean>;

export const loadFeatures = (): FeatureState => {
    const state: FeatureState = {};
    for (const def of FEATURES) state[def.id] = true;
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
        if (parsed !== null && typeof parsed === 'object') {
            for (const [id, on] of Object.entries(parsed as Record<string, unknown>)) {
                if (id in state && typeof on === 'boolean') state[id] = on;
            }
        }
    } catch {
        // Corrupt profile: fall back to everything on.
    }
    return state;
};

export const saveFeatures = (state: FeatureState): void => {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Persistence is a convenience; toggles still apply in-session.
    }
};
