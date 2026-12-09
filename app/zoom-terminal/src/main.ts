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
import { mountSurfaces, type Surface, topOf } from './surfaces';
import { mountZoom } from './zoom';

/**
 * Zooming terminal: several shell TUI apps in one SpaceGraph, each framed by
 * a MetaFrame-owned plate (move head / resize corner), click-to-type routing
 * with Esc release. Layout, notes and shell scrollback persist in localStorage.
 */

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value));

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
};

// v2: `offset` used to be the first row's centre; it is now the matrix's
// top-left. The settings store migrates it.
const loadSaved = (): SavedTerm[] | undefined => {
    const layout = settings.load().layout;
    return layout ? [...layout] : undefined;
};

type SeedDef = Omit<TermDef, 'shell' | 'kind' | 'unread' | 'lastOutputAt' | 'pinned' | 'screenRect'> & {
    readonly boot: readonly string[];
    readonly worker?: boolean;
    pinned: boolean;
};

const seedDefs = (): SeedDef[] => [
    {
        key: 'build',
        title: 'build',
        columns: 72,
        rows: 20,
        scale: 1,
        offset: [-660, 190],
        pinned: false,
        boot: ['zoom-shell — build host', 'type `build` to stream a build, `help` for commands'],
    },
    {
        key: 'shell',
        title: 'shell',
        columns: 64,
        rows: 18,
        scale: 1,
        offset: [170, 260],
        pinned: false,
        boot: ['zoom-shell — main shell', 'try: ls · cd src · cat ../README.md'],
    },
    {
        key: 'logs',
        title: 'logs',
        columns: 84,
        rows: 16,
        scale: 1,
        offset: [-600, -300],
        pinned: false,
        worker: true,
        boot: ['zoom-shell — log tail', 'worker heartbeat streams here even when you zoom away'],
    },
    {
        key: 'notes',
        title: 'notes',
        columns: 52,
        rows: 22,
        scale: 0.9,
        offset: [280, -170],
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
// zoom is initialized after surfaces and pxPerUnit are defined
let zoom: ReturnType<typeof mountZoom> | undefined;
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
    tileAll();
};

const cycleLayout = (): void => {
    const order: readonly LayoutMode[] = ['grid', 'shelf', 'focus'];
    const next = order[(order.indexOf(layoutMode) + 1) % order.length]!;
    setLayoutMode(next);
    status(`layout ${next}`);
    el<HTMLButtonElement>('layout').textContent = `layout:${next}`;
};

/** Shelf pack: pack rectangles by height, wrapping at visible extent. */
const shelfPack = (rects: { key: string; width: number; height: number }[], extentWidth: number) => {
    const rows: { y: number; height: number; x: number; items: { key: string; width: number; height: number }[] }[] = [];
    for (const rect of rects) {
        let placed = false;
        for (const row of rows) {
            if (row.x + rect.width <= extentWidth) {
                row.items.push(rect);
                row.x += rect.width;
                row.height = Math.max(row.height, rect.height);
                placed = true;
                break;
            }
        }
        if (!placed) {
            rows.push({
                y: rows.length === 0 ? 0 : rows[rows.length - 1].y + rows[rows.length - 1].height + 20,
                height: rect.height,
                x: rect.width,
                items: [rect],
            });
        }
    }
    return rows;
};

/** Layout all windows according to the current mode. */
const layoutWall = (mode: LayoutMode): void => {
    const worldSurfaces = surfaces.worldKeys().map((key) => surfaces.get(key)).filter(Boolean) as Surface[];
    if (worldSurfaces.length === 0) return;

    const bounds = surfaces.worldBounds();
    const extentWidth = bounds?.width ?? 1000;
    const centerX = bounds ? bounds.x + bounds.width / 2 : 0;
    const centerY = bounds ? bounds.y - bounds.height / 2 : 0;

    switch (mode) {
        case 'grid': {
            // Current uniform pitch behavior: resize all to uniform size, then grid
            const view = renderer.getViewport?.();
            if (!view?.extent) break;
            const from = windowPositions();
            const pad = 12;
            const usableW = Math.max(1, view.extent.width - pad * 2);
            const usableH = Math.max(1, view.extent.height - pad * 2);
            const gap = 14;
            const columns = Math.max(1, Math.ceil(Math.sqrt(worldSurfaces.length)));
            const rows = Math.max(1, Math.ceil(worldSurfaces.length / columns));

            const cellW = usableW / columns;
            const cellH = usableH / rows;
            const maxCols = Math.max(12, Math.floor((cellW - gap * 2) / cellWidth(1)));
            const maxRows = Math.max(4, Math.floor((cellH - gap * 2) / cellHeight(1)));

            const left = view.center[0] - usableW / 2;
            const top = view.center[1] + usableH / 2;
            // One size for every window: a grid, not a mosaic. Cell scale stays per
            // terminal; the grid pitch is computed from the largest scale in play.
            const scale = Math.max(...worldSurfaces.map((s) => s.scale));
            const columnsFit = Math.max(12, Math.floor((cellW - gap * 2) / cellWidth(scale)));
            const rowsFit = Math.max(4, Math.floor((cellH - gap * 2) / cellHeight(scale)));
            const uniformColumns = Math.min(maxCols, columnsFit);
            const uniformRows = Math.min(maxRows, rowsFit);

            worldSurfaces.forEach((surface, index) => {
                const col = index % columns;
                const row = Math.floor(index / columns);
                const def = defOf(surface.key);
                if (!def) return;
                def.columns = uniformColumns;
                def.rows = uniformRows;
                const width = def.columns * cellWidth(def.scale);
                const height = def.rows * cellHeight(def.scale);
                const cellLeft = left + col * cellW + (cellW - width) / 2;
                const cellTop = top - row * cellH - (cellH - height) / 2;
                // World Y grows upward: the offset is the block's top-left corner.
                def.offset = [cellLeft, cellTop];
                space?.resize(def.key, def.columns, def.rows);
                const surface2 = surfaces.get(def.key);
                if (surface2) {
                    const position: [number, number, number] = [
                        cellLeft + surface2.world.width / 2,
                        cellTop - surface2.world.height / 2,
                        0,
                    ];
                    renderer.setPositions({ [`${def.key}:screen`]: position });
                }
            });
            break;
        }
        case 'shelf': {
            // Pack by width/height, wrapping at visible extent
            const rects = worldSurfaces.map((s) => ({
                key: s.key,
                width: s.world.width,
                height: s.world.height,
            }));
            const rows = shelfPack(rects, extentWidth);
            let y = bounds?.y ?? 0;
            for (const row of rows) {
                let x = bounds?.x ?? 0;
                for (const rect of row.items) {
                    const def = defOf(rect.key);
                    if (def) {
                        def.offset = [x, y + rect.height];
                        const surface = surfaces.get(def.key);
                        if (surface) {
                            const position: [number, number, number] = [
                                x + surface.world.width / 2,
                                y + surface.world.height / 2,
                                0,
                            ];
                            renderer.setPositions({ [`${def.key}:screen`]: position });
                        }
                    }
                    x += rect.width + 20;
                }
                y -= row.height + 20;
            }
            break;
        }
        case 'focus': {
            // Focused window at readable size in center, others around it
            const focusedDef = focusedKey ? defOf(focusedKey) : null;
            const focusedSurface = focusedKey ? surfaces.get(focusedKey) : null;
            const others = worldSurfaces.filter((s) => s.key !== focusedKey);

            if (focusedDef && focusedSurface) {
                // Center the focused window
                const fx = centerX - focusedSurface.world.width / 2;
                const fy = centerY + focusedSurface.world.height / 2;
                focusedDef.offset = [fx, fy];
                const position: [number, number, number] = [
                    centerX,
                    centerY,
                    0,
                ];
                renderer.setPositions({ [`${focusedKey}:screen`]: position });
            }

            // Arrange others around the focused one
            const pitchX = extentWidth / Math.max(1, Math.ceil(Math.sqrt(others.length)));
            const pitchY = pitchX * 0.6;
            others.forEach((surface, index) => {
                const col = index % Math.ceil(Math.sqrt(others.length));
                const row = Math.floor(index / Math.ceil(Math.sqrt(others.length)));
                const x = (bounds?.x ?? 0) + col * pitchX;
                const y = (bounds?.y ?? 0) - row * pitchY;
                const def = defOf(surface.key);
                if (def) {
                    def.offset = [x, y + surface.world.height];
                    const surface2 = surfaces.get(def.key);
                    if (surface2) {
                        const position: [number, number, number] = [
                            x + surface2.world.width / 2,
                            y + surface2.world.height / 2,
                            0,
                        ];
                        renderer.setPositions({ [`${def.key}:screen`]: position });
                    }
                }
            });
            break;
        }
    }
    syncSurfaces();
    relayout();
};

/** The tile button remains the grid preset (WS-5). */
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
    const list: Surface[] = defs.map((def) => {
        const [left, top] = def.offset;
        const width = def.columns * cellWidth(def.scale);
        const height = def.rows * cellHeight(def.scale);
        if (def.pinned && def.screenRect) {
            // Pinned terminal: fixed screen position, reuses the session.
            return {
                key: def.key,
                kind: 'terminal',
                label: def.title,
                home: 'screen',
                world: { x: left, y: top - height, width, height },
                screen: def.screenRect,
                columns: def.columns,
                rows: def.rows,
                scale: def.scale,
                cellW: cellWidth(def.scale),
                cellH: cellHeight(def.scale),
            };
        }
        return {
            key: def.key,
            kind: 'terminal',
            label: def.title,
            home: 'world',
            // World Y grows upward: the offset is the block's top-left corner.
            world: { x: left, y: top - height, width, height },
            columns: def.columns,
            rows: def.rows,
            scale: def.scale,
            cellW: cellWidth(def.scale),
            cellH: cellHeight(def.scale),
        };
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
zoom = mountZoom(renderer, surfaces, pxPerUnit);

/** Screen pixels per world pixel, published once per camera change for CSS. */
let screenScale = 0;
const syncScreenScale = (): void => {
    const scale = pxPerUnit();
    if (!scale || scale.sx === screenScale) return;
    screenScale = scale.sx;
    el('graph').style.setProperty('--zt-scale', String(scale.sx));
};

/**
 * Screen point → world point, derived from the renderer's own projection
 * (world origin plus unit vectors). No element measurements anywhere.
 */
const worldAt = (clientX: number, clientY: number) => {
    const origin = renderer.projectWorld?.([0, 0, 0]);
    const scale = pxPerUnit();
    if (!origin || !scale) return undefined;
    return { x: (clientX - origin.x) / scale.sx, y: (clientY - origin.y) / scale.sy };
};

const cellWidth = (scale: number): number => scale * advanceEm() * EM;
const cellHeight = (scale: number): number => scale * LEADING * EM;

/** A window's node centre at a given world offset, before the model sees it. */
const centeredAt = (def: TermDef, offset: readonly [number, number]): [number, number, number] => [
    offset[0] + (def.columns * cellWidth(def.scale)) / 2,
    offset[1] - (def.rows * cellHeight(def.scale)) / 2,
    0,
];

/** Every window's node position, for a positions-only move. */
const windowPositions = (): Record<string, [number, number, number]> =>
    Object.fromEntries(defs.map((def) => [`${def.key}:screen`, centeredAt(def, def.offset)]));

const defOf = (key: string): TermDef | undefined => defs.find((def) => def.key === key);

/** Every live node id: one matrix node per window, plus the world notes. */
const liveIDs = (): string[] => [
    ...defs.map((def) => `${def.key}:screen`),
    ...(notes?.keys() ?? []),
];

// Frame exactly the windows that exist: a stale node left in the graph would
// otherwise inflate the box and pin the camera at a too-far zoom. Insets keep
// the title bars (which sit above each surface) clear of the menubar.
const fitAll = (duration?: number): void => zoom.fitAll(liveIDs(), duration);

const fitTerminal = (key: string, duration?: number): void => zoom.fitTerminal(key, duration);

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

const makeDef = (
    key: string,
    title: string,
    columns: number,
    rows: number,
    scale: number,
    offset: [number, number],
    boot: readonly string[],
    worker = false,
    command?: string,
    cwd?: string,
    pinned = false,
): TermDef => {
    if (sessionMode === 'pty') {
        const shell = createPtySession(columns, rows, {
            ...(command ? { command } : {}),
            ...(cwd ? { cwd } : {}),
        });
        pendingReady.set(key, shell.ready);
        return {
            key,
            title,
            columns,
            rows,
            scale,
            offset,
            shell,
            kind: 'pty',
            command,
            unread: false,
            lastOutputAt: Date.now(),
            pinned,
            screenRect: undefined,
        };
    }
    return {
        key,
        title,
        columns,
        rows,
        scale,
        offset,
        shell: makeSimSession(key, columns, rows, boot, worker),
        kind: 'sim',
        unread: false,
        lastOutputAt: Date.now(),
        pinned,
        screenRect: undefined,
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

const addTerminal = (afterKey?: string): TermDef | undefined => {
    if (!space) return undefined;
    counter = nextTermNumber() + 1;
    const key = `term-${counter}`;
    const anchor = afterKey ? defOf(afterKey) : defs.at(-1);
    const offset: [number, number] = anchor
        ? [anchor.offset[0] + 90, anchor.offset[1] + 120]
        : [0, 0];
    const def = makeDef(
        key,
        `term ${counter}`,
        68,
        20,
        1,
        offset,
        BOOT_BANNER(`terminal ${counter}`),
        false,
        undefined,
        anchor?.shell.cwd?.(),
    );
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
    if (target?.closest?.('.pane-head, .pane-resize, .meta-widget, .metaframe, header'))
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
    onSettled: () => {
        saveLayout();
        frames?.refreshRects();
    },
    onAction: (key, action: FrameAction) => {
        const def = defOf(key);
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
                    const host = {
                        project: (point: readonly [number, number, number]) => renderer.projectWorld?.(point),
                        pxPerUnit: pxPerUnit,
                        worldAt: (clientX: number, clientY: number) => {
                            const origin = renderer.projectWorld?.([0, 0, 0]);
                            const scale = pxPerUnit();
                            if (!origin || !scale) return undefined;
                            return { x: (clientX - origin.x) / scale.sx, y: (clientY - origin.y) / scale.sy };
                        },
                    };
                    const screen = def.screenRect;
                    if (screen) {
                        const topLeft = host.worldAt(screen.left, screen.top);
                        const bottomRight = host.worldAt(screen.left + screen.width, screen.top + screen.height);
                        const surface = surfaces.get(def.key);
                        const cellW = surface?.cellW ?? cellWidth(def.scale);
                        const cellH = surface?.cellH ?? cellHeight(def.scale);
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
            const def = makeDef(
                entry.key,
                entry.title,
                entry.columns,
                entry.rows,
                entry.scale,
                entry.offset,
                BOOT_BANNER(entry.title),
                false,
                index === 0 ? programParam : undefined,
                entry.cwd,
                entry.pinned ?? false,
            );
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
        makeDef(
            seed.key,
            seed.title,
            seed.columns,
            seed.rows,
            seed.scale,
            seed.offset,
            seed.boot,
            seed.worker,
            index === 0 ? programParam : undefined,
            undefined,
            seed.pinned,
        ),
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
    const minimap = mountMinimap(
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
