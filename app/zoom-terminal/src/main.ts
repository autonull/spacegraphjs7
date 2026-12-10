/**
 * Zooming terminal: multiple shell TUI apps in one SpaceGraph.
 * Each terminal is a SpaceGraph node group; panels/notes/keyboards are nodes.
 * Layout, scrollback, and camera state persist via SpaceGraph spec serialization.
 */

// Vite HMR types
interface ImportMetaEnv {
    readonly hot?: {
        readonly dispose: (callback: () => void) => void;
        readonly accept: (callback?: () => void) => void;
    };
}

import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { SpaceGraph, createSpaceGraph } from 'spacegraphjs';
import { DEFAULT_THEME, type RenderModel, type RenderTheme, type RendererViewport, type FitOptions, type RenderNode, type RenderEdge } from '@spacegraphjs/renderer';
import {
    defaultTokens,
    themeFromDesignTokens,
    type DesignTokens,
} from '@spacegraphjs/shared/tokens';
import type { GraphSpec, NodeSpec, EdgeSpec } from 'spacegraphjs/types';
import { mountTerminalTuiSpace, type TerminalSink, type TerminalTuiSpaceController, type TerminalTuiSpaceTerminal } from 'spacegraphjs/terminal';
import { terminalSpec, terminalLineHTML, terminalPalette, terminalGrid, type TerminalLine, type TerminalGlyphs } from 'spacegraphjs/terminal';
import { mountMetaframes, type MetaframeHandle } from '../../pi-repl/src/metaframe';
import { MinimapPlugin } from 'spacegraphjs/plugins';
// Inlined from motion.ts
const animatePositions = (
    renderer: { setPositions(positions: Record<string, [number, number, number]>): void },
    from: Readonly<Record<string, readonly [number, number, number]>>,
    to: Readonly<Record<string, readonly [number, number, number]>>,
    durationMs = 220,
    reducedMotion = false,
): { cancel(): void } => {
    const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;
    if (durationMs <= 0 || reducedMotion) {
        const positions: Record<string, [number, number, number]> = {};
        for (const [key, target] of Object.entries(to)) {
            positions[key] = [target[0], target[1], target[2]];
        }
        renderer.setPositions(positions);
        return { cancel: () => undefined };
    }
    const start = performance.now();
    let frame = 0;
    let cancelled = false;
    const startPos = (key: string): [number, number, number] | undefined => {
        const position = from[key];
        return position ? [position[0], position[1], position[2]] : undefined;
    };
    const step = (now: number): void => {
        if (cancelled) return;
        const progress = Math.min(1, (now - start) / durationMs);
        const eased = easeOutCubic(progress);
        const positions: Record<string, [number, number, number]> = {};
        for (const [key, target] of Object.entries(to)) {
            const origin = startPos(key);
            positions[key] = origin
                ? [
                      origin[0] + (target[0] - origin[0]) * eased,
                      origin[1] + (target[1] - origin[1]) * eased,
                      origin[2] + (target[2] - origin[2]) * eased,
                  ]
                : [target[0], target[1], target[2]];
        }
        renderer.setPositions(positions);
        if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return {
        cancel: () => {
            cancelled = true;
            cancelAnimationFrame(frame);
        },
    };
};

const prefersReducedMotion = (): boolean =>
    matchMedia('(prefers-reduced-motion: reduce)').matches;
import { settings, wallOf, type SavedTerm, type WallConfig, type WallPreset, type LayoutMode } from './settings';
import { createShellApp } from './shell-app';
import { createPtySession, wheelLines } from './pty-app';
import type { TermSession } from './session';
import { terminalTuiSnapshot, terminalTuiPaste } from 'spacegraphjs/terminal';
import { mountMetaWidget } from '../../pi-repl/src/meta-widget';
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

// ---------------------------------------------------------------------------
// Types

const DARK_TOKENS: DesignTokens = {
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
        selection: '#7cc4ff',
        ring: '#7cc4ff',
        canvasText: '#c7cdd5',
    },
};
const THEME = themeFromDesignTokens(DARK_TOKENS, { defaults: { ...DEFAULT_THEME, fontSize: 13 } });

type TermDef = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    shell: TermSession;
    kind: 'sim' | 'pty';
    command?: string;
    unread: boolean;
    lastOutputAt: number;
    pinned: boolean;
    screenRect?: { left: number; top: number; width: number; height: number };
    wall?: Partial<WallConfig>;
    leading: number;
    opacity: number;
    contrast: number;
    tint: string;
    panelOpen: boolean;
    panelSide: 'left' | 'right';
    panelWidth: number;
    keyboardOpen: boolean;
    keyboardWidth: number;
};

const PANEL_GAP = 18;
const PANEL_DEFAULT_FRACTION = 1 / 3;
const KEYBOARD_GAP = 12;

type PanelField = 'scale' | 'columns' | 'rows' | 'leading' | 'panelWidth' | 'opacity' | 'contrast';

const FIELDS: readonly {
    readonly field: PanelField;
    readonly label: string;
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly format: (value: number) => string;
}[] = [
    { field: 'scale', label: 'Font size', min: 0.55, max: 1.9, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
    { field: 'columns', label: 'Columns', min: 24, max: 180, step: 1, format: (v) => `${Math.round(v)}` },
    { field: 'rows', label: 'Rows', min: 8, max: 60, step: 1, format: (v) => `${Math.round(v)}` },
    { field: 'leading', label: 'Line height', min: 1, max: 1.6, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
    { field: 'panelWidth', label: 'Panel width', min: 170, max: 380, step: 5, format: (v) => `${Math.round(v)}` },
    { field: 'opacity', label: 'Surface opacity', min: 0.35, max: 1, step: 0.05, format: (v) => `${Math.round(v * 100)}%` },
    { field: 'contrast', label: 'Contrast', min: 0.7, max: 1.6, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
];

const PANEL_TINTS: readonly { readonly name: string; readonly value: string }[] = [
    { name: 'Graphite', value: '#16191d' },
    { name: 'Dim', value: '#0b0d10' },
    { name: 'Slate', value: '#1b2634' },
    { name: 'Moss', value: '#162019' },
    { name: 'Plum', value: '#211a26' },
];

const WALL_KEYS = ['pip', 'edge', 'flash', 'summary', 'minimap', 'floor', 'guides'] as const;

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------------------------------------------------------------------------
// DOM helpers

// Global error handler to catch the elusive addEventListener error
window.addEventListener('error', (e) => {
    console.error('[zoom-terminal] Global error:', e.message, e.error?.stack);
    if (e.message.includes('addEventListener')) {
        console.error('[zoom-terminal] addEventListener error caught globally');
    }
});

// Monkey-patch addEventListener to catch calls on null
const originalAddEventListener = EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener = function(type, listener, options) {
    if (this === null || this === undefined) {
        console.error('[zoom-terminal] addEventListener called on null/undefined:', type, new Error().stack);
        throw new Error('addEventListener called on null');
    }
    return originalAddEventListener.call(this, type, listener, options);
};

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const status = (text: string): void => {
    el('status').textContent = text;
    el('a11y-live').textContent = text;
};

// ---------------------------------------------------------------------------
// State

const defs: TermDef[] = [];
let focusedKey: string | undefined;
let broadcast = false;
let counter = 0;
let wall: WallConfig = { pip: true, edge: true, flash: true, summary: true, minimap: false, floor: false, guides: false };
let layoutMode: LayoutMode = 'grid';

const urlParams = new URLSearchParams(location.search);
const modeParam = urlParams.get('mode');
const programParam = urlParams.get('program') ?? undefined;
const wallParam = urlParams.get('wall');
const layoutParam = urlParams.get('layout');

// Set session mode from URL param, defaulting to 'pty' if PTY host is available
let sessionMode: 'sim' | 'pty' = modeParam === 'sim' ? 'sim' : 'pty';

const parseWall = (value: string | null): WallPreset | Partial<WallConfig> | undefined => {
    if (!value) return undefined;
    if (value === 'full' || value === 'minimal' || value === 'off') return value;
    const wanted = new Set(value.split(','));
    return Object.fromEntries(WALL_KEYS.map((key) => [key, wanted.has(key)])) as Partial<WallConfig>;
};

const presetOf = (w: WallConfig): WallPreset =>
    WALL_KEYS.every((key) => w[key]) ? 'full' : WALL_KEYS.some((key) => w[key]) ? 'minimal' : 'off';

const loadSaved = (): SavedTerm[] | undefined => {
    const layout = settings.load().layout;
    return layout ? [...layout] : undefined;
};

// ---------------------------------------------------------------------------
// SpaceGraph setup

let space: TerminalTuiSpaceController | undefined;
let metaframes: MetaframeHandle | undefined;
let renderer: SpaceGraphRenderer;
let minimapPlugin: InstanceType<typeof MinimapPlugin> | undefined;
let selectionLayer: HTMLDivElement | undefined;
let ime: HTMLTextAreaElement | undefined;

const rendererReady = (async () => {
    renderer = new SpaceGraphRenderer();
    await renderer.mount(el('graph'), {
        theme: THEME,
        projection: '2d',
        reducedMotion: prefersReducedMotion(),
    });
    // Register MinimapPlugin on the underlying SpaceGraph instance
    const sg = renderer.getSpaceGraph();
    if (sg) {
        minimapPlugin = new MinimapPlugin({
            position: 'bottom-right',
            size: 176,
            margin: 12,
            enabled: wall.minimap,
            intervalMs: 100,
        });
        sg.pluginManager.register('minimap', minimapPlugin);
    }
    return renderer;
})();

// ---------------------------------------------------------------------------
// Cleanup for HMR and re-boots

function cleanup(): void {
    console.log('[zoom-terminal] cleanup: starting');

    // Dispose metaframes
    if (metaframes) {
        try {
            metaframes.destroy();
        } catch (e) {
            console.error('[zoom-terminal] cleanup: metaframes destroy error', e);
        }
        metaframes = undefined;
    }

    // Dispose minimap plugin
    if (minimapPlugin) {
        try {
            minimapPlugin.dispose();
        } catch (e) {
            console.error('[zoom-terminal] cleanup: minimapPlugin dispose error', e);
        }
        // Unregister from plugin manager
        const sg = (renderer as any)?._sg;
        if (sg?.pluginManager?.unregister) {
            sg.pluginManager.unregister('minimap');
        }
        minimapPlugin = undefined;
    }

    // Dispose note widgets
    for (const { dispose } of noteWidgets.values()) {
        try {
            dispose();
        } catch (e) {
            console.error('[zoom-terminal] cleanup: note widget dispose error', e);
        }
    }
    noteWidgets.clear();

    // Remove selection layer
    if (selectionLayer) {
        try {
            selectionLayer.remove();
        } catch (e) {
            console.error('[zoom-terminal] cleanup: selectionLayer remove error', e);
        }
        selectionLayer = undefined;
    }

    // Remove IME
    if (ime) {
        try {
            ime.remove();
        } catch (e) {
            console.error('[zoom-terminal] cleanup: ime remove error', e);
        }
        ime = undefined;
    }

    // Dispose space (terminals)
    if (space) {
        for (const def of defs) {
            try {
                def.shell.dispose();
            } catch (e) {
                console.error('[zoom-terminal] cleanup: shell dispose error', e);
            }
        }
        defs.length = 0;
        focusedKey = undefined;
        space = undefined;
    }

    // Dispose renderer
    if (renderer) {
        try {
            renderer.dispose();
        } catch (e) {
            console.error('[zoom-terminal] cleanup: renderer dispose error', e);
        }
    }

    // Reset boot flag to allow re-boot
    (window as any).__zt_booted = false;
    bootPromise = null;

    console.log('[zoom-terminal] cleanup: complete');
}

// HMR disposal
const hot = (import.meta as any).hot;
if (hot) {
    hot.dispose(() => {
        cleanup();
    });
    hot.accept();
}

const seedDefs = (): SeedDef[] => [
    {
        key: 'build',
        title: 'build',
        columns: 64,
        rows: 9,
        scale: 1.45,
        leading: 1.15,
        tint: '#1b2634',
        offset: [-720, 430],
        pinned: false,
        boot: ['zoom-shell — build host', 'type "build" to stream a build, "help" for commands'],
    },
    {
        key: 'shell',
        title: 'shell',
        columns: 68,
        rows: 16,
        scale: 1,
        panelOpen: true,
        panelSide: 'left',
        offset: [-720, 90],
        pinned: false,
        boot: ['zoom-shell — main shell', 'try: ls · cd src · cat ../README.md'],
    },
    {
        key: 'logs',
        title: 'logs',
        columns: 44,
        rows: 27,
        scale: 0.65,
        opacity: 0.88,
        contrast: 1.12,
        panelOpen: true,
        panelSide: 'right',
        offset: [60, 430],
        pinned: false,
        worker: true,
        boot: ['zoom-shell — log tail', 'worker heartbeats stream here'],
    },
    {
        key: 'notes',
        title: 'notes',
        columns: 56,
        rows: 13,
        scale: 0.8,
        tint: '#211a26',
        offset: [40, 90],
        pinned: false,
        boot: ['zoom-shell — scratch', 'cat README.md · mkdir drafts · the frame head moves me'],
    },
];

type SeedDef = Omit<
    TermDef,
    | 'shell'
    | 'kind'
    | 'unread'
    | 'lastOutputAt'
    | 'pinned'
    | 'screenRect'
    | 'leading'
    | 'opacity'
    | 'contrast'
    | 'tint'
    | 'panelOpen'
    | 'panelSide'
    | 'panelWidth'
    | 'keyboardOpen'
    | 'keyboardWidth'
    | 'wall'
> & {
    readonly boot: readonly string[];
    readonly worker?: boolean;
    readonly command?: string;
    readonly cwd?: string;
    readonly wall?: Partial<WallConfig>;
    pinned: boolean;
    leading?: number;
    opacity?: number;
    contrast?: number;
    tint?: string;
    panelOpen?: boolean;
    panelSide?: 'left' | 'right';
    panelWidth?: number;
};

// ---------------------------------------------------------------------------
// Wall & layout controls

const updateWall = (): void => {
    const summary = el('wall-summary');
    summary.hidden = !wall.summary;
    const unread = defs.filter((def) => def.unread && def.key !== focusedKey).length;
    const back = defs.filter((def) => (def.shell.history?.()?.offset ?? 0) > 0).length;
    const text = `${unread > 0 ? `●${unread}` : '○0'}${back > 0 ? ` · ↑${back}` : ''}`;
    if (summary.textContent !== text) summary.textContent = text;
    summary.classList.toggle('unread', unread > 0);
    summary.title = `${unread} unread · ${back} scrolled back — click for the next unread window`;
};

const setWall = (value: WallPreset | Partial<WallConfig>): void => {
    wall = wallOf(value);
    settings.save({ wall: value });
    const preset = presetOf(wall);
    el('graph').dataset['wall'] = preset;
    const button = el<HTMLButtonElement>('wall');
    button.textContent = `wall:${preset}`;
    button.setAttribute('aria-pressed', String(preset !== 'minimal'));
    updateWall();
    try {
        metaframes?.refresh?.();
    } catch (e) {
        console.error('[zoom-terminal] boot: metaframes refresh error', e);
    }
    try {
        renderer.resize?.();
    } catch (e) {
        console.error('[zoom-terminal] boot: renderer resize error', e);
    }
    // Toggle minimap plugin
    const sg = renderer.getSpaceGraph();
    const minimapPlugin = sg?.pluginManager?.get?.('minimap') as MinimapPlugin | undefined;
    if (minimapPlugin) {
        minimapPlugin.setEnabled(wall.minimap);
    }
};

const cycleWall = (): void => {
    const order: readonly WallPreset[] = ['full', 'minimal', 'off'];
    const next = order[(order.indexOf(presetOf(wall)) + 1) % order.length]!;
    setWall(next);
    status(`wall ${next}`);
};

const focusNextUnread = (): void => {
    const start = focusedKey ? defs.findIndex((def) => def.key === focusedKey) + 1 : 0;
    for (let index = 0; index < defs.length; index += 1) {
        const def = defs[(start + index) % defs.length]!;
        if (!def.unread) continue;
        setFocused(def.key);
        return;
    }
    status('no unread windows');
};

const setLayoutMode = (mode: LayoutMode): void => {
    layoutMode = mode;
    settings.save({ layoutMode: mode });
    el('graph').dataset['layout'] = mode;
    layoutWall(mode);
};

const cycleLayout = (): void => {
    const order: readonly LayoutMode[] = ['grid', 'shelf', 'focus'];
    const next = order[(order.indexOf(layoutMode)) % order.length]!;
    setLayoutMode(next);
    status(`layout ${next}`);
    el<HTMLButtonElement>('layout').textContent = `layout:${next}`;
};

const tileAll = (): void => layoutWall('grid');

// ---------------------------------------------------------------------------
// Geometry helpers

const cellWidth = (scale: number): number => {
    const advance = (): number => 9.6;
    const EM = 16;
    return scale * advance() * EM;
};

const cellHeight = (scale: number, leading = 1): number => {
    const LEADING = 1.4;
    const EM = 16;
    return scale * LEADING * EM * leading;
};

const placeDef = (def: TermDef, left: number, top: number): void => {
    def.offset = [left, top];
    const width = def.columns * cellWidth(def.scale);
    const height = def.rows * cellHeight(def.scale, def.leading);
    const centerX = left + width / 2;
    const centerY = top - height / 2;
    renderer.fit?.([`${def.key}:screen`], { padding: 0, duration: 0 });
    // Position is handled by terminal offset in TerminalTuiSpaceTerminal
};

const sizeOfDef = (def: TermDef): { width: number; height: number } => ({
    width: def.columns * cellWidth(def.scale),
    height: def.rows * cellHeight(def.scale, def.leading),
});

const shelfPack = (rects: readonly { key: string; width: number; height: number }[], extentWidth: number) => {
    const rows: { height: number; x: number; items: { key: string; width: number; height: number }[] }[] = [];
    for (const rect of rects) {
        const row = rows.find((candidate) => candidate.x + rect.width <= extentWidth);
        if (!row) rows.push({ height: rect.height, x: rect.width, items: [rect] });
        else {
            row.items.push(rect);
            row.x += rect.width;
            row.height = Math.max(row.height, rect.height);
        }
    }
    return rows;
};

const layoutWall = (mode: LayoutMode): void => {
    const pairs = defs.map((def) => ({ def }));
    const bounds = { x: -1000, y: 1000, width: 2000, height: 2000 };
    if (!pairs.length) return;

    const view = renderer.getViewport?.();
    const extent = view?.extent;
    const usableW = extent?.width ?? bounds.width;
    const usableH = extent?.height ?? bounds.height;
    const center = view?.center ?? [0, 0, 0];

    switch (mode) {
        case 'grid': {
            const gap = 14;
            const cols = Math.max(1, Math.ceil(Math.sqrt(pairs.length)));
            const rows = Math.max(1, Math.ceil(pairs.length / cols));
            const cellW = usableW / cols;
            const cellH = usableH / rows;
            const left = (center[0] ?? 0) - usableW / 2;
            const top = (center[1] ?? 0) + usableH / 2;
            pairs.forEach(({ def }, index) => {
                def.columns = clamp(Math.floor((cellW - gap * 2) / cellWidth(def.scale)), 12, 400);
                def.rows = clamp(Math.floor((cellH - gap * 2) / cellHeight(def.scale, def.leading)), 4, 200);
                const { width, height } = sizeOfDef(def);
                const col = index % cols;
                const row = Math.floor(index / cols);
                placeDef(def, left + col * cellW + (cellW - width) / 2, top - row * cellH - (cellH - height) / 2);
                space?.resize(def.key, def.columns, def.rows);
            });
            break;
        }
        case 'shelf': {
            const rects = pairs.map(({ def }) => ({ key: def.key, width: def.columns * cellWidth(def.scale), height: def.rows * cellHeight(def.scale, def.leading) }));
            let y = bounds.y + bounds.height;
            for (const row of shelfPack(rects, bounds.width)) {
                let x = bounds.x;
                for (const rect of row.items) {
                    const def = defs.find((d) => d.key === rect.key);
                    if (def) placeDef(def, x, y);
                    x += rect.width + 20;
                }
                y -= row.height + 20;
            }
            break;
        }
        case 'focus': {
            const others = pairs.filter(({ def }) => def.key !== focusedKey);
            const cols = Math.max(1, Math.ceil(Math.sqrt(others.length)));
            const rows = Math.max(1, Math.ceil(others.length / cols));
            const cellW = usableW / cols;
            const cellH = usableH / rows;
            others.forEach(({ def }, index) => {
                const { width, height } = sizeOfDef(def);
                const col = index % cols;
                const row = Math.floor(index / cols);
                placeDef(def, bounds.x + col * cellW + (cellW - width) / 2, bounds.y + bounds.height - row * cellH - (cellH - height) / 2);
            });
            const focused = pairs.find(({ def }) => def.key === focusedKey);
            if (focused) {
                const { width, height } = sizeOfDef(focused.def);
                placeDef(focused.def, bounds.x + (bounds.width - width) / 2, bounds.y + (bounds.height + height) / 2);
            }
            break;
        }
    }
    relayout();
};

const relayout = (): void => {
    if (!space) return;
    project([]);
    metaframes?.refresh?.();
    paintOverlays?.();
    renderer.resize?.();
};

// ---------------------------------------------------------------------------
// Selection painting (forward-declared for use in relayout/removeTerminal)

let dropSelection: () => void;
let paintOverlays: () => void;

// ---------------------------------------------------------------------------
// Terminal rendering via SpaceGraph terminal pipeline

// Convert core NodeSpec to RenderNode
function nodeSpecToRenderNode(node: NodeSpec): RenderNode {
    const isHtmlNode = node.type === 'HtmlNode';
    const hasHtml = typeof node.data?.html === 'string';
    // Use actual width/height from data for HtmlNodes so mapping creates correct DOM size
    const width = isHtmlNode && typeof node.data?.width === 'number' ? node.data.width : 100;
    const height = isHtmlNode && typeof node.data?.height === 'number' ? node.data.height : 100;
    return {
        id: node.id,
        kind: isHtmlNode ? 'panel' : 'card',
        label: node.label ?? node.id,
        position: node.position ?? [0, 0, 0],
        size: [width, height, 1],
        // Use 'group' shape for HtmlNodes with HTML content so the mapping function
        // preserves useRawHtml, className, showControls, etc.
        shape: isHtmlNode && hasHtml ? 'group' : isHtmlNode ? 'panel' : 'card',
        interactive: node.data?.interactive !== false,
        html: hasHtml ? node.data.html : undefined,
        data: node.data,
    };
}

// Convert core EdgeSpec to RenderEdge
function edgeSpecToRenderEdge(edge: EdgeSpec): RenderEdge {
    return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        kind: 'curved',
        data: edge.data,
    };
}

const pageSink: TerminalSink<GraphSpec> = {
    render: (spec) => {
        // Combine terminal fragments with screen/panel/keyboard/note nodes via project()
        const combinedSpec = project(spec.nodes ?? []);
        // Convert core GraphSpec to RenderModel for the renderer
        const renderModel: RenderModel = {
            nodes: (combinedSpec.nodes ?? []).map(nodeSpecToRenderNode),
            edges: (combinedSpec.edges ?? []).map(edgeSpecToRenderEdge),
        };
        renderer.setModel(renderModel);
    },
    show: (id, visible) => {
        const sg = renderer.getSpaceGraph();
        if (sg) visible ? sg.show(id) : sg.hide(id);
    },
    select: (target) => {
        const sg = renderer.getSpaceGraph();
        if (sg) {
            if (target === null || target === undefined) sg.clearSelection();
            else sg.select([target]);
        }
    },
    onNodeClick: (callback) => {
        const off = renderer.on('nodeClick', ({ id }) => {
            console.log('[pageSink.onNodeClick] node clicked:', id);
            // Pass the full node ID to the callback (routing callback expects node ID like 'shell:screen')
            callback(id);
        });
        return () => off();
    },
    onZoomBand: (callback) => {
        let last = '';
        const off = renderer.on('viewportChange', ({ zoom, center }) => {
            const band = zoom < 0.3 ? 'dot' : zoom < 0.45 ? 'glyph' : 'card';
            if (band !== last) {
                last = band;
                callback(band);
            }
            const pxPerUnit = framesHost.pxPerUnit();
            if (pxPerUnit && center) {
                framesHost.updateFloor?.(pxPerUnit, { x: center[0], y: center[1] });
            }
        });
        return () => off();
    },
};

const toSpaceTerminal = (def: TermDef): TerminalTuiSpaceTerminal => ({
    key: def.key,
    app: def.shell.app,
    offset: def.offset,
    snapshot: { idPrefix: def.key },
});

const createSpace = (): void => {
    space = mountTerminalTuiSpace<GraphSpec>(defs.map(toSpaceTerminal), pageSink, {
        shared: { windowConfig: { size: 240 } },
        project,
        onFocus: (key) => setFocused(key),
    });
};

// ---------------------------------------------------------------------------
// Project: builds the SpaceGraph model from terminal + panel/keyboard nodes

const project = (specs: readonly GraphSpec[]): GraphSpec => {
    const nodes: NodeSpec[] = [];
    const edges: EdgeSpec[] = [];

    // Include terminal fragments from mountTerminalTuiSpace
    for (const spec of specs) {
        nodes.push(...(spec.nodes ?? []));
        edges.push(...(spec.edges ?? []));
    }

    // Add screen nodes for each terminal (for frames/metaframe integration)
    // These are HtmlNode containers that the metaframes system can attach to
    for (const def of defs) {
        const [left, top] = def.offset;
        const width = def.columns * cellWidth(def.scale);
        const height = def.rows * cellHeight(def.scale, def.leading);
        nodes.push({
            id: `${def.key}:screen`,
            type: 'HtmlNode',
            label: def.title,
            position: [left + width / 2, top - 15, 0],
            data: {
                // Screen node only covers title bar area (30px at top) so backingMesh doesn't block terminal content clicks
                // Resize handle positioned absolutely at bottom of terminal via CSS
                html: `<div class="zt-screen" style="width:${width}px;height:${height}px;background:transparent;border:1px solid transparent;position:relative;overflow:visible;" data-zt-key="${def.key}" data-metaframe-owner>` +
                    `<div class="meta-head" data-meta-drag data-metaframe-move style="pointer-events:auto;height:30px;background:rgba(0,0,0,0.3);"><span class="pane-title">${escapeHtml(def.title)}</span></div>` +
                    `<div class="meta-resize" data-meta-resize data-metaframe-resize aria-hidden="true" style="pointer-events:auto;position:absolute;right:0;bottom:0;width:16px;height:16px;background:rgba(0,0,0,0.1);border-radius:0 0 4px 0;"></div>` +
                    `</div>`,
                pointerEvents: 'auto',
                width,
                height: 30, // Only title bar height for hit testing
                color: 0x16191d,
                interactive: true,
                affordances: ['move', 'resize'],
                className: 'zt-screen-node',
                useRawHtml: true,
                showControls: false,
            },
        });
    }

    // Notes nodes (unpinned notes as graph nodes)
    nodes.push(...noteNodes());

    // Panel nodes
    for (const def of defs) {
        if (def.panelOpen && !def.pinned) {
            const [left, top] = def.offset;
            const width = def.columns * cellWidth(def.scale);
            const height = def.rows * cellHeight(def.scale, def.leading);
            const panelX = def.panelSide === 'right' ? left + width + PANEL_GAP : left - PANEL_GAP - def.panelWidth;
            const panelY = top - height;
            nodes.push({
                id: `${def.key}:panel`,
                type: 'HtmlNode',
                label: `${def.title} controls`,
                position: [panelX + def.panelWidth / 2, panelY + height / 2, 0],
                data: {
                    html: buildPanelHtml(def),
                    pointerEvents: 'auto',
                    width: def.panelWidth,
                    height: height,
                    color: 0x16191d,
                    style: {
                        opacity: '1',
                        background: 'color-mix(in srgb, var(--panel2) 92%, transparent)',
                        border: '1px solid var(--line)',
                        borderRadius: '6px',
                        color: 'var(--text)',
                        fontSize: 'clamp(9px, 4.2cqw, 13px)',
                        overflow: 'hidden',
                    },
                    interactive: true,
                    affordances: ['move', 'resize'],
                    className: 'zt-panel-node',
                    useRawHtml: true,
                    showControls: false,
                },
            });
        }

        // Keyboard nodes
        if (def.keyboardOpen && !def.pinned) {
            const [left, top] = def.offset;
            const width = def.columns * cellWidth(def.scale);
            const height = def.rows * cellHeight(def.scale, def.leading);
            const kbX = left + (width - def.keyboardWidth) / 2;
            const kbY = top - height - KEYBOARD_GAP - 180;
            nodes.push({
                id: `${def.key}:keyboard`,
                type: 'HtmlNode',
                label: `${def.title} keyboard`,
                position: [kbX + def.keyboardWidth / 2, kbY + 90, 0],
                data: {
                    html: buildKeyboardHtml(def),
                    pointerEvents: 'auto',
                    width: def.keyboardWidth,
                    height: 180,
                    color: 0x16191d,
                    style: {
                        opacity: '1',
                        background: 'color-mix(in srgb, var(--panel2) 95%, transparent)',
                        border: '1px solid var(--line)',
                        borderRadius: '8px',
                        color: 'var(--text)',
                        overflow: 'hidden',
                    },
                    interactive: true,
                    affordances: ['move'],
                    className: 'zt-keyboard-node',
                    useRawHtml: true,
                    showControls: false,
                },
            });
        }
    }

    return { nodes, edges };
};

// ---------------------------------------------------------------------------
// Notes: free text in the space, pinned (HUD widget) or unpinned (graph node)

type SavedNote = {
    n: number;
    text: string;
    pinned: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
};

const NOTE_WIDTH = 300;
const NOTE_HEIGHT = 160;
const MIN_NOTE_WIDTH = 160;
const MIN_NOTE_HEIGHT = 80;
const STAGGER = 26;

const noteKey = (n: number): string => `note:${n}`;
const nOf = (key: string): number => Number(key.slice('note:'.length));

const notesState: SavedNote[] = [];
const noteWidgets = new Map<number, { root: HTMLElement; dispose: () => void }>();
let noteCounter = 0;

const saveNotes = (): void => {
    settings.save({ notes: notesState });
};

const notesChanged = (): void => {
    saveNotes();
    project([]);
    renderer.resize?.();
};

const findNote = (key: string): SavedNote | undefined => notesState.find((note) => note.n === nOf(key));

const widgetTemplate = (n: number): HTMLElement => {
    const root = document.createElement('div');
    root.className = 'meta-widget zt-sticky';
    root.dataset['ztNote'] = String(n);
    root.setAttribute('data-metaframe-owner', noteKey(n));
    root.innerHTML =
        `<div class="meta-head" data-meta-drag data-metaframe-move>` +
        `<span class="pane-title">note ${n}</span>` +
        `<span class="pane-spacer"></span>` +
        `<button type="button" data-act="pin" title="Drop the note into the space">⇱</button>` +
        `<button type="button" data-act="close" title="Delete note">×</button>` +
        `</div><div class="meta-body" data-meta-body contenteditable="true" tabindex="0"></div>` +
        `<div class="meta-resize" data-meta-resize data-metaframe-resize aria-hidden="true"></div>`;
    root.style.left = '16px';
    root.style.bottom = '16px';
    return root;
};

const mountWidget = (note: SavedNote, initial?: { left: number; top: number; width: number; height: number }): void => {
    const root = widgetTemplate(note.n);
    const body = root.querySelector<HTMLElement>('.meta-body')!;
    body.textContent = note.text;
    el('graph').append(root);
    try {
        mountMetaWidget(root, {
            key: `note-${note.n}`,
            stage: el('graph'),
            minWidth: MIN_NOTE_WIDTH,
            minHeight: MIN_NOTE_HEIGHT,
            defaultWidth: note.width,
            defaultHeight: note.height,
            ...(initial ? { initial: { ...initial, font: 13 } } : {}),
        });
    } catch (e) {
        console.error('[zoom-terminal] mountMetaWidget error', e);
    }
    body.addEventListener('input', () => {
        note.text = body.textContent ?? '';
        saveNotes();
    });
    root.addEventListener('click', (event) => {
        const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset['act'];
        if (act === 'pin') togglePin(noteKey(note.n));
        if (act === 'close') removeNote(noteKey(note.n));
    });
    noteWidgets.set(note.n, { root, dispose: () => root.remove() });
};

const pinToScreen = (rect: { x: number; y: number; width: number; height: number }): { left: number; top: number; width: number; height: number } | undefined => {
    const topLeft = renderer.projectWorld?.([rect.x, rect.y + rect.height, 0]);
    const bottomRight = renderer.projectWorld?.([rect.x + rect.width, rect.y, 0]);
    if (!topLeft || !bottomRight) return undefined;
    return {
        left: Math.round(Math.min(topLeft.x, bottomRight.x)),
        top: Math.round(Math.min(topLeft.y, bottomRight.y)),
        width: Math.round(Math.abs(bottomRight.x - topLeft.x)),
        height: Math.round(Math.abs(bottomRight.y - topLeft.y)),
    };
};

const unpinToWorld = (screen: { left: number; top: number; width: number; height: number }): { x: number; y: number; width: number; height: number } | undefined => {
    const scale = renderer.getViewport?.();
    if (!scale) return undefined;
    // Approximate worldAt from projectWorld
    const centre = renderer.projectWorld?.([0, 0, 0]);
    const pxPerUnit = renderer.projectWorld?.([100, 0, 0]);
    if (!centre || !pxPerUnit) return undefined;
    const sx = (pxPerUnit.x - centre.x) / 100;
    const sy = (pxPerUnit.y - centre.y) / 100;
    if (!sx || !sy) return undefined;
    const worldX = (screen.left + screen.width / 2 - centre.x) / sx;
    const worldY = (screen.top + screen.height / 2 - centre.y) / sy;
    const width = Math.max(MIN_NOTE_WIDTH, Math.abs(screen.width / sx));
    const height = Math.max(MIN_NOTE_HEIGHT, Math.abs(screen.height / sy));
    return { x: worldX - width / 2, y: worldY - height / 2, width, height };
};

const togglePin = (key: string): void => {
    const note = findNote(key);
    if (!note) return;
    if (!note.pinned) {
        const screen = pinToScreen({ x: note.x, y: note.y, width: note.width, height: note.height });
        note.pinned = true;
        noteWidgets.get(note.n)?.dispose();
        noteWidgets.delete(note.n);
        if (screen) mountWidget(note, screen);
    } else {
        const rect = noteWidgets.get(note.n)?.root.getBoundingClientRect();
        if (rect) {
            const stage = el('graph').getBoundingClientRect();
            const screen = {
                left: rect.left - stage.left,
                top: rect.top - stage.top,
                width: rect.width,
                height: rect.height,
            };
            const world = unpinToWorld(screen);
            if (world) {
                note.width = world.width;
                note.height = world.height;
                note.x = world.x;
                note.y = world.y;
            }
        }
        note.pinned = false;
        noteWidgets.get(note.n)?.dispose();
        noteWidgets.delete(note.n);
    }
    notesChanged();
};

const removeNote = (key: string): void => {
    const index = notesState.findIndex((note) => note.n === nOf(key));
    if (index < 0) return;
    noteWidgets.get(notesState[index]!.n)?.dispose();
    noteWidgets.delete(notesState[index]!.n);
    notesState.splice(index, 1);
    notesChanged();
};

const focusNoteBody = (n: number): void => {
    requestAnimationFrame(() => {
        el('graph')
            .querySelector<HTMLElement>(`[data-node-id="${noteKey(n)}"] [contenteditable="true"]`)
            ?.focus();
    });
};

const addNote = (at: { x: number; y: number }): void => {
    noteCounter += 1;
    const shift = notesState.length * STAGGER;
    notesState.push({
        n: noteCounter,
        text: '',
        pinned: false,
        x: at.x - NOTE_WIDTH / 2 + shift,
        y: at.y - NOTE_HEIGHT / 2 - shift,
        width: NOTE_WIDTH,
        height: NOTE_HEIGHT,
    });
    notesChanged();
    focusNoteBody(noteCounter);
};

const restoreNotes = (): void => {
    const saved = settings.load().notes;
    if (saved) {
        for (const note of saved) {
            notesState.push(note);
            noteCounter = Math.max(noteCounter, note.n);
            if (note.pinned) mountWidget(note);
        }
        return;
    }
    noteCounter = 1;
    const welcome: SavedNote = {
        n: 1,
        text: [
            'welcome to the zooming terminal',
            '',
            'drag my head to move me · pull my corner to resize',
            '⇱ drops me into the space, where I zoom with it',
        ].join('\n'),
        pinned: true,
        x: 0,
        y: 0,
        width: NOTE_WIDTH,
        height: NOTE_HEIGHT,
    };
    notesState.push(welcome);
    mountWidget(welcome);
    saveNotes();
};

// World notes: capture edits on graph nodes
let noteSaveTimer: ReturnType<typeof setTimeout> | undefined;
el('graph').addEventListener('input', (event) => {
    const target = event.target as HTMLElement | null;
    const holder = target?.closest<HTMLElement>('[data-node-id]');
    if (!holder?.dataset['nodeId']?.startsWith('note:')) return;
    const note = findNote(holder.dataset['nodeId']);
    if (!note) return;
    note.text = target?.textContent ?? '';
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(saveNotes, 300);
});

// Click in note body focuses it
el('graph').addEventListener('pointerdown', (event) => {
    const target = event.target as HTMLElement | null;
    const holder = target?.closest<HTMLElement>('[data-node-id]');
    const body = holder?.querySelector<HTMLElement>('.node-content');
    if (!body?.isContentEditable || target === body) return;
    body.focus();
});

// Notes as graph nodes (for project function)
const noteNodes = (): NodeSpec[] =>
    notesState
        .filter((note) => !note.pinned)
        .map((note) => ({
            id: noteKey(note.n),
            type: 'HtmlNode',
            label: `note ${note.n}`,
            position: [note.x + note.width / 2, note.y + note.height / 2, 0] as [number, number, number],
            data: {
                html: `<div class="zt-note" style="white-space:pre-wrap;background:#1a1e24;border:1px solid #30353c;border-radius:2px;color:#c7cdd5;padding:8px;min-width:${MIN_NOTE_WIDTH}px;min-height:${MIN_NOTE_HEIGHT}px">${escapeHtml(note.text)}</div>`,
                pointerEvents: 'auto',
                width: note.width,
                height: note.height,
                color: 0x1a1e24,
                style: { color: '#c7cdd5' },
                interactive: true,
                affordances: ['move', 'resize'],
                className: 'zt-note',
                useRawHtml: true,
                showControls: false,
                minWidth: MIN_NOTE_WIDTH,
                minHeight: MIN_NOTE_HEIGHT,
            },
        }));

// Notes controller for frames integration
const notesController = {
    nodes: noteNodes,
    keys: () => notesState.filter((n) => !n.pinned).map((n) => noteKey(n.n)),
    rectOf: (key: string) => {
        const note = findNote(key);
        return note && !note.pinned ? { x: note.x, y: note.y, width: note.width, height: note.height } : undefined;
    },
    move: (key: string, dx: number, dy: number) => {
        const note = findNote(key);
        if (!note) return;
        note.x += dx;
        note.y += dy;
        notesChanged();
    },
    resize: (key: string, width: number, height: number) => {
        const note = findNote(key);
        if (!note) return;
        note.width = Math.max(MIN_NOTE_WIDTH, width);
        note.height = Math.max(MIN_NOTE_HEIGHT, height);
        notesChanged();
    },
    add: addNote,
    remove: removeNote,
    togglePin,
    isPinned: (key: string) => findNote(key)?.pinned ?? false,
    count: () => notesState.length,
};

// ---------------------------------------------------------------------------
// Panel & keyboard HTML builders

const buildPanelHtml = (def: TermDef): string => {
    const rows = FIELDS.map((f) =>
        `<label class="zt-panel-row"><span>${escapeHtml(f.label)}</span><output data-out="${f.field}">${escapeHtml(f.format(def[f.field]))}</output>` +
        `<input type="range" data-field="${f.field}" min="${f.min}" max="${f.max}" step="${f.step}" value="${def[f.field]}" aria-label="${escapeHtml(f.label)} slider" oninput="window.applyPanelField('${def.key}', '${f.field}', parseFloat(this.value))"></label>`,
    ).join('');
    const tintOpts = PANEL_TINTS.map((tint) => `<option value="${tint.value}"${tint.value === def.tint ? ' selected' : ''}>${escapeHtml(tint.name)}</option>`).join('');
    const side = def.panelSide;
    return (
        `<div class="zt-panel" data-zt-panel-key="${def.key}">` +
        `<div class="zt-panel-head" data-panel-drag>` +
        `<span class="zt-panel-title">${escapeHtml(def.title)} controls</span>` +
        `<button type="button" data-act="fit" title="Fit terminal and panel">⛶</button>` +
        `<button type="button" data-act="close" title="Close panel" onclick="window.togglePanel('${def.key}')">×</button></div>` +
        `<div class="zt-panel-body">${rows}` +
        `<label class="zt-panel-row"><span>Tint</span>` +
        `<select data-field="tint" aria-label="Background tint">${tintOpts}</select></label>` +
        `<div class="zt-panel-row"><span>Panel side</span>` +
        `<span class="zt-panel-seg"><button type="button" data-side="left"${side === 'left' ? ' aria-pressed="true"' : ''}>◧ Left</button>` +
        `<button type="button" data-side="right"${side === 'right' ? ' aria-pressed="true"' : ''}>Right ◨</button></span></div>` +
        `<label class="zt-panel-row zt-panel-check"><input type="checkbox" data-field="flash"${def.wall?.flash ?? true ? ' checked' : ''}>` +
        `<span>Flash on output</span></label>` +
        `</div>` +
        `<div class="zt-panel-foot">` +
        `<button type="button" data-act="fit">Fit both</button>` +
        `<button type="button" data-act="dive">Dive</button>` +
        `<button type="button" data-act="duplicate">Duplicate</button>` +
        `<button type="button" data-act="reset">Reset look</button>` +
        `</div>` +
        `</div>`
    );
};

const buildKeyboardHtml = (def: TermDef): string => {
    const rows = [
        ['1','2','3','4','5','6','7','8','9','0','⌫'],
        ['q','w','e','r','t','y','u','i','o','p','\\'],
        ['a','s','d','f','g','h','j','k','l','⏎'],
        ['⇧','z','x','c','v','b','n','m',',','.','/','⇧'],
        ['⌃','⌥','⌘','␣','⌘','⌥','←','↓','↑','→'],
    ];
    const keyHtml = rows.map((row) =>
        `<div class="zt-kbd-row">${row.map((key) =>
            `<button type="button" class="zt-kbd-key${key.length > 1 ? ' zt-kbd-wide' : ''}" data-key="${escapeHtml(key)}">${escapeHtml(key)}</button>`
        ).join('')}</div>`
    ).join('');
    return (
        `<div class="zt-keyboard" data-zt-keyboard-key="${def.key}">` +
        `<div class="zt-keyboard-head" data-keyboard-drag>` +
        `<span class="zt-keyboard-title">${escapeHtml(def.title)} keyboard</span>` +
        `<button type="button" data-act="close" title="Close keyboard" onclick="window.toggleKeyboard('${def.key}')">×</button></div>` +
        `<div class="zt-keyboard-body">${keyHtml}</div>` +
        `</div>`
    );
};

// ---------------------------------------------------------------------------
// Persistence

const saveLayout = (): void => {
    settings.save({
        layout: defs.map((def) => ({
            key: def.key,
            title: def.title,
            columns: def.columns,
            rows: def.rows,
            scale: def.scale,
            offset: def.offset,
            pinned: def.pinned,
            leading: def.leading,
            opacity: def.opacity,
            contrast: def.contrast,
            tint: def.tint,
            panelOpen: def.panelOpen,
            panelSide: def.panelSide,
            panelWidth: def.panelWidth,
            ...(def.wall ? { wall: def.wall } : {}),
            ...def.shell.snapshotState(),
        })),
    });
};

// ---------------------------------------------------------------------------
// Session management

const BOOT_BANNER = (title: string): readonly string[] => [
    `zoom-shell — ${title}`,
    'type `help` for commands',
];

const pendingReady = new Map<string, Promise<boolean>>();

const makeSimSession = (
    key: string,
    columns: number,
    rows: number,
    boot: readonly string[],
    worker = false,
): TermSession =>
    createShellApp(key, columns, rows, {
        boot,
        worker,
        onExit: () => removeTerminal(key),
    });

type MakeDefOpts = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    boot: readonly string[];
    worker?: boolean;
    command?: string;
    cwd?: string;
    pinned?: boolean;
    leading?: number;
    opacity?: number;
    contrast?: number;
    tint?: string;
    panelOpen?: boolean;
    panelSide?: 'left' | 'right';
    panelWidth?: number;
    keyboardOpen?: boolean;
    keyboardWidth?: number;
    wall?: Partial<WallConfig>;
};

const makeDef = (opts: MakeDefOpts): TermDef => {
    const { key, columns, rows, boot, worker = false, command, cwd } = opts;
    const usePty = (sessionMode as 'sim' | 'pty') === 'pty';
    const pty =
        usePty
            ? createPtySession(columns, rows, {
                  ...(command ? { command } : {}),
                  ...(cwd ? { cwd } : {}),
              })
            : undefined;
    if (pty) pendingReady.set(key, pty.ready);
    return {
        key: opts.key,
        title: opts.title,
        columns,
        rows,
        scale: opts.scale,
        offset: opts.offset,
        shell: pty ?? makeSimSession(key, columns, rows, boot, worker),
        kind: sessionMode,
        ...(command ? { command } : {}),
        unread: false,
        lastOutputAt: Date.now(),
        pinned: opts.pinned ?? false,
        screenRect: undefined,
        ...(opts.wall ? { wall: opts.wall } : {}),
        leading: opts.leading ?? 1,
        opacity: opts.opacity ?? 1,
        contrast: opts.contrast ?? 1,
        tint: opts.tint ?? '#16191d',
        panelOpen: opts.panelOpen ?? false,
        panelSide: opts.panelSide ?? 'right',
        panelWidth: opts.panelWidth ?? Math.round(columns * cellWidth(opts.scale) * PANEL_DEFAULT_FRACTION),
        keyboardOpen: opts.keyboardOpen ?? false,
        keyboardWidth: opts.keyboardWidth ?? Math.round(columns * cellWidth(opts.scale) * PANEL_DEFAULT_FRACTION),
    };
};

const swapToSim = (def: TermDef): void => {
    def.shell.dispose();
    def.kind = 'sim';
    def.shell = makeSimSession(def.key, def.columns, def.rows, BOOT_BANNER(def.title));
    project([]);
    renderer.resize?.();
};

const markOutput = (def: TermDef): void => {
    def.lastOutputAt = Date.now();
    if (focusedKey === def.key) return;
    def.unread = true;
    // Metaframe flash would be called here if available
    updateWall();
};

const wireScreen = (def: TermDef): void => {
    console.log('[wireScreen] wiring screen for', def.key);
    def.shell.onScreen((cause) => {
        console.log('[wireScreen] onScreen cause:', cause, 'for', def.key);
        if (cause === 'output') markOutput(def);
        if (cause === 'exit') {
            console.log('[wireScreen] exit cause received, calling removeTerminal for', def.key);
            removeTerminal(def.key);
        }
        project([]);
        space?.controller(def.key)?.refreshFromApp?.();
        metaframes?.refresh?.();
        renderer.resize?.();
    });
};

const nextTermNumber = (): number =>
    defs.reduce((max, def) => {
        const suffix = /^term-(\d+)$/.exec(def.key)?.[1];
        return suffix ? Math.max(max, Number(suffix)) : max;
    }, defs.length);

const addTerminal = (afterKey?: string, source?: TermDef): TermDef | undefined => {
    if (!space) return undefined;
    counter = nextTermNumber() + 1;
    const key = `term-${counter}`;
    const anchor = afterKey ? defs.find((d) => d.key === afterKey) : defs.at(-1);
    const offset: [number, number] = anchor
        ? [anchor.offset[0] + 90, anchor.offset[1] + 120]
        : [0, 0];
    const def = makeDef({
        key,
        title: `term ${counter}`,
        columns: source?.columns ?? 68,
        rows: source?.rows ?? 20,
        scale: source?.scale ?? 1,
        offset,
        boot: BOOT_BANNER(`terminal ${counter}`),
        cwd: anchor?.shell.cwd?.(),
        leading: source?.leading,
        opacity: source?.opacity,
        contrast: source?.contrast,
        tint: source?.tint,
        panelSide: source?.panelSide,
        panelWidth: source?.panelWidth,
        wall: source?.wall,
    });
    defs.push(def);
    if (!space.addTerminal(toSpaceTerminal(def))) {
        defs.splice(defs.indexOf(def), 1);
        return undefined;
    }
    wireScreen(def);
    const ready = pendingReady.get(key);
    if (ready) {
        pendingReady.delete(key);
        void ready.then((ok) => {
            if (!ok && defOf(key) && space) {
                swapToSim(def);
                space.removeTerminal(key);
                space.addTerminal(toSpaceTerminal(def));
                status(`${key}: pty host unreachable — simulated shell instead`);
            }
        });
    }
    setFocused(key);
    metaframes?.refresh?.();
    if (anchor) {
        const id = `${key}:screen`;
        animatePositions(
            renderer,
            { [id]: [anchor.offset[0] + def.columns * cellWidth(def.scale) / 2, anchor.offset[1] - def.rows * cellHeight(def.scale, def.leading) / 2, 0] },
            { [id]: [def.offset[0] + def.columns * cellWidth(def.scale) / 2, def.offset[1] - def.rows * cellHeight(def.scale, def.leading) / 2, 0] },
            220,
            prefersReducedMotion(),
        );
    }
    saveLayout();
    relayout();
    status(`added ${key} — typing there now, Esc releases`);
    return def;
};

const removeTerminal = (key: string): void => {
    console.log('[removeTerminal] called for', key);
    const index = defs.findIndex((def) => def.key === key);
    if (index < 0 || !space) {
        console.log('[removeTerminal] not found or no space, index:', index, 'space:', !!space);
        return;
    }
    const def = defs[index]!;
    const exited = def.shell.exited();
    console.log('[removeTerminal] def.shell.exited():', exited);
    defs.splice(index, 1);
    def.shell.dispose();
    space.removeTerminal(key);
    if (selection?.key === key) dropSelection();
    if (focusedKey === key) {
        focusedKey = undefined;
        ime!.blur?.();
        status('camera free — click a terminal to type');
    }
    if (exited) status(`${def.title} exited — window closed`);
    metaframes?.refresh?.();
    saveLayout();
    requestAnimationFrame(() => {
        metaframes?.refresh?.();
        paintOverlays?.();
    });
};

const defOf = (key: string): TermDef | undefined => defs.find((def) => def.key === key);

// ---------------------------------------------------------------------------
// Input routing & selection (minimal, leveraging SpaceGraph events)

let composing = false;

type BufferPoint = { readonly x: number; readonly bufferY: number };
type Selection = { readonly key: string; readonly anchor: BufferPoint; readonly focus: BufferPoint };
let selection: Selection | undefined;
let selecting = false;

const IDLE_STATUS: { unread: false; busy: false; idle: ''; scroll?: { offset: number; total: number } } = { unread: false, busy: false, idle: '' };

const statusOf = (key: string): { unread: boolean; busy: boolean; idle: string; scroll?: { offset: number; total: number } } => {
    const def = defOf(key);
    if (!def) return IDLE_STATUS;
    const busy = def.shell.busy();
    const idleMs = Date.now() - def.lastOutputAt;
    return {
        unread: def.unread && focusedKey !== key,
        busy,
        idle: busy || idleMs < 5000 ? '' : formatAge(idleMs),
        ...(def.shell.history ? { scroll: def.shell.history() } : {}),
    };
};

const formatAge = (ms: number): string => {
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h`;
};

const setFocused = (key: string | undefined): void => {
    focusedKey = key;
    const def = key ? defOf(key) : undefined;
    if (def) {
        def.unread = false;
        if (def.kind === 'sim') def.shell.app.focus?.(`${def.key}-input`);
    }
    if (key) space?.focusTerminal(key);
    if (key) ime!.focus({ preventScroll: true });
    else ime!.blur();
    updateWall();
    paintOverlays?.();
    status(
        key
            ? `typing in ${def?.title ?? key} — Esc releases${broadcast ? ' · BROADCAST on' : ''}`
            : 'camera free — click a terminal to type',
    );
};

const focused = (): string | undefined => focusedKey;

const text = (key: string): string => {
    const def = defOf(key);
    if (!def) return '';
    const snap = def.shell.snapshotState();
    return snap.lines.join('\n');
};

const getStatus = (key: string): { unread: boolean; scroll?: { offset: number; total: number } } => {
    const def = defOf(key);
    if (!def) return { unread: false };
    const hist = def.shell.history?.();
    return { unread: def.unread, scroll: hist ? { offset: hist.offset, total: hist.total } : undefined };
};

// Notes object with keys() method for __zt API
const notesObj = {
    keys(): string[] {
        return notesState.map((note) => `note:${note.n}`);
    },
};

const capabilities = (): string[] => [
    'pty',
    'focus',
    'broadcast',
    'chords',
    'paste',
    'ime',
    'selection',
    'copy',
    'wheel',
    'mouse-report',
    'move',
    'grid-resize',
    'font-resize',
    'dive',
    'fit',
    'tile',
    'notes',
    'frames',
    'metaframes',
    'unread',
    'busy',
    'idle',
    'scroll',
    'size',
    'scale',
    'layout',
    'persistence',
    'cwd',
    'close',
    'exit',
    'commands',
    'api',
    'zoom',
    'pan',
    'matrix',
    'wall',
    'motion',
    'panel',
];

const cwd = (key: string): string | undefined => {
    const def = defOf(key);
    if (!def) return undefined;
    return def.shell.snapshotState().cwd;
};

const getSelection = (): { key: string; text: string } | undefined => {
    const def = defOf(focusedKey ?? '');
    if (!def) return undefined;
    const snap = def.shell.snapshotState();
    return { key: def.key, text: snap.lines.join('\n') };
};

// ---------------------------------------------------------------------------
// Panel & keyboard actions

const togglePanel = (key: string): void => {
    const def = defOf(key);
    if (!def) return;
    def.panelOpen = !def.panelOpen;
    if (def.panelOpen && def.pinned) {
        def.panelOpen = false;
        status(`${def.title}: unpin the terminal to pop out its panel`);
        return;
    }
    saveLayout();
    relayout();
    status(`${def.title} panel ${def.panelOpen ? 'open' : 'closed'}`);
    if (def.panelOpen) fitPanel(key);
};

const applyPanelField = (key: string, field: PanelField, value: number): void => {
    const def = defOf(key);
    if (!def) return;
    switch (field) {
        case 'scale': def.scale = clamp(value, 0.55, 1.9); break;
        case 'columns': def.columns = clamp(Math.round(value), 24, 180); break;
        case 'rows': def.rows = clamp(Math.round(value), 8, 60); break;
        case 'leading': def.leading = clamp(value, 1, 1.6); break;
        case 'panelWidth': def.panelWidth = clamp(Math.round(value), 170, 380); break;
        case 'opacity': def.opacity = clamp(value, 0.35, 1); break;
        case 'contrast': def.contrast = clamp(value, 0.7, 1.6); break;
    }
    if (field === 'columns' || field === 'rows') space?.resize(key, def.columns, def.rows);
    project([]);
    relayout();
    fitAll?.();
};

const toggleKeyboard = (key: string): void => {
    const def = defOf(key);
    if (!def) return;
    def.keyboardOpen = !def.keyboardOpen;
    if (def.keyboardOpen && def.pinned) {
        def.keyboardOpen = false;
        status(`${def.title}: unpin the terminal to open its keyboard`);
        return;
    }
    saveLayout();
    relayout();
    status(`${def.title} keyboard ${def.keyboardOpen ? 'open' : 'closed'}`);
};

const resetPanelLook = (key: string): void => {
    const def = defOf(key);
    if (!def) return;
    def.scale = 1;
    def.leading = 1;
    def.opacity = 1;
    def.contrast = 1;
    def.tint = '#16191d';
    def.columns = 68;
    def.rows = 20;
    def.panelWidth = 252;
    space?.resize(key, def.columns, def.rows);
    project([]);
    relayout();
    saveLayout();
    status(`${def.title}: size and look reset`);
};

// ---------------------------------------------------------------------------
// Camera / zoom via SpaceGraph CameraController (through GraphRenderer)

const fitAll = (duration?: number): void => {
    const ids = defs.map((d) => `${d.key}:screen`).filter(Boolean);
    if (ids.length) renderer.fit?.(ids, { padding: 40, duration: duration ?? 0.45 });
};

const fitTerminal = (key: string, duration?: number): void => {
    renderer.fit?.([`${key}:screen`], { padding: 40, duration: duration ?? 0.45 });
};

const fitPanel = (key: string, duration?: number): void => {
    renderer.fit?.([`${key}:screen`, `${key}:panel`], { padding: 40, duration: duration ?? 0.45 });
};

// Make functions globally accessible for onclick handlers
(window as any).togglePanel = togglePanel;
(window as any).applyPanelField = applyPanelField;
(window as any).toggleKeyboard = toggleKeyboard;

// ---------------------------------------------------------------------------
// Metaframes (move/resize handles)

const framesHost = {
    stage: el('graph'),
    keys: () => [...defs.map((d) => d.key), ...notesController.keys()],
    kindOf: (key: string) => key.startsWith('note:') ? 'note' as const : 'terminal' as const,
    titleOf: (key: string) => key.startsWith('note:') ? `note ${nOf(key)}` : defOf(key)?.title ?? key,
    statusOf: (key: string) => key.startsWith('note:') ? { unread: false, busy: false, idle: '' } : statusOf(key),
    wallOf: (key: string) => wall,
    sizeOf: (key: string) => key.startsWith('note:') ? { columns: 0, rows: 0 } : ({ columns: defOf(key)?.columns ?? 0, rows: defOf(key)?.rows ?? 0 }),
    scaleOf: (key: string) => key.startsWith('note:') ? 1 : defOf(key)?.scale ?? 1,
    rectOf: (key: string) => {
        if (key.startsWith('note:')) {
            return notesController.rectOf(key);
        }
        const def = defOf(key);
        if (!def) return undefined;
        const [left, top] = def.offset;
        const width = def.columns * cellWidth(def.scale);
        const height = def.rows * cellHeight(def.scale, def.leading);
        return { left, top: top - height, width, height };
    },
    pxPerUnit: () => {
        const origin = renderer.projectWorld?.([0, 0, 0]);
        const unitX = renderer.projectWorld?.([100, 0, 0]);
        const unitY = renderer.projectWorld?.([0, 100, 0]);
        if (!origin || !unitX || !unitY) return undefined;
        const sx = (unitX.x - origin.x) / 100;
        const sy = (unitY.y - origin.y) / 100;
        return sx && sy ? { sx, sy } : undefined;
    },
    cellOf: (key: string) => ({ charW: cellWidth(defOf(key)?.scale ?? 1), lineH: cellHeight(defOf(key)?.scale ?? 1, defOf(key)?.leading ?? 1) }),
    noteSizeOf: (key: string) => {
        const note = notesController.rectOf(key);
        return note ? { width: note.width, height: note.height } : { width: 200, height: 150 };
    },
    isPinned: (key: string) => key.startsWith('note:') ? notesController.isPinned(key) : defOf(key)?.pinned ?? false,
    isPanelOpen: (key: string) => defOf(key)?.panelOpen ?? false,
    onMove: (key: string, dxWorld: number, dyWorld: number) => {
        if (key.startsWith('note:')) {
            notesController.move(key, dxWorld, dyWorld);
        } else {
            const def = defOf(key);
            if (def) {
                def.offset = [def.offset[0] + dxWorld, def.offset[1] + dyWorld];
                relayout();
                saveLayout();
            }
        }
    },
    onGrab: (key: string) => setFocused(key),
    onResize: (key: string, columns: number, rows: number) => {
        if (key.startsWith('note:')) {
            notesController.resize(key, columns, rows);
        } else {
            const def = defOf(key);
            if (def) {
                def.columns = columns;
                def.rows = rows;
                space?.resize(key, columns, rows);
                relayout();
                saveLayout();
            }
        }
    },
    onPin: (key: string) => {
        if (key.startsWith('note:')) {
            notesController.togglePin(key);
        } else {
            const def = defOf(key);
            if (def) {
                def.pinned = !def.pinned;
                if (def.pinned) {
                    def.panelOpen = false;
                    def.keyboardOpen = false;
                }
                saveLayout();
                relayout();
            }
        }
    },
    onBottom: (key: string) => {
        const def = defOf(key);
        if (def) def.shell.follow?.();
    },
    onPanel: (key: string) => togglePanel(key),
    onClose: (key: string) => {
        if (key.startsWith('note:')) {
            notesController.remove(key);
        } else {
            removeTerminal(key);
        }
    },
    onFocus: (key: string) => setFocused(key),
    onDuplicate: (key: string) => {
        if (key.startsWith('note:')) {
            const note = notesController.keys().find(k => k === key);
            // Could duplicate note here
        } else {
            addTerminal(key, defOf(key));
        }
    },
    onFit: (key: string) => {
        if (key.startsWith('note:')) {
            // Fit note
        } else {
            fitTerminal(key);
        }
    },
    onDive: (key: string) => fitTerminal(key),
    onReset: (key: string) => resetPanelLook(key),
    wallConfig: () => wall,
    updateFloor: (pxPerUnit: { sx: number; sy: number }, viewport: { x: number; y: number }) => {
        if (!wall.floor) {
            el('graph').style.removeProperty('--zt-floor-size');
            el('graph').style.removeProperty('--zt-floor-x');
            el('graph').style.removeProperty('--zt-floor-y');
            el('graph').style.removeProperty('--zt-floor-alpha');
            return;
        }
        const size = 70 * pxPerUnit.sx;
        el('graph').style.setProperty('--zt-floor-size', `${size}px`);
        el('graph').style.setProperty('--zt-floor-x', `${viewport.x}px`);
        el('graph').style.setProperty('--zt-floor-y', `${viewport.y}px`);
        el('graph').style.setProperty('--zt-floor-alpha', '0.06');
    },
    setGuides: (guideLines: { x?: number; y?: number }[] | null) => {
        if (!wall.guides) return;
        // Could implement drag guides here
    },
    flash: (key: string) => {
        if (!wall.flash) return;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        // The edge flash is handled by CSS on the frame
        // The pip flash is also handled by CSS
    },
};

let frames: MetaframeHandle | undefined;

const initMetaframes = (): void => {
    frames = mountMetaframes(el('graph'), {
        affordancesForNode: (id) => (id.endsWith(':bg') ? [] : undefined),
    });
};

// ---------------------------------------------------------------------------
// Drag handling for screen nodes (move/resize via metaframes)

function setupScreenNodeDrag(): void {
    // Use the CSS3D layer's DOM element for event delegation since the stage has pointer-events: none
    // The CSS3D layer's DOM element receives events from HtmlNodes with pointer-events: auto
    const trySetup = (): boolean => {
        const css3dLayer = renderer.getSpaceGraph()?.renderer?.cssRenderer?.domElement;
        console.error('[setupScreenNodeDrag] trySetup called, css3dLayer:', css3dLayer ? 'found' : 'NOT FOUND');
        if (!css3dLayer) {
            console.error('[setupScreenNodeDrag] CSS3D layer not found, retrying...');
            return false;
        }

        const handlePointerDown = (event: PointerEvent) => {
            console.error('[setupScreenNodeDrag] handlePointerDown called, target:', event.target, 'moveHandle:', event.target.closest('[data-metaframe-move]') ? 'yes' : 'no', 'resizeHandle:', event.target.closest('[data-metaframe-resize]') ? 'yes' : 'no');
            const target = event.target as HTMLElement;
            const moveHandle = target.closest('[data-metaframe-move]') as HTMLElement | null;
            const resizeHandle = target.closest('[data-metaframe-resize]') as HTMLElement | null;

            // If not a handle, forward the event to the canvas for SpaceGraph interaction
            if (!moveHandle && !resizeHandle) {
                const sg = renderer.getSpaceGraph();
                const canvas = sg?.renderer?.renderer?.domElement;
                if (canvas) {
                    // Forward pointerdown
                    canvas.dispatchEvent(new PointerEvent('pointerdown', {
                        clientX: event.clientX,
                        clientY: event.clientY,
                        button: event.button,
                        buttons: event.buttons,
                        bubbles: true,
                    }));
                }
                return;
            }

            // For move handle, verify click is within title bar area (top 30px of screen node)
            if (moveHandle) {
                const screenNode = moveHandle.closest('[data-zt-key]') as HTMLElement | null;
                if (!screenNode) return;
                const rect = screenNode.getBoundingClientRect();
                // Only handle drag if click is within title bar (top 30px)
                if (event.clientY > rect.top + 30) {
                    console.error('[setupScreenNodeDrag] Click below title bar, forwarding to canvas');
                    const sg = renderer.getSpaceGraph();
                    const canvas = sg?.renderer?.renderer?.domElement;
                    if (canvas) {
                        canvas.dispatchEvent(new PointerEvent('pointerdown', {
                            clientX: event.clientX,
                            clientY: event.clientY,
                            button: event.button,
                            buttons: event.buttons,
                            bubbles: true,
                        }));
                    }
                    return;
                }
                const key = screenNode.dataset.ztKey;
                if (!key) return;

                const def = defOf(key);
                if (!def) return;

                // Handle move drag
                let dragStartX = event.clientX;
                let dragStartY = event.clientY;
                let moved = false;

                const onMove = (e: PointerEvent) => {
                    if (!moved && (Math.abs(e.clientX - dragStartX) > 2 || Math.abs(e.clientY - dragStartY) > 2)) {
                        moved = true;
                    }
                    if (moved) {
                        const px = framesHost.pxPerUnit();
                        if (px) {
                            // Use Math.abs to ensure consistent direction regardless of camera orientation
                            const dx = (e.clientX - dragStartX) / Math.abs(px.sx);
                            const dy = (e.clientY - dragStartY) / Math.abs(px.sy);
                            def.offset[0] += dx;
                            def.offset[1] += dy;
                            dragStartX = e.clientX;
                            dragStartY = e.clientY;
                            relayout();
                        }
                    }
                };

                const onUp = () => {
                    css3dLayer.removeEventListener('pointermove', onMove);
                    css3dLayer.removeEventListener('pointerup', onUp);
                    css3dLayer.removeEventListener('pointercancel', onUp);
                    if (moved) {
                        // Don't call layoutWall - it recalculates grid layout and resets sizes
                        // Just update the wall and save layout (like panel sliders)
                        updateWall();
                        saveLayout();
                    }
                };

                css3dLayer.addEventListener('pointermove', onMove);
                css3dLayer.addEventListener('pointerup', onUp);
                css3dLayer.addEventListener('pointercancel', onUp);
                event.preventDefault();
                return;
            }

            if (resizeHandle) {
                const screenNode = resizeHandle.closest('[data-zt-key]') as HTMLElement | null;
                if (!screenNode) return;
                const key = screenNode.dataset.ztKey;
                if (!key) return;

                const def = defOf(key);
                if (!def) return;

                // Handle resize drag - directly update def.columns/def.rows, call space.resize, and relayout
                const startColumns = def.columns;
                const startRows = def.rows;
                const startX = event.clientX;
                const startY = event.clientY;
                let resizeAnimationFrame = 0;

                console.error('[resize] handler attached, startX:', startX, 'startY:', startY, 'startColumns:', startColumns, 'startRows:', startRows);

                const onResizeMove = (e: PointerEvent) => {
                    console.error('[resize] onResizeMove called, clientX:', e.clientX, 'clientY:', e.clientY);
                    const cellW = cellWidth(def.scale);
                    const cellH = cellHeight(def.scale, def.leading);

                    // Use screen pixel deltas directly (like original frames.ts)
                    // newColumns = startColumns + screen_delta_x / cellW_pixels
                    const screenDeltaX = e.clientX - startX;
                    const screenDeltaY = e.clientY - startY;

                    console.error('[resize] screenDeltaX:', screenDeltaX, 'screenDeltaY:', screenDeltaY, 'cellW:', cellW, 'cellH:', cellH);

                    const newColumns = Math.round(startColumns + screenDeltaX / cellW);
                    const newRows = Math.round(startRows + screenDeltaY / cellH);

                    console.error('[resize] newColumns:', newColumns, 'newRows:', newRows);

                    const columns = Math.max(24, Math.min(180, newColumns));
                    const rows = Math.max(8, Math.min(60, newRows));

                    console.error('[resize] columns:', columns, 'rows:', rows, 'def.columns before:', def.columns, 'def.rows before:', def.rows);

                    // Directly update def, call space.resize, and relayout (like panel sliders)
                    if (def.columns !== columns || def.rows !== rows) {
                        def.columns = columns;
                        def.rows = rows;
                        console.error('[resize] updated def.columns:', def.columns, 'def.rows:', def.rows);
                        space?.resize?.(key, columns, rows);
                        relayout();
                    } else {
                        console.error('[resize] no change');
                    }
                };

                const onResizeUp = () => {
                    console.error('[resize] onResizeUp called');
                    css3dLayer.removeEventListener('pointermove', onResizeMove);
                    css3dLayer.removeEventListener('pointerup', onResizeUp);
                    css3dLayer.removeEventListener('pointercancel', onResizeUp);
                    if (resizeAnimationFrame) {
                        cancelAnimationFrame(resizeAnimationFrame);
                        resizeAnimationFrame = 0;
                    }
                    // Don't call layoutWall - it recalculates grid layout and resets sizes
                    // Just update the wall and save layout (like panel sliders)
                    updateWall();
                    saveLayout();
                };

                css3dLayer.addEventListener('pointermove', onResizeMove);
                css3dLayer.addEventListener('pointerup', onResizeUp);
                css3dLayer.addEventListener('pointercancel', onResizeUp);
                event.preventDefault();
                event.stopPropagation();
                return;
            }
        };

        console.error('[setupScreenNodeDrag] Adding pointerdown listener to css3dLayer');
        css3dLayer.addEventListener('pointerdown', handlePointerDown);
        return true;
    };

    // Retry until CSS3D layer is available
    const attempt = (): void => {
        if (!trySetup()) {
            requestAnimationFrame(attempt);
        } else {
            console.log('[setupScreenNodeDrag] CSS3D layer found, drag handlers registered');
        }
    };
    attempt();
}

// ---------------------------------------------------------------------------
// Boot

async function boot(): Promise<void> {
    console.log('[zoom-terminal] boot: starting');
    cleanup();
    await rendererReady;
    console.log('[zoom-terminal] boot: renderer ready');

    // Add CSS3D layer as input source so pointer/wheel events on HtmlNodes reach InteractionPlugin
    const sg = renderer.getSpaceGraph();
    if (sg) {
        const css3dLayer = sg.renderer.cssRenderer?.domElement;
        if (css3dLayer) {
            // Set pointer-events: none on container so clicks on terminal content pass through to canvas
            // Children with pointer-events: auto (title bars, resize handles) will still receive events
            css3dLayer.style.pointerEvents = 'none';
            const css3dSource = sg.input.addSource({ id: 'css3d', element: css3dLayer });
            ['pointerdown', 'pointermove', 'pointerup', 'dblclick', 'contextmenu', 'wheel'].forEach((e) =>
                css3dSource.on(e),
            );
            console.log('[zoom-terminal] boot: CSS3D layer added as input source');
        }
    }

    // Create selection layer and IME after renderer is mounted
    selectionLayer = document.createElement('div');
    selectionLayer.className = 'zt-selection-layer';
    const graphEl = el('graph');
    console.log('[zoom-terminal] boot: graph element', graphEl);
    graphEl.append(selectionLayer);

    ime = document.createElement('textarea');
    console.log('[zoom-terminal] boot: ime created', ime);
    ime.className = 'zt-ime';
    ime.setAttribute('aria-hidden', 'true');
    ime.tabIndex = -1;
    ime.autocapitalize = 'off';
    ime.autocomplete = 'off';
    ime.spellcheck = false;
    ime.rows = 1;
    console.log('[zoom-terminal] boot: appending ime to graph');
    el('graph').append(ime);
    console.log('[zoom-terminal] boot: ime appended');

    // Restore wall & layout from URL or settings
    const urlWall = parseWall(wallParam);
    const saved = settings.load();
    wall = wallOf(urlWall ?? saved.wall);
    layoutMode = (layoutParam as LayoutMode) ?? saved.layoutMode ?? 'grid';

    const preset = presetOf(wall);
    el('graph').dataset['wall'] = preset;
    el('graph').dataset['layout'] = layoutMode;
    el<HTMLButtonElement>('wall').textContent = `wall:${preset}`;
    el<HTMLButtonElement>('layout').textContent = `layout:${layoutMode}`;

    // Restore layout
    const savedLayout = loadSaved();
    const seeds = savedLayout?.length ? savedLayout : seedDefs();

    for (const seed of seeds) {
        const isSeed = 'boot' in seed;
        const def = makeDef({
            key: seed.key,
            title: seed.title,
            columns: seed.columns,
            rows: seed.rows,
            scale: seed.scale,
            offset: seed.offset,
            boot: isSeed ? seed.boot : BOOT_BANNER(seed.title),
            worker: isSeed ? (seed as any).worker : false,
            command: (seed as any).command,
            cwd: (seed as any).cwd ?? seed.cwd,
            pinned: seed.pinned,
            leading: seed.leading,
            opacity: seed.opacity,
            contrast: seed.contrast,
            tint: seed.tint,
            panelOpen: seed.panelOpen,
            panelSide: seed.panelSide,
            panelWidth: seed.panelWidth,
            wall: seed.wall,
        });
        defs.push(def);
        wireScreen(def);
    }

    console.log('[zoom-terminal] boot: creating space');
    createSpace();
    console.log('[zoom-terminal] boot: space created');

    // Wheel event handling for terminal history scrolling
    const sg2 = renderer.getSpaceGraph();
    if (sg2) {
        const css3dLayer = sg2.renderer.cssRenderer?.domElement;
        if (css3dLayer) {
            css3dLayer.addEventListener('wheel', (event: WheelEvent) => {
                if (!focusedKey) return;
                const def = defOf(focusedKey);
                if (!def) return;
                const target = event.target as HTMLElement;
                const screenNode = target.closest('[data-zt-key]') as HTMLElement | null;
                if (!screenNode) return;
                const key = screenNode.dataset.ztKey;
                if (key !== focusedKey) return;
                const session = def.shell;
                if (session.wheel) {
                    // Convert wheel delta to lines
                    const lines = wheelLines(event.deltaY, def.rows, false);
                    const direction = event.deltaY < 0 ? 'up' : 'down';
                    // Get cell coordinates within the terminal
                    const rect = screenNode.getBoundingClientRect();
                    const x = Math.floor((event.clientX - rect.left) / cellWidth(def.scale));
                    const y = Math.floor((rect.bottom - event.clientY) / cellHeight(def.scale, def.leading));
                    session.wheel(x, y, direction, lines);
                }
            }, { passive: true });

            // Click handler for screen nodes: focus the terminal when its screen node is clicked
            css3dLayer.addEventListener('click', (event: MouseEvent) => {
                const target = event.target as HTMLElement;
                const screenNode = target.closest('[data-zt-key]') as HTMLElement | null;
                if (!screenNode) return;
                const key = screenNode.dataset.ztKey;
                if (!key) return;
                const def = defOf(key);
                if (!def) return;
                console.log('[zoom-terminal] CSS3D click: focusing terminal', key);
                space?.focusTerminal(key);
                setFocused(key);
            });
        }
    }

    initMetaframes();
    console.log('[zoom-terminal] boot: metaframes initialized');
    setupScreenNodeDrag();
    console.log('[zoom-terminal] boot: screen node drag handlers registered');
    restoreNotes();
    console.log('[zoom-terminal] boot: notes restored');

    console.log('[zoom-terminal] boot: wiring PTY readiness');
    // Wire PTY readiness
    for (const def of defs) {
        if (def.kind === 'pty') {
            const ready = pendingReady.get(def.key);
            if (ready) {
                pendingReady.delete(def.key);
                void ready.then((ok) => {
                    if (!ok && defOf(def.key) && space) {
                        swapToSim(def);
                        space.removeTerminal(def.key);
                        space.addTerminal(toSpaceTerminal(def));
                        status(`${def.key}: pty host unreachable — simulated shell instead`);
                    }
                });
            }
        }
    }

    console.log('[zoom-terminal] boot: sessionMode:', sessionMode);
    console.log('[zoom-terminal] boot: setting focused');
    setFocused(defs[0]?.key);
    console.log('[zoom-terminal] boot: layout wall');
    layoutWall(layoutMode);
    console.log('[zoom-terminal] boot: fit all');
    fitAll(0);
    console.log('[zoom-terminal] boot: update wall');
    updateWall();

// Broadcast toggle
const toggleBroadcast = (): void => {
    broadcast = !broadcast;
    el('broadcast').setAttribute('aria-pressed', String(broadcast));
    status(broadcast ? 'broadcast on — keys go to every terminal' : 'broadcast off');
};

// Copy selection
const copySelection = (): void => {
    if (!selection) {
        status('select text first: drag inside a window (shift while a program owns the mouse)');
        return;
    }
    const sel = selection!;
    const text = selectionText(sel);
    if (!text.trim()) {
        status('nothing selected');
        return;
    }
    const title = defOf(sel.key)?.title ?? sel.key;
    void navigator.clipboard
        ?.writeText(text)
        .then(() => status(`copied ${text.split('\n').length} lines from ${title}`))
        .catch(() => status('clipboard blocked'));
};

// The sessions a paste or composed input goes to: broadcast, else the focused one.
const focusedDefs = (): readonly TermDef[] =>
    broadcast ? defs : defs.filter((def) => def.key === focusedKey);

const typeText = (text: string): void => {
    for (const def of focusedDefs()) space?.controller(def.key)?.input(text);
};

// IME event listeners will be added in boot() after DOM is ready
let imeListenersAdded = false;

const WORD = /[\p{L}\p{N}_./~-]/u;
const wordAt = (text: string, x: number): { readonly from: number; readonly to: number } => {
    const from = clamp(x, 0, Math.max(0, text.length - 1));
    if (!WORD.test(text[from] ?? '')) return { from, to: Math.min(text.length, from + 1) };
    let start = from;
    while (start > 0 && WORD.test(text[start - 1]!)) start -= 1;
    let end = from + 1;
    while (end < text.length && WORD.test(text[end]!)) end += 1;
    return { from: start, to: end };
};

const bufferYToScreenY = (key: string, bufferY: number): number => {
    const history = defOf(key)?.shell.history?.();
    const top = history ? Math.max(0, history.total - history.offset) : 0;
    return bufferY - top;
};

const screenYToBufferY = (key: string, screenY: number): number => {
    const history = defOf(key)?.shell.history?.();
    const top = history ? Math.max(0, history.total - history.offset) : 0;
    return top + screenY;
};

const selectionOrder = (value: Selection): { from: BufferPoint; to: BufferPoint } =>
    value.anchor.bufferY < value.focus.bufferY ||
    (value.anchor.bufferY === value.focus.bufferY && value.anchor.x <= value.focus.x)
        ? { from: value.anchor, to: value.focus }
        : { from: value.focus, to: value.anchor };

const selectionText = (value: Selection): string => {
    const snap = space?.snapshot(value.key);
    if (!snap) return '';
    const { from, to } = selectionOrder(value);
    const lines: string[] = [];
    for (let bufferY = from.bufferY; bufferY <= to.bufferY; bufferY += 1) {
        const screenY = bufferYToScreenY(value.key, bufferY);
        const text = snap.lines[screenY]?.text ?? '';
        const start = bufferY === from.bufferY ? from.x : 0;
        const end = bufferY === to.bufferY ? Math.max(to.x + 1, start) : text.length;
        lines.push(text.slice(start, end).trimEnd());
    }
    return lines.join('\n');
};

const placeIme = (): void => {
    const def = focusedKey ? defOf(focusedKey) : undefined;
    if (!def) {
        ime!.style.left = '-40px';
        ime!.style.top = '-40px';
        return;
    }
    const cursor = space?.snapshot(def.key)?.cursor;
    const surface = defs.find(d => d.key === def.key);
    if (!surface) return;
    const rect =
        (cursor ? { left: surface.offset[0] + cursor.x * cellWidth(def.scale), top: surface.offset[1] - cursor.y * cellHeight(def.scale, def.leading), width: cellWidth(def.scale), height: cellHeight(def.scale, def.leading) } : undefined) ??
        { left: surface.offset[0], top: surface.offset[1] - surface.rows * cellHeight(def.scale, def.leading), width: surface.columns * cellWidth(def.scale), height: surface.rows * cellHeight(def.scale, def.leading) };
    if (!rect) return;
    ime!.style.left = `${rect.left}px`;
    ime!.style.top = `${rect.top}px`;
    ime!.style.height = `${Math.max(1, rect.height)}px`;
};

dropSelection = (): void => {
    selection = undefined;
    selecting = false;
    selectionLayer!.innerHTML = '';
    paintOverlays?.();
};

paintOverlays = (): void => {
    if (!selection) {
        selectionLayer!.innerHTML = '';
        return;
    }
    const sel = selection;
    const surface = defs.find(d => d.key === sel.key);
    if (!surface) {
        dropSelection();
        return;
    }
    const { from, to } = selectionOrder(sel);
    let hasVisibleRows = false;
    for (let bufferY = from.bufferY; bufferY <= to.bufferY; bufferY += 1) {
        const screenY = bufferYToScreenY(surface.key, bufferY);
        if (screenY >= 0 && screenY < surface.rows) {
            hasVisibleRows = true;
            break;
        }
    }
    if (!hasVisibleRows) {
        dropSelection();
        status('selection lost: scrolled out of view');
        return;
    }
    for (let bufferY = from.bufferY; bufferY <= to.bufferY; bufferY += 1) {
        const screenY = bufferYToScreenY(surface.key, bufferY);
        if (screenY < 0 || screenY >= surface.rows) continue;
        const rowY = surface.offset[1] - bufferY * cellHeight(surface.scale, surface.leading);
        const startX = bufferY === from.bufferY ? from.x : 0;
        const endX = bufferY === to.bufferY ? Math.max(to.x + 1, startX) : surface.columns;
        const startScreenX = surface.offset[0] + startX * cellWidth(surface.scale);
        const endScreenX = surface.offset[0] + endX * cellWidth(surface.scale);
        const selEl = document.createElement('div');
        selEl.className = 'zt-selection';
        selEl.style.left = `${startScreenX}px`;
        selEl.style.top = `${rowY}px`;
        selEl.style.width = `${endScreenX - startScreenX}px`;
        selEl.style.height = `${cellHeight(surface.scale, surface.leading)}px`;
        selectionLayer!.append(selEl);
    }
};

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && focusedKey) {
        setFocused(undefined);
        e.preventDefault();
    }
    if (e.key === ' ' && e.ctrlKey && e.shiftKey) {
        cycleWall();
        e.preventDefault();
    }
    if (e.key === 'l' && e.ctrlKey && e.shiftKey) {
        cycleLayout();
        e.preventDefault();
    }
    if (e.key === 'n' && e.ctrlKey) {
        addTerminal();
        e.preventDefault();
    }
    if (e.key === 't' && e.ctrlKey) {
        tileAll();
        e.preventDefault();
    }
    if (e.key === 'u' && e.ctrlKey) {
        focusNextUnread();
        e.preventDefault();
    }
    if (e.key === 'b' && e.ctrlKey && e.shiftKey) {
        toggleBroadcast();
        e.preventDefault();
    }
    if (e.key === 'c' && e.ctrlKey && e.shiftKey) {
        copySelection();
        e.preventDefault();
    }
    if (e.key === 'p' && e.ctrlKey && e.shiftKey) {
        if (focusedKey) togglePanel(focusedKey);
        e.preventDefault();
    }
    if (e.key === '0' && e.ctrlKey && e.shiftKey) {
        fitAll();
        e.preventDefault();
    }
    if (e.key === 'w' && e.ctrlKey && e.shiftKey) {
        if (focusedKey) removeTerminal(focusedKey);
        e.preventDefault();
    }
    // Digits 1-9 for window focus
    if (e.ctrlKey && e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
        const idx = parseInt(e.code.slice(-1), 10) - 1;
        const keys = defs.map(d => d.key);
        if (keys[idx]) setFocused(keys[idx]);
        e.preventDefault();
    }
    // Arrow keys for camera (when no terminal focused)
    if (!focusedKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        // Could cycle focus
    }
});

    // Toolbar buttons
    el<HTMLButtonElement>('wall').addEventListener('click', cycleWall);
    el<HTMLButtonElement>('layout').addEventListener('click', cycleLayout);
    el<HTMLButtonElement>('add-terminal').addEventListener('click', () => addTerminal());
    el<HTMLButtonElement>('add-note').addEventListener('click', () => {
        const view = renderer.getViewport?.();
        const center = view?.center ?? [0, 0, 0];
        addNote({ x: center[0], y: center[1] });
    });
    el<HTMLButtonElement>('tile').addEventListener('click', tileAll);
    el<HTMLButtonElement>('fit').addEventListener('click', () => fitAll());
    el('wall-summary').addEventListener('click', focusNextUnread);
    el<HTMLButtonElement>('broadcast').addEventListener('click', toggleBroadcast);

    // Keyboard click handling (on-screen keyboard)
    el('graph').addEventListener('click', (e) => {
        const keyBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('.zt-kbd-key[data-key]');
        if (!keyBtn) return;
        const key = keyBtn.dataset['key'];
        if (!key) return;
        const def = focusedKey ? defOf(focusedKey) : undefined;
        if (!def) return;
        const controller = space?.controller(def.key);
        if (!controller) return;
        // Map key names to shortcuts
        const shortcutMap: Record<string, string> = {
            '⌫': 'backspace',
            '⏎': 'enter',
            '⇧': 'shift',
            '⌃': 'ctrl',
            '⌥': 'alt',
            '⌘': 'meta',
            '␣': 'space',
            '←': 'left',
            '→': 'right',
            '↑': 'up',
            '↓': 'down',
            '\\': 'backslash',
        };
        const shortcut = shortcutMap[key] ?? key.toLowerCase();
        controller.press(shortcut);
        placeIme();
    });

    // Periodic IME positioning
    setInterval(placeIme, 100);

    // Expose for shot script
    console.log('[zoom-terminal] boot: setting __zt');
    (window as any).__zt = {
        ready: true,
        renderer,
        space: () => space,
        metaframes: () => frames,
        mode: () => sessionMode,
        defs: () => defs,
        wall: () => wall,
        layoutMode: () => layoutMode,
        focusedKey: () => focusedKey,
        focused,
        text,
        status: getStatus,
        notes: notesObj.keys,
        capabilities,
        cwd,
        selection: getSelection,
        setFocused,
        fitAll,
        fitTerminal,
        fitPanel,
        tileAll,
        addTerminal,
        addNote,
        toggleBroadcast,
    };
    console.log('[zoom-terminal] boot: __zt set');

    // Force renderer to update DOM
    renderer.render?.();

    // Give the renderer time to update the DOM (CSS3D layer needs time to create HtmlNode elements)
    await new Promise((r) => setTimeout(r, 500));

    status('ready — click a terminal to type, Esc releases');

    // Add IME event listeners now that DOM is ready
    if (!imeListenersAdded && ime) {
        const imeEl = ime;
        imeEl.addEventListener('compositionstart', () => { composing = true; });
        imeEl.addEventListener('compositionend', () => { composing = false; });
        imeEl.addEventListener('input', (event) => {
            if ((event as InputEvent).isComposing) return;
            const text = imeEl.value;
            imeEl.value = '';
            if (text) typeText(text);
        });
        imeListenersAdded = true;
        console.log('[zoom-terminal] boot: IME listeners added');
    }

        console.log('[zoom-terminal] boot: complete');
    console.log('[zoom-terminal] boot: returning');
}
console.log('[zoom-terminal] boot function returned');

// Use global flag to persist across HMR re-evaluations
const BOOTED_KEY = '__zt_booted';
let bootPromise: Promise<void> | null = null;
function bootOnce(): Promise<void> {
    if (bootPromise) return bootPromise;
    if ((window as any)[BOOTED_KEY]) {
        console.log('[zoom-terminal] bootOnce: already booted (global flag), skipping');
        return Promise.resolve();
    }
    // Set flag immediately to prevent concurrent boots
    (window as any)[BOOTED_KEY] = true;
    bootPromise = (async () => {
        await boot();
    })();
    return bootPromise;
}

bootOnce();
// HMR trigger
// HMR trigger
// HMR trigger