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
import { advanceEm, EM, LEADING } from '../../pi-repl/src/tui-render';
import { createShellApp } from './shell-app';
import { createPtySession, wheelLines } from './pty-app';
import type { TermSession } from './session';
import { mountFrames, type FrameAction, type FrameStatus, type FramesHandle } from './frames';
import { mountNotes, type NoteRect, type NotesController } from './notes';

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
    /** Panel state */
    panelOpen: boolean;
    panelSide: 'left' | 'right';
    panelWidth: number;
    leading: number;
    opacity: number;
    contrast: number;
    tint: string;
    /** Whether the terminal is pinned (fixed position, no frame) */
    pinned: boolean;
    /** Wall flash setting for the panel checkbox */
    flash: boolean;
};

// v2: `offset` used to be the first row's centre; it is now the matrix's
// top-left. Old saved offsets would lift every window by half its height.
const LAYOUT_KEY = 'zoom-terminal:layout-v2';

type SavedTerm = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    cwd?: string;
    lines?: readonly string[];
    panelOpen?: boolean;
    panelSide?: 'left' | 'right';
    panelWidth?: number;
    leading?: number;
    opacity?: number;
    contrast?: number;
    tint?: string;
    pinned?: boolean;
    flash?: boolean;
};

const loadSaved = (): SavedTerm[] | undefined => {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null');
        return Array.isArray(parsed) ? (parsed as SavedTerm[]) : undefined;
    } catch {
        return undefined;
    }
};

type SeedDef = Omit<TermDef, 'shell' | 'kind' | 'unread' | 'lastOutputAt'> & {
    readonly boot: readonly string[];
    readonly worker?: boolean;
};

const PANEL_DEFAULT_FRACTION = 1 / 3;
const PANEL_GAP = 18;

const seedDefs = (): SeedDef[] => [
    {
        key: 'build',
        title: 'build',
        columns: 72,
        rows: 20,
        scale: 1,
        offset: [-660, 190],
        boot: ['zoom-shell — build host', 'type `build` to stream a build, `help` for commands'],
        panelOpen: true,
        panelSide: 'left',
        panelWidth: Math.round(72 * 9.6 * 16 * PANEL_DEFAULT_FRACTION),
        leading: 1,
        opacity: 1,
        contrast: 1,
        tint: '#16191d',
        pinned: false,
        flash: true,
    },
    {
        key: 'shell',
        title: 'shell',
        columns: 64,
        rows: 18,
        scale: 1,
        offset: [170, 260],
        boot: ['zoom-shell — main shell', 'try: ls · cd src · cat ../README.md'],
        panelOpen: true,
        panelSide: 'left',
        panelWidth: Math.round(64 * 9.6 * 16 * PANEL_DEFAULT_FRACTION),
        leading: 1,
        opacity: 1,
        contrast: 1,
        tint: '#16191d',
        pinned: false,
        flash: true,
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
        panelWidth: Math.round(84 * 9.6 * 16 * PANEL_DEFAULT_FRACTION),
        leading: 1,
        opacity: 1,
        contrast: 1,
        tint: '#16191d',
        pinned: false,
        flash: true,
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
        panelWidth: Math.round(52 * 9.6 * 16 * PANEL_DEFAULT_FRACTION),
        leading: 1,
        opacity: 1,
        contrast: 1,
        tint: '#16191d',
        pinned: false,
        flash: true,
    },
];

const defs: TermDef[] = [];
let space: TerminalTuiSpaceController | undefined;
let notes: NotesController | undefined;
let metaframes: MetaframeHandle | undefined;
let frames: FramesHandle | undefined;
let focusedKey: string | undefined;
let broadcast = false;
let counter = 0;

const renderer = new SpaceGraphRenderer();

/** The menubar line, mirrored to the polite live region for screen readers. */
const status = (text: string): void => {
    el('status').textContent = text;
    el('a11y-live').textContent = text;
};

const saveLayout = (): void => {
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
                    panelWidth: def.panelWidth,
                    leading: def.leading,
                    opacity: def.opacity,
                    contrast: def.contrast,
                    tint: def.tint,
                    pinned: def.pinned,
                    ...def.shell.snapshotState(),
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

/** A node id's owner key: `build:12` → `build`, `note:3` → `note:3`. */
const keyOfNode = (id: string): string =>
    id.startsWith('note:') ? id : id.slice(0, Math.max(0, id.lastIndexOf(':')));

/** Model-space bounds per terminal, filled by `project()` from the row nodes. */
const worldRects = new Map<string, { x: number; y: number; width: number; height: number }>();

/** The last fragments handed to `project()`: notes re-project through them. */
let lastSpecs: readonly GraphSpec[] = [];

const escapeHtml = (text: string): string =>
    text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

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
            runs.push(`<span${style ? ` style="${style}"` : ''}>${escapeHtml(run.text)}</span>`);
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
            className: 'zt-matrix-node',
            // Opt out of HtmlNode's card minimums: the matrix is exactly its
            // own grid, and a clamped box would distort every cell.
            minWidth: 1,
            minHeight: 1,
            style: {
                borderRadius: '0',
                overflow: 'hidden',
                background: '#16191d',
                // Font size is the terminal's own em, independent of its grid.
                fontSize: `${def.scale}em`,
                lineHeight: `${LEADING}`,
            },
        },
    };
};

const project = (specs: readonly GraphSpec[]): RenderModel => {
    lastSpecs = specs;
    worldRects.clear();
    const nodes: RenderNode[] = [];

    // Matrix nodes for each terminal
    if (space) {
        for (const def of defs) {
            const snapshot = space?.snapshot(def.key);
            if (snapshot?.rows.length) {
                nodes.push(matrixNode(def, snapshot));
            }
        }
    }

    // Panel nodes for terminals with open panels (not pinned)
    for (const def of defs) {
        if (def.panelOpen && !def.pinned) {
            const [left, top] = def.offset;
            const width = def.columns * cellWidth(def.scale);
            const height = def.rows * cellHeight(def.scale, def.leading);
            const panelX = def.panelSide === 'right' ? left + width + PANEL_GAP : left - PANEL_GAP - def.panelWidth;
            const panelY = top - height;
            nodes.push({
                id: `${def.key}:panel`,
                kind: 'panel',
                label: `${def.title} controls`,
                position: [panelX + def.panelWidth / 2, panelY + height / 2, 0],
                size: [def.panelWidth, height, 1],
                interactive: true,
                html: buildPanelHtml(def),
                data: {
                    useRawHtml: true,
                    showControls: false,
                },
            });
        }
    }

    // Notes live in the same space: they pan, zoom and count in `fit`.
    if (notes) nodes.push(...notes.nodes());

    return {
        nodes,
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
// Panel: graph-node control surfaces (font, grid, tint, etc.)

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
        `<label class="zt-panel-row zt-panel-check"><input type="checkbox" data-field="flash"${def.flash ? ' checked' : ''}>` +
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
    relayout();
};

// Make applyPanelField globally accessible for panel oninput handlers
(window as any).applyPanelField = applyPanelField;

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
    def.panelWidth = Math.round(def.columns * cellWidth(def.scale) * PANEL_DEFAULT_FRACTION);
    space?.resize(key, def.columns, def.rows);
    relayout();
    saveLayout();
    status(`${def.title}: size and look reset`);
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
const cellHeight = (scale: number, leading = 1): number => scale * LEADING * EM * leading;

const defOf = (key: string): TermDef | undefined => defs.find((def) => def.key === key);

/** Every live node id: one matrix node per window, plus the world notes. */
const liveIDs = (): string[] => [
    ...defs.map((def) => `${def.key}:screen`),
    ...(notes?.keys() ?? []),
];

// Frame exactly the windows that exist: a stale node left in the graph would
// otherwise inflate the box and pin the camera at a too-far zoom. Insets keep
// the title bars (which sit above each surface) clear of the menubar.
const fitAll = (): void =>
    renderer.fit(liveIDs(), { padding: 16, insets: { top: 44, right: 24, bottom: 24, left: 24 } });

const fitTerminal = (key: string): void =>
    renderer.fit([`${key}:screen`], {
        padding: 16,
        insets: { top: 40, right: 16, bottom: 16, left: 16 },
    });

const fitPanel = (key: string): void =>
    renderer.fit([`${key}:screen`, `${key}:panel`], {
        padding: 16,
        insets: { top: 40, right: 16, bottom: 16, left: 16 },
    });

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
    panelOpen = false,
    panelSide: 'left' | 'right' = 'right',
    panelWidth = Math.round(columns * 9.6 * 16 * PANEL_DEFAULT_FRACTION),
    leading = 1,
    opacity = 1,
    contrast = 1,
    tint = '#16191d',
    pinned = false,
    flash = true,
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
            panelOpen,
            panelSide,
            panelWidth,
            leading,
            opacity,
            contrast,
            tint,
            pinned,
            flash,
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
        panelOpen,
        panelSide,
        panelWidth,
        leading,
        opacity,
        contrast,
        tint,
        pinned,
        flash,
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
    def.shell.onScreen((cause) => {
        // Only real output counts as activity: a scroll reply redraws the same
        // lines, and re-marking it would make every window look unread.
        if (cause === 'output') markOutput(def);
        // Output rewrites the visible cells: the selection no longer addresses
        // text the user could see, so it goes with the old screen.
        const dropped = selection?.key === def.key;
        if (dropped) dropSelection();
        space?.controller(def.key)?.refreshFromApp();
        frames?.syncChrome();
        // The IME follows the cursor cell, and a dropped selection must go.
        if (dropped || focusedKey === def.key) paintOverlays();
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
    saveLayout();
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
    worldRects.delete(key);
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
    const maxCols = Math.max(12, Math.floor((cellW - gap * 2) / cellWidth(1)));
    const maxRows = Math.max(4, Math.floor((cellH - gap * 2) / cellHeight(1)));

    const left = view.center[0] - usableW / 2;
    const top = view.center[1] + usableH / 2;
    // One size for every window: a grid, not a mosaic. Cell scale stays per
    // terminal; the grid pitch is computed from the largest scale in play.
    const scale = Math.max(...defs.map((def) => def.scale));
    const columnsFit = Math.max(12, Math.floor((cellW - gap * 2) / cellWidth(scale)));
    const rowsFit = Math.max(4, Math.floor((cellH - gap * 2) / cellHeight(scale)));
    const uniformColumns = Math.min(maxCols, columnsFit);
    const uniformRows = Math.min(maxRows, rowsFit);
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

/** Which terminal's surface holds this point (model-space test). */
const keyAtPointer = (clientX: number, clientY: number): string | undefined => {
    const point = worldAt(clientX, clientY);
    if (!point) return undefined;
    for (const def of defs) {
        const rect = worldRects.get(def.key);
        if (!rect) continue;
        if (
            point.x >= rect.x &&
            point.x <= rect.x + rect.width &&
            point.y >= rect.y &&
            point.y <= rect.y + rect.height
        )
            return def.key;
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

const cellAtPointer = (event: PointerEvent | WheelEvent | MouseEvent) => {
    // Window chrome (pills, grips, notes) is not terminal content, even where
    // it floats inside a block's rect.
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('.pane-head, .pane-resize, .meta-widget, .metaframe, header'))
        return undefined;
    const point = worldAt(event.clientX, event.clientY);
    if (!point) return undefined;
    for (const def of defs) {
        const rect = worldRects.get(def.key);
        const grid = gridOf(def, rect);
        if (!rect || !grid) continue;
        if (
            point.x < rect.x ||
            point.x > rect.x + rect.width ||
            point.y < rect.y ||
            point.y > rect.y + rect.height
        )
            continue;
        const controller = space?.controller(def.key);
        if (!controller) return undefined;
        // World Y grows upward; rows run downward from the block's top edge.
        const x = clamp(Math.floor((point.x - rect.x) / cellWidth(def.scale)), 0, grid.columns - 1);
        const y = clamp(
            Math.floor((rect.y + rect.height - point.y) / cellHeight(def.scale)),
            0,
            grid.rows - 1,
        );
        return { x, y, key: def.key, target: controller };
    }
    return undefined;
};

// ---------------------------------------------------------------------------
// Selection + composed input: the host's own pointer and IME surfaces.
// Both live in screen space over the space (selection) or at the cursor cell
// (IME), so the terminal grid stays the model's business only.

type CellPoint = { readonly x: number; readonly y: number };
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

/** Reading order: the earlier cell is the anchor, whatever the drag order was. */
const selectionOrder = (value: Selection): { from: CellPoint; to: CellPoint } =>
    value.anchor.y < value.focus.y ||
    (value.anchor.y === value.focus.y && value.anchor.x <= value.focus.x)
        ? { from: value.anchor, to: value.focus }
        : { from: value.focus, to: value.anchor };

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
    if (!point || !rect || !grid) return undefined;
    return {
        x: clamp(Math.floor((point.x - rect.x) / cellWidth(def.scale)), 0, grid.columns - 1),
        y: clamp(
            Math.floor((rect.y + rect.height - point.y) / cellHeight(def.scale)),
            0,
            grid.rows - 1,
        ),
    };
};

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
    for (let y = from.y; y <= to.y; y += 1) {
        const text = snap.lines[y]?.text ?? '';
        const start = y === from.y ? from.x : 0;
        const end = y === to.y ? Math.max(to.x + 1, start) : text.length;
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
    '0': fitAll,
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

const frameKeys = (): readonly string[] => [
    ...defs.map((def) => def.key),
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
        return { columns: def?.columns ?? 68, rows: def?.rows ?? 20 };
    },
    scaleOf: (key) => defOf(key)?.scale ?? 1,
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
                entry.panelOpen ?? false,
                entry.panelSide ?? 'right',
                entry.panelWidth ?? Math.round(entry.columns * 9.6 * 16 * PANEL_DEFAULT_FRACTION),
                entry.leading ?? 1,
                entry.opacity ?? 1,
                entry.contrast ?? 1,
                entry.tint ?? '#16191d',
                entry.pinned ?? false,
                entry.flash ?? true,
            );
            // A PTY session re-runs the program in the saved directory; only the
            // simulated shell can take its scrollback back.
            if (def.kind === 'sim') def.shell.restore({ cwd: entry.cwd, lines: entry.lines });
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
            seed.panelOpen,
            seed.panelSide,
            seed.panelWidth,
            seed.leading,
            seed.opacity,
            seed.contrast,
            seed.tint,
            seed.pinned,
            seed.flash,
        ),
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
        addTerminal: () => addTerminal(),
        removeTerminal: (key: string) => removeTerminal(key),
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
        togglePanel: (key: string) => togglePanel(key),
        applyPanelField: (key: string, field: string, value: number) => applyPanelField(key, field as PanelField, value),
    };
};

el<HTMLButtonElement>('add-terminal').addEventListener('click', () => addTerminal(focusedKey));
el<HTMLButtonElement>('add-note').addEventListener('click', addNote);
el<HTMLButtonElement>('tile').addEventListener('click', tileAll);
el<HTMLButtonElement>('fit').addEventListener('click', fitAll);
el<HTMLButtonElement>('broadcast').addEventListener('click', toggleBroadcast);

void boot().catch((error: unknown) => status(`mount failed: ${String(error)}`));
