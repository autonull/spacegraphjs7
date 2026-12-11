import {
    addEdge,
    addNode,
    foldKernelOps,
    Kernel,
    type JsonValue,
    type KernelOp,
} from '@spacegraphjs/kernel';
import {
    DEFAULT_THEME,
    pixelsPerUnit,
    type RenderEdge,
    type RenderModel,
    type RenderNode,
} from '@spacegraphjs/renderer';
import {
    defaultTokens,
    themeFromDesignTokens,
    type DesignTokens,
} from '@spacegraphjs/shared/tokens';
import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { createViewportController } from 'pi-kit';
import {
    terminalChapters,
    terminalGrid,
    terminalLineHTML,
    terminalPalette,
    type TerminalLine,
} from 'spacegraphjs/terminal';
import { localFeed } from 'pi-kit/durable';
import { mountHybridTerminal, type HybridTerminalHandle } from './hybrid-terminal';
import { mountMetaWidget } from '@spacegraphjs/renderer';
import { FRAME_METRICS } from 'spacegraphjs/nodes';
import { loadFeatures, saveFeatures, type FeatureState } from './features';
import { DIMENSIONS, dimensionById } from './dimensions';
import { mountDisplaySection, mountFeaturePanel } from './feature-panel';
import { mountMenubar } from './ui/menubar';
import { mountFind } from './ui/find';
import { SCENARIOS, scenarioByID } from 'pi-kit/durable';
import { forkOps } from 'pi-kit/durable';
import {
    attachedOf,
    dataOf,
    esc,
    loadJSON,
    refold,
    saveJSON,
    str,
    toLine,
    transcriptLines,
    TRANSCRIPT_KINDS,
    EXPANDED_KEY,
    STATE_KEY,
} from './transcript';
import type { Checkpoint } from './transcript';

const GRID = terminalGrid({
    charWidth: 7.4,
    lineHeight: 18,
    gutter: 0,
    minWidth: 260,
    maxWidth: 680,
});

type Tab = {
    readonly id: string;
    parentID?: string;
    forkEntry?: string;
    ops: KernelOp[];
    kernel: Kernel;
};
type ZoomBand = 'dot' | 'chip' | 'card' | 'panel';

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
mountMenubar(el('menubar'));
mountDisplaySection(el('features-panel'));
const scalar = (value: unknown): string =>
    typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : '';
const params = new URLSearchParams(location.search);
const glyphs = terminalPalette('classic').glyphs;

const TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
        background: '#0e1013',
        card: '#16191d',
        muted: '#14171b',
        foreground: '#c7cdd5',
        mutedForeground: '#8b949e',
        border: '#30353c',
        accent: '#9aa4b2',
        success: '#8fae93',
        warning: '#b6a276',
        destructive: '#c17d7d',
        edge: '#606a75',
        edgeMuted: '#31363d',
        selection: '#7cc4ff',
        ring: '#7cc4ff',
        canvasText: '#c7cdd5',
    },
};
const THEME = themeFromDesignTokens(TOKENS, { defaults: { ...DEFAULT_THEME, fontSize: 13 } });
const PAPER_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
        background: '#f7f8fa',
        card: '#ffffff',
        muted: '#eef1f4',
        foreground: '#1c2128',
        mutedForeground: '#57606a',
        border: '#d0d7de',
        accent: '#0969da',
        success: '#1a7f37',
        warning: '#9a6700',
        destructive: '#cf222e',
        edge: '#8c959f',
        edgeMuted: '#d0d7de',
        selection: '#8250df',
        ring: '#8250df',
        canvasText: '#1c2128',
    },
};
const MONO_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
        background: '#111111',
        card: '#1a1a1a',
        muted: '#222222',
        foreground: '#e6e6e6',
        mutedForeground: '#9a9a9a',
        border: '#3a3a3a',
        accent: '#ffffff',
        success: '#d9d9d9',
        warning: '#bfbfbf',
        destructive: '#f0f0f0',
        edge: '#555555',
        edgeMuted: '#333333',
        selection: '#ffffff',
        ring: '#ffffff',
        canvasText: '#e6e6e6',
    },
};
const AURORA_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
        background: '#160d2b',
        card: '#221440',
        muted: '#1c1136',
        foreground: '#e9e4ff',
        mutedForeground: '#a79bcf',
        border: '#4b3a7a',
        accent: '#22d3ee',
        success: '#34d399',
        warning: '#fbbf24',
        destructive: '#fb7185',
        edge: '#8b7cc9',
        edgeMuted: '#3b2d63',
        selection: '#f472b6',
        ring: '#f472b6',
        canvasText: '#e9e4ff',
    },
};
const EMBER_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
        background: '#221016',
        card: '#331a20',
        muted: '#2a151c',
        foreground: '#ffe9dd',
        mutedForeground: '#c99a8a',
        border: '#6d3a3a',
        accent: '#fb923c',
        success: '#a3e635',
        warning: '#facc15',
        destructive: '#f87171',
        edge: '#b4765f',
        edgeMuted: '#4f2b33',
        selection: '#fda4af',
        ring: '#fb923c',
        canvasText: '#ffe9dd',
    },
};
const LAGOON_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
        background: '#04241f',
        card: '#0b3833',
        muted: '#092f2b',
        foreground: '#d9fff6',
        mutedForeground: '#8fc9bd',
        border: '#176257',
        accent: '#2dd4bf',
        success: '#4ade80',
        warning: '#fde047',
        destructive: '#fda4af',
        edge: '#5aa79a',
        edgeMuted: '#144d46',
        selection: '#facc15',
        ring: '#2dd4bf',
        canvasText: '#d9fff6',
    },
};
type ThemeMode = 'midnight' | 'paper' | 'mono' | 'aurora' | 'ember' | 'lagoon';
const THEMES: Record<ThemeMode, typeof THEME> = {
    midnight: THEME,
    paper: themeFromDesignTokens(PAPER_TOKENS, { defaults: { ...DEFAULT_THEME, fontSize: 13 } }),
    mono: themeFromDesignTokens(MONO_TOKENS, { defaults: { ...DEFAULT_THEME, fontSize: 13 } }),
    aurora: themeFromDesignTokens(AURORA_TOKENS, { defaults: { ...DEFAULT_THEME, fontSize: 13 } }),
    ember: themeFromDesignTokens(EMBER_TOKENS, { defaults: { ...DEFAULT_THEME, fontSize: 13 } }),
    lagoon: themeFromDesignTokens(LAGOON_TOKENS, { defaults: { ...DEFAULT_THEME, fontSize: 13 } }),
};

const tabs = new Map<string, Tab>();
let activeID = '';
let selectedID: string | undefined;
let seq: number | undefined;
let zoomBand: ZoomBand = 'card';
let pendingFit = true;
let lastPlaced = new Map<string, { x: number; y: number }>();
let lastDy = 1;
let lastNodeIds: string[] = [];
let lastPositions = new Map<string, readonly [number, number]>();
let lastPaneRects = new Map<string, { x: number; y: number; width: number; height: number }>();
let animateNextModel = false;
let lastEdgeIds: string[] = [];
const ordinals = new Map<string, number>();
const expandedLines = new Set<string>(loadJSON<string[]>(EXPANDED_KEY, []));
const checkpoints: Checkpoint[] = loadJSON<Checkpoint[]>('pi-repl:checkpoints-v1', []);
const saveCheckpoints = (): void => saveJSON('pi-repl:checkpoints-v1', checkpoints);
type ExpandStyle = 'below' | 'inline' | 'column' | 'sheet' | 'satellites';
type LayoutMode =
    | 'spine'
    | 'segments'
    | 'grid'
    | 'cascade'
    | 'wave'
    | 'organic'
    | 'focus'
    | 'lanes'
    | 'radial'
    | 'composite';
type PaintMode = 'flat' | 'vivid' | 'wash';
let paintMode: PaintMode = loadJSON<PaintMode>('pi-repl:hybrid-paint', 'flat');
let layoutMode: LayoutMode = loadJSON<LayoutMode>('pi-repl:hybrid-layout', 'spine');
type Density = 'auto' | 'compact' | 'comfortable' | 'roomy';
let density: Density = loadJSON<Density>('pi-repl:hybrid-density', 'comfortable');
const DENSITY_BASE: Readonly<Record<Exclude<Density, 'auto'>, number>> = {
    compact: 20,
    comfortable: 24,
    roomy: 32,
};
const DENSITY_GAP: Readonly<Record<Exclude<Density, 'auto'>, number>> = {
    compact: 2,
    comfortable: 6,
    roomy: 12,
};
type NodeStyle = 'rows' | 'cards' | 'minimal';
let nodeStyle: NodeStyle = loadJSON<NodeStyle>('pi-repl:hybrid-node-style', 'rows');
type Depth = 'facts' | 'neighbours' | 'deep';
let depth: Depth = loadJSON<Depth>('pi-repl:hybrid-depth', 'neighbours');
let orbitOn = loadJSON<boolean>('pi-repl:hybrid-orbit', false);
type FadeMode = 'uniform' | 'age';
let fadeMode: FadeMode = loadJSON<FadeMode>('pi-repl:hybrid-fade', 'uniform');
let allTabsOn = loadJSON<boolean>('pi-repl:hybrid-alltabs', false);
let ghostFuture = loadJSON<boolean>('pi-repl:hybrid-ghostfuture', false);
type TranscriptFrame = { x: number; y: number; scale: number; font: number };
const frameState: TranscriptFrame = loadJSON<TranscriptFrame>('pi-repl:hybrid-transcript-frame', {
    x: 0,
    y: 0,
    scale: 1,
    font: 13,
});
const saveFrame = (): void => saveJSON('pi-repl:hybrid-transcript-frame', frameState);
const features: FeatureState = loadFeatures();
const feature = (id: string): boolean => features[id] !== false;
let terminalNode: HybridTerminalHandle | undefined;

/** Slash commands for the spine terminal; replies render as terminal lines. */
function runTerminalCommand(command: string): string {
    const [name = '', ...rest] = command.trim().split(/\s+/);
    const arg = rest.join(' ');
    switch (name) {
        case '/help':
            return '/checkpoint [label] · /fork · /fit · /tabs · /clear';
        case '/checkpoint': {
            const label = arg || `Checkpoint ${checkpoints.length + 1}`;
            checkpoints.push({
                id: `cp-${Date.now()}`,
                label,
                tabId: activeID,
                seq: seq ?? active().ops.length,
                at: Date.now(),
            });
            saveCheckpoints();
            render();
            return `saved: ${label}`;
        }
        case '/fork': {
            if (!selectedID?.includes(':entry:'))
                selectedID = transcriptLines(active().kernel).at(-1)?.id;
            forkSelected();
            return 'forked tab';
        }
        case '/fit':
            pendingFit = true;
            render();
            return 'fitting space';
        case '/tabs':
            return [...tabs.keys()].map((id) => (id === activeID ? `[${id}]` : id)).join(' ');
        default:
            return `unknown: ${name} — try /help`;
    }
}
const IDENTITY_FRAME: TranscriptFrame = { x: 0, y: 0, scale: 1, font: 13 };
const activeFrame = (): TranscriptFrame =>
    feature('transcript-frame') && panes[0] ? panes[0] : IDENTITY_FRAME;

/**
 * Transcript panes: contiguous slices of the spine, each an independently
 * movable/resizable/font-sized widget in world space. The kernel is never
 * partitioned — panes are view windows; graph edges still connect lines
 * across panes, and free composition places panes among the constellation.
 * Ranges are indices into the current transcript; the last pane (`to:
 * null`) absorbs appended lines. Split divides at the selected line (or
 * midpoint); merge joins with the next pane.
 */
/** A transcript pane: a movable/resizable/font-sized view window over a line slice. */
type Pane = {
    id: string;
    from: number;
    to: number | null;
    x: number;
    y: number;
    scale: number;
    font: number;
};
const panes: Pane[] = loadJSON<Pane[]>('pi-repl:hybrid-panes', [
    {
        id: 'main',
        from: 0,
        to: null,
        x: frameState.x,
        y: frameState.y,
        scale: frameState.scale,
        font: frameState.font,
    },
]);
if (!panes.length) {
    panes.push({ id: 'main', from: 0, to: null, x: 0, y: 0, scale: 1, font: 13 });
}
let paneLineIds = new Map<string, string[]>();
let nodeAffordances = new Map<string, readonly string[]>();
type UserGroup = { id: string; label: string; lineIds: string[]; x: number; y: number };
let userGroups: UserGroup[] = loadJSON<UserGroup[]>('pi-repl:hybrid-user-groups', []);
for (const grp of userGroups) {
    grp.x ??= 0;
    grp.y ??= 0;
}
let focusedGroupId = loadJSON<string>('pi-repl:hybrid-focused-group', '');
let userGroupMembers = new Map<string, string[]>();
const saveUserGroups = (): void => {
    saveJSON('pi-repl:hybrid-user-groups', userGroups);
    saveJSON('pi-repl:hybrid-focused-group', focusedGroupId);
};
const savePanes = (): void => {
    saveJSON('pi-repl:hybrid-panes', panes);
    const first = panes[0];
    if (first) {
        saveJSON('pi-repl:hybrid-transcript-frame', {
            x: first.x,
            y: first.y,
            scale: first.scale,
            font: first.font,
        });
    }
};
/** Pane chrome is a native frame node per pane (built in buildModel); gestures ride renderer press events. */
const PANE_FRAME_PREFIX = 'paneframe:';
const paneFrameId = (paneId: string): string => `${PANE_FRAME_PREFIX}${paneId}`;
const paneOfFrameId = (id: string): Pane | undefined =>
    id.startsWith(PANE_FRAME_PREFIX)
        ? panes.find((pane) => pane.id === id.slice(PANE_FRAME_PREFIX.length))
        : undefined;
type Pin = { readonly id: string; readonly label: string; readonly tabId: string };
const pins: Pin[] = loadJSON<Pin[]>('pi-repl:hybrid-pins', []);
const multiSel = new Set<string>();
let lastPointerShift = false;
let shiftHeld = false;
window.addEventListener('keydown', (event) => {
    if (event.key === 'Shift') shiftHeld = true;
});
window.addEventListener('keyup', (event) => {
    if (event.key === 'Shift') shiftHeld = false;
});
let hoverId: string | undefined;
const hoverFrames = new Map<number, { id: string; areaId?: string }>();
/** Live affordance frames from renderer hover events (the `metaframes()` window surface). */
const activeHoverFrames = (): { pointerId: number; affordance: string; key: string }[] => {
    if (!feature('metaframes')) return [];
    return [...hoverFrames.entries()].flatMap(([pointerId, hover]) => {
        const affordance =
            hover.areaId === 'move' || hover.areaId === 'resize'
                ? hover.areaId
                : hover.id.startsWith(PANE_FRAME_PREFIX) && hover.areaId
                  ? 'activate'
                  : (nodeAffordances.get(hover.id)?.[0] ?? 'select');
        return feature(`affordance-${affordance}`)
            ? [{ pointerId, affordance, key: hover.id }]
            : [];
    });
};
let lastFocusSel: string | undefined;
type Salience = 'uniform' | 'role' | 'wrapped';
type EdgesMode = 'relations' | 'all' | 'none';
let edgesMode: EdgesMode = loadJSON<EdgesMode>('pi-repl:hybrid-edges', 'relations');
let salience: Salience = loadJSON<Salience>('pi-repl:hybrid-salience', 'uniform');
let themeMode: ThemeMode = loadJSON<ThemeMode>('pi-repl:hybrid-theme', 'midnight');
const chipTargets = new Map<string, string>();
let expandStyle: ExpandStyle = loadJSON<ExpandStyle>('pi-repl:hybrid-expand-style', 'inline');

const active = (): Tab => tabs.get(activeID)!;
const viewKernel = (tab: Tab): Kernel =>
    seq === undefined || seq >= tab.ops.length ? tab.kernel : foldKernelOps(tab.ops.slice(0, seq));
const persistState = (): void =>
    saveJSON(STATE_KEY, {
        scenarioID: params.get('shot') ?? 'basic-turn',
        tabs: [...tabs.values()].map((tab) => ({
            id: tab.id,
            ops: tab.ops,
            parentID: tab.parentID,
            forkEntry: tab.forkEntry,
        })),
        activeID,
    });

let statusLockedUntil = 0;
const setStatus = (message: string, sticky = false): void => {
    // Sticky confirmations (approve/copy/checkpoint) lock out passive
    // status (hover, selection) briefly, so a model-change echo in the
    // same tick can't clobber them instantly.
    if (sticky) statusLockedUntil = Date.now() + 2500;
    else if (Date.now() < statusLockedUntil) return;
    el('status').textContent = message;
};

const lineStatus = (node: Kernel['nodes'][number]): RenderNode['status'] => {
    const status = str(dataOf(node)['status']);
    return status === 'failed' || status === 'error'
        ? 'error'
        : ['pending', 'sleeping', 'waiting', 'running'].includes(status)
          ? 'warning'
          : status === 'complete' || status === 'terminal' || status === 'settled'
            ? 'success'
            : 'neutral';
};

const factsRows = (node: Kernel['nodes'][number]): Array<readonly [string, string]> => {
    const data = dataOf(node);
    return [
        ['kind', node.kind],
        ...Object.entries(data)
            .filter(([key]) => key !== 'text')
            .map(
                ([key, value]) =>
                    [
                        key,
                        typeof value === 'string' ||
                        typeof value === 'number' ||
                        typeof value === 'boolean'
                            ? String(value)
                            : '',
                    ] as const,
            )
            .filter((row) => Boolean(row[1])),
    ];
};

const bandForZoom = (zoom: number): ZoomBand =>
    zoom < 0.28 ? 'dot' : zoom < 0.42 ? 'chip' : zoom < 1.05 ? 'card' : 'panel';

type BandStyle = { readonly scaleY: number; readonly height: number; readonly width: number };

const bandStyle = (eff: Exclude<Density, 'auto'>): BandStyle => {
    const base = DENSITY_BASE[eff];
    return {
        dot: { scaleY: 0.34, height: 18, width: 52 },
        chip: { scaleY: 0.6, height: 26, width: 300 },
        card: { scaleY: 1, height: base, width: GRID.maxWidth },
        panel: { scaleY: 1.18, height: base + 52, width: GRID.maxWidth },
    }[zoomBand];
};

/**
 * Continuous semantic sizing: interpolate band styles in log-zoom space so
 * zooming magnifies fluidly instead of snapping between templates at band
 * thresholds. Templates still switch at bands; sizes never jump.
 */
const styleForZoom = (eff: Exclude<Density, 'auto'>, zoom: number): BandStyle => {
    const base = DENSITY_BASE[eff];
    const anchors = [
        { z: 0.12, scaleY: 0.34, height: 18, width: 52 },
        { z: 0.35, scaleY: 0.6, height: 26, width: 300 },
        { z: 0.7, scaleY: 1, height: base, width: GRID.maxWidth },
        { z: 1.4, scaleY: 1.18, height: base + 52, width: GRID.maxWidth },
    ] as const;
    const z = Math.max(anchors[0].z, Math.min(anchors.at(-1)!.z, zoom));
    let hi = 1;
    while (hi < anchors.length - 1 && z > anchors[hi]!.z) hi++;
    const lo = anchors[hi - 1]!;
    const hiA = anchors[hi]!;
    const t = (Math.log(z) - Math.log(lo.z)) / (Math.log(hiA.z) - Math.log(lo.z));
    const lerp = (a: number, b: number): number => a + (b - a) * t;
    return {
        scaleY: lerp(lo.scaleY, hiA.scaleY),
        height: lerp(lo.height, hiA.height),
        width: lerp(lo.width, hiA.width),
    };
};

const renderer = new SpaceGraphRenderer();
const viewOps = createViewportController(renderer, { min: 0.001, max: 1000 });

const solveOrganic = (model: RenderModel, lineOrder: readonly string[]): void => {
    const anchors = new Map(
        model.nodes.map((node) => [
            node.id,
            [node.position[0], node.position[1]] as [number, number],
        ]),
    );
    const pos = new Map(
        model.nodes.map((node) => [
            node.id,
            [node.position[0], node.position[1]] as [number, number],
        ]),
    );
    const hash = (id: string): number => {
        let h = 0;
        for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997;
        return h;
    };
    for (const [id, p] of pos) {
        const h = hash(id);
        p[0] += ((h % 13) - 6) * 1.5;
        p[1] += (((h >> 3) % 13) - 6) * 1.5;
    }
    const springs: Array<{ a: string; b: string; rest: number; k: number }> = [
        ...model.edges.map((e) => ({ a: e.source, b: e.target, rest: 130, k: 0.05 })),
        ...lineOrder.slice(1).map((id, i) => ({
            a: lineOrder[i]!,
            b: id,
            rest: 34,
            k: 0.04,
        })),
    ];
    const anchorWeight = (id: string): number =>
        id.includes('#detail') || id.includes('#fact')
            ? 0.04
            : id.startsWith('chapter:')
              ? 0.2
              : 0.45;
    const ids = [...pos.keys()];
    for (let iter = 0; iter < 150; iter++) {
        const force = new Map(ids.map((id) => [id, [0, 0] as [number, number]]));
        for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
                const a = pos.get(ids[i]!)!;
                const b = pos.get(ids[j]!)!;
                let dx = b[0] - a[0];
                let dy = b[1] - a[1];
                let d2 = dx * dx + dy * dy;
                if (d2 < 1) {
                    dx = 0.5;
                    dy = 0.5;
                    d2 = 0.5;
                }
                const dist = Math.sqrt(d2);
                const f = Math.min(9000 / d2, 3) * 0.06;
                const ux = (dx / dist) * f;
                const uy = (dy / dist) * f;
                force.get(ids[i]!)![0] -= ux;
                force.get(ids[i]!)![1] -= uy;
                force.get(ids[j]!)![0] += ux;
                force.get(ids[j]!)![1] += uy;
            }
        }
        for (const spring of springs) {
            const a = pos.get(spring.a);
            const b = pos.get(spring.b);
            const fa = force.get(spring.a);
            const fb = force.get(spring.b);
            if (!a || !b || !fa || !fb) continue;
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const dist = Math.max(1, Math.hypot(dx, dy));
            const f = ((dist - spring.rest) / dist) * spring.k;
            fa[0] += dx * f;
            fa[1] += dy * f;
            fb[0] -= dx * f;
            fb[1] -= dy * f;
        }
        for (const id of ids) {
            const p = pos.get(id)!;
            const anchor = anchors.get(id)!;
            const w = anchorWeight(id) * 0.09;
            const f = force.get(id)!;
            let mx = f[0] + (anchor[0] - p[0]) * w;
            let my = f[1] + (anchor[1] - p[1]) * w;
            const m = Math.hypot(mx, my);
            if (m > 7) {
                mx = (mx / m) * 7;
                my = (my / m) * 7;
            }
            p[0] += mx;
            p[1] += my;
        }
    }
    for (const node of model.nodes) {
        const p = pos.get(node.id)!;
        node.position = [p[0], p[1], node.position[2] ?? 0];
    }
};

type CompositeStats = {
    iterations: number;
    residual: number;
    displaced: number;
    pinchApplications: number;
};
const compositeStats: CompositeStats = {
    iterations: 0,
    residual: Infinity,
    displaced: 0,
    pinchApplications: 0,
};
const compositeWarm = new Map<string, [number, number]>();
let compositeGroupMembers = new Map<string, string[]>();

const hashOf = (id: string, salt: number): number => {
    let h = salt;
    for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997;
    return (h % 13) - 6;
};

/**
 * Composite layout: each turn is a subgraph with its own iterative
 * force-directed settle. Intra-group springs (consecutive lines, seeded
 * uneven rests) and weaker repulsion keep a cluster tight; inter-group
 * repulsion and a chain spring push clusters apart; weak slot anchors keep
 * identity readable. Warm-started across renders, so expanding or
 * switching layout disturbs the field and successive renders *continue*
 * settling (residual decays) instead of restarting from scratch — the
 * renderer transitions between successive solves read as fluid motion.
 */
const solveComposite = (model: RenderModel, groups: readonly (readonly string[])[]): void => {
    const groupOf = new Map<string, number>();
    groups.forEach((group, gi) => group.forEach((id) => groupOf.set(id, gi)));
    const groupOfNode = (id: string): number => {
        const direct = groupOf.get(id);
        if (direct !== undefined) return direct;
        for (const e of model.edges) {
            if (e.source === id && groupOf.has(e.target)) return groupOf.get(e.target)!;
            if (e.target === id && groupOf.has(e.source)) return groupOf.get(e.source)!;
        }
        return -1;
    };
    const anchors = new Map(
        model.nodes.map((n) => [n.id, [n.position[0], n.position[1]] as [number, number]]),
    );
    const pos = new Map<string, [number, number]>();
    for (const node of model.nodes) {
        const warm = compositeWarm.get(node.id);
        const anchor = anchors.get(node.id)!;
        pos.set(
            node.id,
            warm ?? [anchor[0] + hashOf(node.id, 1) * 1.6, anchor[1] + hashOf(node.id, 11) * 1.6],
        );
    }
    const springs: Array<{ a: string; b: string; rest: number; k: number }> = [];
    for (const e of model.edges) {
        const same = groupOfNode(e.source) === groupOfNode(e.target) && groupOfNode(e.source) >= 0;
        springs.push({ a: e.source, b: e.target, rest: same ? 95 : 150, k: same ? 0.055 : 0.03 });
    }
    for (const group of groups) {
        for (let i = 1; i < group.length; i++) {
            const a = anchors.get(group[i - 1]!);
            const b = anchors.get(group[i]!);
            const pitch = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 56;
            springs.push({
                a: group[i - 1]!,
                b: group[i]!,
                rest: pitch * (0.94 + (Math.abs(hashOf(group[i]!, 7)) % 5) * 0.03),
                k: 0.14,
            });
        }
    }
    for (let gi = 1; gi < groups.length; gi++) {
        const prev = groups[gi - 1]!.at(-1);
        const next = groups[gi]![0];
        if (prev && next) springs.push({ a: prev, b: next, rest: 110, k: 0.03 });
    }
    const ids = [...pos.keys()];
    const groupsOfIds = new Map(ids.map((id) => [id, groupOfNode(id)]));
    const anchorWeight = (id: string): number =>
        id.includes('#detail') || id.includes('#fact')
            ? 0.05
            : id.startsWith('chapter:') || id.startsWith('turn:')
              ? 0.5
              : 0.4;
    let residual = Infinity;
    let iterations = 0;
    for (let iter = 0; iter < 70; iter++) {
        iterations = iter + 1;
        const force = new Map(ids.map((id) => [id, [0, 0] as [number, number]]));
        for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
                const a = pos.get(ids[i]!)!;
                const b = pos.get(ids[j]!)!;
                let dx = b[0] - a[0];
                let dy = b[1] - a[1];
                let d2 = dx * dx + dy * dy;
                if (d2 < 1) {
                    dx = 0.5;
                    dy = 0.5;
                    d2 = 0.5;
                }
                const dist = Math.sqrt(d2);
                const same =
                    groupsOfIds.get(ids[i]!) === groupsOfIds.get(ids[j]!) &&
                    groupsOfIds.get(ids[i]!)! >= 0;
                const f = Math.min(9000 / d2, 3) * 0.06 * (same ? 0.5 : 1);
                const ux = (dx / dist) * f;
                const uy = (dy / dist) * f;
                force.get(ids[i]!)![0] -= ux;
                force.get(ids[i]!)![1] -= uy;
                force.get(ids[j]!)![0] += ux;
                force.get(ids[j]!)![1] += uy;
            }
        }
        for (const spring of springs) {
            const a = pos.get(spring.a);
            const b = pos.get(spring.b);
            const fa = force.get(spring.a);
            const fb = force.get(spring.b);
            if (!a || !b || !fa || !fb) continue;
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const dist = Math.max(1, Math.hypot(dx, dy));
            const f = ((dist - spring.rest) / dist) * spring.k;
            fa[0] += dx * f;
            fa[1] += dy * f;
            fb[0] -= dx * f;
            fb[1] -= dy * f;
        }
        residual = 0;
        for (const id of ids) {
            const p = pos.get(id)!;
            const anchor = anchors.get(id)!;
            const f = force.get(id)!;
            const w = anchorWeight(id) * 0.09;
            let mx = f[0] + (anchor[0] - p[0]) * w * 4;
            let my = f[1] + (anchor[1] - p[1]) * w;
            const m = Math.hypot(mx, my);
            if (m > 6) {
                mx = (mx / m) * 6;
                my = (my / m) * 6;
            }
            p[0] += mx;
            p[1] += my;
            residual = Math.max(residual, Math.hypot(mx, my));
        }
        if (residual < 0.08) break;
    }
    const preOrder = new Map([...pos].map(([id, pt]) => [id, [...pt] as [number, number]]));
    // Reading order is sacred: enforce a minimum vertical gap between
    // consecutive group members (world y descends down the transcript).
    const sequence: Array<{ id: string; gap: number }> = [];
    groups.forEach((group, gi) => {
        group.forEach((id, i) => sequence.push({ id, gap: i === 0 && gi > 0 ? 78 : 50 }));
    });
    for (let i = 1; i < sequence.length; i++) {
        const prev = pos.get(sequence[i - 1]!.id);
        const cur = pos.get(sequence[i]!.id);
        if (prev && cur && cur[1] > prev[1] - sequence[i]!.gap) {
            cur[1] = prev[1] - sequence[i]!.gap;
        }
    }
    let displaced = 0;
    compositeWarm.clear();
    for (const node of model.nodes) {
        const p = pos.get(node.id)!;
        const anchor = anchors.get(node.id)!;
        if (Math.hypot(p[0] - anchor[0], p[1] - anchor[1]) > 6) displaced++;
        compositeWarm.set(node.id, preOrder.get(node.id) ?? [p[0], p[1]]);
        node.position = [p[0], p[1], node.position[2] ?? 0];
    }
    compositeStats.iterations = iterations;
    compositeStats.residual = residual;
    compositeStats.displaced = displaced;
};

const buildModel = (kernel: Kernel): RenderModel => {
    const viewLines = transcriptLines(kernel);
    const lines =
        ghostFuture && feature('ghost-future') && seq !== undefined
            ? transcriptLines(active().kernel)
            : viewLines;
    const viewLineIDs = new Set(viewLines.map((line) => line.id));
    const termLines = lines.map(toLine);
    const effDensity: Exclude<Density, 'auto'> =
        density === 'auto'
            ? termLines.length > 26
                ? 'compact'
                : termLines.length > 16
                  ? 'comfortable'
                  : 'roomy'
            : density;
    const baseStyle = feature('fluid-zoom')
        ? styleForZoom(effDensity, renderer.getViewport?.().zoom ?? 1)
        : bandStyle(effDensity);
    const style = layoutMode === 'radial' ? { ...baseStyle, width: 360 } : baseStyle;
    const subgraphParts = (lineID: string) => {
        const lineIDSet = new Set(termLines.map((entry) => entry.id));
        const neighbours =
            depth === 'facts'
                ? []
                : attachedOf(kernel, lineID).filter((other) => !lineIDSet.has(other.id));
        const deep: Array<Kernel['nodes'][number]> = [];
        if (depth === 'deep') {
            const seen = new Set([lineID, ...neighbours.map((n) => n.id)]);
            for (const neighbour of neighbours) {
                for (const other of attachedOf(kernel, neighbour.id)) {
                    if (seen.has(other.id) || lineIDSet.has(other.id)) continue;
                    seen.add(other.id);
                    deep.push(other);
                    if (deep.length >= 6) break;
                }
                if (deep.length >= 6) break;
            }
        }
        return { neighbours, deep };
    };
    const fluidBase = feature('fluid-zoom') ? style.height : DENSITY_BASE[effDensity];
    const panelExtra = feature('fluid-zoom') ? 0 : zoomBand === 'panel' ? 52 : 0;
    const salienceBase = (line: TerminalLine): number => {
        if (salience === 'wrapped') {
            const rows = Math.max(1, Math.ceil(line.text.length / 85));
            return fluidBase + (rows - 1) * 18 + panelExtra;
        }
        if (salience !== 'role') return zoomBand === 'panel' ? fluidBase + 52 : fluidBase;
        const roleBase =
            line.role === 'user'
                ? 30
                : line.role === 'assistant'
                  ? 26
                  : line.kind === 'action'
                    ? 20
                    : line.kind === 'boundary'
                      ? 14
                      : 22;
        return Math.round(roleBase * (fluidBase / 24)) + panelExtra;
    };
    const slotHeights = new Map<string, number>();
    for (const line of termLines) {
        const base = salienceBase(line);
        if (!expandedLines.has(line.id)) {
            slotHeights.set(line.id, base);
            continue;
        }
        const parts = subgraphParts(line.id);
        slotHeights.set(
            line.id,
            expandStyle === 'below' || expandStyle === 'inline'
                ? base + 104 + (parts.neighbours.length + parts.deep.length) * 92
                : base,
        );
    }
    const slotCenters = new Map<string, { x: number; y: number }>();
    const chapters = layoutMode === 'segments' ? terminalChapters(termLines) : [];
    const compositeChapters = layoutMode === 'composite' ? terminalChapters(termLines) : [];
    const compositeGroups: string[][] = compositeChapters.map((chapter) => {
        const start = termLines.findIndex((line) => line.id === chapter.startID);
        const end = termLines.findIndex((line) => line.id === chapter.endID);
        return start < 0 || end < start
            ? []
            : termLines.slice(start, end + 1).map((line) => line.id);
    });
    {
        let cursorY = 0;
        if (layoutMode === 'segments') {
            chapters.forEach((chapter, ci) => {
                let y = 0;
                const start = termLines.findIndex((line) => line.id === chapter.startID);
                const end = termLines.findIndex((line) => line.id === chapter.endID);
                for (let i = Math.max(0, start); i <= end && i >= 0; i++) {
                    const line = termLines[i]!;
                    const h = slotHeights.get(line.id) ?? 24;
                    slotCenters.set(line.id, {
                        x: ci * (GRID.maxWidth + 90) + GRID.maxWidth / 2,
                        y: y - h / 2,
                    });
                    y -= h + DENSITY_GAP[effDensity];
                }
            });
        } else if (layoutMode === 'radial') {
            const radialChapters = terminalChapters(termLines);
            radialChapters.forEach((chapter, ci) => {
                const angle = (ci * 2 * Math.PI) / Math.max(1, radialChapters.length);
                let dist = 520;
                const start = termLines.findIndex((line) => line.id === chapter.startID);
                const end = termLines.findIndex((line) => line.id === chapter.endID);
                for (let i = Math.max(0, start); i <= end && i >= 0; i++) {
                    const line = termLines[i]!;
                    const h = slotHeights.get(line.id) ?? 24;
                    dist += h / 2;
                    slotCenters.set(line.id, {
                        x: Math.sin(angle) * dist,
                        y: Math.cos(angle) * dist,
                    });
                    dist += h / 2 + DENSITY_GAP[effDensity];
                }
            });
        } else if (layoutMode === 'grid') {
            // Turn ranges as blocks; a singleton chapter (e.g. the leading
            // boundary note) folds into the next block instead of wasting a cell.
            const ranges: Array<[number, number]> = terminalChapters(termLines).map((chapter) => [
                termLines.findIndex((line) => line.id === chapter.startID),
                termLines.findIndex((line) => line.id === chapter.endID),
            ]);
            for (let ri = ranges.length - 1; ri >= 0; ri--) {
                const [start, end] = ranges[ri]!;
                if (end - start >= 1 || ranges.length === 1) continue;
                const next = ranges[ri + 1];
                const prev = ranges[ri - 1];
                if (next) next[0] = start;
                else if (prev) prev[1] = end;
                ranges.splice(ri, 1);
            }
            const cols = 3;
            const blockGapX = 70;
            const blockGapY = 44;
            let rowY = 0;
            for (let base = 0; base < ranges.length; base += cols) {
                const row = ranges.slice(base, base + cols);
                const heights = row.map(([start, end]) => {
                    let height = 0;
                    for (let i = Math.max(0, start); i <= end && i >= 0; i++)
                        height +=
                            (slotHeights.get(termLines[i]!.id) ?? 24) + DENSITY_GAP[effDensity];
                    return height;
                });
                const rowHeight = Math.max(0, ...heights);
                row.forEach(([start, end], ci) => {
                    let y = rowY;
                    for (let i = Math.max(0, start); i <= end && i >= 0; i++) {
                        const line = termLines[i]!;
                        const h = slotHeights.get(line.id) ?? 24;
                        slotCenters.set(line.id, {
                            x: ci * (GRID.maxWidth + blockGapX) + GRID.maxWidth / 2,
                            y: y - h / 2,
                        });
                        y -= h + DENSITY_GAP[effDensity];
                    }
                });
                rowY -= rowHeight + blockGapY;
            }
        } else {
            const selIdx = Math.max(
                0,
                termLines.findIndex((line) => line.id === selectedID),
            );
            const turnOfLine = new Map<string, number>();
            for (const [ci, chapter] of terminalChapters(termLines).entries()) {
                const start = termLines.findIndex((line) => line.id === chapter.startID);
                const end = termLines.findIndex((line) => line.id === chapter.endID);
                for (let i = Math.max(0, start); i <= end && i >= 0; i++)
                    turnOfLine.set(termLines[i]!.id, ci);
            }
            termLines.forEach((line, idx) => {
                const h = slotHeights.get(line.id) ?? 24;
                const indent =
                    layoutMode === 'lanes'
                        ? line.role === 'user'
                            ? 0
                            : line.kind === 'action'
                              ? 180
                              : line.role === 'assistant'
                                ? 90
                                : 45
                        : layoutMode === 'cascade'
                          ? ((turnOfLine.get(line.id) ?? 0) % 4) * 150 +
                            (line.role === 'user' ? 0 : line.kind === 'action' ? 36 : 18)
                          : layoutMode === 'wave'
                            ? Math.sin(idx * 0.7) * 280
                            : 0;
                const distance = Math.abs(idx - selIdx);
                const stepH =
                    layoutMode === 'focus' && distance > 1 ? h / (1 + (distance - 1) * 0.5) : h;
                slotCenters.set(line.id, {
                    x: GRID.maxWidth / 2 + indent,
                    y: cursorY - stepH / 2,
                });
                cursorY -= stepH + DENSITY_GAP[effDensity];
            });
        }
    }
    const originY = layoutMode === 'radial' ? 0 : (slotCenters.get(termLines[0]?.id ?? '')?.y ?? 0);
    const dy = -1;
    const rawPlace = (id: string): { x: number; y: number } => {
        const center = slotCenters.get(id);
        if (!center) return { x: 0, y: originY };
        return {
            x: center.x,
            y: originY + (center.y - originY) * style.scaleY,
        };
    };
    lastDy = dy;
    const paneOf = new Map<string, Pane>();
    const paneLists = new Map<string, string[]>(panes.map((pane) => [pane.id, []]));
    termLines.forEach((line, idx) => {
        const pane =
            panes.find(
                (candidate) =>
                    idx >= candidate.from && (candidate.to === null || idx < candidate.to),
            ) ?? panes.at(-1)!;
        paneOf.set(line.id, pane);
        paneLists.get(pane.id)!.push(line.id);
    });
    paneLineIds = paneLists;
    const termLineIDs = new Set(termLines.map((line) => line.id));
    userGroupMembers = new Map(
        userGroups.map((grp) => [grp.id, grp.lineIds.filter((id) => termLineIDs.has(id))]),
    );
    const groupOfLine = new Map<string, UserGroup>();
    for (const grp of userGroups) {
        for (const id of userGroupMembers.get(grp.id) ?? []) groupOfLine.set(id, grp);
    }
    const focusedMembers =
        feature('user-groups') && focusedGroupId
            ? new Set(userGroupMembers.get(focusedGroupId) ?? [])
            : undefined;
    const paneMinLeft = new Map(
        panes.map((pane) => {
            const ids = paneLists.get(pane.id) ?? [];
            const min = ids.length
                ? Math.min(0, ...ids.map((id) => rawPlace(id).x - style.width / 2))
                : 0;
            return [pane.id, min] as const;
        }),
    );
    const paneTransform = (pane: Pane | undefined): TranscriptFrame =>
        feature('transcript-frame') && pane ? pane : IDENTITY_FRAME;
    const place = (id: string): { x: number; y: number } => {
        const raw = rawPlace(id);
        const pane = paneOf.get(id) ?? panes[0]!;
        const t = paneTransform(pane);
        const go = feature('user-groups') ? groupOfLine.get(id) : undefined;
        return {
            x: t.x + (raw.x - (paneMinLeft.get(pane.id) ?? 0)) * t.scale + (go?.x ?? 0),
            y: t.y + raw.y * t.scale + (go?.y ?? 0),
        };
    };
    lastPlaced = new Map(termLines.map((line) => [line.id, place(line.id)]));

    const nodes: RenderNode[] = [];
    const edges: RenderEdge[] = [];
    const lineIDs = new Set(lines.map((node) => node.id));

    chipTargets.clear();
    if (layoutMode === 'segments') {
        for (const chapter of chapters) {
            const firstLine = termLines.find((line) => line.id === chapter.startID);
            if (!firstLine) continue;
            const pos = place(firstLine.id);
            const firstUser = termLines
                .slice(
                    termLines.findIndex((l) => l.id === chapter.startID),
                    termLines.findIndex((l) => l.id === chapter.endID) + 1,
                )
                .find((l) => l.role === 'user');
            nodes.push({
                id: `chapter:${chapter.id}`,
                kind: 'chapter',
                label: chapter.label,
                html: `<div class="segment-head"><span class="seg-label">${esc(chapter.label)}</span><span>${esc((firstUser?.text ?? '').slice(0, 42))}</span></div>`,
                position: [pos.x, 46, 0],
                size: [GRID.maxWidth, 32, 1],
                status: 'neutral',
                interactive: true,
                data: { useRawHtml: true },
            });
        }
    }

    const conversation = kernel.nodes.find((node) => node.kind === 'conversation');
    if (layoutMode !== 'segments' && layoutMode !== 'radial' && conversation && lines.length) {
        const head = place(lines[0]!.id);
        nodes.push({
            id: conversation.id,
            kind: 'conversation',
            label: conversation.label ?? conversation.id,
            html: `<div class="sg-terminal-line" data-kind="conversation"><span class="tg-gutter">◆</span>${esc(conversation.label ?? conversation.id)}</div>`,
            position: [head.x, head.y - dy * (style.height + 26), 0],
            size: [280, 30, 1],
            status: 'neutral',
            interactive: true,
            data: { useRawHtml: true },
        });
    }

    const showTurnGroups =
        layoutMode === 'composite' ||
        (layoutMode === 'spine' && (zoomBand === 'dot' || zoomBand === 'chip'));
    const turnChapters = showTurnGroups ? terminalChapters(termLines) : [];
    const parentByLine = new Map<string, string>();
    if (showTurnGroups) {
        for (const chapter of turnChapters) {
            const start = termLines.findIndex((entry) => entry.id === chapter.startID);
            const end = termLines.findIndex((entry) => entry.id === chapter.endID);
            if (start < 0 || end < start) continue;
            const gid = `turn:${chapter.id}`;
            const members = termLines.slice(start, end + 1).map((entry) => entry.id);
            if (members.length < 2) continue;
            for (const member of members) parentByLine.set(member, gid);
            if (layoutMode === 'composite') continue;
            const placed = members.map((id) => place(id));
            const xs = placed.map((point) => point.x);
            const ys = placed.map((point) => point.y);
            nodes.push({
                id: gid,
                kind: 'chapter',
                label: chapter.label,
                shape: 'group',
                position: [
                    (Math.min(...xs) + Math.max(...xs)) / 2,
                    (Math.min(...ys) + Math.max(...ys)) / 2,
                    -1,
                ],
                size: [
                    Math.max(...xs) - Math.min(...xs) + style.width + 40,
                    Math.abs(Math.max(...ys) - Math.min(...ys)) + style.height + 24,
                    1,
                ],
                status: 'neutral',
                data: { members },
            });
        }
    }
    let turnIdx = 0;
    lines.forEach((node, lineIndex) => {
        if (lineIndex > 0 && toLine(node).role === 'user') turnIdx++;
        const pos = place(node.id);
        const line = toLine(node);
        const selected = node.id === selectedID || multiSel.has(node.id);
        const roleLabel =
            node.kind === 'action'
                ? 'TOOL'
                : line.role === 'user'
                  ? 'YOU'
                  : line.role === 'assistant'
                    ? 'ASST'
                    : node.kind === 'boundary'
                      ? 'BOUNDARY'
                      : 'NOTE';
        const shownText =
            zoomBand === 'chip' && line.text.length > 34 ? `${line.text.slice(0, 34)}…` : line.text;
        const html =
            zoomBand === 'dot'
                ? terminalLineHTML(line, glyphs, { band: 'dot' })
                : `<span class="role-chip role-${esc(line.role ?? node.kind)}">${roleLabel}</span><span class="line-text">${esc(shownText)}</span>`;
        const lineActions =
            selected && zoomBand !== 'dot'
                ? `<span class="line-actions"><button type="button" data-action="toggle">${expandedLines.has(node.id) ? 'Detach' : 'Attach'}</button>${node.id.includes(':entry:') ? '<button type="button" data-action="fork">Fork</button>' : ''}</span>`
                : '';
        const facts =
            zoomBand === 'panel'
                ? `<div class="card-row">${factsRows(node)
                      .slice(0, 4)
                      .map(([k, v]) => `${esc(k)}: ${esc(v)}`)
                      .join(' · ')}</div>`
                : '';
        const slotH = (slotHeights.get(node.id) ?? 24) * style.scaleY;
        const isExpanded = expandedLines.has(node.id);
        const nodeY =
            isExpanded && expandStyle === 'below' ? pos.y + dy * (-slotH / 2 + 12) : pos.y;
        const nodeH =
            (isExpanded && expandStyle === 'inline') ||
            ((salience === 'role' || salience === 'wrapped') &&
                (zoomBand === 'card' || zoomBand === 'panel'))
                ? slotH
                : style.height;
        const nodeW =
            salience === 'role' && (zoomBand === 'card' || zoomBand === 'panel')
                ? node.kind === 'action'
                    ? 560
                    : node.kind === 'boundary'
                      ? 520
                      : node.kind === 'state'
                        ? 620
                        : GRID.maxWidth
                : style.width;
        const inlineFacts =
            isExpanded && expandStyle === 'inline'
                ? `<div class="inline-facts">${factsRows(node)
                      .slice(0, 6)
                      .map(([k, v]) => `<div class="card-row">${esc(k)}: ${esc(v)}</div>`)
                      .join('')}${subgraphParts(node.id)
                      .neighbours.map(
                          (other) =>
                              `<div class="card-row">↳ ${esc(other.kind)}: ${esc(other.label ?? other.id)}</div>`,
                      )
                      .join('')}${subgraphParts(node.id)
                      .deep.map(
                          (other) =>
                              `<div class="card-row">↳↳ ${esc(other.kind)}: ${esc(other.label ?? other.id)}</div>`,
                      )
                      .join('')}</div>`
                : '';
        nodes.push({
            id: node.id,
            kind: node.kind,
            label: node.label ?? node.id,
            html: `<div class="sg-terminal-line turn-${turnIdx % 2}${salience === 'wrapped' ? ' wrap-text' : ''}" data-node-id="${esc(node.id)}" data-kind="${esc(node.kind)}" data-role="${esc(line.role ?? '')}" data-status="${esc(line.status)}" data-selected="${selected}"${[
                focusedMembers && !focusedMembers.has(node.id)
                    ? 'opacity:0.15'
                    : !viewLineIDs.has(node.id)
                      ? 'opacity:0.25'
                      : fadeMode === 'age'
                        ? `opacity:${(0.42 + 0.58 * (lines.length <= 1 ? 1 : lineIndex / (lines.length - 1))).toFixed(2)}`
                        : '',
                zoomBand === 'card' || zoomBand === 'panel'
                    ? `font-size:${paneTransform(paneOf.get(node.id)).font}px`
                    : '',
            ]
                .filter(Boolean)
                .map((part) => ` style="${part}"`)
                .join('')}>${html}${lineActions}${inlineFacts}${facts}</div>`,
            position: [pos.x, nodeY, 0],
            size: [
                nodeW * paneTransform(paneOf.get(node.id)).scale,
                nodeH * paneTransform(paneOf.get(node.id)).scale,
                1,
            ],
            ...(parentByLine.get(node.id) ? { parent: parentByLine.get(node.id) } : {}),
            status: lineStatus(node),
            interactive: true,
            affordances:
                feature('metaframes') && feature('affordance-select') ? ['select'] : [],
            data: { useRawHtml: true, terminal: true },
        });
    });

    // Attachments: expanded lines (and the selected line at panel band) grow
    // a detail card plus any non-line neighbours into the canvas.
    const attachTo = (lineID: string): void => {
        if ((expandStyle === 'inline' || expandStyle === 'sheet') && lineIDs.has(lineID)) return;
        const node = kernel.nodes.find((n) => n.id === lineID);
        if (!node) return;
        const pos = lineIDs.has(lineID)
            ? place(lineID)
            : (() => {
                  const constellation = kernel.nodes.filter(
                      (n) =>
                          !TRANSCRIPT_KINDS.has(n.kind) &&
                          n.kind !== 'conversation' &&
                          n.kind !== 'run',
                  );
                  const idx = Math.max(
                      0,
                      constellation.findIndex((n) => n.id === lineID),
                  );
                  const maxX = lines.length
                      ? Math.max(...lines.map((line) => place(line.id).x))
                      : 0;
                  return {
                      x: maxX + style.width / 2 + 190,
                      y: place(lines[0]?.id ?? '').y + dy * idx * 64,
                  };
              })();
        if (expandStyle === 'satellites') {
            const chips: Array<{ id: string; label: string; target: string }> = factsRows(node)
                .slice(0, 4)
                .map(([k, v], i) => ({
                    id: `${lineID}#fact${i}`,
                    label: `${k}: ${v}`,
                    target: lineID,
                }));
            const parts = subgraphParts(lineID);
            for (const other of [...parts.neighbours, ...parts.deep])
                chips.push({
                    id: other.id,
                    label: `${other.kind}: ${other.label ?? other.id}`,
                    target: other.id,
                });
            chips.forEach((chip, i) => {
                const col = i % 2;
                const row = Math.floor(i / 2);
                const cx = pos.x + style.width / 2 + 46 + 46 + col * 102;
                const cy = pos.y + dy * (row * 38);
                chipTargets.set(chip.id, chip.target);
                nodes.push({
                    id: chip.id,
                    kind: 'fact',
                    label: chip.label,
                    html: `<div class="satellite-chip">${esc(chip.label)}</div>`,
                    position: [cx, cy, 0],
                    size: [96, 30, 1],
                    status: 'neutral',
                    interactive: true,
                    data: { useRawHtml: true },
                });
                edges.push({
                    id: `sat:${lineID}:${chip.id}`,
                    source: lineID,
                    target: chip.id,
                    kind: 'orders',
                });
            });
            return;
        }
        const detailID = `${lineID}#detail`;
        const rows = factsRows(node)
            .slice(0, 6)
            .map(([k, v]) => `<div class="card-row">${esc(k)}: ${esc(v)}</div>`)
            .join('');
        const slotHeight = (slotHeights.get(lineID) ?? 24) * style.scaleY;
        const detailY = lineIDs.has(lineID) ? pos.y + dy * (slotHeight / 2 - 52) : pos.y + dy * 76;
        nodes.push({
            id: detailID,
            kind: 'detail',
            label: 'facts',
            html: `<div class="durable-card" data-kind="${esc(node.kind)}"><div class="card-title">${esc(node.kind)} facts</div>${rows}</div>`,
            position: expandStyle === 'column' ? [886, pos.y, 0] : [pos.x, detailY, 0],
            size: [340, 96, 1],
            status: 'neutral',
            interactive: true,
            data: { useRawHtml: true },
        });
        edges.push({
            id: `attach:${lineID}:${detailID}`,
            source: lineID,
            target: detailID,
            kind: 'orders',
        });
        const parts = subgraphParts(lineID);
        [...parts.neighbours, ...parts.deep].forEach((other, i) => {
            const nid = other.id;
            nodes.push({
                id: nid,
                kind: other.kind,
                label: other.label ?? nid,
                html: `<div class="durable-card" data-kind="${esc(other.kind)}"><div class="card-title">${esc(other.kind)}</div><div class="card-row">${esc(other.label ?? nid)}</div></div>`,
                position:
                    expandStyle === 'column'
                        ? [886, pos.y + dy * (i + 1) * 100, 0]
                        : [pos.x, detailY + dy * (i + 1) * 100, 0],
                size: [300, 84, 1],
                status: lineStatus(other),
                interactive: true,
                data: { useRawHtml: true },
            });
            const edge = kernel.edges.find(
                (e) =>
                    (e.source === lineID && e.target === nid) ||
                    (e.source === nid && e.target === lineID),
            );
            edges.push({
                id: `attach:${lineID}:${nid}`,
                source: lineID,
                target: nid,
                kind: edge?.kind ?? 'orders',
                directed: true,
            });
        });
    };
    for (const id of expandedLines)
        if (viewLineIDs.has(id) || kernel.nodes.some((n) => n.id === id)) attachTo(id);
    if (
        zoomBand === 'panel' &&
        selectedID &&
        lineIDs.has(selectedID) &&
        !expandedLines.has(selectedID)
    )
        attachTo(selectedID);

    if (orbitOn && feature('orbit') && selectedID && lineIDs.has(selectedID)) {
        const sel = selectedID;
        const byID = new Map(kernel.nodes.map((n) => [n.id, n] as const));
        const orbitNeighbours: Array<Kernel['nodes'][number]> = [];
        const seenOrbit = new Set<string>([sel]);
        for (const edge of kernel.edges) {
            const otherID =
                edge.source === sel ? edge.target : edge.target === sel ? edge.source : undefined;
            if (!otherID || seenOrbit.has(otherID)) continue;
            const other = byID.get(otherID);
            if (!other || other.kind === 'conversation' || other.kind === 'run') continue;
            seenOrbit.add(otherID);
            orbitNeighbours.push(other);
        }
        const pos = place(selectedID);
        orbitNeighbours.slice(0, 8).forEach((other, i) => {
            const angle =
                orbitNeighbours.length === 1
                    ? 0
                    : (-55 + (110 * i) / (orbitNeighbours.length - 1)) * (Math.PI / 180);
            const edge = kernel.edges.find(
                (e) =>
                    (e.source === selectedID && e.target === other.id) ||
                    (e.source === other.id && e.target === selectedID),
            );
            edges.push({
                id: `orbit:${sel}:${other.id}`,
                source: sel,
                target: other.id,
                kind: edge?.kind ?? 'orders',
                directed: true,
            });
            if (!lineIDs.has(other.id))
                nodes.push({
                    id: other.id,
                    kind: other.kind,
                    label: other.label ?? other.id,
                    html: `<div class="orbit-chip">${esc(other.kind)} · ${esc((other.label ?? other.id).slice(0, 22))}</div>`,
                    position: [
                        pos.x + style.width / 2 + 60 + Math.cos(angle) * 210,
                        pos.y + dy * Math.sin(angle) * 210,
                        0,
                    ],
                    size: [168, 36, 1],
                    status: lineStatus(other),
                    interactive: true,
                    data: { useRawHtml: true },
                });
        });
    }

    // Constellation: every non-line fact (tasks, signals, config, usage)
    // as a persistent right-hand column of chips with its own edges.
    {
        const constellation = kernel.nodes
            .filter(
                (node) =>
                    !TRANSCRIPT_KINDS.has(node.kind) &&
                    node.kind !== 'conversation' &&
                    node.kind !== 'run',
            )
            .slice(0, 12);
        if (constellation.length && lines.length) {
            const maxX = Math.max(...lines.map((line) => place(line.id).x));
            const cx = maxX + style.width / 2 + 190;
            const firstY = place(lines[0]!.id).y;
            const member = new Set(constellation.map((node) => node.id));
            for (const edge of kernel.edges)
                if (member.has(edge.source) && member.has(edge.target))
                    edges.push({
                        id: `constellation:${edge.kind}:${edge.source}:${edge.target}`,
                        source: edge.source,
                        target: edge.target,
                        kind: edge.kind,
                        directed: true,
                    });
            constellation.forEach((node, i) => {
                const data = dataOf(node);
                const label =
                    str(data['doc']) === 'pi.usage'
                        ? `usage · ${scalar(data['totalTokens'])} tok`
                        : (node.label ?? node.id);
                nodes.push({
                    id: node.id,
                    kind: node.kind,
                    label: node.label ?? node.id,
                    html: `<div class="constellation-chip" data-kind="${esc(node.kind)}"><span class="c-kind">${esc(node.kind)}</span><span>${esc(label)}</span></div>`,
                    position: [cx, firstY + dy * i * 64, 0],
                    size: [240, 44, 1],
                    status: lineStatus(node),
                    interactive: true,
                    data: { useRawHtml: true },
                });
            });
        }
    }

    // Mention refs: @doc / @line:tail tokens in text link lines to the
    // config/line nodes they name — cross-type edges from real content.
    {
        const docByName = new Map(
            kernel.nodes
                .filter((node) => str(dataOf(node)['doc']))
                .map((node) => [str(dataOf(node)['doc']), node.id]),
        );
        const lineByTail = new Map(
            lines.map((line) => [line.id.split(':entry:')[1] ?? line.id, line.id]),
        );
        const nodeIDs = new Set(nodes.map((node) => node.id));
        const seenRef = new Set<string>();
        for (const lineNode of lines) {
            for (const match of toLine(lineNode).text.matchAll(/@([a-z0-9._-]+)/gi)) {
                const token = match[1]!;
                const target =
                    docByName.get(token) ??
                    (token.startsWith('line:') ? lineByTail.get(token.slice(5)) : undefined);
                if (!target || target === lineNode.id || !nodeIDs.has(target)) continue;
                const eid = `ref:${lineNode.id}:${target}`;
                if (seenRef.has(eid)) continue;
                seenRef.add(eid);
                edges.push({ id: eid, source: lineNode.id, target, kind: 'ref', directed: true });
            }
        }
    }

    // Checkpoint markers: diamonds at the line where each checkpoint was taken.
    for (const cp of checkpoints) {
        if (cp.tabId !== activeID) continue;
        const atKernel = foldKernelOps(active().ops.slice(0, cp.seq));
        const atLine = transcriptLines(atKernel).at(-1);
        if (!atLine || !lineIDs.has(atLine.id)) continue;
        const pos = place(atLine.id);
        nodes.push({
            id: `checkpoint:${cp.id}`,
            kind: 'checkpoint',
            label: cp.label,
            html: `<div class="checkpoint-marker" title="${esc(cp.label)}">◆</div>`,
            position: [pos.x - style.width / 2 - 26, pos.y, 0],
            size: [28, 28, 1],
            status: 'warning',
            interactive: true,
            data: { useRawHtml: true, checkpointId: cp.id },
        });
    }

    if (allTabsOn && feature('all-tabs')) {
        let ghostCol = 0;
        for (const otherTab of tabs.values()) {
            if (otherTab.id === activeID) continue;
            ghostCol++;
            const ghostLines = transcriptLines(otherTab.kernel);
            const ghostX = ghostCol * (GRID.maxWidth + 90) + GRID.maxWidth / 2;
            let ghostY = 0;
            for (const lineNode of ghostLines) {
                const gLine = toLine(lineNode);
                const h = DENSITY_BASE[effDensity];
                nodes.push({
                    id: `${otherTab.id}:${lineNode.id}`,
                    kind: lineNode.kind,
                    label: lineNode.label ?? lineNode.id,
                    html: `<div class="sg-terminal-line ghost-line" data-kind="${esc(lineNode.kind)}" data-role="${esc(gLine.role ?? '')}">${esc(gLine.text)}</div>`,
                    position: [ghostX, ghostY - h / 2, 0],
                    size: [GRID.maxWidth, h, 1],
                    status: lineStatus(lineNode),
                    interactive: true,
                    data: { useRawHtml: true, ghostTab: otherTab.id },
                });
                ghostY -= h + DENSITY_GAP[effDensity];
            }
            if (otherTab.parentID === activeID && otherTab.forkEntry && ghostLines[0]) {
                const parentLine = lines.find(
                    (line) => line.id.split(':entry:')[1] === otherTab.forkEntry,
                );
                if (parentLine)
                    edges.push({
                        id: `fork:${parentLine.id}:${otherTab.id}:${ghostLines[0].id}`,
                        source: parentLine.id,
                        target: `${otherTab.id}:${ghostLines[0].id}`,
                        kind: 'fork',
                        directed: true,
                    });
            }
        }
    }

    const chainEdges: RenderEdge[] = [];
    {
        const chapterOf = new Map<string, number>();
        for (const [ci, chapter] of terminalChapters(termLines).entries()) {
            const start = termLines.findIndex((entry) => entry.id === chapter.startID);
            const end = termLines.findIndex((entry) => entry.id === chapter.endID);
            for (let i = Math.max(0, start); i <= end && i >= 0; i++)
                chapterOf.set(termLines[i]!.id, ci);
        }
        lines.forEach((line, i) => {
            const prev = lines[i - 1];
            if (!prev) return;
            if (
                (layoutMode === 'segments' || layoutMode === 'radial' || layoutMode === 'grid') &&
                chapterOf.get(prev.id) !== chapterOf.get(line.id)
            )
                return;
            chainEdges.push({
                id: `orders:${prev.id}:${line.id}`,
                source: prev.id,
                target: line.id,
                kind: 'orders',
            });
        });
    }
    const finalEdges =
        edgesMode === 'none' ? [] : edgesMode === 'all' ? [...edges, ...chainEdges] : edges;
    lastNodeIds = nodes.map((node) => node.id);
    lastEdgeIds = finalEdges.map((edge) => edge.id);
    const model: RenderModel = { nodes, edges: finalEdges };
    if (layoutMode === 'organic')
        solveOrganic(
            model,
            lines.map((line) => line.id),
        );
    if (layoutMode === 'composite') {
        solveComposite(model, compositeGroups);
        compositeGroupMembers = new Map(
            compositeChapters.map((chapter, ci) => [
                `turn:${chapter.id}`,
                compositeGroups[ci] ?? [],
            ]),
        );
        const byId = new Map(model.nodes.map((n) => [n.id, n] as const));
        const plates: RenderNode[] = [];
        compositeChapters.forEach((chapter, ci) => {
            const members = (compositeGroups[ci] ?? []).filter((id) => byId.has(id));
            if (members.length < 2) return;
            const boxes = members.map((id) => {
                const n = byId.get(id)!;
                return {
                    x: n.position[0],
                    y: n.position[1],
                    w: n.size?.[0] ?? GRID.maxWidth,
                    h: n.size?.[1] ?? 40,
                };
            });
            const minX = Math.min(...boxes.map((b) => b.x - b.w / 2));
            const maxX = Math.max(...boxes.map((b) => b.x + b.w / 2));
            const minY = Math.min(...boxes.map((b) => b.y - b.h / 2));
            const maxY = Math.max(...boxes.map((b) => b.y + b.h / 2));
            const gid = `turn:${chapter.id}`;
            plates.push({
                id: gid,
                kind: 'chapter',
                label: chapter.label,
                html: `<div class="group-plate" data-node-id="${esc(gid)}" title="${esc(chapter.label)} · double-click to zoom in"></div>`,
                position: [(minX + maxX) / 2, (minY + maxY) / 2, -1],
                size: [maxX - minX + 48, maxY - minY + 48, 1],
                status: 'neutral',
                interactive: true,
                affordances:
                    feature('metaframes') && feature('affordance-zoom') ? ['zoom'] : [],
                data: { useRawHtml: true, members },
            });
        });
        model.nodes = [...plates, ...model.nodes];
        lastNodeIds = model.nodes.map((n) => n.id);
    } else {
        compositeGroupMembers = new Map();
    }
    if (feature('user-groups')) {
        const byIdNow = new Map(model.nodes.map((n) => [n.id, n] as const));
        const userPlates: RenderNode[] = [];
        for (const grp of userGroups) {
            const members = (userGroupMembers.get(grp.id) ?? []).filter((id) => byIdNow.has(id));
            if (members.length < 2) continue;
            const boxes = members.map((id) => {
                const n = byIdNow.get(id)!;
                return {
                    x: n.position[0],
                    y: n.position[1],
                    w: n.size?.[0] ?? GRID.maxWidth,
                    h: n.size?.[1] ?? 40,
                };
            });
            const minX = Math.min(...boxes.map((b) => b.x - b.w / 2));
            const maxX = Math.max(...boxes.map((b) => b.x + b.w / 2));
            const minY = Math.min(...boxes.map((b) => b.y - b.h / 2));
            const maxY = Math.max(...boxes.map((b) => b.y + b.h / 2));
            const gid = `usergroup:${grp.id}`;
            userPlates.push({
                id: gid,
                kind: 'chapter',
                label: grp.label,
                html: `<div class="user-plate" data-node-id="${esc(gid)}" title="${esc(grp.label)} · double-click to zoom"></div>`,
                position: [(minX + maxX) / 2, (minY + maxY) / 2, -1],
                size: [maxX - minX + 48, maxY - minY + 48, 1],
                status: 'neutral',
                interactive: true,
                affordances:
                    feature('metaframes') && feature('affordance-zoom') ? ['zoom'] : [],
                data: { useRawHtml: true, members },
            });
        }
        model.nodes = [...userPlates, ...model.nodes];
        lastNodeIds = model.nodes.map((n) => n.id);
    }
    // Pane chrome as native frame nodes: one per pane over the union of its
    // lines' model rects (settle-synced like zoom frames). The plate sits
    // BELOW the lines and turn plates (z=-2, under their -1) so cards keep
    // their picks; head and grip live in the pad zone outside the cards.
    lastPaneRects = new Map();
    if (feature('transcript-frame')) {
        const frameNodes: RenderNode[] = [];
        const byIdAll = new Map(model.nodes.map((n) => [n.id, n] as const));
        const theme = THEMES[themeMode];
        const colors = {
            panel: theme.surface,
            line: theme.border,
            accent: theme.accent,
            muted: theme.textMuted,
            text: theme.text,
        };
        panes.forEach((pane, idx) => {
            const ids = paneLineIds.get(pane.id) ?? [];
            const rects = ids.flatMap((id) => {
                const n = byIdAll.get(id);
                if (!n) return [];
                const w = n.size?.[0] ?? 0;
                const h = n.size?.[1] ?? 0;
                return [
                    {
                        x0: n.position[0] - w / 2,
                        y0: n.position[1] - h / 2,
                        x1: n.position[0] + w / 2,
                        y1: n.position[1] + h / 2,
                    },
                ];
            });
            if (!rects.length) return;
            const pad = 30;
            const x0 = Math.min(...rects.map((r) => r.x0)) - pad;
            const x1 = Math.max(...rects.map((r) => r.x1)) + pad;
            const y0 = Math.min(...rects.map((r) => r.y0)) - pad;
            const y1 = Math.max(...rects.map((r) => r.y1)) + pad;
            const width = x1 - x0;
            const height = y1 - y0;
            lastPaneRects.set(pane.id, { x: x0, y: y0, width, height });
            const title =
                panes.length === 1 ? 'Transcript' : `Transcript ${idx + 1}/${panes.length}`;
            frameNodes.push({
                id: paneFrameId(pane.id),
                kind: 'frame',
                label: title,
                position: [
                    (x0 + x1) / 2,
                    (y0 + y1) / 2 + FRAME_METRICS.headH / 2,
                    -2 - idx * 0.01,
                ],
                size: [width, height, 1],
                interactive: true,
                affordances:
                    feature('metaframes') && feature('affordance-move') ? ['move'] : [],
                data: {
                    title,
                    focused: ids.includes(selectedID ?? ''),
                    colors,
                    fontFamily: theme.fontFamily,
                    left: [
                        { type: 'button', act: 'font-down', label: 'A−', ariaLabel: 'Decrease pane font' },
                        { type: 'chip', id: 'font', text: `${pane.font}px`, tone: 'muted' },
                        { type: 'button', act: 'font-up', label: 'A+', ariaLabel: 'Increase pane font' },
                    ],
                    right: [
                        ...(feature('pane-split') && ids.length >= 2
                            ? [
                                  {
                                      type: 'button',
                                      act: 'split',
                                      label: '⧉',
                                      ariaLabel: 'Split pane after the selected line',
                                  },
                              ]
                            : []),
                        ...(feature('pane-merge') && idx < panes.length - 1
                            ? [
                                  {
                                      type: 'button',
                                      act: 'merge',
                                      label: 'Merge',
                                      ariaLabel: 'Merge with the next pane',
                                  },
                              ]
                            : []),
                    ],
                },
            } as RenderNode);
        });
        model.nodes = [...frameNodes, ...model.nodes];
    }
    lastPositions = new Map(
        model.nodes.map((node) => [node.id, [node.position[0], node.position[1]] as const]),
    );
    nodeAffordances = new Map(
        model.nodes.map(
            (node) =>
                [
                    node.id,
                    node.affordances ??
                        (node.id.startsWith('turn:') || node.id.startsWith('usergroup:')
                            ? ['zoom']
                            : ['select']),
                ] as const,
        ),
    );
    return model;
};

const renderSelection = (kernel: Kernel): void => {
    const node = kernel.nodes.find((candidate) => candidate.id === selectedID);
    if (!node) {
        el('sheet').hidden = true;
        setStatus(`${zoomBand} · no selection`);
        return;
    }
    setStatus(`${zoomBand} · ${node.kind} ${node.id}`);
    const sheet = el('sheet');
    if (expandStyle === 'sheet' && expandedLines.has(node.id)) {
        sheet.hidden = false;
        el('sheet-title').textContent = `${node.kind} facts — ${node.label ?? node.id}`;
        const links = kernel.edges
            .filter((edge) => edge.source === node.id || edge.target === node.id)
            .map((edge) => (edge.source === node.id ? `→ ${edge.target}` : `← ${edge.source}`));
        el('sheet-body').innerHTML = `<dl>${[
            `<dt>id</dt><dd>${esc(node.id)}</dd>`,
            ...factsRows(node).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`),
            ...(links.length
                ? [`<dt>links</dt><dd>${links.map((link) => esc(link)).join('<br>')}</dd>`]
                : []),
        ].join('')}</dl>`;
    } else {
        sheet.hidden = true;
    }
    const multiBar = el('multi-bar');
    multiBar.hidden = multiSel.size < 2;
    if (multiSel.size >= 2) el('multi-label').textContent = `${multiSel.size} selected`;
};

const togglePin = (id: string): void => {
    if (!feature('pins')) return;
    const at = pins.findIndex((pin) => pin.id === id);
    if (at >= 0) pins.splice(at, 1);
    else {
        const ghostSep = id.indexOf(':d:');
        const tabId =
            ghostSep > 0 && tabs.has(id.slice(0, ghostSep)) ? id.slice(0, ghostSep) : activeID;
        const realID = ghostSep > 0 && tabId !== activeID ? id.slice(ghostSep + 1) : id;
        const tab = tabs.get(tabId);
        const node = tab?.kernel.nodes.find((candidate) => candidate.id === realID);
        pins.push({ id, label: node?.label ?? realID, tabId });
    }
    saveJSON('pi-repl:hybrid-pins', pins);
    render();
};

const renderPins = (): void => {
    const tray = el('pin-tray');
    tray.hidden = !feature('pins') || pins.length === 0;
    if (!pins.length) return;
    tray.replaceChildren(
        ...pins.map((pin) => {
            const chip = document.createElement('div');
            chip.className = 'pin-chip';
            const main = document.createElement('button');
            main.type = 'button';
            main.className = 'chip';
            main.style.border = '0';
            main.style.background = 'transparent';
            main.textContent = pin.label;
            main.title = pin.id;
            main.addEventListener('click', () => {
                if (pin.tabId !== activeID && tabs.has(pin.tabId)) {
                    activeID = pin.tabId;
                    seq = undefined;
                    pendingFit = true;
                }
                const realID = pin.id.startsWith(`${pin.tabId}:d:`)
                    ? pin.id.slice(pin.tabId.length + 1)
                    : pin.id;
                selectedID = realID;
                render();
                centerOn(realID);
            });
            const x = document.createElement('button');
            x.type = 'button';
            x.className = 'pin-x';
            x.textContent = '×';
            x.setAttribute('aria-label', `Unpin ${pin.label}`);
            x.addEventListener('click', () => togglePin(pin.id));
            chip.append(main, x);
            return chip;
        }),
    );
};

const renderTasks = (kernel: Kernel): void => {
    const sleeping = kernel.nodes.filter(
        (node) => node.kind === 'task' && str(dataOf(node)['status']) === 'sleeping',
    );
    const bar = el('tasks');
    bar.hidden = sleeping.length === 0;
    bar.replaceChildren(
        ...sleeping.map((task) => {
            const wrap = document.createElement('span');
            const text = document.createElement('span');
            text.className = 'task-text';
            text.textContent = `${task.label ?? task.id} is sleeping`;
            wrap.append(text);
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'Approve';
            button.addEventListener('click', () => approveTask(task));
            wrap.append(' ', button);
            return wrap;
        }),
    );
};

const renderTabs = (): void => {
    el('tabs').replaceChildren(
        ...[...tabs.values()].map((tab) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = `Conversation ${tab.id}`;
            button.setAttribute('aria-selected', String(tab.id === activeID));
            button.addEventListener('click', () => {
                activeID = tab.id;
                seq = undefined;
                pendingFit = true;
                selectedID = transcriptLines(tab.kernel).at(-1)?.id;
                render();
            });
            return button;
        }),
    );
};

let animating = false;
const animateModel = (
    target: RenderModel,
    from: ReadonlyMap<string, readonly [number, number]>,
): void => {
    if (animating) {
        renderer.setModel(target);
        return;
    }
    animating = true;
    let frame = 0;
    const frames = 22;
    const step = (): void => {
        frame++;
        const t = Math.min(1, frame / frames);
        const e = 1 - Math.pow(1 - t, 3);
        const nodes = target.nodes.map((node) => {
            const start = from.get(node.id) ?? from.get(node.id.split('#')[0]!) ?? node.position;
            return {
                ...node,
                position: [
                    start[0] + (node.position[0] - start[0]) * e,
                    start[1] + (node.position[1] - start[1]) * e,
                    node.position[2] ?? 0,
                ] as [number, number, number],
            };
        });
        renderer.setModel({ nodes, edges: target.edges });
        if (frame < frames) requestAnimationFrame(step);
        else {
            animating = false;
            render();
        }
    };
    step();
};

const renderTimeline = (tab: Tab): void => {
    el('timeline').classList.toggle('active', seq !== undefined);
    el('timeline-track').hidden = !feature('timeline');
    if (!feature('timeline')) return;
    const segs = el('timeline-segments');
    const segClass = (op: KernelOp): string => {
        if (op.op !== 'add-node') return 'seg seg-edge';
        const role = str(op.node.data?.['role']);
        if (op.node.kind === 'message')
            return `seg ${role === 'user' ? 'seg-user' : 'seg-assistant'}`;
        if (op.node.kind === 'action') return 'seg seg-action';
        if (op.node.kind === 'boundary') return 'seg seg-boundary';
        if (op.node.kind === 'task' || op.node.kind === 'pending') return 'seg seg-task';
        return 'seg seg-config';
    };
    segs.replaceChildren(
        ...tab.ops.map((op, i) => {
            const d = document.createElement('div');
            d.className = segClass(op);
            d.title = `op ${i + 1}: ${op.op === 'add-node' ? `${op.node.kind} ${op.node.id}` : op.op}`;
            return d;
        }),
    );
    const frac = tab.ops.length ? ((seq ?? tab.ops.length) / tab.ops.length) * 100 : 100;
    el('timeline-playhead').style.left = `${Math.min(100, Math.max(0, frac))}%`;
};

const renderLineage = (): void => {
    const bar = el('lineage');
    if (!feature('lineage')) {
        bar.hidden = true;
        return;
    }
    const children = [...tabs.values()].filter((tab) => tab.parentID);
    bar.hidden = children.length === 0;
    if (!children.length) return;
    bar.replaceChildren(
        ...children.flatMap((tab) => {
            const arrow = document.createElement('span');
            arrow.textContent = `${tab.parentID} —fork@${tab.forkEntry ?? '?'}→`;
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.textContent = `Conversation ${tab.id}`;
            chip.addEventListener('click', () => {
                activeID = tab.id;
                seq = undefined;
                pendingFit = true;
                selectedID = transcriptLines(tab.kernel).at(-1)?.id;
                render();
            });
            return [arrow, chip];
        }),
    );
};

const renderChapterBar = (kernel: Kernel): void => {
    const bar = el('chapter-bar');
    if (!feature('chapter-bar')) {
        bar.hidden = true;
        return;
    }
    const chapters = terminalChapters(transcriptLines(kernel).map(toLine));
    bar.hidden = chapters.length < 2;
    if (bar.hidden) return;
    bar.replaceChildren(
        ...chapters.map((chapter) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = chapter.label;
            button.addEventListener('click', () => {
                selectedID = chapter.startID;
                render();
                centerOn(chapter.startID);
            });
            return button;
        }),
    );
};

const render = (): void => {
    const tab = active();
    const kernel = viewKernel(tab);
    const slider = el<HTMLInputElement>('asof');
    slider.max = String(Math.max(1, tab.ops.length));
    slider.value = String(seq ?? tab.ops.length);
    el('asof-badge').textContent =
        seq === undefined
            ? `present · ${transcriptLines(tab.kernel).length} lines`
            : `line ${transcriptLines(kernel).length}/${transcriptLines(tab.kernel).length} · op ${seq}/${tab.ops.length} (read-only)`;
    el('composer').dataset['readonly'] = String(seq !== undefined);
    if (layoutMode === 'focus' && selectedID !== lastFocusSel) {
        lastFocusSel = selectedID;
        animateNextModel = true;
    }
    const prevPositions = lastPositions;
    let model = buildModel(kernel);
    if (feature('terminal-node')) {
        terminalNode ??= mountHybridTerminal({
            onChange: () => render(),
            onCommand: runTerminalCommand,
        });
        model = terminalNode.augment(model);
    } else if (terminalNode) {
        terminalNode.destroy();
        terminalNode = undefined;
    }
    if (animateNextModel) {
        animateNextModel = false;
        animateModel(model, prevPositions);
    } else {
        renderer.setModel(model);
    }
    if (pendingFit) {
        pendingFit = false;
        viewOps.fit(undefined, { padding: 12, minScale: 0.05 });
        // Fit animates the camera; re-read the settled zoom on the next frames.
        requestAnimationFrame(() =>
            requestAnimationFrame(() => {
                const next = bandForZoom(renderer.getViewport?.().zoom ?? 1);
                if (next !== zoomBand) {
                    zoomBand = next;
                    render();
                }
            }),
        );
    }
    renderTabs();
    renderTasks(kernel);
    renderTimeline(tab);
    renderChapterBar(kernel);
    renderLineage();
    renderSelection(kernel);
    renderPins();
    persistState();
    requestAnimationFrame(() => {
        applyFindHighlights();
    });
};

const toggleExpand = (id: string): void => {
    if (expandedLines.has(id)) expandedLines.delete(id);
    else expandedLines.add(id);
    saveJSON(EXPANDED_KEY, [...expandedLines]);
    animateNextModel = true;
    render();
    centerOn(id);
};

const approveTask = async (task: Kernel['nodes'][number]): Promise<void> => {
    const tab = active();
    tab.ops.push(
        addNode(task.id, 'task', task.label ?? task.id, {
            ...(dataOf(task) as Record<string, JsonValue>),
            status: 'terminal',
            outcome: 'completed',
        }),
    );
    refold(tab);
    seq = undefined;
    render();
};

const forkSelected = (): void => {
    if (!selectedID) return;
    const parent = active();
    const entryID = selectedID.split(':entry:')[1];
    if (!entryID) return;
    const childID = String(Math.max(0, ...[...tabs.keys()].map((id) => Number(id) || 0)) + 1);
    const upto = parent.ops.findIndex((op) => op.op === 'add-node' && op.node.id === selectedID);
    const inherited = upto >= 0 ? parent.ops.slice(0, upto + 1) : parent.ops;
    const ops = [...inherited, ...forkOps(parent.id, childID, entryID)];
    tabs.set(childID, {
        id: childID,
        parentID: parent.id,
        forkEntry: entryID,
        ops,
        kernel: foldKernelOps(ops),
    });
    activeID = childID;
    seq = undefined;
    pendingFit = true;
    selectedID = transcriptLines(tabs.get(childID)!.kernel).at(-1)?.id;
    render();
};

const centerOn = (id: string): void => {
    const zoom = renderer.getViewport?.().zoom ?? 1;
    renderer.focus(id);
    const viewport = renderer.getViewport?.();
    if (viewport) renderer.setViewport({ zoom, center: viewport.center });
};

/**
 * Zoom the camera into one composite turn-group (its metaframe target).
 * fit() recentres on the subset but keeps zoom; zoom-to-group also scales:
 * the factor fits the group's world span into 80% of the stage, clamped to
 * always zoom in (never out past the current view).
 */
const zoomGroup = (groupID: string): void => {
    const members =
        compositeGroupMembers.get(groupID) ??
        userGroupMembers.get(groupID.replace(/^usergroup:/, ''));
    if (!members?.length) return;
    const pts = members
        .map((id) => {
            const solved = lastPositions.get(id);
            return solved ? { x: solved[0], y: solved[1] } : lastPlaced.get(id);
        })
        .filter((pt): pt is { x: number; y: number } => pt !== undefined);
    const vp = renderer.getViewport?.();
    if (!pts.length || !vp) {
        viewOps.fit(members, { padding: 30, minScale: 0.05 });
        return;
    }
    const xs = pts.map((pt) => pt.x);
    const ys = pts.map((pt) => pt.y);
    const spanX = Math.max(...xs) - Math.min(...xs) + GRID.maxWidth * activeFrame().scale;
    const spanY = Math.max(...ys) - Math.min(...ys) + 64 * activeFrame().scale;
    const stage = el('stage');
    const fitFactor = Math.min(
        (stage.clientWidth * 0.8) / Math.max(1, spanX),
        (stage.clientHeight * 0.8) / Math.max(1, spanY),
    );
    const zoom = Math.min(8, Math.max(0.02, vp.zoom * Math.min(4, Math.max(1.15, fitFactor))));
    const center: [number, number, number] = [
        (Math.min(...xs) + Math.max(...xs)) / 2,
        (Math.min(...ys) + Math.max(...ys)) / 2,
        0,
    ];
    renderer.setViewport({ zoom, center });
    visit(groupID, zoom, center);
};

type TrailEntry = { zoom: number; center: [number, number, number]; label: string };
const trail: TrailEntry[] = [];
let trailIndex = -1;
let lastWheelVisit = 0;
const syncTrailButtons = (): void => {
    const back = document.getElementById('stage-back') as HTMLButtonElement | null;
    const fwd = document.getElementById('stage-fwd') as HTMLButtonElement | null;
    if (back) back.disabled = trailIndex <= 0;
    if (fwd) fwd.disabled = trailIndex >= trail.length - 1;
};
/** Record the current camera as a trail entry (after a dive/zoom jump). */
const visit = (
    label: string,
    zoomHint?: number,
    centerHint?: readonly [number, number, number],
): void => {
    if (!feature('zoom-trail')) return;
    const vp = renderer.getViewport?.();
    if (!vp) return;
    const entry: TrailEntry = {
        zoom: zoomHint ?? vp.zoom,
        center: centerHint
            ? ([...centerHint] as [number, number, number])
            : ([...vp.center] as [number, number, number]),
        label,
    };
    const current = trail[trailIndex];
    if (
        current &&
        Math.abs(current.zoom - entry.zoom) < 1e-6 &&
        current.center.every((value, i) => Math.abs(value - entry.center[i]!) < 1e-6)
    ) {
        return;
    }
    trail.length = trailIndex + 1;
    trail.push(entry);
    if (trail.length > 50) trail.shift();
    trailIndex = trail.length - 1;
    syncTrailButtons();
};
const goTrail = (delta: number): void => {
    const next = trailIndex + delta;
    const entry = trail[next];
    if (!entry) return;
    trailIndex = next;
    renderer.setViewport({ zoom: entry.zoom, center: entry.center });
    syncTrailButtons();
    setStatus(`View: ${entry.label}`, true);
};

let lastDive = { id: '', at: 0 };
const diveNode = (id: string): void => {
    const now = Date.now();
    // Both the core event and the DOM listener below can fire for one
    // gesture; dive once per gesture or expand would toggle twice.
    if (lastDive.id === id && now - lastDive.at < 400) return;
    lastDive = { id, at: now };
    if (id.startsWith('turn:') || id.startsWith('usergroup:')) {
        zoomGroup(id);
        return;
    }
    if (id.includes('#detail') || id.startsWith('chapter:')) return;
    selectedID = id;
    toggleExpand(id);
    if (feature('dive')) {
        const pos = lastPositions.get(id) ?? lastPlaced.get(id);
        const vp = renderer.getViewport?.();
        if (pos && vp) {
            const at: readonly [number, number] = 'x' in pos ? [pos.x, pos.y] : pos;
            const zoom = Math.min(8, Math.max(0.02, vp.zoom * 1.8));
            const center: [number, number, number] = [at[0]!, at[1]!, 0];
            renderer.setViewport({ zoom, center });
            visit(id, zoom, center);
        }
    }
};

const findHandle = mountFind({
    stage: el('stage'),
    featureEnabled: feature,
    lines: () =>
        transcriptLines(viewKernel(active())).map((node) => ({
            id: node.id,
            text: toLine(node).text,
        })),
    selectedId: () => selectedID,
    select: (id) => {
        selectedID = id;
        render();
    },
    center: (id) => centerOn(id),
});
const applyFindHighlights = (): void => findHandle.applyHighlights();

const jumpSelection = (toLast: boolean): void => {
    const lines = transcriptLines(viewKernel(active()));
    const line = toLast ? lines.at(-1) : lines[0];
    if (!line) return;
    selectedID = line.id;
    render();
    centerOn(line.id);
};

const encodeView = (): string => {
    const vp = renderer.getViewport?.();
    const payload = {
        v: 1,
        layout: layoutMode,
        expand: expandStyle,
        theme: themeMode,
        paint: paintMode,
        panes,
        features,
        sel: selectedID,
        tab: activeID,
        zoom: vp?.zoom,
        center: vp?.center,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let bin = '';
    bytes.forEach((byte) => {
        bin += String.fromCharCode(byte);
    });
    return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};

const applyViewHash = (): void => {
    const match = location.hash.match(/view=([A-Za-z0-9_-]+)/);
    if (!match) return;
    try {
        const bin = atob(match[1]!.replaceAll('-', '+').replaceAll('_', '/'));
        const bytes = Uint8Array.from(bin, (char) => char.charCodeAt(0));
        const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
            layout?: string;
            expand?: string;
            theme?: string;
            paint?: string;
            panes?: Pane[];
            features?: Record<string, boolean>;
            sel?: string;
            tab?: string;
            zoom?: number;
            center?: [number, number, number];
        };
        const layoutDim = dimensionById('layout');
        const expandDim = dimensionById('expand');
        if (parsed.layout && layoutDim?.values.includes(parsed.layout))
            layoutMode = parsed.layout as LayoutMode;
        if (parsed.expand && expandDim?.values.includes(parsed.expand))
            expandStyle = parsed.expand as ExpandStyle;
        const themeDim = dimensionById('theme');
        if (parsed.theme && themeDim?.values.includes(parsed.theme))
            applyDimension('theme', parsed.theme);
        const paintDim = dimensionById('paint');
        if (parsed.paint && paintDim?.values.includes(parsed.paint))
            applyDimension('paint', parsed.paint);
        if (Array.isArray(parsed.panes) && parsed.panes.length) {
            panes.length = 0;
            panes.push(
                ...parsed.panes.filter(
                    (pane) =>
                        pane &&
                        typeof pane.from === 'number' &&
                        typeof pane.x === 'number' &&
                        typeof pane.y === 'number',
                ),
            );
            if (!panes.length)
                panes.push({ id: 'main', from: 0, to: null, x: 0, y: 0, scale: 1, font: 13 });
        }
        if (parsed.features && typeof parsed.features === 'object') {
            for (const [id, on] of Object.entries(parsed.features)) {
                if (id in features && typeof on === 'boolean') features[id] = on;
            }
        }
        if (parsed.tab && tabs.has(parsed.tab)) activeID = parsed.tab;
        if (parsed.sel) selectedID = parsed.sel;
        savePanes();
        saveFeatures(features);
        pendingFit = false;
        if (typeof parsed.zoom === 'number' && Array.isArray(parsed.center)) {
            renderer.setViewport({ zoom: parsed.zoom, center: parsed.center });
        }
    } catch {
        // Malformed link: ignore and boot normally.
    }
};

const moveSelection = (delta: number): void => {
    const lines = transcriptLines(viewKernel(active()));
    if (!lines.length) return;
    const index = lines.findIndex((node) => node.id === selectedID);
    const next = lines[Math.min(lines.length - 1, Math.max(0, (index < 0 ? 0 : index) + delta))];
    selectedID = next?.id;
    render();
    if (selectedID) {
        const pos = renderer.getNodeScreenPosition?.(selectedID);
        const stage = el('graph');
        if (
            !pos ||
            pos.x < 40 ||
            pos.x > stage.clientWidth - 40 ||
            pos.y < 40 ||
            pos.y > stage.clientHeight - 40
        )
            centerOn(selectedID);
    }
};

const dimensionValue = (id: string): string => {
    switch (id) {
        case 'layout':
            return layoutMode;
        case 'expand':
            return expandStyle;
        case 'density':
            return density;
        case 'nodes':
            return nodeStyle;
        case 'depth':
            return depth;
        case 'salience':
            return salience;
        case 'edges':
            return edgesMode;
        case 'theme':
            return themeMode;
        case 'paint':
            return paintMode;
        case 'fade':
            return fadeMode;
        default:
            return '';
    }
};

const applyDimension = (id: string, value: string): void => {
    switch (id) {
        case 'layout':
            layoutMode = value as LayoutMode;
            animateNextModel = true;
            break;
        case 'expand':
            expandStyle = value as ExpandStyle;
            break;
        case 'density':
            density = value as Density;
            break;
        case 'nodes':
            nodeStyle = value as NodeStyle;
            document.body.dataset['nodes'] = nodeStyle;
            break;
        case 'depth':
            depth = value as Depth;
            break;
        case 'salience':
            salience = value as Salience;
            break;
        case 'edges':
            edgesMode = value as EdgesMode;
            break;
        case 'theme':
            themeMode = value as ThemeMode;
            document.body.dataset['theme'] = themeMode;
            renderer.setTheme(THEMES[themeMode]);
            break;
        case 'paint':
            paintMode = value as PaintMode;
            document.body.dataset['paint'] = paintMode;
            break;
        case 'fade':
            fadeMode = value as FadeMode;
            break;
    }
};

for (const dim of DIMENSIONS) {
    const select = el<HTMLSelectElement>(dim.selectId);
    select.replaceChildren(
        ...dim.values.map((value) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = dim.valueLabels[value] ?? value;
            return option;
        }),
    );
    select.value = dimensionValue(dim.id);
    select.addEventListener('change', () => {
        const value = select.value;
        if (!feature(`${dim.featurePrefix}-${value}`)) {
            select.value = dimensionValue(dim.id);
            return;
        }
        applyDimension(dim.id, value);
        saveJSON(dim.storageKey, value);
        if (dim.fitOnSet) pendingFit = true;
        render();
    });
}
document.body.dataset['nodes'] = nodeStyle;
document.body.dataset['paint'] = paintMode;

type BoolToggle = {
    setter: string;
    checkbox: string;
    storageKey: string;
    fitOnSet?: boolean;
    get: () => boolean;
    set: (value: boolean) => void;
};
const boolToggles: BoolToggle[] = [
    {
        setter: 'setGhost',
        checkbox: 'ghost-toggle',
        storageKey: 'pi-repl:hybrid-ghostfuture',
        get: () => ghostFuture,
        set: (value) => {
            ghostFuture = value;
        },
    },
    {
        setter: 'setOrbit',
        checkbox: 'orbit-toggle',
        storageKey: 'pi-repl:hybrid-orbit',
        get: () => orbitOn,
        set: (value) => {
            orbitOn = value;
        },
    },
    {
        setter: 'setAllTabs',
        checkbox: 'all-tabs-toggle',
        storageKey: 'pi-repl:hybrid-alltabs',
        fitOnSet: true,
        get: () => allTabsOn,
        set: (value) => {
            allTabsOn = value;
        },
    },
];
for (const toggle of boolToggles) {
    const box = el<HTMLInputElement>(toggle.checkbox);
    box.checked = toggle.get();
    box.addEventListener('change', () => {
        toggle.set(box.checked);
        saveJSON(toggle.storageKey, box.checked);
        if (toggle.fitOnSet) pendingFit = true;
        render();
    });
}

el('sheet-detach').addEventListener('click', () => {
    if (selectedID) toggleExpand(selectedID);
});

el<HTMLSelectElement>('scenario').replaceChildren(
    ...SCENARIOS.filter((scenario) => scenario.tier === 'Core').map((scenario) => {
        const option = document.createElement('option');
        option.value = scenario.id;
        option.textContent = scenario.title;
        return option;
    }),
);
const initialScenario = params.get('shot') ?? 'basic-turn';
el<HTMLSelectElement>('scenario').value = scenarioByID(initialScenario)
    ? initialScenario
    : 'basic-turn';
el<HTMLSelectElement>('scenario').addEventListener('change', (event) => {
    location.search = `?shot=${(event.target as HTMLSelectElement).value}`;
});

el('new-tab').addEventListener('click', () => {
    const next = Math.max(0, ...[...tabs.keys()].map((id) => Number(id) || 0)) + 1;
    const id = String(next);
    const tab: Tab = {
        id,
        ops: [
            addNode(`d:${id}:conversation`, 'conversation', `Conversation ${id}`, {
                runId: id,
                status: 'complete',
            }),
            addNode(`d:${id}:run`, 'run', 'Conversation run', {
                runId: id,
                status: 'active',
                lane: 'run',
            }),
        ],
        kernel: new Kernel(),
    };
    refold(tab);
    tabs.set(id, tab);
    activeID = id;
    seq = undefined;
    pendingFit = true;
    selectedID = undefined;
    render();
});

el('checkpoint-button').addEventListener('click', () => {
    const tab = active();
    const cp: Checkpoint = {
        id: `cp-${Date.now()}`,
        label: `Checkpoint ${checkpoints.length + 1}`,
        tabId: tab.id,
        seq: seq ?? tab.ops.length,
        at: Date.now(),
    };
    checkpoints.push(cp);
    saveCheckpoints();
    render();
    setStatus(`Checkpoint saved: ${cp.label}`, true);
});

let replayTimer: number | undefined;
const stopReplay = (): void => {
    if (replayTimer !== undefined) {
        window.clearInterval(replayTimer);
        replayTimer = undefined;
        el('replay-button').textContent = '▶ Replay';
    }
};
el('replay-button').addEventListener('click', () => {
    if (replayTimer !== undefined) {
        stopReplay();
        return;
    }
    seq = 0;
    render();
    el('replay-button').textContent = '⏸ Replay';
    replayTimer = window.setInterval(() => {
        stepSeq(1);
        if (seq === undefined) stopReplay();
    }, 650);
});

{
    const timelineEl = el('timeline-track');
    let scrubbing = false;
    const scrubTo = (clientX: number): void => {
        const rect = timelineEl.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const tab = active();
        const n = Math.round(ratio * tab.ops.length);
        seq = n >= tab.ops.length ? undefined : n;
        render();
    };
    timelineEl.addEventListener('pointerdown', (event) => {
        scrubbing = true;
        stopReplay();
        timelineEl.setPointerCapture(event.pointerId);
        scrubTo(event.clientX);
    });
    timelineEl.addEventListener('pointermove', (event) => {
        if (scrubbing) scrubTo(event.clientX);
    });
    timelineEl.addEventListener('pointerup', () => {
        scrubbing = false;
    });
}

const stepSeq = (delta: number): void => {
    const tab = active();
    const bounds: number[] = [];
    tab.ops.forEach((op, i) => {
        if (op.op === 'add-node' && TRANSCRIPT_KINDS.has(op.node.kind)) bounds.push(i + 1);
    });
    const cur = seq ?? tab.ops.length;
    const target =
        delta < 0 ? [...bounds].reverse().find((b) => b < cur) : bounds.find((b) => b > cur);
    seq = target === undefined || target >= tab.ops.length ? undefined : target;
    render();
};
el('step-prev').addEventListener('click', () => {
    stopReplay();
    stepSeq(-1);
});
el('step-next').addEventListener('click', () => {
    stopReplay();
    stepSeq(1);
});

el<HTMLInputElement>('asof').addEventListener('input', (event) => {
    const value = Number((event.target as HTMLInputElement).value);
    seq = value >= active().ops.length ? undefined : value;
    if (
        seq !== undefined &&
        !transcriptLines(viewKernel(active())).some((n) => n.id === selectedID)
    )
        selectedID = transcriptLines(viewKernel(active())).at(-1)?.id;
    render();
});
el<HTMLInputElement>('asof').addEventListener('change', () => {
    render();
});

el('graph').addEventListener(
    'pointerdown',
    (event) => {
        const button = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
        if (!button) return;
        const lineEl = button.closest<HTMLElement>('[data-node-id]');
        const id = lineEl?.dataset['nodeId'];
        if (!id) return;
        event.stopPropagation();
        event.preventDefault();
        selectedID = id;
        if (button.dataset['action'] === 'fork') forkSelected();
        else toggleExpand(id);
    },
    true,
);

const closeCtxMenu = (): void => {
    el('ctx-menu').hidden = true;
};
type NodeActionCtx = {
    id: string;
    realID: string;
    node: Kernel['nodes'][number];
};

/** Node actions as data: the context menu is generated from this table. */
const NODE_ACTIONS: Array<{
    label: (ctx: NodeActionCtx) => string;
    when: (ctx: NodeActionCtx) => boolean;
    run: (ctx: NodeActionCtx) => void;
}> = [
    {
        label: (ctx) => (expandedLines.has(ctx.realID) ? 'Detach subgraph' : 'Attach subgraph'),
        when: () => true,
        run: (ctx) => {
            selectedID = ctx.realID;
            toggleExpand(ctx.realID);
        },
    },
    {
        label: () => 'Fork here',
        when: (ctx) => ctx.realID.includes(':entry:'),
        run: (ctx) => {
            selectedID = ctx.realID;
            forkSelected();
        },
    },
    {
        label: () => 'Approve task',
        when: (ctx) => ctx.node.kind === 'task' && str(dataOf(ctx.node)['status']) === 'sleeping',
        run: (ctx) => void approveTask(ctx.node),
    },
    {
        label: (ctx) => (pins.some((pin) => pin.id === ctx.id) ? 'Unpin' : 'Pin'),
        when: () => true,
        run: (ctx) => togglePin(ctx.id),
    },
    {
        label: () => 'Checkpoint here',
        when: () => true,
        run: (ctx) => {
            const idx = active().ops.findIndex(
                (op) => op.op === 'add-node' && op.node.id === ctx.realID,
            );
            checkpoints.push({
                id: `cp-${Date.now()}`,
                label: (ctx.node.label ?? ctx.realID).slice(0, 40),
                tabId: activeID,
                seq: idx >= 0 ? idx + 1 : active().ops.length,
                at: Date.now(),
            });
            saveCheckpoints();
            render();
        },
    },
    {
        label: () => 'Copy text',
        when: () => true,
        run: (ctx) => {
            void navigator.clipboard
                ?.writeText(toLine(ctx.node).text)
                .then(() => setStatus('Copied', true))
                .catch(() => setStatus('Copy failed', true));
        },
    },
];

const openCtxMenu = (x: number, y: number, id: string): void => {
    const ghostSep = id.indexOf(':d:');
    const ghostTabID = ghostSep > 0 ? id.slice(0, ghostSep) : undefined;
    const isGhost = Boolean(ghostTabID && ghostTabID !== activeID && tabs.has(ghostTabID));
    const realID = isGhost ? id.slice(ghostSep + 1) : id;
    const sourceTab = isGhost ? tabs.get(ghostTabID!)! : active();
    const node = sourceTab.kernel.nodes.find((candidate) => candidate.id === realID);
    if (!node && !isGhost && !id.startsWith('usergroup:')) return;
    const menu = el('ctx-menu');
    const items: Array<{ label: string; run: () => void }> = [];
    if (id.startsWith('usergroup:')) {
        const gid = id.slice('usergroup:'.length);
        const grp = userGroups.find((candidate) => candidate.id === gid);
        items.push(
            { label: 'Zoom to group', run: () => zoomGroup(id) },
            {
                label: focusedGroupId === gid ? 'Unfocus group' : 'Focus group',
                run: () => {
                    focusedGroupId = focusedGroupId === gid ? '' : gid;
                    saveUserGroups();
                    render();
                },
            },
            {
                label: 'Ungroup',
                run: () => {
                    userGroups = userGroups.filter((candidate) => candidate.id !== gid);
                    if (focusedGroupId === gid) focusedGroupId = '';
                    saveUserGroups();
                    render();
                },
            },
        );
        void grp;
    } else if (isGhost) {
        items.push({
            label: `Switch to conversation ${ghostTabID}`,
            run: () => {
                activeID = ghostTabID!;
                seq = undefined;
                pendingFit = true;
                selectedID = realID;
                render();
            },
        });
    } else if (node) {
        const ctx: NodeActionCtx = { id, realID, node };
        for (const action of NODE_ACTIONS) {
            if (action.when(ctx))
                items.push({ label: action.label(ctx), run: () => action.run(ctx) });
        }
    }
    menu.replaceChildren(
        ...[
            (() => {
                const head = document.createElement('div');
                head.className = 'ctx-head';
                head.textContent = node ? `${node.kind} · ${node.label ?? node.id}` : id;
                return head;
            })(),
            ...items.map((item) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = item.label;
                button.addEventListener('click', () => {
                    closeCtxMenu();
                    item.run();
                });
                return button;
            }),
        ],
    );
    const stage = el('stage').getBoundingClientRect();
    menu.style.left = `${Math.min(x, stage.width - 210)}px`;
    menu.style.top = `${Math.min(y, stage.height - 260)}px`;
    menu.hidden = false;
};

el('graph').addEventListener('click', (event) => {
    if (!feature('multi-select')) return;
    if (!event.shiftKey && !shiftHeld) return;
    const wrap = (event.target as HTMLElement).closest<HTMLElement>('[data-node-id]');
    const id = wrap?.dataset['nodeId'];
    if (!id || id.includes('#detail')) return;
    event.preventDefault();
    event.stopPropagation();
    if (multiSel.has(id)) multiSel.delete(id);
    else multiSel.add(id);
    selectedID = id;
    render();
});
el('graph').addEventListener('contextmenu', (event) => {
    if (!feature('context-menu')) return;
    const wrap = (event.target as HTMLElement).closest<HTMLElement>('[data-node-id]');
    const id = wrap?.dataset['nodeId'];
    if (!id) return;
    event.preventDefault();
    const rect = el('stage').getBoundingClientRect();
    openCtxMenu(event.clientX - rect.left, event.clientY - rect.top, id);
});
el('graph').addEventListener(
    'pointerdown',
    (event) => {
        lastPointerShift = event.shiftKey;
        closeCtxMenu();
    },
    true,
);
document.addEventListener('pointerdown', (event) => {
    if (!(event.target as HTMLElement).closest('#ctx-menu')) closeCtxMenu();
});

{
    const graphEl = el('graph');
    const peek = el('peek');
    const renderPeek = (clientX: number, clientY: number): void => {
        if (!feature('peek') || !hoverId || expandedLines.has(hoverId)) {
            peek.hidden = true;
            return;
        }
        const ghostSep = hoverId.indexOf(':d:');
        const source =
            ghostSep > 0 && tabs.has(hoverId.slice(0, ghostSep))
                ? tabs.get(hoverId.slice(0, ghostSep))!
                : active();
        const realID =
            ghostSep > 0 && source.id !== activeID ? hoverId.slice(ghostSep + 1) : hoverId;
        const node = source.kernel.nodes.find((candidate) => candidate.id === realID);
        if (!node) {
            peek.hidden = true;
            return;
        }
        const line = toLine(node);
        peek.innerHTML = `<div class="peek-title">${esc(node.kind)} · ${esc(node.label ?? node.id)}</div><div>${esc(line.text.slice(0, 180))}</div>`;
        const stageRect = el('stage').getBoundingClientRect();
        const x = clientX - stageRect.left + 16;
        const y = clientY - stageRect.top + 16;
        peek.style.left = `${Math.min(x, Math.max(8, stageRect.width - 360))}px`;
        peek.style.top = `${Math.min(y, Math.max(8, stageRect.height - 130))}px`;
        peek.hidden = false;
    };
    graphEl.addEventListener('pointermove', (event) => {
        const wrap = (event.target as HTMLElement).closest<HTMLElement>('[data-node-id]');
        hoverId = wrap?.dataset['nodeId'];
        renderPeek(event.clientX, event.clientY);
    });
    graphEl.addEventListener('pointerleave', () => {
        hoverId = undefined;
        peek.hidden = true;
    });
    graphEl.addEventListener('pointerdown', () => {
        peek.hidden = true;
    });
}

const MULTI_ACTIONS: Array<{ id: string; label: string; run: () => void | Promise<void> }> = [
    {
        id: 'multi-copy',
        label: 'Copy',
        run: () => {
            const texts = transcriptLines(viewKernel(active()))
                .filter((node) => multiSel.has(node.id))
                .map((node) => toLine(node).text);
            void navigator.clipboard
                ?.writeText(texts.join('\n'))
                .then(() => setStatus(`Copied ${texts.length} lines`, true))
                .catch(() => setStatus('Copy failed', true));
        },
    },
    {
        id: 'multi-checkpoint',
        label: 'Checkpoint',
        run: () => {
            const first = transcriptLines(viewKernel(active())).find((node) =>
                multiSel.has(node.id),
            );
            if (!first) return;
            const idx = active().ops.findIndex(
                (op) => op.op === 'add-node' && op.node.id === first.id,
            );
            checkpoints.push({
                id: `cp-${Date.now()}`,
                label: `Multi (${multiSel.size})`,
                tabId: activeID,
                seq: idx >= 0 ? idx + 1 : active().ops.length,
                at: Date.now(),
            });
            saveCheckpoints();
            render();
        },
    },
    {
        id: 'multi-group',
        label: 'Group',
        run: () => {
            if (!feature('user-groups')) return;
            const ids = transcriptLines(viewKernel(active()))
                .filter((node) => multiSel.has(node.id))
                .map((node) => node.id);
            if (ids.length < 2) return;
            for (const grp of userGroups)
                grp.lineIds = grp.lineIds.filter((id) => !ids.includes(id));
            userGroups = userGroups.filter((grp) => grp.lineIds.length >= 2);
            const grp: UserGroup = {
                id: `g${Date.now().toString(36)}`,
                label: `Group ${userGroups.length + 1}`,
                lineIds: ids,
                x: 0,
                y: 0,
            };
            userGroups.push(grp);
            saveUserGroups();
            setStatus(`Grouped ${ids.length} lines as ${grp.label}`, true);
            render();
        },
    },
    {
        id: 'multi-fork',
        label: 'Fork',
        run: () => {
            const first = transcriptLines(viewKernel(active())).find((node) =>
                multiSel.has(node.id),
            );
            if (!first) return;
            selectedID = first.id;
            forkSelected();
        },
    },
    {
        id: 'multi-approve',
        label: 'Approve',
        run: async () => {
            const kernel = viewKernel(active());
            const tasks = kernel.nodes.filter(
                (node) => multiSel.has(node.id) && node.kind === 'task',
            );
            for (const task of tasks) await approveTask(task);
            if (tasks.length)
                setStatus(`Approved ${tasks.length} task${tasks.length === 1 ? '' : 's'}`, true);
        },
    },
    {
        id: 'multi-clear',
        label: 'Clear',
        run: () => {
            multiSel.clear();
            render();
        },
    },
];
for (const action of MULTI_ACTIONS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'act';
    button.id = action.id;
    button.textContent = action.label;
    button.addEventListener('click', () => void action.run());
    el('multi-bar').append(button);
}

const pxPerUnit = (): { sx: number; sy: number } | undefined =>
    pixelsPerUnit((point) => renderer.projectWorld?.(point));

const splitPane = (paneID: string): void => {
    const idx = panes.findIndex((pane) => pane.id === paneID);
    if (idx < 0) return;
    const pane = panes[idx]!;
    const current = transcriptLines(viewKernel(active()));
    const end = pane.to ?? current.length;
    const count = end - pane.from;
    if (count < 2) return;
    const selIdx = current.findIndex((line) => line.id === selectedID);
    let mid = selIdx >= pane.from && selIdx < end ? selIdx + 1 : pane.from + Math.ceil(count / 2);
    if (mid <= pane.from || mid >= end) mid = pane.from + Math.ceil(count / 2);
    if (mid <= pane.from || mid >= end) return;
    const right: Pane = {
        id: `pane-${mid}-${panes.length}`,
        from: mid,
        to: pane.to,
        // Stack below by default: slot coordinates already continue the
        // column, so only a gap is added. Drag sideways afterwards for
        // free composition among the constellation.
        x: pane.x,
        y: pane.y - 90,
        scale: pane.scale,
        font: pane.font,
    };
    pane.to = mid;
    panes.splice(idx + 1, 0, right);
    savePanes();
    pendingFit = true;
    render();
};

const mergePane = (paneID: string): void => {
    const idx = panes.findIndex((pane) => pane.id === paneID);
    const pane = panes[idx];
    const next = panes[idx + 1];
    if (!pane || !next) return;
    pane.to = next.to;
    panes.splice(idx + 1, 1);
    savePanes();
    render();
};

// Pane chrome gestures: renderer presses name the frame area (move/resize);
// stage pointermove drives pane state. Press client points are recorded
// capture-side (renderer presses carry no coordinates — the zoom frames seam).
const pressPoints = new Map<number, { x: number; y: number }>();
el('stage').addEventListener(
    'pointerdown',
    (event) => pressPoints.set(event.pointerId, { x: event.clientX, y: event.clientY }),
    true,
);
const dropPressPoint = (event: PointerEvent): void => {
    pressPoints.delete(event.pointerId);
};
el('stage').addEventListener('pointerup', dropPressPoint, true);
el('stage').addEventListener('pointercancel', dropPressPoint, true);

let paneGesture:
    | {
          pane: Pane;
          mode: 'move' | 'resize';
          pointerId: number;
          startX: number;
          startY: number;
          startPaneX: number;
          startPaneY: number;
          startScale: number;
          startWidthPx: number;
      }
    | undefined;
window.addEventListener('pointermove', (event) => {
    if (!paneGesture || event.pointerId !== paneGesture.pointerId) return;
    const gesture = paneGesture;
    if (gesture.mode === 'move') {
        const scale = pxPerUnit();
        if (!scale) return;
        gesture.pane.x = gesture.startPaneX + (event.clientX - gesture.startX) / scale.sx;
        gesture.pane.y = gesture.startPaneY + (event.clientY - gesture.startY) / scale.sy;
    } else {
        if (!gesture.startWidthPx) return;
        gesture.pane.scale = Math.min(
            2.2,
            Math.max(
                0.45,
                gesture.startScale *
                    ((gesture.startWidthPx + event.clientX - gesture.startX) /
                        gesture.startWidthPx),
            ),
        );
    }
    render();
});
const endPaneGesture = (event: PointerEvent): void => {
    if (paneGesture && event.pointerId === paneGesture.pointerId) {
        paneGesture = undefined;
        savePanes();
    }
};
window.addEventListener('pointerup', endPaneGesture);
window.addEventListener('pointercancel', endPaneGesture);

const beginPaneGesture = (
    pane: Pane,
    mode: 'move' | 'resize',
    pointerId: number,
    press: { x: number; y: number },
): void => {
    paneGesture = {
        pane,
        mode,
        pointerId,
        startX: press.x,
        startY: press.y,
        startPaneX: pane.x,
        startPaneY: pane.y,
        startScale: pane.scale,
        startWidthPx:
            Math.abs(pxPerUnit()?.sx ?? 1) * (lastPaneRects.get(pane.id)?.width ?? 0),
    };
};

/** Client point → world via a placed-node anchor (capture-side only, for DOM-covered chrome). */
const worldAtClient = (
    clientX: number,
    clientY: number,
): { x: number; y: number } | undefined => {
    const scale = pxPerUnit();
    if (!scale) return undefined;
    const anchorId = lastNodeIds.find((id) => lastPositions.has(id));
    const anchorPos = anchorId ? lastPositions.get(anchorId) : undefined;
    const anchorScreen = anchorId ? renderer.getNodeScreenPosition?.(anchorId) : undefined;
    if (!anchorPos || !anchorScreen) return undefined;
    const rect = el('graph').getBoundingClientRect();
    return {
        x: anchorPos[0] + (clientX - rect.left - anchorScreen.x) / scale.sx,
        y: anchorPos[1] + (clientY - rect.top - anchorScreen.y) / scale.sy,
    };
};

// Grip presses over HUD DOM (the composer footer sits outside #stage)
// never reach the canvas: resolve them window-capture-side from the
// live frame rect (the zoom frames seam).
window.addEventListener(
    'pointerdown',
    (event) => {
        if (paneGesture || !feature('transcript-frame')) return;
        const point = worldAtClient(event.clientX, event.clientY);
        if (!point) return;
        for (const pane of panes) {
            const rect = lastPaneRects.get(pane.id);
            if (!rect) continue;
            const gripX = rect.x + rect.width - FRAME_METRICS.gripSize;
            const gripY = rect.y - FRAME_METRICS.gripOverhang;
            const gripSpan = FRAME_METRICS.gripSize + FRAME_METRICS.gripOverhang;
            if (
                point.x >= gripX &&
                point.x <= gripX + gripSpan &&
                point.y >= gripY &&
                point.y <= gripY + gripSpan
            ) {
                beginPaneGesture(pane, 'resize', event.pointerId, {
                    x: event.clientX,
                    y: event.clientY,
                });
                return;
            }
        }
    },
    true,
);

{
    const stage = el('stage');
    stage.addEventListener(
        'wheel',
        (event) => {
            if (!feature('hover-zoom')) return;
            const t = event.target instanceof Element ? event.target : null;
            if (
                t?.closest(
                    '#sheet, #ctx-menu, #peek, #multi-bar, #pin-tray, textarea, input, select',
                )
            ) {
                return;
            }
            const nodeId = t?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
            const vp = renderer.getViewport?.();
            if (!vp) return;
            event.preventDefault();
            event.stopPropagation();
            const factor = Math.min(1.33, Math.max(0.75, Math.exp(-event.deltaY * 0.0012)));
            const solved = nodeId ? lastPositions.get(nodeId) : undefined;
            const placed = nodeId ? lastPlaced.get(nodeId) : undefined;
            const at = solved ?? (placed ? ([placed.x, placed.y] as const) : undefined);
            const center: [number, number, number] = at
                ? [
                      vp.center[0] + (at[0] - vp.center[0]) * 0.35,
                      vp.center[1] + (at[1] - vp.center[1]) * 0.35,
                      0,
                  ]
                : vp.center;
            const zoom = Math.min(8, Math.max(0.02, vp.zoom * factor));
            renderer.setViewport({ zoom, center });
            const now = Date.now();
            if (now - lastWheelVisit > 800) {
                lastWheelVisit = now;
                visit('zoom', zoom, center);
            }
        },
        true,
    );
}

el('stage-share').addEventListener('click', () => {
    const hash = encodeView();
    history.replaceState(null, '', `#view=${hash}`);
    void navigator.clipboard
        ?.writeText(`${location.origin}${location.pathname}${location.search}#view=${hash}`)
        .then(() => setStatus('View link copied', true))
        .catch(() => setStatus('View link in the address bar', true));
});
el('stage-back').addEventListener('click', () => goTrail(-1));
el('stage-fwd').addEventListener('click', () => goTrail(1));
el('stage-fit').addEventListener('click', () => {
    pendingFit = true;
    render();
});
el('stage-split').addEventListener('click', () => {
    const sel = selectedID ?? '';
    const pane =
        panes.find((candidate) => (paneLineIds.get(candidate.id) ?? []).includes(sel)) ?? panes[0];
    if (pane) splitPane(pane.id);
});

const sheetWidget = mountMetaWidget(el('sheet'), {
    key: 'sheet',
    stage: el('stage'),
    minWidth: 280,
    minHeight: 120,
    defaultWidth: Math.max(280, Math.round(el('stage').clientWidth * 0.55)),
    defaultHeight: 190,
});
void sheetWidget;
// Hover affordances are backend-drawn (adapter overlay); feature gating
// happens at declaration time in buildModel. The sheet keeps its DOM
// MetaWidget chrome (drag/resize/font) but no longer gets hover outlines.

/**
 * Gate a select's options by per-value features (`<prefix>-<value>`):
 * disabled parts cannot be picked, and a current value whose part was just
 * switched off falls back (never leaving an empty selection).
 */
const gateSelect = (
    id: string,
    prefix: string,
    fallback: string,
    apply: (value: string) => void,
): void => {
    const select = el<HTMLSelectElement>(id);
    let firstEnabled = '';
    for (const option of [...select.options]) {
        const on = feature(`${prefix}-${option.value}`);
        option.disabled = !on;
        if (on && !firstEnabled) firstEnabled = option.value;
    }
    if (!firstEnabled) {
        firstEnabled = fallback;
        const option = [...select.options].find((o) => o.value === fallback);
        if (option) option.disabled = false;
    }
    const current =
        feature(`${prefix}-${select.value}`) || select.value === fallback
            ? select.value
            : firstEnabled;
    select.value = current;
    apply(current);
};

const persistPresentation = (): void => {
    for (const dim of DIMENSIONS) saveJSON(dim.storageKey, dimensionValue(dim.id));
};

const applyFeatures = (renderNow = true): void => {
    saveFeatures(features);
    for (const dim of DIMENSIONS) {
        gateSelect(dim.selectId, dim.featurePrefix, dim.fallback, (value) =>
            applyDimension(dim.id, value),
        );
    }
    persistPresentation();
    el('sheet').classList.toggle('meta-off', !feature('sheet-widget'));
    el('stage-share').hidden = !feature('share-link');
    el('stage-back').hidden = !feature('zoom-trail');
    el('legend').style.display = feature('legend') ? '' : 'none';
    el('stage-fwd').hidden = !feature('zoom-trail');
    el<HTMLInputElement>('ghost-toggle').disabled = !feature('ghost-future');
    el<HTMLInputElement>('orbit-toggle').disabled = !feature('orbit');
    el<HTMLInputElement>('all-tabs-toggle').disabled = !feature('all-tabs');
    featurePanel.refresh();
    if (renderNow) render();
};

const featurePanel = mountFeaturePanel(
    el<HTMLButtonElement>('features-toggle'),
    el('features-panel'),
    features,
    (id, on) => {
        features[id] = on;
        applyFeatures();
    },
);
applyFeatures(false);

/**
 * Pinch-to-frame (composite layout): two simultaneous touch pointers whose
 * metaframes share a target key pinch-zoom the camera toward that target —
 * a line, or a whole turn plate — instead of the screen centre. The
 * per-pointer frames are what identify the shared target. Capture-phase
 * handling keeps the renderer's own pinch from fighting the gesture;
 * frames stay correct because viewportChange re-pins them.
 */
{
    const pinchPointers = new Map<number, { x: number; y: number; key: string }>();
    let pinchDist = 0;
    const keyOf = (event: PointerEvent): string => {
        const t = event.target instanceof Element ? event.target : null;
        return (
            t?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId ??
            (t?.closest('canvas') ? 'canvas' : '')
        );
    };
    const spans = (): number => {
        const [a, b] = [...pinchPointers.values()];
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const centerOf = (key: string): [number, number, number] => {
        if (key.startsWith('turn:')) {
            const pts = (compositeGroupMembers.get(key) ?? [])
                .map((id) => {
                    const solved = lastPositions.get(id);
                    return solved ? { x: solved[0], y: solved[1] } : lastPlaced.get(id);
                })
                .filter((pt): pt is { x: number; y: number } => pt !== undefined);
            if (pts.length) {
                return [
                    pts.reduce((sum, pt) => sum + pt.x, 0) / pts.length,
                    pts.reduce((sum, pt) => sum + pt.y, 0) / pts.length,
                    0,
                ];
            }
        }
        const solved = lastPositions.get(key);
        if (solved) return [solved[0], solved[1], 0];
        const placed = lastPlaced.get(key);
        if (placed) return [placed.x, placed.y, 0];
        return renderer.getViewport?.().center ?? [0, 0, 0];
    };
    const stage = el('stage');
    stage.addEventListener(
        'pointerdown',
        (event) => {
            if (event.pointerType !== 'touch') return;
            pinchPointers.set(event.pointerId, {
                x: event.clientX,
                y: event.clientY,
                key: keyOf(event),
            });
            pinchDist = spans();
        },
        true,
    );
    stage.addEventListener(
        'pointermove',
        (event) => {
            if (event.pointerType !== 'touch' || !pinchPointers.has(event.pointerId)) return;
            const pointer = pinchPointers.get(event.pointerId)!;
            pointer.x = event.clientX;
            pointer.y = event.clientY;
            const [a, b] = [...pinchPointers.values()];
            if (!feature('pinch-zoom') || !a || !b || !a.key || a.key !== b.key) {
                pinchDist = spans();
                return;
            }
            const d = spans();
            if (!pinchDist || !d || d === pinchDist) return;
            const vp = renderer.getViewport?.();
            const ratio = d / pinchDist;
            pinchDist = d;
            if (!vp) return;
            event.preventDefault();
            event.stopPropagation();
            renderer.setViewport({
                zoom: Math.min(8, Math.max(0.02, vp.zoom * ratio)),
                center: centerOf(a.key),
            });
            compositeStats.pinchApplications++;
        },
        true,
    );
    const releasePinch = (event: PointerEvent): void => {
        if (pinchPointers.delete(event.pointerId)) pinchDist = spans();
    };
    stage.addEventListener('pointerup', releasePinch, true);
    stage.addEventListener('pointercancel', releasePinch, true);
}

el('composer').addEventListener('submit', (event) => {
    event.preventDefault();
    if (seq !== undefined) return;
    const input = el<HTMLTextAreaElement>('prompt-input');
    const text = input.value.trim();
    if (!text) return;
    const tab = active();
    const n = (ordinals.get(tab.id) ?? 0) + 1;
    ordinals.set(tab.id, n);
    const userID = `d:${tab.id}:entry:local-${n}-user`;
    const answerID = `d:${tab.id}:entry:local-${n}-assistant`;
    const exact = /^Reply with exactly:\s*(.+)$/i.exec(text)?.[1];
    const answer = exact ?? `Local answer to: ${text.slice(0, 80)}`;
    const tail = transcriptLines(tab.kernel).at(-1)?.id;
    const ops: KernelOp[] = [
        addNode(userID, 'message', text, {
            runId: tab.id,
            role: 'user',
            text,
            status: 'complete',
            lane: 'message',
        }),
        addNode(answerID, 'message', answer, {
            runId: tab.id,
            role: 'assistant',
            text: answer,
            status: 'complete',
            lane: 'message',
        }),
    ];
    if (tail) ops.push(addEdge('orders', tail, userID));
    ops.push(addEdge('orders', userID, answerID));
    tab.ops.push(...ops);
    refold(tab);
    selectedID = answerID;
    input.value = '';
    render();
    renderer.focus(answerID);
    input.focus();
});

document.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select')) {
        if (event.key === '/' && target.id !== 'prompt-input') {
            event.preventDefault();
            el<HTMLTextAreaElement>('prompt-input').focus();
        }
        return;
    }
    if (event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault();
        goTrail(-1);
    } else if (event.altKey && event.key === 'ArrowRight') {
        event.preventDefault();
        goTrail(1);
    } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        moveSelection(1);
    } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        moveSelection(-1);
    } else if (event.key === 'p' && selectedID) {
        togglePin(selectedID);
    } else if (event.key === 'Enter' || event.key === 'e') {
        if (selectedID) toggleExpand(selectedID);
    } else if (event.key === '0') {
        pendingFit = true;
        render();
    } else if (event.key === 'f') {
        pendingFit = true;
        render();
    } else if (event.key === 'g') {
        jumpSelection(false);
    } else if (event.key === 'G') {
        jumpSelection(true);
    } else if (event.key === 'd' && selectedID) {
        diveNode(selectedID);
    } else if (event.key === '/') {
        event.preventDefault();
        el<HTMLTextAreaElement>('prompt-input').focus();
    } else if (event.key === 'Escape') {
        if (multiSel.size) {
            multiSel.clear();
            render();
            return;
        }
        expandedLines.clear();
        saveJSON(EXPANDED_KEY, []);
        render();
    }
});

const init = async (): Promise<void> => {
    const savedRaw = loadJSON<{ scenarioID?: string; tabs: Tab[]; activeID: string } | undefined>(
        STATE_KEY,
        undefined,
    );
    const saved = savedRaw?.scenarioID === initialScenario ? savedRaw : undefined;
    if (saved?.tabs?.length) {
        for (const tab of saved.tabs)
            tabs.set(tab.id, {
                id: tab.id,
                parentID: tab.parentID,
                forkEntry: tab.forkEntry,
                ops: tab.ops,
                kernel: foldKernelOps(tab.ops),
            });
        activeID = saved.activeID && tabs.has(saved.activeID) ? saved.activeID : saved.tabs[0]!.id;
    } else {
        const feed = localFeed(initialScenario);
        for (const tab of feed.tabs)
            tabs.set(tab.id, { id: tab.id, ops: [...tab.ops], kernel: foldKernelOps(tab.ops) });
        activeID = feed.active;
    }
    selectedID = transcriptLines(active().kernel).at(-1)?.id;

    document.body.dataset['theme'] = themeMode;
    await renderer.mount(el('graph'), { theme: THEMES[themeMode], projection: '2d' });
    renderer.on('nodeClick', ({ id, areaId }) => {
        const pane = paneOfFrameId(id);
        if (pane) {
            if (areaId === 'font-up' || areaId === 'font-down') {
                pane.font = Math.min(
                    22,
                    Math.max(10, pane.font + (areaId === 'font-up' ? 1 : -1)),
                );
                savePanes();
                render();
            } else if (areaId === 'split') {
                splitPane(pane.id);
            } else if (areaId === 'merge') {
                mergePane(pane.id);
            }
            return;
        }
        if (id.startsWith('checkpoint:')) {
            const cp = checkpoints.find((entry) => `checkpoint:${entry.id}` === id);
            if (cp && tabs.has(cp.tabId)) {
                activeID = cp.tabId;
                seq = Math.min(cp.seq, active().ops.length);
                render();
            }
            return;
        }
        multiSel.clear();
        const ghostSep = id.indexOf(':d:');
        if (ghostSep > 0) {
            const ghostTabID = id.slice(0, ghostSep);
            const ghostLineID = id.slice(ghostSep + 1);
            if (ghostTabID !== activeID && tabs.has(ghostTabID)) {
                activeID = ghostTabID;
                seq = undefined;
                pendingFit = true;
                selectedID = ghostLineID;
                render();
                return;
            }
        }
        if (id.includes('#detail')) return;
        selectedID = chipTargets.get(id) ?? id;
        render();
    });
    renderer.on('nodePointerDown', ({ id, areaId, pointerId }) => {
        if (!id || pointerId === undefined) return;
        const pane = paneOfFrameId(id);
        if (!pane || (areaId !== 'move' && areaId !== 'resize')) return;
        const press = pressPoints.get(pointerId);
        if (!press) return;
        beginPaneGesture(pane, areaId, pointerId, press);
    });
    renderer.on('nodeDoubleClick', ({ id }) => diveNode(id));
    el('graph').addEventListener('dblclick', (event) => {
        const id = (event.target as HTMLElement).closest<HTMLElement>('[data-node-id]')?.dataset
            .nodeId;
        if (id) diveNode(id);
    });
    // Node drag handlers preventDefault on pointerdown, which suppresses
    // the browser's compatibility dblclick event — detect the gesture
    // from pointerup pairs instead (diveNode debounces overlaps).
    let lastTap = { id: '', at: 0, x: 0, y: 0 };
    el('graph').addEventListener('pointerup', (event) => {
        const id = (event.target as HTMLElement).closest<HTMLElement>('[data-node-id]')?.dataset
            .nodeId;
        if (!id) return;
        const now = Date.now();
        const isDouble =
            lastTap.id === id &&
            now - lastTap.at < 450 &&
            Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 6;
        lastTap = { id, at: now, x: event.clientX, y: event.clientY };
        if (isDouble) diveNode(id);
    });
    renderer.on('nodeMoved', ({ nodes }) => {
        let changed = false;
        for (const moved of nodes) {
            const prev = lastPositions.get(moved.id);
            if (!prev) continue;
            const dx = moved.position[0] - prev[0];
            const dy = moved.position[1] - prev[1];
            if (!dx && !dy) continue;
            if (moved.id.startsWith('usergroup:')) {
                const grp = userGroups.find(
                    (candidate) => `usergroup:${candidate.id}` === moved.id,
                );
                if (grp && feature('user-groups')) {
                    grp.x += dx;
                    grp.y += dy;
                    changed = true;
                }
                continue;
            }
            const grp = userGroups.find((candidate) => candidate.lineIds.includes(moved.id));
            if (grp && feature('user-groups')) {
                grp.x += dx;
                grp.y += dy;
                changed = true;
                continue;
            }
            const pane = panes.find((candidate) =>
                (paneLineIds.get(candidate.id) ?? []).includes(moved.id),
            );
            if (pane && feature('transcript-frame')) {
                pane.x += dx;
                pane.y += dy;
                changed = true;
            }
        }
        if (changed) {
            savePanes();
            saveUserGroups();
            render();
        }
    });
    renderer.on('hoverChange', ({ id, pointerId, areaId }) => {
        if (pointerId !== undefined) {
            if (id) {
                hoverFrames.set(pointerId, {
                    id,
                    ...(areaId !== undefined ? { areaId } : {}),
                });
            } else {
                hoverFrames.delete(pointerId);
            }
        }
        if (!id) return;
        const node = viewKernel(active()).nodes.find((candidate) => candidate.id === id);
        if (node) setStatus(`${node.kind} · ${node.label ?? node.id}`);
    });
    let fluidQueued = false;
    let lastFluidZoom = 0;
    renderer.on('viewportChange', () => {
        // Fluid zoom: re-render (throttled) as zoom travels between bands
        // so interpolated sizes track the camera continuously.
        if (feature('fluid-zoom')) {
            const z = renderer.getViewport?.().zoom ?? 0;
            if (
                Math.abs(z - lastFluidZoom) / Math.max(z, lastFluidZoom, 0.001) > 0.03 &&
                !fluidQueued
            ) {
                fluidQueued = true;
                requestAnimationFrame(() => {
                    fluidQueued = false;
                    lastFluidZoom = renderer.getViewport?.().zoom ?? 0;
                    render();
                });
            }
        }
    });
    renderer.on('bandChange', () => {
        requestAnimationFrame(() => {
            const next = bandForZoom(renderer.getViewport?.().zoom ?? 1);
            if (next !== zoomBand) {
                zoomBand = next;
                render();
            }
        });
    });
    applyViewHash();
    render();
    const hybridApi: Record<string, unknown> = {
        ready: () => true,
        nodes: () => [...lastNodeIds],
        edges: () => [...lastEdgeIds],
        positions: () => [...lastPositions.entries()].map(([id, pos]) => [id, pos[0], pos[1]]),
        checkpoints: () => checkpoints.map((cp) => ({ ...cp })),
        setSeq: (n: number) => {
            seq = n >= active().ops.length ? undefined : n;
            render();
        },
        fork: () => forkSelected(),
        selected: () => selectedID,
        select: (id: string) => {
            selectedID = id;
            render();
        },
        toggleExpand: (id: string) => toggleExpand(id),
        setZoomBand: (band: ZoomBand) => {
            // Move the camera into the band too — bandChange derives
            // the band from actual zoom and would revert a bare set.
            const vp = renderer.getViewport?.();
            if (vp) {
                const target = { dot: 0.18, chip: 0.34, card: 0.7, panel: 1.5 }[band];
                renderer.setViewport({ zoom: target, center: vp.center });
            }
            zoomBand = band;
            render();
        },
        band: () => zoomBand,
        zoom: () => renderer.getViewport?.().zoom ?? 0,
        debug: () => ({
            zoom: renderer.getViewport?.().zoom ?? 0,
            center: renderer.getViewport?.().center,
            firstScreen: lastNodeIds[1]
                ? renderer.getNodeScreenPosition(lastNodeIds[1])
                : undefined,
            stage: [el('graph').clientWidth, el('graph').clientHeight],
            band: zoomBand,
        }),
        setZoom: (z: number) => {
            const vp = renderer.getViewport?.();
            if (vp) renderer.setViewport({ zoom: z, center: vp.center });
            zoomBand = bandForZoom(z);
            render();
        },
        focus: (id: string) => renderer.focus(id),
        centerOn: (id: string) => centerOn(id),
        expandStyle: () => expandStyle,
        screenOf: (id: string) => renderer.getNodeScreenPosition?.(id),
        renderer: () => renderer,
        pins: () => pins.map((pin) => ({ ...pin })),
        multi: () => [...multiSel],
        metaframes: () => activeHoverFrames(),
        panes: () =>
            panes.map((pane, index) => ({
                id: pane.id,
                index,
                from: pane.from,
                to: pane.to,
                x: pane.x,
                y: pane.y,
                scale: pane.scale,
                font: pane.font,
            })),
        splitPane: (index: number) => {
            const pane = panes[index];
            if (pane) splitPane(pane.id);
        },
        mergePane: (index: number) => {
            const pane = panes[index];
            if (pane) mergePane(pane.id);
        },
        features: () => ({ ...features }),
        setFeature: (id: string, on: boolean) => {
            features[id] = on;
            applyFeatures();
        },
        zoomGroup: (index: number) => zoomGroup([...compositeGroupMembers.keys()][index] ?? ''),
        groups: () => [
            ...compositeGroupMembers.keys(),
            ...userGroups.map((grp) => `usergroup:${grp.id}`),
        ],
        userGroups: () => userGroups.map((grp) => ({ ...grp, lineIds: [...grp.lineIds] })),
        focusedGroup: () => focusedGroupId,
        focusGroup: (id: string) => {
            const gid = id.replace(/^usergroup:/, '');
            focusedGroupId = focusedGroupId === gid ? '' : gid;
            saveUserGroups();
            render();
        },
        viewString: () => encodeView(),
        trail: () => ({
            index: trailIndex,
            size: trail.length,
            label: trail[trailIndex]?.label,
        }),
        compositeStats: () => ({ ...compositeStats }),
        layout: () => layoutMode,
    };
    for (const dim of DIMENSIONS) {
        hybridApi[dim.setter] = (value: string) => {
            if (dim.id === 'layout' && !feature(`layout-${value}`)) return;
            applyDimension(dim.id, value);
            saveJSON(dim.storageKey, value);
            el<HTMLSelectElement>(dim.selectId).value = value;
            if (dim.fitOnSet) pendingFit = true;
            render();
        };
    }
    for (const toggle of boolToggles) {
        hybridApi[toggle.setter] = (value: boolean) => {
            toggle.set(value);
            saveJSON(toggle.storageKey, value);
            el<HTMLInputElement>(toggle.checkbox).checked = value;
            if (toggle.fitOnSet) pendingFit = true;
            render();
        };
    }
    Object.assign(window, { __piHybrid: hybridApi });
};

void init();
