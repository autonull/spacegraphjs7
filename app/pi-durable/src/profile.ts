import type { Rung } from './rungs';

export type Band = 'dot' | 'chip' | 'card' | 'panel' | 'monument';
export type Anchor = 'stage' | 'rail' | 'drawer' | 'footer' | 'hud';
export type Capability = 'orchestration' | 'codemode' | 'images';
export type Capabilities = Readonly<Partial<Record<Capability, boolean>>>;
export type ProfileID = 'chat' | 'operator' | 'studio';

export type Module = {
    readonly id: string;
    readonly anchor: Anchor;
    readonly bands: readonly Band[];
    readonly capabilities: readonly Capability[];
    readonly commands: readonly string[];
};

export type Profile = {
    readonly id: ProfileID;
    readonly label: string;
    readonly rung: Rung;
    readonly layout: 'grid' | 'radial' | 'timeline';
    readonly modules: readonly Module[];
    readonly installedTasks: readonly string[];
};

const module = (
    id: string,
    anchor: Anchor,
    bands: readonly Band[],
    commands: readonly string[] = [],
    capabilities: readonly Capability[] = [],
): Module => ({ id, anchor, bands, capabilities, commands });

const CHAT = [
    module('console', 'stage', ['card', 'panel', 'monument'], ['search', 'find']),
    module('composer', 'footer', ['card', 'panel', 'monument'], ['prompt']),
    module('breadcrumb', 'rail', ['dot', 'chip', 'card'], ['focus']),
    module('lens', 'rail', ['card', 'panel', 'monument'], ['help', 'why']),
];

const OPERATOR = [
    ...CHAT,
    module(
        'taskPanel',
        'drawer',
        ['chip', 'card', 'panel'],
        ['task', 'approve'],
        ['orchestration'],
    ),
    module(
        'inspector',
        'drawer',
        ['card', 'panel', 'monument'],
        ['why', 'led-here', 'upstream', 'downstream'],
    ),
    module('scrubber', 'footer', ['chip', 'card', 'panel'], ['as-of', 'replay']),
    module('gateCard', 'hud', ['card', 'panel'], ['approve', 'retry'], ['orchestration']),
];

const STUDIO = [
    ...OPERATOR,
    module(
        'plan',
        'drawer',
        ['chip', 'card', 'panel'],
        ['plan', 'delegate', 'retry'],
        ['orchestration'],
    ),
    module('team', 'drawer', ['chip', 'card'], ['agent', 'steer'], ['orchestration']),
    module('density', 'drawer', ['dot', 'chip'], ['gather', 'scope']),
    module('tabs', 'rail', ['dot', 'chip', 'card'], ['tab']),
    module('survey', 'stage', ['dot', 'chip'], ['search', 'minimap']),
    module('source', 'drawer', ['dot', 'chip', 'card', 'panel'], ['source']),
    module('hud', 'hud', ['card', 'panel', 'monument'], ['window']),
];

/** Presets are starting values; a per-user override lives in browser-local view state only. */
export const PROFILES: readonly Profile[] = [
    { id: 'chat', label: 'Chat', rung: 'fact', layout: 'grid', modules: CHAT, installedTasks: [] },
    {
        id: 'operator',
        label: 'Operator',
        rung: 'passage',
        layout: 'grid',
        modules: OPERATOR,
        installedTasks: ['durable.gate'],
    },
    {
        id: 'studio',
        label: 'Studio',
        rung: 'territory',
        layout: 'grid',
        modules: STUDIO,
        installedTasks: ['durable.orchestrator', 'durable.gate', 'durable.worker'],
    },
];

export const profileByID = (id: string | null | undefined): Profile =>
    PROFILES.find((profile) => profile.id === id) ?? PROFILES[2]!;

/** A missing capability removes chrome, never a committed fact. */
export const supports = (entry: Module, capabilities: Capabilities): boolean =>
    entry.capabilities.every((capability) => capabilities[capability] === true);

export const modulesAt = (
    profile: Profile,
    band: Band,
    capabilities: Capabilities,
): readonly Module[] =>
    profile.modules.filter((entry) => entry.bands.includes(band) && supports(entry, capabilities));

export const commandsAt = (profile: Profile, capabilities: Capabilities): readonly string[] => [
    ...new Set(
        profile.modules
            .filter((entry) => supports(entry, capabilities))
            .flatMap((entry) => entry.commands),
    ),
];

/** Zoom picks a rung/band landmark; it never rewrites kernel state. */
export const scaleAt = (zoom: number): { readonly rung: Rung; readonly band: Band } =>
    zoom < 0.08
        ? { rung: 'cosmos', band: 'dot' }
        : zoom < 0.25
          ? { rung: 'cosmos', band: 'chip' }
          : zoom < 0.6
            ? { rung: 'territory', band: 'chip' }
            : zoom < 1.2
              ? { rung: 'passage', band: 'card' }
              : zoom < 3
                ? { rung: 'fact', band: 'panel' }
                : { rung: 'grain', band: 'monument' };
