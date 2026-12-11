import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import type { RenderModel } from '@spacegraphjs/renderer';
import type { GraphSpec } from 'spacegraphjs';
import { MinimapPlugin } from 'spacegraphjs/plugins/MinimapPlugin';
import {
    mountTerminalTuiSpace,
    type TerminalSink,
    type TerminalTuiSpaceController,
} from 'spacegraphjs/terminal';
import { mountMetaframes, type MetaframeHandle } from '../../pi-repl/src/metaframe';
import { mountFrames, type FrameAction } from './frames';
import { mountPointer } from './pointer';
import { mountBars } from './bars';
import { mountShortcuts } from './shortcuts';
import { installApi } from './api';
import { mountFocus } from './focus';
import { mountNotes, type NoteRect, type NotesController } from './notes';
import { createSatellites } from './satellite';
import { createKeyboards } from './keyboard';
import { cellHeight, cellWidth, mountProjection } from './render';
import { mountOverlays } from './overlays';
import { mountFind } from './find';
import { bootBanner, createTerms, toSpaceTerminal } from './terms';
import { createGeometry } from './geometry';
import { loadSaved, persistLayout, seedDefs, type TermDef } from './layout';
import { THEME } from './theme';
import type { CellPoint } from './text';
import {
    copyToClipboard,
    DEFAULT_COLUMNS,
    DEFAULT_ROWS,
    insideRect,
    LIGHT_SCHEME,
    parseJson,
} from './util';

/**
 * Zooming terminal: several shell TUI apps in one SpaceGraph, each framed by
 * a MetaFrame-owned plate (move head / resize corner), click-to-type routing
 * with Esc release. Layout, sim-scrollback and notes persistence are on.
 */

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** The graph stage every host module mounts into. */
const stage = el('graph');

// ---------------------------------------------------------------------------
// Terminal definitions + persistence

const urlParams = new URLSearchParams(location.search);
const modeParam = urlParams.get('mode');
const programParam = urlParams.get('program') ?? undefined;
/** `?args=["-u"]` — a JSON string array, so arguments may contain spaces. */
const argsParam = ((): string[] | undefined => {
    const value = parseJson(urlParams.get('args'));
    return Array.isArray(value) && value.every((arg) => typeof arg === 'string')
        ? (value as string[])
        : undefined;
})();

let space: TerminalTuiSpaceController | undefined;
let notes: NotesController | undefined;
let metaframes: MetaframeHandle | undefined;

const renderer = new SpaceGraphRenderer();

const statusEl = el('status');
const liveEl = el('a11y-live');
const findBar = el('findbar');
const findInput = el<HTMLInputElement>('find-input');
const findCount = el('find-count');
const renameBar = el('renamebar');
const renameInput = el<HTMLInputElement>('rename-input');
const helpBar = el('helpbar');
const helpToggle = el('help-toggle');
const broadcastEl = el('broadcast');
const addTerminalEl = el<HTMLButtonElement>('add-terminal');
const addNoteEl = el<HTMLButtonElement>('add-note');
const tileEl = el<HTMLButtonElement>('tile');
const fitEl = el<HTMLButtonElement>('fit');
const findNextEl = el<HTMLButtonElement>('find-next');
const findPrevEl = el<HTMLButtonElement>('find-prev');
const findCloseEl = el<HTMLButtonElement>('find-close');
const findCaseEl = el<HTMLButtonElement>('find-case');
const renameOkEl = el<HTMLButtonElement>('rename-ok');
const renameCancelEl = el<HTMLButtonElement>('rename-cancel');

/** The menubar line, mirrored to the polite live region for screen readers. */
const status = (text: string): void => {
    statusEl.textContent = text;
    liveEl.textContent = text;
};

const terms = createTerms({
    space: () => space,
    wireScreen: (def) => focus.wireScreen(def),
    setFocused: (key) => focus.set(key),
    syncChrome: () => frames?.syncChrome(),
    saveLayout: () => saveLayout(),
    status,
    fitTerminal: (key) => fitTerminal(key),
    relayout: () => relayout(),
    viewport: () => renderer.getViewport?.(),
    onRemoved: (key) => {
        worldRects.delete(key);
        if (overlays.getSelection()?.key === key) overlays.dropSelection();
        if (focus.key() === key) focus.set(undefined);
        requestAnimationFrame(() => {
            frames?.refreshRects();
            paintOverlays();
        });
    },
});

const defOf = (key: string): TermDef | undefined => terms.defOf(key);

/** Persist the layout (see layout.ts). */
const saveLayout = (): void => persistLayout(terms.defs);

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

/** Terminals in stacking order (raise-on-focus, C1); direction picks paint vs hit-test order. */
const byZ = (direction: 1 | -1): TermDef[] => [...terms.defs].sort((a, b) => (a.z - b.z) * direction);
const zAsc = (): TermDef[] => byZ(1);
const zDesc = (): TermDef[] => byZ(-1);

const projection = mountProjection({
    defs: () => terms.defs,
    snapshotOf: (key) => space?.snapshot(key),
    // Satellites are ordinary graph nodes in this same projection.
    extraNodes: (list) => [
        ...satellites.nodes(list),
        ...keyboards.nodes(list),
        ...(notes?.nodes() ?? []),
    ],
    extraEdges: (list) => [...satellites.edges(list), ...keyboards.edges(list)],
    worldRects,
});

const geometry = createGeometry({
    projectWorld: (point) => renderer.projectWorld?.(point),
    worldRects,
    defsDesc: () => zDesc(),
    overNote: (point) => overNote(point),
    controllerOf: (key) => space?.controller(key),
});

const { pxPerUnit, worldAt, keyAtPointer, gridOf, cellAtPointer, cellScreenRect, cellIn, worldRectToScreen } =
    geometry;

const project = (specs: readonly GraphSpec[]): RenderModel => {
    lastSpecs = specs;
    return projection.project();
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

/** Persist the layout and re-sync chrome after a settled change. */
const settleLayout = (): void => {
    saveLayout();
    frames?.syncChrome();
    relayout();
};

const createSpace = (): void => {
    space = mountTerminalTuiSpace<RenderModel>(terms.defs.map(toSpaceTerminal), pageSink, {
        shared: {
            // A generous window keeps every row of a real screen in the
            // fragment, so the matrix is complete at any output rate.
            windowConfig: { size: 240 },
        },
        project,
        onFocus: (key) => {
            focus.set(key);
        },
    });
};


// ---------------------------------------------------------------------------
// Satellites: control nodes parked beside their terminal (see satellite.ts).

const termSizeOf = (def: TermDef): { width: number; height: number } => ({
    width: def.columns * cellWidth(def.scale),
    height: def.rows * cellHeight(def.scale),
});

const satellites = createSatellites({
    stage,
    defOf,
    termSize: termSizeOf,
    resize: (key, columns, rows) => space?.resize(key, columns, rows),
    duplicate: (key) => terms.duplicateTerminal(key),
    rename: (key) => bars.openRename(key),
    copyCwd: (key) => shortcuts.copyCwdOf(key),
    pxPerUnit: () => pxPerUnit(),
    fit: (key) => fitPanel(key),
    status,
    settled: settleLayout,
});

const keyboards = createKeyboards({
    stage,
    defOf,
    termSize: termSizeOf,
    input: (key, text) => {
        focus.set(key);
        space?.controller(key)?.input(text);
    },
    pxPerUnit: () => pxPerUnit(),
    fit: (key) => fitPanel(key),
    status,
    settled: settleLayout,
});

/** A terminal's live node ids: its matrix plus whichever docked satellites are open. */
const dockIds = (def: TermDef): string[] => [
    `${def.key}:screen`,
    ...(def.panelOpen ? [`${def.key}:panel`] : []),
    ...(def.keyboardOpen ? [`${def.key}:keyboard`] : []),
];

/** Every live node id: matrix nodes, their open satellites, and the world notes. */
const liveIDs = (): string[] => [...terms.defs.flatMap(dockIds), ...(notes?.keys() ?? [])];

// Frame exactly the windows that exist: a stale node left in the graph would
// otherwise inflate the box and pin the camera at a too-far zoom. Insets keep
// the title bars (which sit above each surface) clear of the menubar.
const fitIds = (
    ids: readonly string[],
    insets = { top: 40, right: 16, bottom: 16, left: 16 },
    // Camera flights glide (the core snaps them under reduced motion);
    // boot passes 0 so the first frame is already framed.
    duration = 0.45,
): void => renderer.fit(ids, { padding: 16, insets, duration });

const fitAll = (duration = 0.45): void =>
    fitIds(liveIDs(), { top: 44, right: 24, bottom: 24, left: 24 }, duration);

const fitTerminal = (key: string): void => fitIds([`${key}:screen`]);

const fitPanel = (key: string): void => {
    const def = defOf(key);
    fitIds(def ? dockIds(def) : [`${key}:screen`]);
};

// ---------------------------------------------------------------------------
// Terminal lifecycle lives in terms.ts (definitions, sessions, close
// paths); focus, frame status and screen wiring live in focus.ts (mounted
// below, once overlays and find exist).

/** Notes stack above every terminal: a point on a note belongs to the note. */
const overNote = (point: CellPoint): boolean =>
    (notes?.keys() ?? []).some((key) => {
        const rect = notes?.rectOf(key);
        return !!rect && insideRect(point.x, point.y, rect);
    });

// ---------------------------------------------------------------------------
// Selection geometry. The selection/IME surfaces themselves (layer, caret
// textarea, painting) live in overlays.ts; find-in-terminal lives in find.ts.

/** Selection + IME surfaces (see overlays.ts); all geometry stays with the host. */
const overlays = mountOverlays({
    stage,
    defOf,
    focusedDef: () => {
        const key = focus.key();
        return key ? defOf(key) : undefined;
    },
    gridOf: (def) => gridOf(def),
    cellRect: cellScreenRect,
    defRect: (def) => {
        const rect = worldRects.get(def.key);
        return rect ? worldRectToScreen(rect) : undefined;
    },
    snapshotOf: (key) => space?.snapshot(key),
    typeText: (text) => typeText(text),
    repaint: () => paintOverlays(),
});

/** Find-in-terminal over kept history (see find.ts); geometry stays with the host. */
const find = mountFind({
    bar: findBar,
    input: findInput,
    count: findCount,
    caseButton: findCaseEl,
    prevButton: findPrevEl,
    nextButton: findNextEl,
    closeButton: findCloseEl,
    defOf,
    focusedKey: () => focus.key(),
    screenLines: (key) => space?.snapshot(key)?.lines.map((line) => line.text),
    cellRect: cellScreenRect,
    block: (className, rect) => overlays.block(className, rect),
    repaint: () => paintOverlays(),
    focusIme: () => overlays.focusIme(),
    status,
});

/** Repaint the screen-space overlays: selection, find matches, IME caret. */
const paintOverlays = (): void => overlays.paintOverlays(() => find.paintMatches());

/** Focus, broadcast, frame status and screen wiring (see focus.ts). */
const focus = mountFocus({
    defOf,
    terms,
    space: () => space,
    overlays,
    find,
    frames: () => frames,
    reproject,
    repaint: paintOverlays,
    broadcastEl,
    status,
});

/** The sessions a paste or composed input goes to: broadcast, else the focused one. */
const focusedDefs = (): readonly TermDef[] =>
    focus.broadcastOn() ? terms.defs : terms.defs.filter((def) => def.key === focus.key());

const typeText = (text: string): void => {
    for (const def of focusedDefs()) space?.controller(def.key)?.input(text);
};

const cameraCentre = (): { x: number; y: number } => {
    const view = renderer.getViewport?.();
    return view?.center ? { x: view.center[0], y: view.center[1] } : { x: 0, y: 0 };
};

const addNote = (): void => notes?.add(cameraCentre());

// ---------------------------------------------------------------------------
// Rename prompt + shortcut help: transient screen-space tools like find.

const bars = mountBars({
    bar: renameBar,
    input: renameInput,
    okButton: renameOkEl,
    cancelButton: renameCancelEl,
    helpBar,
    helpToggle,
    defOf,
    focusedKey: () => focus.key(),
    closeFind: () => find.close(),
    focusIme: () => overlays.focusIme(),
    settled: settleLayout,
    status,
});

const adjustFont = (step: number): void => {
    const key = focus.key();
    if (!key) {
        status('focus a terminal first — then size its font');
        return;
    }
    satellites.act(key, step > 0 ? 'font-up' : 'font-down');
};

const shortcuts = mountShortcuts({
    defOf,
    focusedKey: () => focus.key(),
    broadcastOn: () => focus.broadcastOn(),
    focusedDefs,
    setFocused: (key) => focus.set(key),
    controllerOf: (key) => space?.controller(key),
    keyAtPointer,
    status,
    overlays,
    terms,
    find,
    bars,
    panel: satellites,
    keyboard: keyboards,
    adjustFont,
    addNote,
    fitAll,
    fitTerminal,
    toggleBroadcast: () => focus.toggleBroadcast(),
    noteText: (key) => notes?.textOf(key),
});
// Mouse + wheel gestures live in pointer.ts (selection, mouse reports, wheel
// history); mounted here so its stage listeners register after the docked
// satellites' and before the notes' (boot).
mountPointer({
    stage,
    defOf,
    setFocused: (key) => focus.set(key),
    cellAtPointer,
    cellIn,
    gridOf,
    linesOf: (key) => space?.snapshot(key)?.lines.map((line) => line.text),
    overlays,
});

// ---------------------------------------------------------------------------
// Frames host

/**
 * The frame's rect, projected from the window's model-space bounds.
 * `projectWorld` answers in the stage container's own coordinate space (the
 * canvas origin), which is exactly the space the frame is positioned in.
 */
const noteRect = (key: string): NoteRect | undefined => notes?.rectOf(key);

/** Frame stacking order, mirroring projection: terminals by z, notes last. */
const frameKeys = (): readonly string[] => [
    ...zAsc().map((def) => def.key),
    ...(notes?.keys() ?? []),
];

const frames = mountFrames({
    stage,
    keys: frameKeys,
    kindOf: (key) => (key.startsWith('note:') ? 'note' : 'terminal'),
    titleOf: (key) => defOf(key)?.title ?? key.replace('note:', 'note '),
    statusOf: (key) => focus.statusOf(key),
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
        if (defOf(key)) focus.set(key);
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
            if (def) terms.removeTerminal(key);
            else notes?.remove(key);
            return;
        }
        if (action === 'copy') {
            shortcuts.copyNoteText(key);
            return;
        }
        if (action === 'pin') {
            notes?.togglePin(key);
            return;
        }
        if (!def) {
            if (action === 'focus') renderer.fit([key], { padding: 48, duration: 0.45 });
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
        focus.set(key);
        fitPanel(key);
    },
});

// ---------------------------------------------------------------------------
// Boot

const buildInitialDefs = (): TermDef[] => {
    const saved = loadSaved();
    if (saved?.length) {
        return saved.map((entry, index) => {
            const def = terms.makeDef({
                ...entry,
                boot: bootBanner(entry.title),
                command: entry.command ?? (index === 0 ? programParam : undefined),
                args: entry.args ?? (index === 0 ? argsParam : undefined),
            });
            // A PTY session re-runs the program in the saved directory; only the
            // simulated shell can take its scrollback back.
            if (def.kind === 'sim') def.shell.restore({ cwd: entry.cwd, lines: entry.lines });
            return def;
        });
    }
    return seedDefs().map((seed, index) =>
        terms.makeDef({
            ...seed,
            command: index === 0 ? programParam : undefined,
            args: index === 0 ? argsParam : undefined,
        }),
    );
};

const boot = async (): Promise<void> => {
    await renderer.mount(stage, { theme: THEME, projection: '2d' });
    // The core minimap: a thumbnail overview whose drag pans this camera,
    // wheel zooms it and × collapses it to a chip. Its own guards below
    // keep the host's pointer/key routing out of its corner.
    const sg = renderer.getSpaceGraph();
    if (sg) {
        await sg.pluginManager.use(
            new MinimapPlugin({
                position: 'bottom-right',
                size: 150,
                margin: 12,
                zoom: 600,
                alpha: 0.92,
                // Theme canvas colour, so the card thumbnails read against it.
                bgColor: LIGHT_SCHEME ? 0xeceff3 : 0x0e1013,
            }),
        );
    }
    notes = mountNotes({
        stage,
        projectWorld: (point) => renderer.projectWorld?.(point),
        worldAt,
        pxPerUnit,
        onChange: () => {
            reproject();
            frames?.syncChrome();
            paintOverlays();
        },
        status,
    });
    // PTY-first unless ?mode=sim: probe the host, fall back per terminal.
    await terms.probePty(modeParam !== 'sim');
    terms.adoptInitial(buildInitialDefs());
    await terms.awaitInitialReady();
    createSpace();
    // The space was not bound during its first fragment render: project now.
    reproject();
    for (const def of terms.defs) focus.wireScreen(def);
    status(
        terms.mode() === 'pty'
            ? 'real shells via pty host — click a terminal to type'
            : 'pty host offline — simulated shells',
    );

    // Windows declare their own affordance through the surface element inside
    // each frame; row and backdrop nodes are glyph carriers and surfaces, not
    // framed targets (framing a row drew a rectangle around one line).
    metaframes = mountMetaframes(stage, {
        affordancesForNode: (id) => (id.endsWith(':bg') ? [] : undefined),
    });
    renderer.on('viewportChange', () => {
        metaframes?.refresh();
        frames?.refreshRects();
        paintOverlays();
    });
    frames.syncChrome();
    fitAll(0);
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
        for (const def of [...terms.defs]) {
            const controller = space.controller(def.key);
            if (!controller) continue;
            const ticked = def.shell.tick(now);
            const redrawn = def.shell.redrawn?.() ?? false;
            controller.advance(100);
            if (ticked) focus.markOutput(def);
            if (ticked || redrawn) {
                controller.refreshFromApp(true);
                chrome = true;
                // A redrawn sim view moves find highlights with it (scroll).
                if (find.refreshIfActive(def.key)) paintOverlays();
            }
            for (const text of controller.copied()) {
                void copyToClipboard(text);
                status(`copied: ${text.slice(0, 48)}`);
            }
            // A window whose program is gone — or whose transport died (A1) —
            // has nothing left to show: close it rather than leave a frozen
            // frame. Disconnected windows stay capturable for undo-close.
            if (def.shell.exited() || def.shell.disconnected?.()) {
                terms.removeTerminal(def.key);
                chrome = true;
            }
        }
        if (chrome) frames?.syncChrome();
    }, 100);

    installApi({
        renderer,
        space: () => space,
        metaframes: () => metaframes,
        notes: () => notes,
        terms,
        satellites,
        keyboards,
        bars,
        shortcuts,
        overlays,
        focusedKey: () => focus.key(),
        defOf,
        statusOf: (key) => focus.statusOf(key),
        setFocused: (key) => focus.set(key),
        settleLayout,
        fitAll,
        fitTerminal,
        fitPanel,
        toggleBroadcast: () => focus.toggleBroadcast(),
        addNote,
    });
};

addTerminalEl.addEventListener('click', () => terms.addTerminal(focus.key()));
addNoteEl.addEventListener('click', addNote);
tileEl.addEventListener('click', () => terms.tileAll());
fitEl.addEventListener('click', () => fitAll());

void boot().catch((error: unknown) => status(`mount failed: ${String(error)}`));
