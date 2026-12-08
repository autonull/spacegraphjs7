/**
 * Granular feature registry for the hybrid surface. Every experiment and
 * subsystem is an individual, independently switchable part: layouts,
 * expansion styles, presentation modes, overlays, interactions, and each
 * metaframe affordance. State persists under `pi-repl:hybrid-features`;
 * missing ids default to on, so new parts ship enabled and old profiles
 * keep working.
 *
 * Presentation/layout/expansion parts are *generated* from the dimension
 * descriptors in `dimensions.ts`, and affordance parts from the metaframe
 * affordance table — add a value in exactly one place and its toggle
 * appears here automatically.
 */
import { DIMENSIONS } from './dimensions';
import { AFFORDANCES } from './metaframe';

export type FeatureDef = {
    readonly id: string;
    readonly label: string;
    readonly group: string;
    readonly hint?: string;
    /** Defaults to true; outsider-mounted parts opt in explicitly. */
    readonly defaultOn?: boolean;
};

const group = (
    name: string,
    parts: ReadonlyArray<readonly [string, string, (string | undefined)?, boolean?]>,
): FeatureDef[] =>
    parts.map(([id, label, hint, defaultOn]) => ({
        id,
        label,
        group: name,
        hint,
        ...(defaultOn === undefined ? {} : { defaultOn }),
    }));

const dimensionParts = (dimensionId: string): Array<[string, string]> => {
    const dimension = DIMENSIONS.find((candidate) => candidate.id === dimensionId)!;
    return dimension.values.map((value) => [
        `${dimension.featurePrefix}-${value}`,
        dimension.valueLabels[value] ?? value,
    ]);
};

const presentationParts = (): Array<[string, string]> =>
    DIMENSIONS.filter(
        (dimension) => dimension.id !== 'layout' && dimension.id !== 'expand',
    ).flatMap((dimension) =>
        dimension.values.map(
            (value) =>
                [
                    `${dimension.featurePrefix}-${value}`,
                    `${dimension.label} · ${dimension.valueLabels[value] ?? value}`,
                ] as [string, string],
        ),
    );

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const FEATURES: readonly FeatureDef[] = [
    ...group('Metaframes', [
        ['metaframes', 'Metaframes', 'master switch'],
        ...Object.entries(AFFORDANCES).map(
            ([key, info]) =>
                [`affordance-${key}`, `${info.icon} ${capitalize(key)}`] as [string, string],
        ),
        ['pinch-zoom', 'Pinch-to-frame zoom'],
    ]),
    ...group('Frames', [
        ['transcript-frame', 'Transcript frame', 'move/resize/font chrome'],
        ['sheet-widget', 'Sheet MetaWidget', 'drag/resize/font on the sheet'],
        ['pane-split', 'Split pane', 'divide a pane at the selection'],
        ['pane-merge', 'Merge panes', 'join with the next pane'],
    ]),
    ...group('Layouts', dimensionParts('layout')),
    ...group('Expansions', dimensionParts('expand')),
    ...group('Overlays', [
        ['terminal-node', 'Terminal node', 'live tui terminal attached to the spine', false],
        ['ghost-future', 'Ghost future'],
        ['all-tabs', 'All tabs'],
        ['orbit', 'Orbit'],
        ['timeline', 'Timeline ruler'],
        ['chapter-bar', 'Chapter bar'],
        ['lineage', 'Lineage strip'],
        ['legend', 'Legend', 'hover the top-left corner to reveal'],
    ]),
    ...group('Interactions', [
        ['context-menu', 'Right-click menu'],
        ['peek', 'Hover peek'],
        ['pins', 'Pin tray'],
        ['multi-select', 'Shift multi-select'],
        ['hover-zoom', 'Wheel zoom to target', 'scroll over a node to dive into it'],
        ['dive', 'Double-click dive', 'zoom + expand in one gesture'],
        ['user-groups', 'User groups', 'named subgraphs from the selection'],
        ['share-link', 'Share view link'],
        ['zoom-trail', 'Zoom trail', 'back/forward through dives'],
        ['find', 'Find in hybrid', 'Ctrl+F line search'],
        ['fluid-zoom', 'Fluid zoom', 'continuous semantic sizing'],
    ]),
    ...group('Presentation', presentationParts()),
];

const STORAGE_KEY = 'pi-repl:hybrid-features';

export type FeatureState = Record<string, boolean>;

export const loadFeatures = (): FeatureState => {
    const state: FeatureState = {};
    for (const def of FEATURES) state[def.id] = def.defaultOn ?? true;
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
