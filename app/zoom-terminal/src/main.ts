import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { DEFAULT_THEME, type RenderModel } from '@spacegraphjs/renderer';
import {
    defaultTokens,
    themeFromDesignTokens,
    type DesignTokens,
} from '@spacegraphjs/shared/tokens';
import type { GraphSpec } from 'spacegraphjs';
import {
    mountTerminalTuiSpace,
    type TerminalSink,
    type TerminalTuiSpaceController,
} from 'spacegraphjs/terminal';
import { mountMetaframes, type MetaframeHandle } from '../../pi-repl/src/metaframe';
import { advanceEm, EM, LEADING } from '../../pi-repl/src/tui-render';
import { createShellApp } from './shell-app';
import { createPtySession, wheelLines } from './pty-app';
import type { TermSession } from './session';
import { mountFrames, type FrameAction, type FrameStatus, type FramesHandle } from './frames';
import { mountNotes, type NotesController } from './notes';
import { mountDomRender, type TerminalRender } from './render/dom';
import { animatePositions, prefersReducedMotion } from './motion';
import { mountMinimap, type MinimapHandle } from './minimap';
import { settings, wallOf, type SavedTerm, type WallConfig, type WallPreset, type LayoutMode } from './settings';
import { clamp, mountSurfaces, type Surface, topOf } from './surfaces';
import { mountZoom } from './zoom';

/**
 * Zooming terminal: several shell TUI apps in one SpaceGraph, each framed by
 * a MetaFrame-owned plate (move head / resize corner), click-to-type routing
 * with Esc release. Layout, notes and shell scrollback persist in localStorage.
 */

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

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
const THEME = themeFromDesignTokens(DARK_TOKENS, {
    defaults: { ...DEFAULT_THEME, fontSize: 13 },
});

// ---------------------------------------------------------------------------
// Terminal definitions + persistence

const urlParams = new URLSearchParams(location.search);
const modeParam = urlParams.get('mode');
const programParam = urlParams.get('program') ?? undefined;
const wallParam = urlParams.get('wall');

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
    /** Output arrived since this window was last focused. */
    unread: boolean;
    lastOutputAt: number;
    /** Pinned terminals stay at fixed screen position/size; they reuse the session. */
    pinned: boolean;
    /** Screen rect when pinned (stage space). */
    screenRect?: { left: number; top: number; width: number; height: number };
    /** A per-window wall override, merged over the global config. */
    wall?: Partial<WallConfig>;
    /** Appearance: line-height multiplier, surface opacity/contrast/tint. */
    leading: number;
    opacity: number;
    contrast: number;
    tint: string;
    /** Pop-out control panel (world surface docked beside this window). */
    panelOpen: boolean;
    panelSide: 'left' | 'right';
    panelWidth: number;
    /** Virtual keyboard (world surface docked beneath this window). */
    keyboardOpen: boolean;
    keyboardWidth: number;
};

/** World gap between a terminal and its pop-out panel. */
const PANEL_GAP = 18;
const PANEL_DEFAULT_FRACTION = 1 / 3; // panel width = 1/3 of terminal width by default
const KEYBOARD_GAP = 12; // gap between terminal and keyboard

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

const fieldOf = (field: string): (typeof FIELDS)[number] | undefined =>
    FIELDS.find((candidate) => candidate.field === field);

const PANEL_TINTS: readonly { readonly name: string; readonly value: string }[] = [
    { name: 'Graphite', value: '#16191d' },
    { name: 'Dim', value: '#0b0d10' },
    { name: 'Slate', value: '#1b2634' },
    { name: 'Moss', value: '#162019' },
    { name: 'Plum', value: '#211a26' },
];

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Build the panel HTML for a terminal's graph node (returns string, not DOM). */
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

/** Build the keyboard HTML for a terminal's graph node (returns string, not DOM). */
const buildKeyboardHtml = (def: TermDef): string => {
    // Simple on-screen keyboard layout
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

// v2: `offset` used to be the first row's centre; it is now the matrix's
// top-left. The settings store migrates it.
const loadSaved = (): SavedTerm[] | undefined => {
    const layout = settings.load().layout;
    return layout ? [...layout] : undefined;
};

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
    pinned: boolean;
    leading?: number;
    opacity?: number;
    contrast?: number;
    tint?: string;
    panelOpen?: boolean;
    panelSide?: 'left' | 'right';
    panelWidth?: number;
};

// Seeds deliberately span font scales and grid shapes — wide banner, tall
// column, main shell, small scratch — so the opening frame shows that font
// size and grid size are independent, per-window choices.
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
        boot: ['zoom-shell — build host', 'type `build` to stream a build, `help` for commands'],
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

const defs: TermDef[] = [];
let space: TerminalTuiSpaceController | undefined;
let notes: NotesController | undefined;
let metaframes: MetaframeHandle | undefined;
let focusedKey: string | undefined;
let broadcast = false;
let counter = 0;

const renderer = new SpaceGraphRenderer();
// Minimap handle, initialized in boot
let minimap: MinimapHandle | undefined;

// ---------------------------------------------------------------------------
// The wall: an optional status layer. The URL beats storage; the header button
// cycles full → minimal → off; `settings.wall` keeps the choice.

const WALL_KEYS = ['pip', 'edge', 'flash', 'summary', 'minimap', 'floor', 'guides'] as const;

/** `?wall=off|minimal|full` or `?wall=pip,flash`: a preset or a key list. */
const parseWall = (value: string | null): WallPreset | Partial<WallConfig> | undefined => {
    if (!value) return undefined;
    if (value === 'full' || value === 'minimal' || value === 'off') return value;
    const wanted = new Set(value.split(','));
    return Object.fromEntries(
        WALL_KEYS.map((key) => [key, wanted.has(key)]),
    ) as Partial<WallConfig>;
};

/** Which preset a config matches: all on is full, none on is off. */
const presetOf = (wall: WallConfig): WallPreset =>
    WALL_KEYS.every((key) => wall[key])
        ? 'full'
        : WALL_KEYS.some((key) => wall[key])
          ? 'minimal'
          : 'off';

let wall: WallConfig = wallOf(parseWall(wallParam) ?? settings.load().wall);

/** The menubar line, mirrored to the polite live region for screen readers. */
const status = (text: string): void => {
    el('status').textContent = text;
    el('a11y-live').textContent = text;
};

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

/** The header summary counts unread and scrolled-back windows. */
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
    frames?.syncChrome();
    // Update minimap visibility (WS-5)
    minimap?.setVisible(wall.minimap);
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

// ---------------------------------------------------------------------------
// Layout modes (grid/shelf/focus) — WS-5

const layoutParam = urlParams.get('layout');
let layoutMode: LayoutMode =
    (layoutParam as LayoutMode) ??
    (settings.load().layoutMode ?? 'grid');

const setLayoutMode = (mode: LayoutMode): void => {
    layoutMode = mode;
    settings.save({ layoutMode: mode });
    el('graph').dataset['layout'] = mode;
    layoutWall(mode);
};

const cycleLayout = (): void => {
    const order: readonly LayoutMode[] = ['grid', 'shelf', 'focus'];
    const next = order[(order.indexOf(layoutMode) + 1) % order.length]!;
    setLayoutMode(next);
    status(`layout ${next}`);
    el<HTMLButtonElement>('layout').textContent = `layout:${next}`;
};

/** Move a window so its top-left corner sits at (left, top); world Y grows up. */
const placeDef = (def: TermDef, left: number, top: number): void => {
    def.offset = [left, top];
    renderer.setPositions({ [`${def.key}:screen`]: centeredAt(def, def.offset) });
};

type ShelfRect = { key: string; width: number; height: number };

/** Pack rectangles into shelves, wrapping at `extentWidth`. */
const shelfPack = (rects: readonly ShelfRect[], extentWidth: number) => {
    const rows: { height: number; x: number; items: ShelfRect[] }[] = [];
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

/** Layout all terminal windows according to the current mode. Notes stay put. */
const layoutWall = (mode: LayoutMode): void => {
    const pairs = surfaces.worldKeys().flatMap((key) => {
        const surface = surfaces.get(key);
        const def = surface && defOf(key);
        return surface && def ? [{ surface, def }] : [];
    });
    const bounds = surfaces.worldBounds();
    if (!pairs.length || !bounds) return;
    const sizeOfDef = (def: TermDef): { width: number; height: number } => ({
        width: def.columns * cellWidth(def.scale),
        height: def.rows * cellHeight(def.scale, def.leading),
    });

    switch (mode) {
        case 'grid': {
            const view = renderer.getViewport?.();
            if (!view?.extent) break;
            const gap = 14;
            const usableW = Math.max(1, view.extent.width - 24);
            const usableH = Math.max(1, view.extent.height - 24);
            const cols = Math.max(1, Math.ceil(Math.sqrt(pairs.length)));
            const rows = Math.max(1, Math.ceil(pairs.length / cols));
            const cellW = usableW / cols;
            const cellH = usableH / rows;
            const left = view.center[0] - usableW / 2;
            const top = view.center[1] + usableH / 2;
            // Each window fills its cell at its own font scale: the boxes align,
            // the grids and glyph sizes stay per-window.
            pairs.forEach(({ def }, index) => {
                def.columns = clamp(Math.floor((cellW - gap * 2) / cellWidth(def.scale)), 12, 400);
                def.rows = clamp(
                    Math.floor((cellH - gap * 2) / cellHeight(def.scale, def.leading)),
                    4,
                    200,
                );
                const { width, height } = sizeOfDef(def);
                const col = index % cols;
                const row = Math.floor(index / cols);
                placeDef(
                    def,
                    left + col * cellW + (cellW - width) / 2,
                    top - row * cellH - (cellH - height) / 2,
                );
                space?.resize(def.key, def.columns, def.rows);
            });
            break;
        }
        case 'shelf': {
            const rects = pairs.map(({ surface }) => ({
                key: surface.key,
                width: surface.world.width,
                height: surface.world.height,
            }));
            let y = bounds.y + bounds.height;
            for (const row of shelfPack(rects, bounds.width)) {
                let x = bounds.x;
                for (const rect of row.items) {
                    const def = defOf(rect.key);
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
            const cellW = bounds.width / cols;
            const cellH = bounds.height / rows;
            others.forEach(({ def }, index) => {
                const { width, height } = sizeOfDef(def);
                const col = index % cols;
                const row = Math.floor(index / cols);
                placeDef(
                    def,
                    bounds.x + col * cellW + (cellW - width) / 2,
                    bounds.y + bounds.height - row * cellH - (cellH - height) / 2,
                );
            });
            const focused = pairs.find(({ def }) => def.key === focusedKey);
            if (focused) {
                const { width, height } = sizeOfDef(focused.def);
                placeDef(
                    focused.def,
                    bounds.x + (bounds.width - width) / 2,
                    bounds.y + (bounds.height + height) / 2,
                );
            }
            break;
        }
    }
    syncSurfaces();
    relayout();
};
const tileAll = (): void => layoutWall('grid');

// ---------------------------------------------------------------------------
// Sink + projection (host owns offsets; applied once in project())
const pageSink: TerminalSink<RenderModel> = {
    render: (model) => renderer.setModel(model),
    show: () => undefined,
    select: () => undefined,
    onNodeClick: (callback) => {
        const off = renderer.on('nodeClick', ({ id }) => callback(id));
        return () => off();
    },
    onZoomBand: (callback) => {
        let last = '';
        const off = renderer.on('viewportChange', ({ zoom }) => {
            const band = zoom < 0.3 ? 'dot' : zoom < 0.45 ? 'glyph' : 'card';
            if (band !== last) {
                last = band;
                callback(band);
            }
        });
        return () => off();
    },
};

/** A node id's owner key: `build:12` → `build`, `note:3` → `note:3`. */
const keyOfNode = (id: string): string =>
    id.startsWith('note:') ? id : id.slice(0, Math.max(0, id.lastIndexOf(':')));

/** The DOM content strategy: one cached matrix node per terminal surface. */
const render: TerminalRender = mountDomRender({ snapshot: (key) => space?.snapshot(key) });

/** The last fragments handed to `project()`: notes re-project through them. */
let lastSpecs: readonly GraphSpec[] = [];

/**
 * Rebuild the surface table from the truth: window offsets/scales and note
 * geometry. The table itself is never written by a view.
 */
const syncSurfaces = (): void => {
    const list: Surface[] = defs.flatMap((def) => {
        const [left, top] = def.offset;
        const width = def.columns * cellWidth(def.scale);
        const height = def.rows * cellHeight(def.scale, def.leading);
        const pinned = def.pinned && def.screenRect ? def.screenRect : undefined;
        const terminal: Surface = {
            key: def.key,
            kind: 'terminal',
            label: def.title,
            // A pinned terminal keeps its session but lives at a fixed screen rect.
            home: pinned ? ('screen' as const) : ('world' as const),
            // World Y grows upward: the offset is the block's top-left corner.
            world: { x: left, y: top - height, width, height },
            ...(pinned ? { screen: pinned } : {}),
            columns: def.columns,
            rows: def.rows,
            scale: def.scale,
            cellW: cellWidth(def.scale),
            cellH: cellHeight(def.scale, def.leading),
            leading: def.leading,
            opacity: def.opacity,
            contrast: def.contrast,
            tint: def.tint,
        };
        if (!def.panelOpen && !def.keyboardOpen || pinned) return [terminal];
        const surfaces: Surface[] = [terminal];
        // The pop-out panel docks beside the window, inside the same world.
        if (def.panelOpen) {
            const panel: Surface = {
                key: `${def.key}:panel`,
                kind: 'panel',
                label: `${def.title} controls`,
                home: 'world',
                world: {
                    x: def.panelSide === 'right' ? left + width + PANEL_GAP : left - PANEL_GAP - def.panelWidth,
                    y: top - height,
                    width: def.panelWidth,
                    height,
                },
                columns: 1,
                rows: 1,
                scale: 1,
                cellW: cellWidth(1),
                cellH: cellHeight(1),
            };
            surfaces.push(panel);
        }
        // The virtual keyboard docks beneath the terminal, same world.
        if (def.keyboardOpen) {
            const keyboard: Surface = {
                key: `${def.key}:keyboard`,
                kind: 'keyboard',
                label: `${def.title} keyboard`,
                home: 'world',
                world: {
                    x: left + (width - def.keyboardWidth) / 2,
                    y: top - height - KEYBOARD_GAP - 180, // 180 = default keyboard height
                    width: def.keyboardWidth,
                    height: 180,
                },
                columns: 1,
                rows: 1,
                scale: 1,
                cellW: cellWidth(1),
                cellH: cellHeight(1),
            };
            surfaces.push(keyboard);
        }
        return surfaces;
    });
    for (const key of notes?.keys() ?? []) {
        const rect = notes?.rectOf(key);
        if (!rect) continue;
        list.push({
            key,
            kind: 'note',
            label: key,
            home: 'world',
            world: rect,
            columns: 1,
            rows: 1,
            scale: 1,
            cellW: cellWidth(1),
            cellH: cellHeight(1),
        });
    }
    surfaces.sync(list);
};

const project = (specs: readonly GraphSpec[]): RenderModel => {
    lastSpecs = specs;
    syncSurfaces();
    return {
        nodes: [
            // The space is not bound yet on its very first render; boot
            // re-projects once it is, from the same fragments.
            ...(space
                ? render.nodes(surfaces.worldKeys().flatMap((key) => surfaces.get(key) ?? []))
                : []),
            // Notes live in the same space: they pan, zoom and count in `fit`.
            ...(notes?.nodes() ?? []),
            // Panels as interactive HtmlNodes: they pan, zoom, and fit with the camera.
            ...defs.flatMap((def) => {
                if (!def.panelOpen || def.pinned) return [];
                const surface = surfaces.get(`${def.key}:panel`);
                if (!surface) return [];
                const { x, y, width, height } = surface.world;
                return [
                    {
                        id: `${def.key}:panel`,
                        kind: 'panel',
                        label: `${def.title} controls`,
                        position: [x + width / 2, y + height / 2, 0] as [number, number, number],
                        size: [width, height, 1] as [number, number, number],
                        shape: 'card' as const,
                        interactive: true,
                        html: buildPanelHtml(def),
                        data: {
                            useRawHtml: true,
                            showControls: false,
                            className: 'zt-panel-node',
                            minWidth: 1,
                            minHeight: 1,
                            style: {
                                opacity: '1',
                                background: 'color-mix(in srgb, var(--panel2) 92%, transparent)',
                                border: '1px solid var(--line)',
                                borderRadius: '6px',
                                color: 'var(--text)',
                                fontSize: 'clamp(9px, 4.2cqw, 13px)',
                                overflow: 'hidden',
                            },
                        },
                    },
                ];
            }),
            // Virtual keyboards as interactive HtmlNodes beneath terminals.
            ...defs.flatMap((def) => {
                if (!def.keyboardOpen || def.pinned) return [];
                const surface = surfaces.get(`${def.key}:keyboard`);
                if (!surface) return [];
                const { x, y, width, height } = surface.world;
                return [
                    {
                        id: `${def.key}:keyboard`,
                        kind: 'keyboard',
                        label: `${def.title} keyboard`,
                        position: [x + width / 2, y + height / 2, 0] as [number, number, number],
                        size: [width, height, 1] as [number, number, number],
                        shape: 'card' as const,
                        interactive: true,
                        html: buildKeyboardHtml(def),
                        data: {
                            useRawHtml: true,
                            showControls: false,
                            className: 'zt-keyboard-node',
                            minWidth: 1,
                            minHeight: 1,
                            style: {
                                opacity: '1',
                                background: 'color-mix(in srgb, var(--panel2) 95%, transparent)',
                                border: '1px solid var(--line)',
                                borderRadius: '8px',
                                color: 'var(--text)',
                                overflow: 'hidden',
                            },
                        },
                    },
                ];
            }),
        ],
        // Windows are independent: no edges unless something real relates two
        // of them (a note pointing at a shell, a shared working directory).
        edges: [],
    };
};

/** Re-project the space without waiting for a terminal to produce output. */
const reproject = (): void => {
    if (lastSpecs.length) renderer.setModel(project(lastSpecs));
};

/** Re-project, then pin the chrome to the new rects. */
const relayout = (): void => {
    reproject();
    frames?.refreshRects();
    paintOverlays();
};

const toSpaceTerminal = (def: TermDef) => ({
    key: def.key,
    app: def.shell.app,
    // Rows are markup only: the host owns every position and size.
    snapshot: { idPrefix: def.key },
});

const createSpace = (): void => {
    space = mountTerminalTuiSpace<RenderModel>(defs.map(toSpaceTerminal), pageSink, {
        shared: {
            // A generous window keeps every row of a real screen in the
            // fragment, so the matrix is complete at any output rate.
            windowConfig: { size: 240 },
        },
        project,
        onFocus: (key) => {
            setFocused(key);
        },
    });
};

// ---------------------------------------------------------------------------
// Geometry helpers

const pxPerUnit = (): { sx: number; sy: number } | undefined => {
    const origin = renderer.projectWorld?.([0, 0, 0]);
    const unitX = renderer.projectWorld?.([100, 0, 0]);
    const unitY = renderer.projectWorld?.([0, 100, 0]);
    if (!origin || !unitX || !unitY) return undefined;
    const sx = (unitX.x - origin.x) / 100;
    const sy = (unitY.y - origin.y) / 100;
    return sx && sy ? { sx, sy } : undefined;
};

/** One geometry table for windows and notes; screen rects project on demand. */
const surfaces = mountSurfaces({
    project: (point) => renderer.projectWorld?.(point),
    pxPerUnit,
});

// Initialize zoom after surfaces and pxPerUnit are available
const zoom = mountZoom(renderer, surfaces);

/** Screen pixels per world pixel, published once per camera change for CSS. */
let screenScale = 0;
const syncScreenScale = (): void => {
    const scale = pxPerUnit();
    if (!scale || scale.sx === screenScale) return;
    screenScale = scale.sx;
    el('graph').style.setProperty('--zt-scale', String(scale.sx));
};

/** Screen point → world point: the surface table's own projection. */
const worldAt = surfaces.worldAt;

const cellWidth = (scale: number): number => scale * advanceEm() * EM;
const cellHeight = (scale: number, leading = 1): number => scale * LEADING * EM * leading;

/** A window's node centre at a given world offset, before the model sees it. */
const centeredAt = (def: TermDef, offset: readonly [number, number]): [number, number, number] => [
    offset[0] + (def.columns * cellWidth(def.scale)) / 2,
    offset[1] - (def.rows * cellHeight(def.scale, def.leading)) / 2,
    0,
];

const defOf = (key: string): TermDef | undefined => defs.find((def) => def.key === key);

/** Every live node id: one matrix node per window, plus the world notes. */
const liveIDs = (): string[] => [
    ...defs.map((def) => `${def.key}:screen`),
    ...defs.filter((def) => def.panelOpen && !def.pinned).map((def) => `${def.key}:panel`),
    ...(notes?.keys() ?? []),
];

// Frame exactly the windows that exist: a stale node left in the graph would
// otherwise inflate the box and pin the camera at a too-far zoom. Insets keep
// the title bars (which sit above each surface) clear of the menubar.
const fitAll = (duration?: number): void => zoom.fitAll(liveIDs(), duration);

const fitTerminal = (key: string, duration?: number): void => {
    console.log('[main] fitTerminal called for', key, 'duration:', duration);
    zoom.fitTerminal(key, duration);
};

/** Frame a terminal together with its pop-out panel (both are graph nodes). */
const fitPanel = (key: string, duration?: number): void =>
    zoom.fitAll([`${key}:screen`, `${key}:panel`], duration);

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
    syncSurfaces();
    frames?.syncChrome();
    relayout();
    status(`${def.title} panel ${def.panelOpen ? 'open' : 'closed'}`);
    if (def.panelOpen) fitPanel(key);
};

// Make togglePanel globally accessible for panel onclick handlers
(window as any).togglePanel = togglePanel;

/** One panel slider, live: the same paths the frame grips already use. */
const applyPanelField = (key: string, field: PanelField, value: number): void => {
    const def = defOf(key);
    if (!def) return;
    switch (field) {
        case 'scale':
            def.scale = clamp(value, 0.55, 1.9);
            break;
        case 'columns':
            def.columns = clamp(Math.round(value), 24, 180);
            break;
        case 'rows':
            def.rows = clamp(Math.round(value), 8, 60);
            break;
        case 'leading':
            def.leading = clamp(value, 1, 1.6);
            break;
        case 'panelWidth':
            def.panelWidth = clamp(Math.round(value), 170, 380);
            break;
        case 'opacity':
            def.opacity = clamp(value, 0.35, 1);
            break;
        case 'contrast':
            def.contrast = clamp(value, 0.7, 1.6);
            break;
    }
    if (field === 'columns' || field === 'rows') space?.resize(key, def.columns, def.rows);
    render.invalidate(key);
    relayout();
    zoom?.applyWallRange();
};

// Make applyPanelField globally accessible for panel oninput handlers
(window as any).applyPanelField = applyPanelField;

/** Toggle a terminal's virtual keyboard. */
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
    syncSurfaces();
    relayout();
    status(`${def.title} keyboard ${def.keyboardOpen ? 'open' : 'closed'}`);
};

// Make toggleKeyboard globally accessible for keyboard onclick handlers
(window as any).toggleKeyboard = toggleKeyboard;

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
    render.invalidate(key);
    relayout();
    saveLayout();
    zoom?.applyWallRange();
    status(`${def.title}: size and look reset`);
};

// ---------------------------------------------------------------------------
// Terminal lifecycle

const BOOT_BANNER = (title: string): readonly string[] => [
    `zoom-shell — ${title}`,
    'type `help` for commands',
];

let sessionMode: 'sim' | 'pty' = 'sim';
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
    const pty =
        sessionMode === 'pty'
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

/** Swap a failed PTY session for the simulated shell (pre-space at boot, live after). */
const swapToSim = (def: TermDef): void => {
    def.shell.dispose();
    def.kind = 'sim';
    def.shell = makeSimSession(def.key, def.columns, def.rows, BOOT_BANNER(def.title));
    render.invalidate(def.key);
};

/** Note that a window produced output: it is busy now, and unread unless focused. */
const markOutput = (def: TermDef): void => {
    def.lastOutputAt = Date.now();
    if (focusedKey === def.key) return;
    def.unread = true;
    // The wall says "output" without a head: flash the plate, and count it.
    frames?.flash(def.key);
    updateWall();
};

/** PTY sessions push screens; re-project that terminal on every push. */
const wireScreen = (def: TermDef): void => {
    def.shell.onScreen((cause) => {
        // Only real output counts as activity: a scroll reply redraws the same
        // lines, and re-marking it would make every window look unread.
        if (cause === 'output') markOutput(def);
        // This terminal's cells changed: the next projection rebuilds it only.
        render.invalidate(def.key);
        // Selection is buffer-anchored: it survives output and scrolling.
        // Repaint overlays after the screen updates to keep the highlight
        // aligned with the buffer content.
        space?.controller(def.key)?.refreshFromApp();
        frames?.syncChrome();
        if (selection && selection.key === def.key) paintOverlays();
        // The IME follows the cursor cell.
        if (focusedKey === def.key) paintOverlays();
    });
};

/** The highest `term-N` in play, so a new window never reuses a live key. */
const nextTermNumber = (): number =>
    defs.reduce((max, def) => {
        const suffix = /^term-(\d+)$/.exec(def.key)?.[1];
        return suffix ? Math.max(max, Number(suffix)) : max;
    }, defs.length);

const addTerminal = (afterKey?: string, source?: TermDef): TermDef | undefined => {
    if (!space) return undefined;
    counter = nextTermNumber() + 1;
    const key = `term-${counter}`;
    const anchor = afterKey ? defOf(afterKey) : defs.at(-1);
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
    frames?.syncChrome();
    relayout();
    if (anchor) {
        const id = `${key}:screen`;
        renderer.setPositions({ [id]: centeredAt(def, anchor.offset) });
        animatePositions(
            renderer,
            { [id]: centeredAt(def, anchor.offset) },
            { [id]: centeredAt(def, def.offset) },
            220,
            prefersReducedMotion(),
        );
    }
    saveLayout();
    zoom?.applyWallRange();
    status(`added ${key} — typing there now, Esc releases`);
    return def;
};

const removeTerminal = (key: string): void => {
    const index = defs.findIndex((def) => def.key === key);
    if (index < 0 || !space) return;
    const def = defs[index]!;
    const exited = def.shell.exited();
    defs.splice(index, 1);
    def.shell.dispose();
    space.removeTerminal(key);
    render.invalidate(key);
    if (selection?.key === key) dropSelection();
    if (focusedKey === key) {
        focusedKey = undefined;
        frames?.setFocused(undefined);
        ime.blur();
        status('camera free — click a terminal to type');
    }
    if (exited) status(`${def.title} exited — window closed`);
    frames?.syncChrome();
    saveLayout();
    zoom?.applyWallRange();
    requestAnimationFrame(() => {
        frames?.refreshRects();
        paintOverlays();
    });
};

// ---------------------------------------------------------------------------
// Input routing: click focuses (capture), keys forward, Esc releases.
// (hybrid-terminal.ts pattern, generalized over the space.)

const IDLE_STATUS: FrameStatus = { unread: false, busy: false, idle: '' };

const formatAge = (ms: number): string => {
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h`;
};

const statusOf = (key: string): FrameStatus => {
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

const setFocused = (key: string | undefined): void => {
    focusedKey = key;
    const def = key ? defOf(key) : undefined;
    if (def) {
        def.unread = false;
        // A simulated shell takes keys in its prompt part; a PTY app reads raw
        // input itself, so only the simulated one needs a focused part.
        if (def.kind === 'sim') def.shell.app.focus?.(`${def.key}-input`);
    }
    if (key) space?.focusTerminal(key);
    // The IME composes into this textarea: focus follows the typing target.
    if (key) ime.focus({ preventScroll: true });
    else ime.blur();
    frames?.setFocused(key);
    updateWall();
    paintOverlays();
    status(
        key
            ? `typing in ${def?.title ?? key} — Esc releases${broadcast ? ' · BROADCAST on' : ''}`
            : 'camera free — click a terminal to type',
    );
};

/** Which terminal's surface holds this point, from the one surface table. */
const keyAtPointer = (clientX: number, clientY: number): string | undefined => {
    const surface = surfaces.hit(clientX, clientY);
    return surface?.kind === 'terminal' ? surface.key : undefined;
};

const cellAtPointer = (event: PointerEvent | WheelEvent | MouseEvent) => {
    // Window chrome (pills, grips, notes) is not terminal content, even where
    // it floats inside a block's rect.
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('.pane-head, .pane-resize, .zt-panel, .meta-widget, .metaframe, header'))
        return undefined;
    const surface = surfaces.hit(event.clientX, event.clientY);
    if (!surface || surface.kind !== 'terminal') return undefined;
    const point = surfaces.cellAt(surface.key, event.clientX, event.clientY);
    const controller = space?.controller(surface.key);
    if (!point || !controller) return undefined;
    return { x: point.x, y: point.y, key: surface.key, target: controller };
};

// ---------------------------------------------------------------------------
// Selection + composed input: the host's own pointer and IME surfaces.
// Both live in screen space over the space (selection) or at the cursor cell
// (IME), so the terminal grid stays the model's business only.

type BufferPoint = { readonly x: number; readonly bufferY: number };
type Selection = {
    readonly key: string;
    readonly anchor: BufferPoint;
    readonly focus: BufferPoint;
};

let selection: Selection | undefined;
let selecting = false;

const selectionLayer = document.createElement('div');
selectionLayer.className = 'zt-selection-layer';
el('graph').append(selectionLayer);

// A caret-anchored textarea is what makes an IME (and dictation, and a mobile
// keyboard) possible at all: the browser only composes into an editable element,
// and its position is where the candidate window opens.
const ime = document.createElement('textarea');
ime.className = 'zt-ime';
ime.setAttribute('aria-hidden', 'true');
ime.tabIndex = -1;
ime.autocapitalize = 'off';
ime.autocomplete = 'off';
ime.spellcheck = false;
ime.rows = 1;
el('graph').append(ime);
let composing = false;

/** Get the history for a session to compute bufferY. */
const getHistory = (key: string) => {
    const def = defOf(key);
    const history = def?.shell.history;
    return history ? history() : undefined;
};

/** Convert bufferY to screenY for a given surface. */
const bufferYToScreenY = (key: string, bufferY: number): number => {
    const history = getHistory(key);
    const top = history ? topOf(history) : 0;
    return bufferY - top;
};

/** Convert screenY to bufferY for a given surface. */
const screenYToBufferY = (key: string, screenY: number): number => {
    const history = getHistory(key);
    const top = history ? topOf(history) : 0;
    return top + screenY;
};

/** Reading order: the earlier cell is the anchor, whatever the drag order was. */
const selectionOrder = (value: Selection): { from: BufferPoint; to: BufferPoint } =>
    value.anchor.bufferY < value.focus.bufferY ||
    (value.anchor.bufferY === value.focus.bufferY && value.anchor.x <= value.focus.x)
        ? { from: value.anchor, to: value.focus }
        : { from: value.focus, to: value.anchor };

/** Word characters for a double-click selection: a path stays one word. */
const WORD = /[\p{L}\p{N}_./~-]/u;

/** The word around column `x` in a row, as a column range. */
const wordAt = (text: string, x: number): { readonly from: number; readonly to: number } => {
    const from = clamp(x, 0, Math.max(0, text.length - 1));
    if (!WORD.test(text[from] ?? '')) return { from, to: Math.min(text.length, from + 1) };
    let start = from;
    while (start > 0 && WORD.test(text[start - 1]!)) start -= 1;
    let end = from + 1;
    while (end < text.length && WORD.test(text[end]!)) end += 1;
    return { from: start, to: end };
};

/** The characters a selection covers, trailing blanks trimmed as a copy would. */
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

/** Anchor the IME at the focused terminal's cursor cell, or hide it. */
const placeIme = (): void => {
    const def = focusedKey ? defOf(focusedKey) : undefined;
    if (!def) {
        ime.style.left = '-40px';
        ime.style.top = '-40px';
        return;
    }
    const cursor = space?.snapshot(def.key)?.cursor;
    const rect =
        (cursor ? surfaces.cellScreenRect(def.key, cursor.x, cursor.y, 1, 1) : undefined) ??
        surfaces.screen(def.key);
    if (!rect) return;
    ime.style.left = `${rect.left}px`;
    ime.style.top = `${rect.top}px`;
    ime.style.height = `${Math.max(1, rect.height)}px`;
};

const paintOverlays = (): void => {
    selectionLayer.replaceChildren();
    const surface = selection ? surfaces.get(selection.key) : undefined;
    if (surface && selection) {
        const { from, to } = selectionOrder(selection);
        // Check if any selected rows are still visible
        let hasVisibleRows = false;
        for (let bufferY = from.bufferY; bufferY <= to.bufferY; bufferY += 1) {
            const screenY = bufferYToScreenY(surface.key, bufferY);
            if (screenY >= 0 && screenY < surface.rows) {
                hasVisibleRows = true;
                break;
            }
        }
        if (!hasVisibleRows) {
            // All selected rows have scrolled out of view: drop the selection
            dropSelection();
            status('selection lost: scrolled out of view');
            return;
        }
        for (let bufferY = from.bufferY; bufferY <= to.bufferY; bufferY += 1) {
            const screenY = bufferYToScreenY(surface.key, bufferY);
            // Skip rows that are not currently visible
            if (screenY < 0 || screenY >= surface.rows) continue;
            // A multi-line selection covers the tail of the first row, whole
            // middle rows, and the head of the last: reading order, not block.
            const start = bufferY === from.bufferY ? from.x : 0;
            const end = bufferY === to.bufferY ? to.x + 1 : surface.columns;
            if (end <= start) continue;
            const rect = surfaces.cellScreenRect(surface.key, start, screenY, end - start, 1);
            if (!rect) continue;
            const block = document.createElement('div');
            block.className = 'zt-selection';
            block.style.left = `${rect.left}px`;
            block.style.top = `${rect.top}px`;
            block.style.width = `${rect.width}px`;
            block.style.height = `${rect.height}px`;
            selectionLayer.append(block);
        }
    }
    placeIme();
};

const dropSelection = (): void => {
    selection = undefined;
    selecting = false;
};

const clearSelection = (): void => {
    if (!selection) return;
    dropSelection();
    paintOverlays();
};

const copySelection = (): void => {
    if (!selection) {
        status('select text first: drag inside a window (shift while a program owns the mouse)');
        return;
    }
    const text = selectionText(selection);
    if (!text.trim()) {
        status('nothing selected');
        return;
    }
    const title = defOf(selection.key)?.title ?? selection.key;
    void navigator.clipboard
        ?.writeText(text)
        .then(() => status(`copied ${text.split('\n').length} lines from ${title}`))
        .catch(() => status('clipboard blocked'));
};

/** The sessions a paste or composed input goes to: broadcast, else the focused one. */
const focusedDefs = (): readonly TermDef[] =>
    broadcast ? defs : defs.filter((def) => def.key === focusedKey);

const typeText = (text: string): void => {
    for (const def of focusedDefs()) space?.controller(def.key)?.input(text);
};

ime.addEventListener('compositionstart', () => {
    composing = true;
});
ime.addEventListener('compositionend', () => {
    composing = false;
});
ime.addEventListener('input', (event) => {
    // Preedit updates are composing input: sending them would type romanized
    // fragments. The commit arrives with `isComposing` false, whatever the
    // browser's order of `compositionend` and `input`.
    if ((event as InputEvent).isComposing) return;
    const text = ime.value;
    ime.value = '';
    if (text) typeText(text);
});

document.addEventListener(
    'click',
    (event) => {
        const target = event.target as HTMLElement | null;
        const holder = target?.closest<HTMLElement>('[data-node-id]');
        const key =
            (holder?.dataset.nodeId ? keyOfNode(holder.dataset.nodeId) : '') ||
            keyAtPointer(event.clientX, event.clientY) ||
            '';
        if (key && defOf(key)) {
            setFocused(key);
            return;
        }
        if (
            focusedKey &&
            !target?.closest('.pane-head, .pane-resize, .pane-surface, .meta-widget, header')
        )
            setFocused(undefined);
    },
    true,
);

const keyTarget = ():
    | { key: string; target: NonNullable<ReturnType<TerminalTuiSpaceController['controller']>> }
    | undefined => {
    if (!focusedKey || !space) return undefined;
    const target = space.controller(focusedKey);
    return target ? { key: focusedKey, target } : undefined;
};

const closeFocused = (): void => {
    if (focusedKey) removeTerminal(focusedKey);
    else status('nothing focused to close');
};

const cycleFocus = (step: number): void => {
    if (!defs.length) return;
    const index = defs.findIndex((def) => def.key === focusedKey);
    const next = defs[(index + step + defs.length) % defs.length];
    if (next) {
        setFocused(next.key);
        fitTerminal(next.key);
    }
};

const focusNth = (n: number): void => {
    const def = defs[n - 1];
    if (!def) return;
    setFocused(def.key);
    fitTerminal(def.key);
};

const cameraCentre = (): { x: number; y: number } => {
    const view = renderer.getViewport?.();
    return view?.center ? { x: view.center[0], y: view.center[1] } : { x: 0, y: 0 };
};

const addNote = (): void => notes?.add(cameraCentre());

const toggleBroadcast = (): void => {
    broadcast = !broadcast;
    el('broadcast').setAttribute('aria-pressed', String(broadcast));
    status(broadcast ? 'broadcast on — keys go to every terminal' : 'broadcast off');
};

/** Ctrl+Shift chords reach the app; everything else belongs to the terminal.
 * Letters match the layout's own key, digits match the physical number row.
 */
const CHORDS: Readonly<Record<string, () => void>> = {
    c: copySelection,
    t: () => void addTerminal(focusedKey),
    w: closeFocused,
    n: addNote,
    b: toggleBroadcast,
    p: () => {
        if (focusedKey) togglePanel(focusedKey);
    },
    '0': () => fitAll(),
};

const chordFor = (event: KeyboardEvent): (() => void) | undefined => {
    if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return undefined;
    if (event.key === 'ArrowRight') return () => cycleFocus(1);
    if (event.key === 'ArrowLeft') return () => cycleFocus(-1);
    const digit = /^Digit(\d)$/.exec(event.code);
    if (digit) return digit[1] === '0' ? fitAll : () => focusNth(Number(digit[1]));
    return CHORDS[event.key.toLowerCase()];
};

document.addEventListener(
    'keydown',
    (event) => {
        // An IME is composing: every key belongs to the candidate window, and
        // Enter there commits the composition, not the shell's line.
        if (composing || event.isComposing || event.key === 'Process') return;
        // An editable note owns its keys: its own copy and the browser's
        // editing shortcuts are not the app's chords.
        if ((event.target as HTMLElement)?.closest?.('[data-meta-body], [contenteditable="true"]'))
            return;
        const chord = chordFor(event);
        if (chord) {
            event.preventDefault();
            event.stopPropagation();
            chord();
            return;
        }
        if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
            const travelled =
                event.key === 'ArrowLeft'
                    ? zoom.back()
                    : event.key === 'ArrowRight'
                      ? zoom.forward()
                      : false;
            if (travelled) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
        }
        // A panel control owns its keys (arrows move sliders, Space toggles).
        if ((event.target as HTMLElement)?.closest?.('.zt-panel')) return;
        if (!focusedKey || !space) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            // The first Esc only drops the selection; the second frees the camera.
            if (selection) {
                clearSelection();
                status('selection cleared');
            } else setFocused(undefined);
            return;
        }
        const focused = keyTarget();
        if (!focused) return;
        if (broadcast) {
            for (const def of defs) space.controller(def.key)?.key(event);
            event.preventDefault();
            return;
        }
        if (focused.target.key(event)) event.preventDefault();
    },
    true,
);
document.addEventListener('keyup', (event) => {
    if (!focusedKey || !space) return;
    // Key releases are kitty held-key events: only simulated TUI apps track
    // them. A real PTY never negotiated release reporting, and fish/bash
    // re-read the release CSI as a second keypress.
    if (broadcast) {
        for (const def of defs) if (def.kind === 'sim') space.controller(def.key)?.keyup(event);
        return;
    }
    if (defOf(focusedKey)?.kind === 'sim') space.controller(focusedKey)?.keyup(event);
});
document.addEventListener(
    'paste',
    (event) => {
        if (!focusedKey || !space) return;
        if ((event.target as HTMLElement)?.closest?.('[data-meta-body], [contenteditable="true"]'))
            return;
        const text = event.clipboardData?.getData('text');
        if (!text) return;
        // Each session frames the paste only if its program negotiated it.
        for (const def of focusedDefs()) space.controller(def.key)?.input(def.shell.paste(text));
        event.preventDefault();
    },
    true,
);

// Mouse + wheel into focused apps. The cell is resolved from model geometry:
// which terminal's world rect holds the point, then which grid cell inside it.

let mouseDragging = false;
el('graph').addEventListener(
    'pointerdown',
    (event) => {
        const cell = cellAtPointer(event as PointerEvent);
        if (!cell) return;
        setFocused(cell.key);
        const def = defOf(cell.key);
        if (!def) return;
        // A program that tracks the mouse owns the pointer; Shift (or a plain
        // shell that never asked) selects text instead of reporting a press.
        if (event.shiftKey || !def.shell.tracksMouse()) {
            const point = surfaces.cellAt(def.key, event.clientX, event.clientY);
            if (!point) return;
            const bufferY = screenYToBufferY(def.key, point.y);
            selecting = true;
            selection = {
                key: cell.key,
                // Shift extends an existing selection in the same window.
                anchor: selection?.key === cell.key ? selection.anchor : { x: point.x, bufferY },
                focus: { x: point.x, bufferY },
            };
            paintOverlays();
        } else {
            mouseDragging = true;
            cell.target.mouseDown(cell.x, cell.y, 'left');
        }
        event.preventDefault();
        event.stopPropagation();
    },
    true,
);
window.addEventListener('pointermove', (event) => {
    if (selecting && selection) {
        const def = defOf(selection.key);
        if (!def) return;
        const point = surfaces.cellAt(def.key, event.clientX, event.clientY);
        if (!point) return;
        const bufferY = screenYToBufferY(def.key, point.y);
        if (point.x === selection.focus.x && bufferY === selection.focus.bufferY) return;
        selection = { ...selection, focus: { x: point.x, bufferY } };
        paintOverlays();
        return;
    }
    if (!mouseDragging) return;
    const cell = cellAtPointer(event);
    if (cell) cell.target.mouseMove(cell.x, cell.y, 'left');
});
window.addEventListener('pointerup', (event) => {
    if (selecting) {
        selecting = false;
        // A click without a drag selects nothing: it only focuses.
        if (
            selection &&
            selection.anchor.x === selection.focus.x &&
            selection.anchor.bufferY === selection.focus.bufferY
        )
            clearSelection();
        else paintOverlays();
        return;
    }
    if (!mouseDragging) return;
    mouseDragging = false;
    const cell = cellAtPointer(event);
    if (cell) cell.target.mouseUp(cell.x, cell.y, 'left');
});
el('graph').addEventListener(
    'wheel',
    (event) => {
        // Ctrl+wheel is the camera's: over a window that covers the viewport it
        // is the only way to zoom the space itself. Not consumed here, so the
        // renderer's own wheel handling still sees it.
        if (event.ctrlKey) return;
        const cell = cellAtPointer(event as WheelEvent);
        if (!cell) return;
        const def = defOf(cell.key);
        if (!def) return;
        // If there's a selection in this window, don't clear it on wheel.
        // The selection is buffer-anchored and will move with the content.
        // Only clear if the wheel is not over the selected window.
        if (selection && selection.key !== cell.key) {
            clearSelection();
        }
        const direction = event.deltaY > 0 ? 'down' : 'up';
        // History first: a session that keeps scrollback owns the wheel unless
        // its program claimed it, and Shift always reaches that history even
        // when the program tracks the mouse. Scrolling never steals focus.
        const lines = wheelLines(event.deltaY, def.rows, event.shiftKey);
        if (event.shiftKey && def.shell.scroll)
            def.shell.scroll(direction === 'up' ? lines : -lines);
        else if (!def.shell.wheel?.(cell.x, cell.y, direction, lines))
            cell.target.wheelCell(cell.x, cell.y, direction);
        // Repaint overlays after scrolling to update selection position
        if (selection) paintOverlays();
        event.preventDefault();
        event.stopPropagation();
    },
    { capture: true, passive: false },
);
el('graph').addEventListener('dblclick', (event) => {
    // Double-click the title bar dives (frames.ts); double-click the text
    // selects the word under the pointer, as any terminal does. Diving the
    // camera on a text double-click would lose the word you aimed at.
    const cell = cellAtPointer(event as unknown as MouseEvent);
    if (!cell) return;
    const text = space?.snapshot(cell.key)?.lines[cell.y]?.text ?? '';
    const word = wordAt(text, cell.x);
    const bufferY = screenYToBufferY(cell.key, cell.y);
    selection = {
        key: cell.key,
        anchor: { x: word.from, bufferY },
        focus: { x: Math.max(word.from, word.to - 1), bufferY },
    };
    paintOverlays();
    event.preventDefault();
});

// ---------------------------------------------------------------------------
// Frames host

const frameKeys = (): readonly string[] => [
    ...defs.map((def) => def.key),
    ...(notes?.keys() ?? []),
];

const frames: FramesHandle | undefined = mountFrames({
    stage: el('graph'),
    keys: frameKeys,
    kindOf: (key) => (key.startsWith('note:') ? 'note' : 'terminal'),
    titleOf: (key) => defOf(key)?.title ?? key.replace('note:', 'note '),
    statusOf,
    wallOf: (key) => ({ ...wall, ...defOf(key)?.wall }),
    sizeOf: (key) => {
        const def = defOf(key);
        return { columns: def?.columns ?? 68, rows: def?.rows ?? 20 };
    },
    scaleOf: (key) => defOf(key)?.scale ?? 1,
    rectOf: (key) => surfaces.screen(key),
    pxPerUnit,
    cellOf: (key) => {
        const surface = surfaces.get(key);
        return { charW: surface?.cellW ?? cellWidth(1), lineH: surface?.cellH ?? cellHeight(1) };
    },
    noteSizeOf: (key) => {
        const rect = surfaces.get(key)?.world;
        return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
    },
    // Elevation/z-order for stacking
    orderOf: (key) => {
        const surface = surfaces.get(key);
        return surface?.order;
    },
    // Global wall config for floor/guides toggles
    wallConfig: () => wall,
    onGrab: (key) => {
        // Elevate on grab: bring to front
        surfaces.elevate(key);
        // Grabbing a note's head moves the note; grabbing a window's head also
        // makes that window the typing target.
        if (defOf(key)) setFocused(key);
    },
    onMove: (key, dx, dy) => {
        const def = defOf(key);
        if (!def) {
            notes?.move(key, dx, dy);
            return;
        }
        def.offset = [def.offset[0] + dx, def.offset[1] + dy];
        syncSurfaces();
        const surface = surfaces.get(def.key);
        if (!surface) return;
        const [left, top] = def.offset;
        const position: [number, number, number] = [
            left + surface.world.width / 2,
            top - surface.world.height / 2,
            0,
        ];
        // A move is position-only: the glyphs do not change, so nothing is
        // re-serialised and the window follows the pointer at frame rate.
        renderer.setPositions({ [`${def.key}:screen`]: position });
        frames?.refreshRects();
        paintOverlays();
    },
    onResize: (key, columns, rows) => {
        const def = defOf(key);
        if (!def || !space) return;
        def.columns = columns;
        def.rows = rows;
        // The program decides its own reflow; the grid box follows immediately.
        space.resize(key, columns, rows);
        render.invalidate(def.key);
        relayout();
        zoom?.applyWallRange();
    },
    onNoteResize: (key, width, height) => notes?.resize(key, width, height),
    onScale: (key, scale) => {
        // Font size is the host's own em: no re-mount, no grid change. The
        // node box (and the world rect) regrows with it.
        const def = defOf(key);
        if (!def) return;
        def.scale = scale;
        render.invalidate(def.key);
        relayout();
        zoom?.applyWallRange();
        status(`${def.title} font ${scale.toFixed(2)}×`);
    },
    isPinned: (key: string) => {
        const def = defOf(key);
        if (def) return def.pinned;
        return notes?.isPinned?.(key) ?? false;
    },
    isPanelOpen: (key) => defOf(key)?.panelOpen ?? false,
    onSettled: () => {
        saveLayout();
        frames?.refreshRects();
    },
    onAction: (key, action: FrameAction) => {
        const def = defOf(key);
        if (action === 'panel') {
            togglePanel(key);
            return;
        }
        if (action === 'close') {
            if (def) removeTerminal(key);
            else notes?.remove(key);
            return;
        }
        if (action === 'pin') {
            if (def) {
                // World ↔ screen toggle for terminals
                if (!def.pinned) {
                    const screenRect = surfaces.screen(def.key);
                    if (screenRect) {
                        def.pinned = true;
                        def.screenRect = screenRect;
                    }
                } else {
                    const screen = def.screenRect;
                    if (screen) {
                        const topLeft = worldAt(screen.left, screen.top);
                        const bottomRight = worldAt(screen.left + screen.width, screen.top + screen.height);
                        const surface = surfaces.get(def.key);
                        const cellW = surface?.cellW ?? cellWidth(def.scale);
                        const cellH = surface?.cellH ?? cellHeight(def.scale, def.leading);
                        if (topLeft && bottomRight) {
                            const width = Math.max(1, Math.abs(bottomRight.x - topLeft.x) / cellW);
                            const height = Math.max(1, Math.abs(bottomRight.y - topLeft.y) / cellH);
                            def.offset = [topLeft.x, topLeft.y + height];
                        }
                        def.pinned = false;
                        def.screenRect = undefined;
                    }
                }
                saveLayout();
                syncSurfaces();
                frames?.refreshRects();
                relayout();
            } else {
                notes?.togglePin(key);
            }
            return;
        }
        if (!def) {
            if (action === 'focus') zoom.fitKey(key);
            return;
        }
        if (action === 'bottom') {
            def.shell.follow?.();
            frames?.syncChrome();
            return;
        }
        // Elevate on focus action
        surfaces.elevate(key);
        setFocused(key);
        fitTerminal(key);
    },
});

// ---------------------------------------------------------------------------
// Boot

const buildInitialDefs = (): TermDef[] => {
    const saved = loadSaved();
    if (saved?.length) {
        counter = saved.length;
        return saved.map((entry, index) => {
            const def = makeDef({
                key: entry.key,
                title: entry.title,
                columns: entry.columns,
                rows: entry.rows,
                scale: entry.scale,
                offset: entry.offset,
                boot: BOOT_BANNER(entry.title),
                command: index === 0 ? programParam : undefined,
                cwd: entry.cwd,
                pinned: entry.pinned ?? false,
                leading: entry.leading,
                opacity: entry.opacity,
                contrast: entry.contrast,
                tint: entry.tint,
                panelOpen: entry.panelOpen,
                panelSide: entry.panelSide,
                panelWidth: entry.panelWidth,
                wall: entry.wall,
            });
            // A PTY session re-runs the program in the saved directory; only the
            // simulated shell can take its scrollback back.
            if (def.kind === 'sim') def.shell.restore({ cwd: entry.cwd, lines: entry.lines });
            // Restore screen rect if the terminal was pinned
            if (entry.pinned) {
                def.screenRect = { left: 16, top: 16, width: 680, height: 400 };
            }
            return def;
        });
    }
    return seedDefs().map((seed, index) =>
        makeDef({
            ...seed,
            boot: seed.boot,
            command: index === 0 ? programParam : undefined,
        }),
    );
};

/**
 * What this build can do, by capability name. It is a superset of the baseline:
 * a workstream adds its name only when the behavior is implemented and tested.
 * Growth (links, find, images, a11y, exit-corpse) never appears here.
 */
const CAPABILITIES = [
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
] as const;

const boot = async (): Promise<void> => {
    await renderer.mount(el('graph'), { theme: THEME, projection: '2d' });
    notes = mountNotes({
        stage: el('graph'),
        projectWorld: (point) => renderer.projectWorld?.(point),
        worldAt,
        pxPerUnit,
        onChange: () => {
            reproject();
            frames?.syncChrome();
            paintOverlays();
        },
    });

    // Minimap (WS-5)
    const minimapContainer = el('minimap');
    minimap = mountMinimap(
        (x, y) => {
            // Click centers the camera on the clicked world point
            renderer.flyToViewport({ zoom: renderer.getViewport().zoom, center: [x, y, 0] }, { duration: 0.3 });
        },
        (dx, dy) => {
            // Drag pans the camera
            const viewport = renderer.getViewport();
            renderer.flyToViewport(
                { zoom: viewport.zoom, center: [viewport.center[0] + dx, viewport.center[1] + dy, 0] },
                { duration: 0 },
            );
        },
    );
    minimap.mount(minimapContainer);
    // Update minimap visibility from wall config
    minimap.setVisible(wall.minimap);

    // PTY-first unless ?mode=sim: probe the host, fall back per terminal.
    if (modeParam !== 'sim') {
        sessionMode = 'pty';
        try {
            const res = await fetch('/pty-health', { signal: AbortSignal.timeout(1500) });
            if (!res.ok) sessionMode = 'sim';
        } catch {
            sessionMode = 'sim';
        }
    }
    const initial = buildInitialDefs();
    defs.push(...initial);
    if (sessionMode === 'pty') {
        await Promise.all(
            initial.map(async (def) => {
                const ready = pendingReady.get(def.key);
                if (!ready) return;
                pendingReady.delete(def.key);
                const ok = await Promise.race([
                    ready,
                    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000)),
                ]);
                if (!ok) swapToSim(def);
            }),
        );
    }
    createSpace();
    // The space was not bound during its first fragment render: project now.
    reproject();
    for (const def of defs) wireScreen(def);
    status(
        sessionMode === 'pty'
            ? 'real shells via pty host — click a terminal to type'
            : 'pty host offline — simulated shells',
    );

    // Windows declare their own affordance through the surface element inside
    // each frame; row and backdrop nodes are glyph carriers and surfaces, not
    // framed targets (framing a row drew a rectangle around one line).
    metaframes = mountMetaframes(el('graph'), {
        affordancesForNode: (id) => (id.endsWith(':bg') ? [] : undefined),
    });

    // Panel interaction delegation: buttons, checkbox, select inside panel HtmlNodes.
    // Sliders use oninput attribute to call global applyPanelField directly.
    el('graph').addEventListener('change', (event) => {
        const target = event.target as HTMLElement;
        const panel = target.closest('[data-node-id$=":panel"]') as HTMLElement | null;
        const key = panel?.dataset['nodeId']?.replace(':panel', '');
        if (!key) return;
        if (target.matches('select[data-field="tint"]')) {
            const def = defOf(key);
            if (def) { def.tint = (target as HTMLSelectElement).value; render.invalidate(`${key}:panel`); relayout(); saveLayout(); }
        } else if (target.matches('input[data-field="flash"]')) {
            const def = defOf(key);
            if (def) { def.wall = { ...def.wall, flash: (target as HTMLInputElement).checked }; frames?.syncChrome(); saveLayout(); }
        } else {
            saveLayout(); zoom?.applyWallRange(); const def = defOf(key); if (def) status(`${def.title} ${def.columns}×${def.rows} at ${def.scale.toFixed(2)}×`);
        }
    });
    el('graph').addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        const panel = target.closest('[data-node-id$=":panel"]') as HTMLElement | null;
        if (!panel) return;
        const button = panel.querySelector<HTMLButtonElement>('[data-act]');
        if (!button) return;
        const key = panel.dataset['nodeId']?.replace(':panel', '');
        if (!key) return;
        const side = button.dataset['side'];
        if (side === 'left' || side === 'right') {
            const def = defOf(key);
            if (def) { def.panelSide = side; saveLayout(); syncSurfaces(); relayout(); fitPanel(key); }
            return;
        }
        switch (button.dataset['act']) {
            case 'fit': fitPanel(key); break;
            case 'dive': fitTerminal(key); break;
            case 'duplicate': addTerminal(key, defOf(key)); break;
            case 'reset': resetPanelLook(key); break;
            case 'close': togglePanel(key); break;
        }
    });

    // Keyboard key clicks: send the key to the terminal.
    el('graph').addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        const keyboard = target.closest('[data-node-id$=":keyboard"]') as HTMLElement | null;
        if (!keyboard) return;
        const keyBtn = target.closest<HTMLButtonElement>('[data-key]');
        if (!keyBtn) return;
        const key = keyboard.dataset['nodeId']?.replace(':keyboard', '');
        if (!key) return;
        const def = defOf(key);
        if (!def || !space) return;
        const k = keyBtn.dataset['key'];
        if (!k) return;
        // Map special keys to terminal input
        const map: Record<string, string> = {
            '⌫': '\x7f', '⏎': '\r', '\\': '\\', '␣': ' ',
            '⇧': '', '⌃': '', '⌥': '', '⌘': '',
            '←': '\x1b[D', '→': '\x1b[C', '↑': '\x1b[A', '↓': '\x1b[B',
        };
        const input = map[k] ?? k;
        if (input) space.controller(key)?.input(input);
    });

    renderer.on('viewportChange', (viewport) => {
        syncScreenScale();
        metaframes?.refresh();
        frames?.refreshRects();
        // Update minimap (WS-5)
        minimap?.update(surfaces, viewport);
        // Update floor grid (WS-5)
        const px = pxPerUnit();
        if (px) frames?.updateFloor(px, { x: viewport.center[0], y: viewport.center[1] });
        paintOverlays();
    });
    frames.syncChrome();
    // The URL beats storage; a fresh space defaults to `minimal`.
    setWall(parseWall(wallParam) ?? settings.load().wall ?? 'minimal');
    // No initial fit: let the first user interaction (or test) trigger it.
    // This avoids trail pollution and ensures the first fitAll is the trail anchor.
    zoom?.applyWallRange();
    zoom?.resetTrail();
    status('camera free — click a terminal to type · hover a head/corner for grips');

    // Host clock: advance apps, drain shell jobs, ship clipboard.
    setInterval(() => {
        if (document.visibilityState !== 'visible' || !space) return;
        const now = Date.now();
        let chrome = false;
        for (const def of [...defs]) {
            const controller = space.controller(def.key);
            if (!controller) continue;
            const ticked = def.shell.tick(now);
            const redrawn = def.shell.redrawn?.() ?? false;
            controller.advance(100);
            if (ticked) markOutput(def);
            if (ticked || redrawn) {
                render.invalidate(def.key);
                controller.refreshFromApp(true);
                chrome = true;
            }
            for (const text of controller.copied()) {
                navigator.clipboard?.writeText(text).catch(() => undefined);
                status(`copied: ${text.slice(0, 48)}`);
            }
            // A window whose program is gone has nothing left to show: close it
            // rather than leave a frozen frame behind.
            if (def.shell.exited()) {
                removeTerminal(def.key);
                chrome = true;
            }
        }
        if (chrome) frames?.syncChrome();
        updateWall();
    }, 100);

    (window as unknown as { __zt: unknown }).__zt = {
        ready: true,
        renderer,
        space: () => space,
        metaframes: () => metaframes,
        mode: () => sessionMode,
        defs: () =>
            defs.map(({ key, title, columns, rows, scale, offset, kind }) => ({
                key,
                title,
                columns,
                rows,
                scale,
                offset,
                kind,
            })),
        active: () => space?.active() ?? '',
        focused: () => focusedKey,
        capabilities: () => [...CAPABILITIES],
        wall: () => ({ ...wall }),
        text: (key: string) =>
            (space?.snapshot(key)?.lines ?? []).map((line) => line.text).join('\n'),
        addTerminal: () => addTerminal(),
        removeTerminal: (key: string) => removeTerminal(key),
        fitAll: () => fitAll(),
        fitTerminal: (key: string) => fitTerminal(key),
        back: () => zoom.back(),
        forward: () => zoom.forward(),
        setFocused: (key: string | undefined) => setFocused(key),
        notes: () => notes?.keys() ?? [],
        togglePanel: (key: string) => togglePanel(key),
        fitPanel: (key: string) => fitPanel(key),
        cwd: (key: string) => defOf(key)?.shell.cwd?.(),
        scroll: (key: string, delta: number) => defOf(key)?.shell.scroll?.(delta),
        history: (key: string) => defOf(key)?.shell.history?.(),
        status: (key: string) => statusOf(key),
        selection: () =>
            selection ? { key: selection.key, text: selectionText(selection) } : undefined,
        copy: () => copySelection(),
    };
};

el<HTMLButtonElement>('add-terminal').addEventListener('click', () => addTerminal(focusedKey));
el<HTMLButtonElement>('add-note').addEventListener('click', addNote);
el<HTMLButtonElement>('tile').addEventListener('click', tileAll);
el<HTMLButtonElement>('fit').addEventListener('click', () => fitAll());
el<HTMLButtonElement>('broadcast').addEventListener('click', toggleBroadcast);
el<HTMLButtonElement>('wall').addEventListener('click', cycleWall);
el<HTMLButtonElement>('layout').addEventListener('click', cycleLayout);
el('wall-summary').addEventListener('click', focusNextUnread);

void boot().catch((error: unknown) => status(`mount failed: ${String(error)}`));
