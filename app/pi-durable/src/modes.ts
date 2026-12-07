import { MODES as WEAVE_MODES } from '@spacegraphjs/weave';
import { TERMINAL_LOD_BANDS, TERMINAL_PROFILES } from 'spacegraphjs/terminal';
import { LAYOUT_NAMES } from './lens';
import { VIEW_NAMES, type ViewName } from 'pi-kit/durable';

export type ViewModeScope =
    'view' | 'layout' | 'part' | 'scope' | 'focus' | 'profile' | 'lod' | 'weave';

export const MODE_SCOPES: readonly ViewModeScope[] = [
    'view',
    'layout',
    'part',
    'scope',
    'focus',
    'profile',
    'lod',
    'weave',
];

export const MODE_SCOPE_LABELS: Readonly<Record<ViewModeScope, string>> = {
    view: 'Views',
    layout: 'Layouts',
    part: 'Parts',
    scope: 'Scopes',
    focus: 'Focus rings',
    profile: 'Console profiles',
    lod: 'Fidelity bands',
    weave: 'Weave representations',
};

/** A focused neighbourhood is a named depth, not an invented limit. */
export const PORTAL_DEPTH = 2;
export const FOCUS_DEPTHS = ['1', '2', '3'] as const;

export type ViewMode = {
    readonly id: string;
    readonly label: string;
    readonly scope: ViewModeScope;
    readonly experimental?: boolean;
};

/** Density hint for the experimental column default; a suggestion, never a gate. */
export const COLUMN_NODE_THRESHOLD = 24;

/** One catalogue: every projection the host can draw, including discarded defaults. */
export const VIEW_MODES: readonly ViewMode[] = [
    ...VIEW_NAMES.map((view) => ({ id: `view:${view}`, label: view, scope: 'view' as const })),
    ...LAYOUT_NAMES.map((layout) => ({
        id: `layout:${layout}`,
        label: layout,
        scope: 'layout' as const,
        ...(['column', 'lanes'].includes(layout) ? { experimental: true } : {}),
    })),
    { id: 'part:lines', label: 'part lines', scope: 'part' },
    { id: 'part:expanded', label: 'part expanded', scope: 'part' },
    { id: 'scope:all', label: 'all facts', scope: 'scope' },
    { id: 'scope:turn', label: 'focused turn', scope: 'scope' },
    { id: 'scope:group', label: 'focused group', scope: 'scope' },
    { id: 'scope:focus', label: `focus ±${PORTAL_DEPTH}`, scope: 'scope' },
    ...FOCUS_DEPTHS.map((depth) => ({
        id: `focus:${depth}`,
        label: `focus ring ${depth}`,
        scope: 'focus' as const,
    })),
    ...TERMINAL_PROFILES.map((profile) => ({
        id: `profile:${profile.id}`,
        label: profile.label,
        scope: 'profile' as const,
    })),
    ...TERMINAL_LOD_BANDS.map((band) => ({
        id: `lod:${band}`,
        label: band,
        scope: 'lod' as const,
    })),
    ...WEAVE_MODES.map((mode) => ({ id: `weave:${mode}`, label: mode, scope: 'weave' as const })),
];

export const VIEW_MODE_IDS: readonly string[] = VIEW_MODES.map((mode) => mode.id);

export const isViewMode = (id: string): boolean => VIEW_MODE_IDS.includes(id);

/** Catalogue ids for the `mode` Lens verb; the grammar stays in one place. */
export const modeCompletions = (prefix: string): readonly string[] => {
    const [verb, ...rest] = prefix.trim().toLowerCase().split(/\s+/);
    if (verb !== 'mode' || (!rest.length && !/\s$/.test(prefix))) return [];
    return VIEW_MODE_IDS.filter((id) => id.startsWith(rest.join(''))).slice(0, 8);
};

export type ModeContext = {
    readonly view: ViewName;
    readonly nodeCount: number;
    readonly selection: boolean;
    readonly coveredFocus: boolean;
};

/** A default that never hides another catalogue entry. */
export const heuristicMode = (context: ModeContext): string => {
    if (context.view === 'transcript') return 'view:transcript';
    if (context.selection) return 'part:lines';
    if (context.coveredFocus) return 'part:expanded';
    if (context.nodeCount >= COLUMN_NODE_THRESHOLD) return 'layout:column';
    return 'view:graph';
};
