import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { DEFAULT_THEME, type RenderModel, type RenderNode } from '@spacegraphjs/renderer';
import {
    defaultTokens,
    themeFromDesignTokens,
    type DesignTokens,
} from '@spacegraphjs/shared/tokens';
import type { GraphSpec } from 'spacegraphjs';
import {
    mountTerminalTuiSpace,
    terminalTuiColor,
    type TerminalSink,
    type TerminalTuiSnapshot,
    type TerminalTuiSpaceController,
} from 'spacegraphjs/terminal';
import { mountMetaframes, type MetaframeHandle } from '../../pi-repl/src/metaframe';
import { advanceEm, EM, FONT_FAMILY, LEADING } from '../../pi-repl/src/tui-render';
import { createShellApp } from './shell-app';
import { createPtySession, wheelLines } from './pty-app';
import type { TermSession } from './session';
import { mountFrames, type FrameAction, type FrameStatus, type FramesHandle } from './frames';
import { mountNotes, type NoteRect, type NotesController } from './notes';
import { createSatellites, type SatelliteAct } from './satellite';
import { createKeyboards } from './keyboard';
import {
    escapeHtml,
    findMatches,
    sanitizeSavedTerms,
    selectionOrder,
    selectionText as selectionTextOf,
    urlRuns,
    wordAt,
    type CellPoint,
    type FindMatch,
    type SavedTerm,
} from './text';
import {
    clamp,
    DEFAULT_COLUMNS,
    DEFAULT_ROWS,
    insideRect,
    keyOfNode,
    LIGHT_SCHEME,
    SURFACE,
} from './util';

/**
 * Zooming terminal: several shell TUI apps in one SpaceGraph, each framed by
 * a MetaFrame-owned plate (move head / resize corner), click-to-type routing
 * with Esc release. Layout, sim-scrollback and notes persistence are on
 * (TODO7 §1 complete) — see LAYOUT_ENABLED / RESTORE_ENABLED below.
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
const LIGHT_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
        background: '#f3f4f6',
        card: '#ffffff',
        muted: '#eceff3',
        foreground: '#20262e',
        mutedForeground: '#5f6b78',
        border: '#d9dee6',
        accent: '#5b6770',
        success: '#4d7a57',
        warning: '#8a6d2f',
        destructive: '#b35454',
        edge: '#9aa5b1',
        selection: '#1f6feb',
        ring: '#1f6feb',
        canvasText: '#20262e',
    },
};
const THEME = themeFromDesignTokens(LIGHT_SCHEME ? LIGHT_TOKENS : DARK_TOKENS, {
    defaults: { ...DEFAULT_THEME, fontSize: 13 },
    // Terminals are monospace: the theme carries the mono stack so core
    // labels and HtmlNode chrome never fall back to the sans default.
    fontFamily: FONT_FAMILY,
});

// ---------------------------------------------------------------------------
// Terminal definitions + persistence

const urlParams = new URLSearchParams(location.search);
const modeParam = urlParams.get('mode');
const programParam = urlParams.get('program') ?? undefined;
/** `?args=["-u"]` — a JSON string array, so arguments may contain spaces. */
const argsParam = ((): string[] | undefined => {
    try {
        const value: unknown = JSON.parse(urlParams.get('args') ?? 'null');
        return Array.isArray(value) && value.every((arg) => typeof arg === 'string')
            ? (value as string[])
            : undefined;
    } catch {
        return undefined;
    }
})();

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
    args?: string[];
    /** User-renamed: a program-set title must not override this. */
    titleCustom: boolean;
    /** Output arrived since this window was last focused. */
    unread: boolean;
    lastOutputAt: number;
    /** Satellite control node: a graph node beside this terminal. */
    panelOpen: boolean;
    panelSide: 'left' | 'right';
    /** On-screen keyboard satellite docked beneath this terminal. */
    keyboardOpen: boolean;
    keyboardOffset?: [number, number];
    /** World offset of the satellite from its parked spot (head-dragged). */
    panelOffset?: [number, number];
    /** Raise-on-focus stacking: higher projects and hit-tests above. */
    z: number;
};

// v2: `offset` used to be the first row's centre; it is now the matrix's
// top-left. Old saved offsets would lift every window by half its height.
const LAYOUT_KEY = 'zoom-terminal:layout-v2';

/**
 * Layout restore is ON (TODO7 §1 step 1): saved windows — grid, offset,
 * font, panel side/parking, cwd — boot back across reloads, sanitized by
 * `sanitizeSavedTerms`. Sim scrollback restore is ON too (step 3): PTY
 * sessions still relaunch fresh in their saved cwd (a PTY's `restore()`
 * is a no-op), so only sim lines are written and read back. Notes persistence
 * has its own switch in notes.ts, also on (step 2).
 */
const LAYOUT_ENABLED = true;
const RESTORE_ENABLED = true;

const loadSaved = (): SavedTerm[] | undefined => {
    try {
        // Legacy/corrupt shapes are sanitized, never trusted (see text.ts):
        // entries without a usable grid/offset are dropped, dead fields go.
        return sanitizeSavedTerms(JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null'));
    } catch {
        return undefined;
    }
};

type SeedDef = Omit<
    TermDef,
    'shell' | 'kind' | 'unread' | 'lastOutputAt' | 'z' | 'titleCustom' | 'keyboardOpen'
> & {
    readonly boot: readonly string[];
    readonly worker?: boolean;
};


const seedDefs = (): SeedDef[] => [
    {
        key: 'build',
        title: 'build',
        columns: 72,
        rows: 20,
        scale: 1,
        offset: [-660, 190],
        boot: ['zoom-shell — build host', 'type `build` to stream a build, `help` for commands'],
        panelOpen: false,
        panelSide: 'left',
    },
    {
        key: 'shell',
        title: 'shell',
        columns: 64,
        rows: 18,
        scale: 1,
        offset: [170, 260],
        boot: ['zoom-shell — main shell', 'try: ls · cd src · cat ../README.md'],
        panelOpen: false,
        panelSide: 'left',
    },
    {
        key: 'logs',
        title: 'logs',
        columns: 84,
        rows: 16,
        scale: 1,
        offset: [-600, -300],
        worker: true,
        boot: ['zoom-shell — log tail', 'worker heartbeat streams here even when you zoom away'],
        panelOpen: false,
        panelSide: 'right',
    },
    {
        key: 'notes',
        title: 'notes',
        columns: 52,
        rows: 22,
        scale: 0.9,
        offset: [280, -170],
        boot: ['zoom-shell — scratch', 'cat README.md · mkdir drafts · the frame head moves me'],
        panelOpen: false,
        panelSide: 'right',
    },
];

const defs: TermDef[] = [];
let zCounter = 0;
let space: TerminalTuiSpaceController | undefined;
let notes: NotesController | undefined;
let metaframes: MetaframeHandle | undefined;
let frames: FramesHandle | undefined;
let focusedKey: string | undefined;
/** Find-in-terminal state: absolute-history matches for one window. */
let findState:
    | {
          key: string;
          query: string;
          matches: FindMatch[];
          index: number;
      }
    | undefined;
let broadcast = false;

const renderer = new SpaceGraphRenderer();

/** The menubar line, mirrored to the polite live region for screen readers. */
const status = (text: string): void => {
    el('status').textContent = text;
    el('a11y-live').textContent = text;
};

const saveLayout = (): void => {
    if (!LAYOUT_ENABLED) return;
    try {
        localStorage.setItem(
            LAYOUT_KEY,
            JSON.stringify(
                defs.map((def) => ({
                    key: def.key,
                    title: def.title,
                    columns: def.columns,
                    rows: def.rows,
                    scale: def.scale,
                    offset: def.offset,
                    panelOpen: def.panelOpen,
                    panelSide: def.panelSide,
                    ...(def.panelOffset ? { panelOffset: def.panelOffset } : {}),
                    ...(def.command ? { command: def.command } : {}),
                    ...(def.args?.length ? { args: def.args } : {}),
                    ...(def.titleCustom ? { titleCustom: true } : {}),
                    ...(def.keyboardOpen ? { keyboardOpen: true } : {}),
                    ...(def.keyboardOffset ? { keyboardOffset: def.keyboardOffset } : {}),
                    // Scrollback lines are written only for sim sessions:
                    // PTY restore is a no-op, so its lines are never read back.
                    ...(RESTORE_ENABLED && def.kind === 'sim'
                        ? def.shell.snapshotState()
                        : { cwd: def.shell.cwd?.() }),
                })),
            ),
        );
    } catch {
        // Persistence is a convenience; the space still works in-session.
    }
};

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

/** Model-space bounds per terminal, filled by `project()` from the row nodes. */
const worldRects = new Map<string, { x: number; y: number; width: number; height: number }>();

/** The last fragments handed to `project()`: notes re-project through them. */
let lastSpecs: readonly GraphSpec[] = [];

/** One run's markup: styled spans, with `http(s)://…` runs as real links. */
const linkedRunHtml = (text: string, style: string): string => {
    const span = (part: string): string =>
        `<span${style ? ` style="${style}"` : ''}>${escapeHtml(part)}</span>`;
    const urls = urlRuns(text);
    if (!urls.length) return span(text);
    let html = '';
    let at = 0;
    for (const url of urls) {
        html += span(text.slice(at, url.start));
        html +=
            `<span${style ? ` style="${style}"` : ''}>` +
            `<a href="${escapeHtml(url.text)}" target="_blank" rel="noopener">${escapeHtml(url.text)}</a></span>`;
        at = url.end;
    }
    return html + span(text.slice(at));
};

/**
 * One node per terminal: glyphs in one text flow, cell backgrounds as exact
 * row-height rects under them. An inline background stops at the font box and
 * leaves a gap between rows; these rects are the line pitch exactly.
 */
const matrixNode = (def: TermDef, snapshot: TerminalTuiSnapshot): RenderModel['nodes'][number] => {
    const columns = snapshot.columns;
    const rows = Math.max(1, snapshot.rows.length);
    const charW = cellWidth(def.scale);
    const lineH = cellHeight(def.scale);
    const width = columns * charW;
    const height = rows * lineH;
    const [left, top] = def.offset;
    worldRects.set(def.key, { x: left, y: top - height, width, height });
    const cells: string[] = [];
    const lines: string[] = [];
    for (const row of snapshot.rows) {
        const runs: string[] = [];
        for (const run of row.runs) {
            const inverse = run.cell.inverse;
            const bg =
                terminalTuiColor(inverse ? run.cell.fg : run.cell.bg) ??
                (inverse ? 'var(--tg-fg)' : undefined);
            const runLeft = run.start * charW;
            const runWidth = (run.end - run.start) * charW;
            if (bg)
                cells.push(
                    `<i style="left:${runLeft}px;top:${row.y * lineH}px;width:${runWidth}px;height:${lineH}px;background:${bg}"></i>`,
                );
            if (run.cursor)
                cells.push(
                    `<i class="zt-cell-cursor" style="left:${runLeft}px;top:${row.y * lineH}px;width:${charW}px;height:${lineH}px"></i>`,
                );
            if (run.graphic) {
                runs.push(' '.repeat(run.end - run.start));
                continue;
            }
            const fg =
                terminalTuiColor(inverse ? run.cell.bg : run.cell.fg) ??
                (inverse ? 'var(--tg-bg)' : undefined);
            const style = [
                fg ? `color:${fg}` : undefined,
                run.cell.bold ? 'font-weight:700' : undefined,
                run.cell.dim ? 'opacity:.7' : undefined,
                run.cell.italic ? 'font-style:italic' : undefined,
                run.cell.underline ? 'text-decoration:underline' : undefined,
                run.cell.strikethrough ? 'text-decoration:line-through' : undefined,
            ]
                .filter(Boolean)
                .join(';');
            runs.push(linkedRunHtml(run.text, style));
        }
        lines.push(runs.join(''));
    }
    return {
        id: `${def.key}:screen`,
        kind: 'tui-screen',
        label: def.title,
        // The glyph layer is one pre text flow inside one node: no row box can
        // seam, alias or drift at fractional zoom.
        html:
            `<div class="zt-matrix" data-columns="${columns}" data-rows="${rows}">` +
            `<div class="zt-cells">${cells.join('')}</div>` +
            `<pre class="zt-text">${lines.join('\n')}</pre>` +
            `</div>`,
        position: [left + width / 2, top - height / 2, 0],
        size: [width, height, 1],
        interactive: true,
        shape: 'card',
        data: {
            useRawHtml: true,
            showControls: false,
            // The frame/metaframe chrome is this host's hover language;
            // the core hover overlay would duplicate it (with buttons).
            metaWidget: false,
            className: 'zt-matrix-node',
            // Opt out of HtmlNode's card minimums: the matrix is exactly its
            // own grid, and a clamped box would distort every cell.
            minWidth: 1,
            minHeight: 1,
            style: {
                borderRadius: '0',
                overflow: 'hidden',
                background: SURFACE.card,
                // Monospace compounds with the grid maths: cellWidth() measures
                // this stack, so the node must render in exactly it.
                fontFamily: FONT_FAMILY,
                // Font size is the terminal's own em, independent of its grid.
                fontSize: `${def.scale}em`,
                lineHeight: `${LEADING}`,
            },
        },
    };
};

/** Terminals in stacking order (raise-on-focus, C1): low projects first. */
const zAsc = (): TermDef[] => [...defs].sort((a, b) => a.z - b.z);
const zDesc = (): TermDef[] => [...defs].sort((a, b) => b.z - a.z);

const project = (specs: readonly GraphSpec[]): RenderModel => {
    lastSpecs = specs;
    worldRects.clear();
    const nodes: RenderNode[] = [];

    // Matrix nodes for each terminal, bottom-to-top so the raised window
    // paints (and hit-tests in the renderer's own order) above neighbours.
    if (space) {
        for (const def of zAsc()) {
            const snapshot = space?.snapshot(def.key);
            if (snapshot?.rows.length) {
                nodes.push(matrixNode(def, snapshot));
            }
        }
    }

    // Satellites are ordinary graph nodes in this same projection.
    nodes.push(...satellites.nodes(defs), ...keyboards.nodes(defs));
    const edges: RenderModel['edges'] = [...satellites.edges(defs), ...keyboards.edges(defs)];

    // Notes live in the same space: they pan, zoom and count in `fit`.
    if (notes) nodes.push(...notes.nodes());

    return {
        nodes,
        edges,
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

const cellWidth = (scale: number): number => scale * advanceEm() * EM;
const cellHeight = (scale: number): number => scale * LEADING * EM;

const defOf = (key: string): TermDef | undefined => defs.find((def) => def.key === key);

// ---------------------------------------------------------------------------
// Satellites: control nodes parked beside their terminal (see satellite.ts).

const termSizeOf = (def: TermDef): { width: number; height: number } => ({
    width: def.columns * cellWidth(def.scale),
    height: def.rows * cellHeight(def.scale),
});

const satellites = createSatellites({
    stage: el('graph'),
    defOf,
    termSize: termSizeOf,
    resize: (key, columns, rows) => space?.resize(key, columns, rows),
    duplicate: (key) => duplicateTerminal(key),
    rename: (key) => openRename(key),
    pxPerUnit: () => pxPerUnit(),
    fit: (key) => fitPanel(key),
    status,
    settled: () => {
        saveLayout();
        frames?.syncChrome();
        relayout();
    },
});

const keyboards = createKeyboards({
    stage: el('graph'),
    defOf,
    termSize: termSizeOf,
    input: (key, text) => {
        setFocused(key);
        space?.controller(key)?.input(text);
    },
    pxPerUnit: () => pxPerUnit(),
    fit: (key) => fitPanel(key),
    status,
    settled: () => {
        saveLayout();
        frames?.syncChrome();
        relayout();
    },
});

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

/** Every live node id: matrix nodes, their open satellites, and the world notes. */
const liveIDs = (): string[] => [
    ...defs.flatMap((def) => [
        `${def.key}:screen`,
        ...(def.panelOpen ? [`${def.key}:panel`] : []),
        ...(def.keyboardOpen ? [`${def.key}:keyboard`] : []),
    ]),
    ...(notes?.keys() ?? []),
];

// Frame exactly the windows that exist: a stale node left in the graph would
// otherwise inflate the box and pin the camera at a too-far zoom. Insets keep
// the title bars (which sit above each surface) clear of the menubar.
const fitAll = (): void =>
    renderer.fit(liveIDs(), { padding: 16, insets: { top: 44, right: 24, bottom: 24, left: 24 } });

const fitIds = (ids: readonly string[]): void =>
    renderer.fit(ids, { padding: 16, insets: { top: 40, right: 16, bottom: 16, left: 16 } });

const fitTerminal = (key: string): void => fitIds([`${key}:screen`]);

const fitPanel = (key: string): void => {
    const def = defOf(key);
    fitIds([
        `${key}:screen`,
        ...(def?.panelOpen ? [`${key}:panel`] : []),
        ...(def?.keyboardOpen ? [`${key}:keyboard`] : []),
    ]);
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

type MakeDef = {
    readonly key: string;
    readonly title: string;
    readonly columns: number;
    readonly rows: number;
    readonly scale: number;
    readonly offset: [number, number];
    readonly boot: readonly string[];
    readonly worker?: boolean;
    readonly command?: string;
    readonly args?: readonly string[];
    readonly titleCustom?: boolean;
    readonly keyboardOpen?: boolean;
    readonly keyboardOffset?: [number, number];
    readonly cwd?: string;
    readonly panelOpen?: boolean;
    readonly panelSide?: 'left' | 'right';
};

const makeDef = (opts: MakeDef): TermDef => {
    const isPty = sessionMode === 'pty';
    let shell: TermSession;
    if (isPty) {
        const pty = createPtySession(opts.columns, opts.rows, {
            ...(opts.command ? { command: opts.command } : {}),
            ...(opts.args?.length ? { args: [...opts.args] } : {}),
            ...(opts.cwd ? { cwd: opts.cwd } : {}),
        });
        pendingReady.set(opts.key, pty.ready);
        shell = pty;
    } else {
        shell = makeSimSession(opts.key, opts.columns, opts.rows, opts.boot, opts.worker ?? false);
    }
    return {
        key: opts.key,
        title: opts.title,
        columns: opts.columns,
        rows: opts.rows,
        scale: opts.scale,
        offset: opts.offset,
        shell,
        kind: isPty ? 'pty' : 'sim',
        command: opts.command,
        args: opts.args ? [...opts.args] : undefined,
        titleCustom: opts.titleCustom ?? false,
        keyboardOpen: opts.keyboardOpen ?? false,
        keyboardOffset: opts.keyboardOffset,
        unread: false,
        lastOutputAt: Date.now(),
        panelOpen: opts.panelOpen ?? false,
        panelSide: opts.panelSide ?? 'right',
        z: ++zCounter,
    };
};

/** Swap a failed PTY session for the simulated shell (pre-space at boot, live after). */
const swapToSim = (def: TermDef): void => {
    def.shell.dispose();
    def.kind = 'sim';
    def.shell = makeSimSession(def.key, def.columns, def.rows, BOOT_BANNER(def.title));
};

/** Note that a window produced output: it is busy now, and unread unless focused. */
const markOutput = (def: TermDef): void => {
    def.lastOutputAt = Date.now();
    if (focusedKey !== def.key) def.unread = true;
};

/** PTY sessions push screens; re-project that terminal on every push. */
const wireScreen = (def: TermDef): void => {
    // A custom program's title (vim, python, …) names its window until the
    // user renames it; after that the manual title wins. Default-shell
    // windows never adopt: shells like fish retitle on every prompt
    // (`~/proj - fish`), which would churn the window's identity. Adopt
    // once now: a title set during boot must not wait for more output.
    const adoptTitle = (): void => {
        const progTitle = def.shell.title?.();
        if (progTitle && def.command && !def.titleCustom && progTitle !== def.title)
            def.title = progTitle;
    };
    adoptTitle();
    def.shell.onScreen((cause) => {
        adoptTitle();
        // Only real output counts as activity: a scroll reply redraws the same
        // lines, and re-marking it would make every window look unread.
        if (cause === 'output') markOutput(def);
        // Output rewrites the visible cells: the selection no longer addresses
        // text the user could see, so it goes with the old screen.
        const dropped = selection?.key === def.key;
        if (dropped) dropSelection();
        space?.controller(def.key)?.refreshFromApp();
        frames?.syncChrome();
        if (findState?.key === def.key) refreshFind(false);
        // The IME follows the cursor cell, and a dropped selection must go.
        if (dropped || focusedKey === def.key || findState?.key === def.key) paintOverlays();
    });
};

/** The highest `term-N` in play, so a new window never reuses a live key. */
const nextTermNumber = (): number =>
    defs.reduce((max, def) => {
        const suffix = /^term-(\d+)$/.exec(def.key)?.[1];
        return suffix ? Math.max(max, Number(suffix)) : max;
    }, defs.length);

/** A PTY session that never came up swaps to the simulated shell. */
const adoptReady = (def: TermDef): void => {
    const ready = pendingReady.get(def.key);
    if (!ready) return;
    pendingReady.delete(def.key);
    void ready.then((ok) => {
        const live = defOf(def.key);
        if (!ok && live && space) {
            swapToSim(live);
            space.removeTerminal(def.key);
            space.addTerminal(toSpaceTerminal(live));
            status(`${def.key}: pty host unreachable — simulated shell instead`);
        }
    });
};

/** Mount a fresh def in the space: register, wire its screen, focus it.
 * Returns false (and unregisters) when the space refuses the terminal. */
const launch = (def: TermDef): boolean => {
    if (!space) return false;
    defs.push(def);
    if (!space.addTerminal(toSpaceTerminal(def))) {
        defs.splice(defs.indexOf(def), 1);
        return false;
    }
    wireScreen(def);
    adoptReady(def);
    setFocused(def.key);
    frames?.syncChrome();
    saveLayout();
    return true;
};

const addTerminal = (
    afterKey?: string,
    size?: { readonly columns?: number; readonly rows?: number },
): TermDef | undefined => {
    if (!space) return undefined;
    const n = nextTermNumber() + 1;
    const anchor = afterKey ? defOf(afterKey) : defs.at(-1);
    const def = makeDef({
        key: `term-${n}`,
        title: `term ${n}`,
        columns: size?.columns ?? DEFAULT_COLUMNS,
        rows: size?.rows ?? DEFAULT_ROWS,
        scale: 1,
        offset: anchor ? [anchor.offset[0] + 90, anchor.offset[1] + 120] : [0, 0],
        boot: BOOT_BANNER(`terminal ${n}`),
        cwd: anchor?.shell.cwd?.(),
    });
    if (!launch(def)) return undefined;
    status(`added ${def.key} — typing there now, Esc releases`);
    return def;
};

/** Clone a terminal: same cwd/grid/font/side, staggered, focused, panel shut. */
const duplicateTerminal = (key: string): TermDef | undefined => {
    if (!space) return undefined;
    const source = defOf(key);
    if (!source) return undefined;
    const def = makeDef({
        key: `term-${nextTermNumber() + 1}`,
        title: `${source.title} copy`,
        columns: source.columns,
        rows: source.rows,
        scale: source.scale,
        offset: [source.offset[0] + 90, source.offset[1] + 120],
        boot: BOOT_BANNER(`${source.title} copy`),
        command: source.command,
        args: source.args,
        titleCustom: true,
        cwd: source.shell.cwd?.(),
        panelSide: source.panelSide,
    });
    if (!launch(def)) return undefined;
    status(`duplicated ${source.title} — ${def.key} focused, typing there`);
    return def;
};

type ClosedTerm = {
    readonly key: string;
    readonly title: string;
    readonly columns: number;
    readonly rows: number;
    readonly scale: number;
    readonly offset: [number, number];
    readonly panelOpen: boolean;
    readonly panelSide: 'left' | 'right';
    readonly panelOffset?: [number, number];
    readonly command?: string;
    readonly args?: readonly string[];
    readonly titleCustom: boolean;
    readonly keyboardOpen: boolean;
    readonly keyboardOffset?: [number, number];
    readonly cwd?: string;
    readonly lines?: readonly string[];
};

const closedStack: ClosedTerm[] = [];

const reopenClosed = (): void => {
    const closed = closedStack.pop();
    if (!closed) {
        status('nothing to reopen');
        return;
    }
    if (!space) return;
    const key = defOf(closed.key) ? `term-${nextTermNumber() + 1}` : closed.key;
    const def = makeDef({
        key,
        title: closed.title,
        columns: closed.columns,
        rows: closed.rows,
        scale: closed.scale,
        offset: closed.offset,
        boot: BOOT_BANNER(closed.title),
        command: closed.command,
        args: closed.args,
        titleCustom: closed.titleCustom,
        keyboardOpen: closed.keyboardOpen,
        keyboardOffset: closed.keyboardOffset,
        cwd: closed.cwd,
        panelOpen: closed.panelOpen,
        panelSide: closed.panelSide,
    });
    if (closed.panelOffset) def.panelOffset = closed.panelOffset;
    if (!launch(def)) {
        status(`could not reopen ${closed.title}`);
        return;
    }
    // Restore after mounting: the app settles its restored lines into the
    // mounted frame (pre-mount settles are overwritten by the mount render).
    // Sim only; PTY reopen relaunches fresh in the captured cwd.
    if (RESTORE_ENABLED && def.kind === 'sim')
        def.shell.restore({ cwd: closed.cwd, lines: closed.lines });
    fitTerminal(key);
    status(
        `reopened ${def.title}${RESTORE_ENABLED ? '' : ' (fresh)'}${def.kind === 'pty' && RESTORE_ENABLED ? ' — scrollback starts fresh' : ''} — Ctrl+Shift+W closes again`,
    );
};
const removeTerminal = (key: string): void => {
    const index = defs.findIndex((def) => def.key === key);
    if (index < 0 || !space) return;
    const def = defs[index]!;
    const exited = def.shell.exited();
    // An accidental close is recoverable until the stack rolls over; a
    // program that exited on its own is gone for good.
    if (!exited) {
        const state = def.shell.snapshotState();
        closedStack.push({
            key: def.key,
            title: def.title,
            columns: def.columns,
            rows: def.rows,
            scale: def.scale,
            offset: [...def.offset] as [number, number],
            panelOpen: def.panelOpen,
            panelSide: def.panelSide,
            panelOffset: def.panelOffset,
            command: def.command,
            args: def.args,
            titleCustom: def.titleCustom,
            keyboardOpen: def.keyboardOpen,
            keyboardOffset: def.keyboardOffset,
            cwd: state.cwd ?? def.shell.cwd?.(),
            lines: state.lines,
        });
        if (closedStack.length > 10) closedStack.shift();
    }
    defs.splice(index, 1);
    def.shell.dispose();
    space.removeTerminal(key);
    worldRects.delete(key);
    if (selection?.key === key) dropSelection();
    if (focusedKey === key) {
        focusedKey = undefined;
        frames?.setFocused(undefined);
        ime.blur();
        status('camera free — click a terminal to type');
    }
    if (exited) status(`${def.title} exited — window closed`);
    else if (def.shell.disconnected?.())
        status(`${def.title} disconnected — Ctrl+Shift+Z reopens it`);
    frames?.syncChrome();
    saveLayout();
    requestAnimationFrame(() => {
        frames?.refreshRects();
        paintOverlays();
    });
};

// ---------------------------------------------------------------------------
// Tile arrangement

/**
 * Arrange every window in a grid that fits the visible world region, so one
 * `tile` never needs a camera flight to be readable. All arithmetic is in
 * model units (cell metrics and node sizes); nothing is measured on screen.
 */
const tileAll = (): void => {
    const view = renderer.getViewport?.();
    if (!view?.extent) return;
    const pad = 12;
    const usableW = Math.max(1, view.extent.width - pad * 2);
    const usableH = Math.max(1, view.extent.height - pad * 2);
    const gap = 14;
    const columns = Math.max(1, Math.ceil(Math.sqrt(defs.length)));
    const rows = Math.max(1, Math.ceil(defs.length / columns));

    const cellW = usableW / columns;
    const cellH = usableH / rows;

    const left = view.center[0] - usableW / 2;
    const top = view.center[1] + usableH / 2;
    // One size for every window: a grid, not a mosaic. Cell scale stays per
    // terminal; the grid pitch is computed from the largest scale in play, so
    // every window fits its tile.
    const scale = Math.max(...defs.map((def) => def.scale));
    const uniformColumns = Math.max(12, Math.floor((cellW - gap * 2) / cellWidth(scale)));
    const uniformRows = Math.max(4, Math.floor((cellH - gap * 2) / cellHeight(scale)));
    defs.forEach((def, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        def.columns = uniformColumns;
        def.rows = uniformRows;
        const width = def.columns * cellWidth(def.scale);
        const height = def.rows * cellHeight(def.scale);
        const cellLeft = left + column * cellW + (cellW - width) / 2;
        const cellTop = top - row * cellH - (cellH - height) / 2;
        // World Y grows upward: the offset is the block's top-left corner.
        def.offset = [cellLeft, cellTop];
        space?.resize(def.key, def.columns, def.rows);
    });
    relayout();
    saveLayout();
    status(`tiled ${defs.length} terminals`);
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
        // Raise on focus (C1): the next projection puts this surface above
        // overlapping neighbours, and hit-tests resolve in the same order.
        def.z = ++zCounter;
        // Deferred: re-projecting now would rebuild the node DOM under an
        // in-flight pointerdown and swallow the press this focus came from.
        requestAnimationFrame(() => reproject());
        // A simulated shell takes keys in its prompt part; a PTY app reads raw
        // input itself, so only the simulated one needs a focused part.
        if (def.kind === 'sim') def.shell.app.focus?.(`${def.key}-input`);
    }
    if (key) space?.focusTerminal(key);
    // The IME composes into this textarea: focus follows the typing target.
    if (key) ime.focus({ preventScroll: true });
    else ime.blur();
    frames?.setFocused(key);
    paintOverlays();
    status(
        key
            ? `typing in ${def?.title ?? key} — Esc releases${broadcast ? ' · BROADCAST on' : ''}`
            : 'camera free — click a terminal to type',
    );
};

/** Notes stack above every terminal: a point on a note belongs to the note. */
const overNote = (point: CellPoint): boolean =>
    (notes?.keys() ?? []).some((key) => {
        const rect = notes?.rectOf(key);
        return !!rect && insideRect(point.x, point.y, rect);
    });

/** Which terminal's surface holds this point (model-space test, topmost first). */
const keyAtPointer = (clientX: number, clientY: number): string | undefined => {
    const point = worldAt(clientX, clientY);
    if (!point || overNote(point)) return undefined;
    for (const def of zDesc()) {
        const rect = worldRects.get(def.key);
        if (rect && insideRect(point.x, point.y, rect)) return def.key;
    }
    return undefined;
};

/** The rendered grid of a window: its node rect divided into whole cells. */
const gridOf = (
    def: TermDef,
    rect = worldRects.get(def.key),
): { readonly columns: number; readonly rows: number } | undefined =>
    rect
        ? {
              columns: Math.max(1, Math.round(rect.width / cellWidth(def.scale))),
              rows: Math.max(1, Math.round(rect.height / cellHeight(def.scale))),
          }
        : undefined;

/** The cell a world point falls in, clamped into the rendered grid. */
const cellInRect = (
    def: TermDef,
    rect: { x: number; y: number; width: number; height: number },
    grid: { readonly columns: number; readonly rows: number },
    point: CellPoint,
): CellPoint => ({
    x: clamp(Math.floor((point.x - rect.x) / cellWidth(def.scale)), 0, grid.columns - 1),
    // World Y grows upward; rows run downward from the block's top edge.
    y: clamp(
        Math.floor((rect.y + rect.height - point.y) / cellHeight(def.scale)),
        0,
        grid.rows - 1,
    ),
});

const cellAtPointer = (event: PointerEvent | WheelEvent | MouseEvent) => {
    // Window chrome (pills, grips, notes) is not terminal content, even where
    // it floats inside a block's rect.
    const target = event.target as HTMLElement | null;
    if (
        target?.closest?.(
            '.pane-head, .pane-resize, .meta-widget, .metaframe, .zt-satellite, .zt-keyboard, header',
        )
    )
        return undefined;
    const point = worldAt(event.clientX, event.clientY);
    if (!point || overNote(point)) return undefined;
    for (const def of zDesc()) {
        const rect = worldRects.get(def.key);
        const grid = gridOf(def, rect);
        if (!rect || !grid || !insideRect(point.x, point.y, rect)) continue;
        const controller = space?.controller(def.key);
        if (!controller) return undefined;
        return { ...cellInRect(def, rect, grid, point), key: def.key, target: controller };
    }
    return undefined;
};

// ---------------------------------------------------------------------------
// Selection + composed input: the host's own pointer and IME surfaces.
// Both live in screen space over the space (selection) or at the cursor cell
// (IME), so the terminal grid stays the model's business only.

type Selection = {
    readonly key: string;
    readonly anchor: CellPoint;
    readonly focus: CellPoint;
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

/** A cell block's screen rect, from the window's model rect and grid metrics. */
const cellScreenRect = (def: TermDef, x: number, y: number, columns: number, rows: number) => {
    const rect = worldRects.get(def.key);
    if (!rect) return undefined;
    const cellW = cellWidth(def.scale);
    const cellH = cellHeight(def.scale);
    return worldRectToScreen({
        x: rect.x + x * cellW,
        y: rect.y + rect.height - (y + rows) * cellH,
        width: columns * cellW,
        height: rows * cellH,
    });
};

/** The cell under a screen point, clamped into the rendered grid. */
const cellIn = (def: TermDef, clientX: number, clientY: number): CellPoint | undefined => {
    const point = worldAt(clientX, clientY);
    const rect = worldRects.get(def.key);
    const grid = gridOf(def, rect);
    return point && rect && grid ? cellInRect(def, rect, grid, point) : undefined;
};

/** The characters a selection covers, trailing blanks trimmed as a copy would. */
const selectionText = (value: Selection): string => {
    const snap = space?.snapshot(value.key);
    return snap ? selectionTextOf(snap.lines.map((line) => line.text), value) : '';
};

/** Anchor the IME at the focused terminal's cursor cell, or hide it. */
const placeIme = (): void => {
    const def = focusedKey ? defOf(focusedKey) : undefined;
    if (!def) {
        ime.style.left = '-40px';
        ime.style.top = '-40px';
        return;
    }
    const world = worldRects.get(def.key);
    const cursor = space?.snapshot(def.key)?.cursor;
    const rect =
        (cursor ? cellScreenRect(def, cursor.x, cursor.y, 1, 1) : undefined) ??
        (world ? worldRectToScreen(world) : undefined);
    if (!rect) return;
    ime.style.left = `${rect.left}px`;
    ime.style.top = `${rect.top}px`;
    ime.style.height = `${Math.max(1, rect.height)}px`;
};

/**
 * Recompute matches for the find query over the window's kept history
 * (absolute line indices), falling back to the visible screen for sessions
 * that cannot expose history yet. Stepping to an off-screen match scrolls
 * the window to it (`ensureFindVisible`); painting maps absolute → visible.
 */
const refreshFind = (resetIndex = true): void => {
    if (!findState) return;
    if (resetIndex) findState.index = 0;
    const def = defOf(findState.key);
    if (!def) return;
    // A PTY dump round-trips; the session throttles re-requests itself.
    def.shell.requestHistory?.();
    const history = def.shell.historyLines?.();
    const viewTop = def.shell.viewTop?.() ?? 0;
    const lines =
        history ??
        (space?.snapshot(findState.key)?.lines.map((line) => line.text) ?? []);
    const found = findMatches(lines, findState.query);
    findState.matches = history
        ? found
        : found.map((match) => ({ ...match, y: match.y + viewTop }));
    if (findState.index >= findState.matches.length)
        findState.index = Math.max(0, findState.matches.length - 1);
    el('find-count').textContent = findState.query
        ? findState.matches.length
            ? `${findState.index + 1}/${findState.matches.length}`
            : '0/0'
        : '';
    if (resetIndex) ensureFindVisible();
};

/** Scroll the find window until its current match is on screen. */
const ensureFindVisible = (): void => {
    if (!findState) return;
    const def = defOf(findState.key);
    const match = findState.matches[findState.index];
    if (!def || !match || !def.shell.scroll) return;
    const top = def.shell.viewTop?.() ?? 0;
    if (match.y >= top && match.y < top + def.rows) return;
    const maxTop = top + (def.shell.history?.()?.offset ?? 0);
    const desired = clamp(match.y - (def.rows - 2), 0, maxTop);
    // Positive scroll goes back through history on both session kinds.
    def.shell.scroll(top - desired);
};

const overlayBlock = (
    className: string,
    rect: { left: number; top: number; width: number; height: number },
): void => {
    const block = document.createElement('div');
    block.className = className;
    block.style.left = `${rect.left}px`;
    block.style.top = `${rect.top}px`;
    block.style.width = `${rect.width}px`;
    block.style.height = `${rect.height}px`;
    selectionLayer.append(block);
};

const paintFindMatches = (): void => {
    if (!findState) return;
    const def = defOf(findState.key);
    if (!def) return;
    const top = def.shell.viewTop?.() ?? 0;
    findState.matches.forEach((match, i) => {
        const y = match.y - top;
        if (y < 0 || y >= def.rows) return;
        const rect = cellScreenRect(def, match.x, y, match.len, 1);
        if (rect)
            overlayBlock(
                i === findState?.index ? 'zt-find-match zt-find-current' : 'zt-find-match',
                rect,
            );
    });
};

const paintOverlays = (): void => {
    selectionLayer.replaceChildren();
    const def = selection ? defOf(selection.key) : undefined;
    const grid = def ? gridOf(def) : undefined;
    if (def && grid && selection) {
        const { from, to } = selectionOrder(selection);
        for (let y = from.y; y <= to.y; y += 1) {
            // A multi-line selection covers the tail of the first row, whole
            // middle rows, and the head of the last: reading order, not block.
            const start = y === from.y ? from.x : 0;
            const end = y === to.y ? to.x + 1 : grid.columns;
            if (end <= start) continue;
            const rect = cellScreenRect(def, start, y, end - start, 1);
            if (rect) overlayBlock('zt-selection', rect);
        }
    }
    paintFindMatches();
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

const openFind = (): void => {
    if (findState) {
        closeFind();
        return;
    }
    if (!focusedKey) {
        status('focus a terminal first — then find in it');
        return;
    }
    findState = { key: focusedKey, query: '', matches: [], index: 0 };
    const bar = el('findbar');
    const input = el<HTMLInputElement>('find-input');
    bar.hidden = false;
    input.value = '';
    refreshFind();
    paintOverlays();
    input.focus();
    input.select();
};

const closeFind = (): void => {
    if (!findState) return;
    findState = undefined;
    el('findbar').hidden = true;
    el<HTMLInputElement>('find-input').value = '';
    el('find-count').textContent = '';
    paintOverlays();
    if (focusedKey) ime.focus({ preventScroll: true });
};

const stepFind = (step: number): void => {
    if (!findState?.matches.length) return;
    const count = findState.matches.length;
    findState.index = (findState.index + step + count) % count;
    refreshFind(false);
    ensureFindVisible();
    paintOverlays();
};

// ---------------------------------------------------------------------------
// Rename prompt + shortcut help: transient screen-space tools like find.

let renameKey: string | undefined;

const openRename = (key: string = focusedKey ?? ''): void => {
    const def = key ? defOf(key) : undefined;
    if (!def) {
        status('focus a terminal first — then rename it');
        return;
    }
    closeFind();
    renameKey = def.key;
    const input = el<HTMLInputElement>('rename-input');
    el('renamebar').hidden = false;
    input.value = def.title;
    input.focus();
    input.select();
};

const closeRename = (commit = false): void => {
    if (!renameKey) return;
    const def = defOf(renameKey);
    const input = el<HTMLInputElement>('rename-input');
    const title = commit ? input.value.trim() : '';
    renameKey = undefined;
    el('renamebar').hidden = true;
    input.value = '';
    if (def && title && title !== def.title) {
        def.title = title;
        def.titleCustom = true;
        saveLayout();
        frames?.syncChrome();
        relayout();
        status(`renamed to ${title}`);
    }
    if (focusedKey) ime.focus({ preventScroll: true });
};

let helpOpen = false;

const toggleHelp = (force?: boolean): void => {
    helpOpen = force ?? !helpOpen;
    el('helpbar').hidden = !helpOpen;
    el('help-toggle').setAttribute('aria-pressed', String(helpOpen));
    if (helpOpen) status('shortcuts — Esc closes');
};

const closeHelp = (): void => toggleHelp(false);

const adjustFont = (step: number): void => {
    if (!focusedKey) {
        status('focus a terminal first — then size its font');
        return;
    }
    satellites.act(focusedKey, step > 0 ? 'font-up' : 'font-down');
};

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
    d: () => {
        if (focusedKey) duplicateTerminal(focusedKey);
    },
    r: () => openRename(),
    '?': () => toggleHelp(),
    w: closeFocused,
    n: addNote,
    b: toggleBroadcast,
    f: openFind,
    z: reopenClosed,
    k: () => {
        if (focusedKey) keyboards.toggle(focusedKey);
    },
    p: () => {
        if (focusedKey) satellites.toggle(focusedKey);
    },
    '0': fitAll,
};

const chordFor = (event: KeyboardEvent): (() => void) | undefined => {
    if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return undefined;
    if (event.key === 'ArrowRight') return () => cycleFocus(1);
    if (event.key === 'ArrowLeft') return () => cycleFocus(-1);
    if (event.code === 'Equal') return () => adjustFont(1);
    if (event.code === 'Minus') return () => adjustFont(-1);
    if (event.code === 'Slash') return () => toggleHelp();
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
        // The help card owns Esc: it closes without releasing the terminal.
        if (helpOpen && event.key === 'Escape') {
            event.preventDefault();
            closeHelp();
            return;
        }
        const chord = chordFor(event);
        if (chord) {
            event.preventDefault();
            event.stopPropagation();
            chord();
            return;
        }
        // Satellite buttons keep their keys: typing on a focused steppers
        // must not reach the shell behind it.
        if ((event.target as HTMLElement)?.closest?.('.zt-satellite, .zt-keyboard')) return;
        // The find and rename bars own their keys; chords above still apply.
        if ((event.target as HTMLElement)?.closest?.('#findbar, #renamebar')) return;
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
        if ((event.target as HTMLElement)?.closest?.('#findbar, #renamebar')) return;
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
        // A clicked link opens: focus the window, but hand the press to the
        // anchor instead of swallowing it as selection/mouse input.
        if ((event.target as HTMLElement).closest?.('.zt-text a')) return;
        const def = defOf(cell.key);
        if (!def) return;
        // A program that tracks the mouse owns the pointer; Shift (or a plain
        // shell that never asked) selects text instead of reporting a press.
        if (event.shiftKey || !def.shell.tracksMouse()) {
            const point = cellIn(def, event.clientX, event.clientY);
            if (!point) return;
            selecting = true;
            selection = {
                key: cell.key,
                // Shift extends an existing selection in the same window.
                anchor: selection?.key === cell.key ? selection.anchor : point,
                focus: point,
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
        const point = def ? cellIn(def, event.clientX, event.clientY) : undefined;
        if (!point || (point.x === selection.focus.x && point.y === selection.focus.y)) return;
        selection = { ...selection, focus: point };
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
            selection.anchor.y === selection.focus.y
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
        clearSelection();
        const direction = event.deltaY > 0 ? 'down' : 'up';
        // History first: a session that keeps scrollback owns the wheel unless
        // its program claimed it, and Shift always reaches that history even
        // when the program tracks the mouse. Scrolling never steals focus.
        const lines = wheelLines(event.deltaY, def.rows, event.shiftKey);
        if (event.shiftKey && def.shell.scroll)
            def.shell.scroll(direction === 'up' ? lines : -lines);
        else if (!def.shell.wheel?.(cell.x, cell.y, direction, lines))
            cell.target.wheelCell(cell.x, cell.y, direction);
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
    selection = {
        key: cell.key,
        anchor: { x: word.from, y: cell.y },
        focus: { x: Math.max(word.from, word.to - 1), y: cell.y },
    };
    paintOverlays();
    event.preventDefault();
});

// ---------------------------------------------------------------------------
// Frames host

/**
 * The frame's rect, projected from the window's model-space bounds.
 * `projectWorld` answers in the stage container's own coordinate space (the
 * canvas origin), which is exactly the space the frame is positioned in.
 */
const worldRectToScreen = (rect: { x: number; y: number; width: number; height: number }) => {
    const topLeft = renderer.projectWorld?.([rect.x, rect.y + rect.height, 0]);
    const bottomRight = renderer.projectWorld?.([rect.x + rect.width, rect.y, 0]);
    if (!topLeft || !bottomRight) return undefined;
    return {
        left: Math.min(topLeft.x, bottomRight.x),
        top: Math.min(topLeft.y, bottomRight.y),
        width: Math.abs(bottomRight.x - topLeft.x),
        height: Math.abs(bottomRight.y - topLeft.y),
    };
};

const noteRect = (key: string): NoteRect | undefined => notes?.rectOf(key);

/** Frame stacking order, mirroring projection: terminals by z, notes last. */
const frameKeys = (): readonly string[] => [
    ...zAsc().map((def) => def.key),
    ...(notes?.keys() ?? []),
];

frames = mountFrames({
    stage: el('graph'),
    keys: frameKeys,
    kindOf: (key) => (key.startsWith('note:') ? 'note' : 'terminal'),
    titleOf: (key) => defOf(key)?.title ?? key.replace('note:', 'note '),
    statusOf,
    sizeOf: (key) => {
        const def = defOf(key);
        return { columns: def?.columns ?? DEFAULT_COLUMNS, rows: def?.rows ?? DEFAULT_ROWS };
    },
    scaleOf: (key) => defOf(key)?.scale ?? 1,
    panelOpenOf: (key) => defOf(key)?.panelOpen ?? false,
    keyboardOpenOf: (key) => defOf(key)?.keyboardOpen ?? false,
    rectOf: (key) => {
        const note = noteRect(key);
        if (note) return worldRectToScreen(note);
        const rect = worldRects.get(key);
        return rect ? worldRectToScreen(rect) : undefined;
    },
    pxPerUnit,
    cellOf: (key) => {
        const scale = defOf(key)?.scale ?? 1;
        return { charW: cellWidth(scale), lineH: cellHeight(scale) };
    },
    noteSizeOf: (key) => {
        const note = noteRect(key);
        return { width: note?.width ?? 0, height: note?.height ?? 0 };
    },
    onGrab: (key) => {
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
        relayout();
    },
    onResize: (key, columns, rows) => {
        const def = defOf(key);
        if (!def || !space) return;
        def.columns = columns;
        def.rows = rows;
        // The program decides its own reflow; the grid box follows immediately.
        space.resize(key, columns, rows);
        relayout();
    },
    onNoteResize: (key, width, height) => notes?.resize(key, width, height),
    onScale: (key, scale) => {
        // Font size is the host's own em: no re-mount, no grid change. The
        // node box (and the world rect) regrows with it.
        const def = defOf(key);
        if (!def) return;
        def.scale = scale;
        relayout();
        status(`${def.title} font ${scale.toFixed(2)}×`);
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
            notes?.togglePin(key);
            return;
        }
        if (!def) {
            if (action === 'focus') renderer.fit([key], { padding: 48 });
            return;
        }
        if (action === 'bottom') {
            def.shell.follow?.();
            frames?.syncChrome();
            return;
        }
        if (action === 'panel') {
            satellites.toggle(key);
            return;
        }
        if (action === 'keyboard') {
            keyboards.toggle(key);
            return;
        }
        // Diving in is the gesture that wants controls at reading scale:
        // the satellite grows out of the dive. Zooming back out leaves it
        // parked in the space, shrunk with everything else.
        satellites.setOpen(key, true);
        setFocused(key);
        fitPanel(key);
    },
});

// ---------------------------------------------------------------------------
// Boot

const buildInitialDefs = (): TermDef[] => {
    const saved = LAYOUT_ENABLED ? loadSaved() : undefined;
    if (saved?.length) {
        return saved.map((entry, index) => {
            const def = makeDef({
                key: entry.key,
                title: entry.title,
                columns: entry.columns,
                rows: entry.rows,
                scale: entry.scale,
                offset: entry.offset,
                boot: BOOT_BANNER(entry.title),
                command: entry.command ?? (index === 0 ? programParam : undefined),
                args: entry.args ?? (index === 0 ? argsParam : undefined),
                titleCustom: entry.titleCustom ?? false,
                keyboardOpen: entry.keyboardOpen ?? false,
                keyboardOffset: entry.keyboardOffset,
                cwd: entry.cwd,
                panelOpen: entry.panelOpen ?? false,
                panelSide: entry.panelSide ?? 'right',
            });
            if (entry.panelOffset) def.panelOffset = entry.panelOffset;
            // A PTY session re-runs the program in the saved directory; only the
            // simulated shell can take its scrollback back (TODO7 §1 step 3).
            if (RESTORE_ENABLED && def.kind === 'sim')
                def.shell.restore({ cwd: entry.cwd, lines: entry.lines });
            return def;
        });
    }
    return seedDefs().map((seed, index) =>
        makeDef({
            key: seed.key,
            title: seed.title,
            columns: seed.columns,
            rows: seed.rows,
            scale: seed.scale,
            offset: seed.offset,
            boot: seed.boot,
            worker: seed.worker,
            command: index === 0 ? programParam : undefined,
            args: index === 0 ? argsParam : undefined,
            panelOpen: seed.panelOpen,
            panelSide: seed.panelSide,
        }),
    );
};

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
    renderer.on('viewportChange', () => {
        metaframes?.refresh();
        frames?.refreshRects();
        paintOverlays();
    });
    frames.syncChrome();
    fitAll();
    status('camera free — click a terminal to type · hover a head/corner for grips');

    // Frame rects need one frame to settle after fit.
    requestAnimationFrame(() => {
        frames?.refreshRects();
        paintOverlays();
    });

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
                controller.refreshFromApp(true);
                chrome = true;
                // A redrawn sim view moves find highlights with it (scroll).
                if (findState?.key === def.key) {
                    refreshFind(false);
                    paintOverlays();
                }
            }
            for (const text of controller.copied()) {
                navigator.clipboard?.writeText(text).catch(() => undefined);
                status(`copied: ${text.slice(0, 48)}`);
            }
            // A window whose program is gone — or whose transport died (A1) —
            // has nothing left to show: close it rather than leave a frozen
            // frame. Disconnected windows stay capturable for undo-close.
            if (def.shell.exited() || def.shell.disconnected?.()) {
                removeTerminal(def.key);
                chrome = true;
            }
        }
        if (chrome) frames?.syncChrome();
    }, 100);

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
        'panel',
        'keyboard',
        'find',
        'reopen',
        'duplicate',
        'rename',
        'links',
        'scrollback-find',
        'help',
        'disconnect',
        'raise',
        'parking',
        'motion',
        'wall',
    ];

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
        text: (key: string) =>
            (space?.snapshot(key)?.lines ?? []).map((line) => line.text).join('\n'),
        addTerminal: (size?: { columns?: number; rows?: number }) => addTerminal(undefined, size),
        duplicate: (key: string) => duplicateTerminal(key),
        rename: (key: string, title: string) => {
            const def = defOf(key);
            if (!def) return;
            def.title = title;
            def.titleCustom = true;
            saveLayout();
            frames?.syncChrome();
            relayout();
        },
        severPty: (key: string) => defOf(key)?.shell.sever?.(),
        toggleHelp: () => toggleHelp(),
        removeTerminal: (key: string) => removeTerminal(key),
        reopenClosed: () => reopenClosed(),
        closedCount: () => closedStack.length,
        fitAll: () => fitAll(),
        fitTerminal: (key: string) => fitTerminal(key),
        fitPanel: (key: string) => fitPanel(key),
        tileAll: () => tileAll(),
        setFocused: (key: string | undefined) => setFocused(key),
        notes: () => notes?.keys() ?? [],
        cwd: (key: string) => defOf(key)?.shell.cwd?.(),
        scroll: (key: string, delta: number) => defOf(key)?.shell.scroll?.(delta),
        history: (key: string) => defOf(key)?.shell.history?.(),
        status: (key: string) => statusOf(key),
        selection: () =>
            selection ? { key: selection.key, text: selectionText(selection) } : undefined,
        copy: () => copySelection(),
        capabilities,
        toggleBroadcast: () => toggleBroadcast(),
        addNote: () => addNote(),
        panels: () => satellites.openKeys(defs),
        panelOpen: (key: string) => defOf(key)?.panelOpen ?? false,
        togglePanel: (key: string) => satellites.toggle(key),
        keyboards: () => keyboards.openKeys(defs),
        keyboardOpen: (key: string) => defOf(key)?.keyboardOpen ?? false,
        toggleKeyboard: (key: string) => keyboards.toggle(key),
    };
};

el<HTMLButtonElement>('add-terminal').addEventListener('click', () => addTerminal(focusedKey));
el<HTMLButtonElement>('add-note').addEventListener('click', addNote);
el<HTMLButtonElement>('tile').addEventListener('click', tileAll);
el<HTMLButtonElement>('fit').addEventListener('click', fitAll);
el<HTMLButtonElement>('broadcast').addEventListener('click', toggleBroadcast);

const findInput = el<HTMLInputElement>('find-input');
findInput.addEventListener('input', () => {
    if (!findState) return;
    findState.query = findInput.value;
    refreshFind();
    paintOverlays();
});
findInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        event.preventDefault();
        stepFind(event.shiftKey ? -1 : 1);
    } else if (event.key === 'Escape') {
        event.preventDefault();
        closeFind();
    }
});
el<HTMLButtonElement>('find-next').addEventListener('click', () => stepFind(1));
el<HTMLButtonElement>('find-prev').addEventListener('click', () => stepFind(-1));
el<HTMLButtonElement>('find-close').addEventListener('click', closeFind);

const renameInput = el<HTMLInputElement>('rename-input');
renameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        event.preventDefault();
        closeRename(true);
    } else if (event.key === 'Escape') {
        event.preventDefault();
        closeRename(false);
    }
});
el<HTMLButtonElement>('rename-ok').addEventListener('click', () => closeRename(true));
el<HTMLButtonElement>('rename-cancel').addEventListener('click', () => closeRename(false));
el<HTMLButtonElement>('help-toggle').addEventListener('click', () => toggleHelp());

void boot().catch((error: unknown) => status(`mount failed: ${String(error)}`));
