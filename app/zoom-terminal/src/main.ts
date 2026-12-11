import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import {
    el,
    parseJson,
    storeJson,
    storedJson,
    supports,
    type OverlayQuad,
    type RendererEventMap,
    type RenderModel,
} from '@spacegraphjs/renderer';
import type { GraphSpec } from 'spacegraphjs';
import { MinimapPlugin } from 'spacegraphjs/plugins/MinimapPlugin';
import {
    mountTerminalTuiSpace,
    terminalTuiLinkAt,
    type TerminalCell,
    type TerminalLinkRange,
    type TerminalSink,
    type TerminalTuiLinkHit,
    type TerminalTuiSpaceController,
} from 'spacegraphjs/terminal';
import { createCamera } from './camera';
import { HEAD_H, mountFrames, type FrameAction } from './frames';
import { mountPointer } from './pointer';
import { mountBars } from './bars';
import { mountShortcuts } from './shortcuts';
import { installApi } from './api';
import { mountFocus } from './focus';
import { mountClock } from './clock';
import { mountNotes, type NoteRect, type NotesController } from './notes';
import { createSatellites } from './satellite';
import { createKeyboards } from './keyboard';
import { cellHeight, cellWidth, mountProjection } from './render';
import { mountOverlays } from './overlays';
import { mountFind } from './find';
import { bootBanner, createTerms, toSpaceTerminal } from './terms';
import { createGeometry } from './geometry';
import { loadSaved, persistLayout, seedDefs, type TermDef } from './layout';
import { LIGHT_SCHEME, SURFACE, THEME, type ChromeColors } from './theme';
import { insideRect, setPressed, type Rect } from './util';

/**
 * Zooming terminal: several shell TUI apps in one SpaceGraph, each framed by
 * a MetaFrame-owned plate (move head / resize corner), click-to-type routing
 * with Esc release. Layout, sim-scrollback and notes persistence are on.
 */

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

const renderer = new SpaceGraphRenderer();

/** Live backend affordance frames (window `metaframes()` surface), from renderer hover events. */
const hoverFrames = new Map<number, { id: string; areaId?: string }>();

/** The affordance a hovered node offers, when it declares one. */
const affordanceOf = (hover: { id: string; areaId?: string }): string | undefined => {
    if (hover.areaId === 'move' || hover.areaId === 'resize') return hover.areaId;
    if (hover.id.endsWith(':frame')) return hover.areaId ? 'activate' : 'move';
    if (hover.id.endsWith(':screen') || hover.id.startsWith('note:')) return 'select';
    return undefined;
};

const activeHoverFrames = (): { pointerId: number; affordance: string; key: string }[] =>
    [...hoverFrames.entries()].flatMap(([pointerId, hover]) => {
        const affordance = affordanceOf(hover);
        return affordance ? [{ pointerId, affordance, key: hover.id }] : [];
    });
renderer.on('hoverChange', ({ id, pointerId, areaId }) => {
    if (pointerId === undefined) return;
    if (id) {
        hoverFrames.set(pointerId, { id, ...(areaId !== undefined ? { areaId } : {}) });
    } else {
        hoverFrames.delete(pointerId);
    }
});

const statusEl = el('status');
const liveEl = el('a11y-live');

/** The menubar line, mirrored to the polite live region for screen readers. */
const status = (text: string): void => {
    statusEl.textContent = text;
    liveEl.textContent = text;
};

/** The space's live views and focus seams, shared by every mount below. */
const snapshotOf = (key: string) => space?.snapshot(key);
const linesOf = (key: string) => snapshotOf(key)?.lines.map((line) => line.text);
const controllerOf = (key: string) => space?.controller(key);
const projectWorld = (point: readonly [number, number, number]) => renderer.projectWorld?.(point);
const setFocused = (key: string | undefined): void => focus.set(key);
const focusedKey = (): string | undefined => focus.key();

/** The bare URL under the pointer (its segment underlines; clicks open it). */
let hoverLink: { key: string; range: TerminalLinkRange } | undefined;
const hoverLinkOf = (key: string): TerminalLinkRange | null =>
    hoverLink?.key === key ? hoverLink.range : null;

/** Whether two hovered URL segments address the same range. */
const sameLink = (
    a: { key: string; range: TerminalLinkRange } | undefined,
    b: { key: string; range: TerminalLinkRange } | undefined,
): boolean =>
    a === b ||
    (!!a &&
        !!b &&
        a.key === b.key &&
        a.range.y === b.range.y &&
        a.range.start === b.range.start &&
        a.range.end === b.range.end);

const setHoverLink = (next: { key: string; range: TerminalLinkRange } | undefined): void => {
    if (sameLink(hoverLink, next)) return;
    hoverLink = next;
    reproject();
};
const linkAt = (key: string, x: number, y: number): TerminalTuiLinkHit | undefined => {
    const snapshot = snapshotOf(key);
    return snapshot ? terminalTuiLinkAt(snapshot, x, y) : undefined;
};

/**
 * The minimap plugin instance. The header `map` button opts in, and the
 * choice survives reloads like the layout (see MINIMAP_KEY in boot).
 */
let minimap: MinimapPlugin | undefined;
const MINIMAP_KEY = 'zoom-terminal:minimap-v1';

const terms = createTerms({
    space: () => space,
    wireScreen: (def) => focus.wireScreen(def),
    setFocused,
    syncChrome: () => frames?.syncChrome(),
    saveLayout: () => saveLayout(),
    status,
    fitTerminal: (key) => fitTerminal(key),
    relayout: () => relayout(),
    viewport: () => renderer.getViewport?.(),
    onRemoved: (key) => {
        worldRects.delete(key);
        if (overlays.getSelection()?.key === key) overlays.dropSelection();
        if (focusedKey() === key) setFocused(undefined);
        requestAnimationFrame(() => {
            frames?.syncChrome();
            paintOverlays();
        });
    },
});

const defOf = (key: string): TermDef | undefined => terms.defOf(key);

/** The header mode chip: loud about real shells vs simulated fallback. */
const paintMode = (): void => {
    const chip = el('mode');
    const shell = terms.ptyShell();
    const anyPty = terms.defs.some((def) => def.kind === 'pty');
    const real = terms.mode() === 'pty' && anyPty;
    chip.dataset['mode'] = real ? 'pty' : 'sim';
    chip.textContent = real
        ? `pty · ${shell?.split('/').pop() ?? 'shell'}`
        : terms.mode() === 'pty'
          ? 'sim · pty failed'
          : 'sim';
    chip.title = real
        ? `Real shells via the PTY host (${shell ?? '$SHELL'})`
        : 'Simulated shells — the PTY host is not answering. Run `pnpm --dir app/zoom-terminal run dev` for real shells.';
};

/** Persist the layout (see layout.ts). */
const saveLayout = (): void => persistLayout(terms.defs);

// ---------------------------------------------------------------------------
// Sink + projection (host owns offsets; applied once in project())

const pageSink: TerminalSink<RenderModel> = {
    render: (model) => renderer.setModel(model),
    show: () => undefined,
    select: () => undefined,
    onNodeClick: (callback) => {
        // Frame/docked chrome clicks are frames.ts/docked.ts business;
        // forwarding them to the space would blur typing focus.
        const off = renderer.on('nodeClick', ({ id }) => {
            if (!id.endsWith(':frame') && !id.endsWith(':panel') && !id.endsWith(':keyboard'))
                callback(id);
        });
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
const worldRects = new Map<string, Rect>();

/** The last fragments handed to `project()`: notes re-project through them. */
let lastSpecs: readonly GraphSpec[] = [];

/** Terminals in stacking order (raise-on-focus, C1); direction picks paint vs hit-test order. */
const byZ = (direction: 1 | -1): TermDef[] =>
    [...terms.defs].sort((a, b) => (a.z - b.z) * direction);
const zAsc = (): TermDef[] => byZ(1);
const zDesc = (): TermDef[] => byZ(-1);

const projection = mountProjection({
    defs: () => terms.defs,
    snapshotOf,
    focusedKey,
    hoverLinkOf,
    // Satellites and frames are ordinary graph nodes in this same projection.
    extraNodes: (list) => [
        ...satellites.nodes(list),
        ...keyboards.nodes(list),
        ...(notes?.nodes() ?? []),
        ...(frames?.nodes() ?? []),
    ],
    extraEdges: (list) => [...satellites.edges(list), ...keyboards.edges(list)],
    worldRects,
});

const geometry = createGeometry({
    projectWorld,
    worldRects,
    defsDesc: () => zDesc(),
    overNote: (point) => overNote(point),
    inFrameChrome: (point) => overChrome(point),
    headHeight: HEAD_H,
    controllerOf,
});

const {
    pxPerUnit,
    worldAt,
    keyAtPointer,
    gridOf,
    cellAtPointer,
    cellWorldRect,
    cellScreenRect,
    cellIn,
    worldRectToScreen,
} = geometry;

const project = (specs: readonly GraphSpec[]): RenderModel => {
    lastSpecs = specs;
    return projection.project();
};

/** Re-project the space without waiting for a terminal to produce output. */
const reproject = (): void => {
    if (lastSpecs.length) renderer.setModel(project(lastSpecs));
};

/** Re-project the whole space (frames ride the model now, no pinning pass). */
const relayout = (): void => {
    reproject();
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
            setFocused(key);
        },
    });
};

// ---------------------------------------------------------------------------
// Satellites: control nodes parked beside their terminal (see satellite.ts).

const termSizeOf = (def: TermDef): { width: number; height: number } => ({
    width: def.columns * cellWidth(def.scale),
    height: def.rows * cellHeight(def.scale),
});

// Camera fits (see camera.ts): everything frames through these three.
const camera = createCamera({
    renderer,
    defs: () => terms.defs,
    noteKeys: () => notes?.keys() ?? [],
});
const { fitAll, fitTerminal, fitPanel } = camera;

/** Shared docked-plate wiring: chrome colours plus the press seams. */
const DOCKED_COLORS: ChromeColors = {
    panel: SURFACE.panel,
    line: SURFACE.line,
    accent: THEME.accent,
    muted: THEME.textMuted,
    text: SURFACE.text,
};

/** Renderer press/click/hover subscriptions, one adapter per event kind. */
const rendererEvent =
    <K extends keyof RendererEventMap>(event: K) =>
    (handler: (payload: RendererEventMap[K]) => void) =>
        renderer.on(event, handler);
const onNodePointerDown = rendererEvent('nodePointerDown');
const onNodeClick = rendererEvent('nodeClick');
const onNodeDoubleClick = rendererEvent('nodeDoubleClick');
const onHoverChange = rendererEvent('hoverChange');

/** Notes stack above every terminal: a point on a note belongs to the note. */
const overNote = (point: TerminalCell): boolean =>
    (notes?.keys() ?? []).some((key) => {
        const rect = notes?.rectOf(key);
        return !!rect && insideRect(point.x, point.y, rect);
    });

/** Whether a world point is over a DOM card (matrix/note) that intercepts presses. */
const overDomSurface = (point: { x: number; y: number }): boolean =>
    [...worldRects.values()].some((rect) => insideRect(point.x, point.y, rect)) || overNote(point);

/** Frame chrome, or a docked plate, at a world point: not terminal content. */
const overChrome = (point: { x: number; y: number }): boolean =>
    (frames?.chromeAt(point) ?? false) || satellites.contains(point) || keyboards.contains(point);

/** The winning plate area at a world point, resolved on the live core node. */
const dockedAreaAt = (nodeId: string, point: { x: number; y: number }): string | undefined => {
    const node = renderer.getSpaceGraph()?.graph.queryEngine.getNode(nodeId) as
        | {
              position: { x: number; y: number };
              hitAreaAt(local: { x: number; y: number }): { id: string } | undefined;
          }
        | undefined;
    return node?.hitAreaAt({ x: point.x - node.position.x, y: point.y - node.position.y })?.id;
};

/** The docked-plate host both satellites share (panel, keyboard). */
const dockedHost = () => ({
    stage,
    defOf,
    termSize: termSizeOf,
    pxPerUnit: () => pxPerUnit(),
    worldAt,
    overDom: overDomSurface,
    areaAt: dockedAreaAt,
    colors: DOCKED_COLORS,
    fontFamily: THEME.fontFamily,
    onNodePointerDown,
    onNodeClick,
    fit: (key: string) => fitPanel(key),
    status,
    settled: settleLayout,
});

const satellites = createSatellites({
    ...dockedHost(),
    resize: (key, columns, rows) => space?.resize(key, columns, rows),
    duplicate: (key) => terms.duplicateTerminal(key),
    rename: (key) => bars.openRename(key),
    copyCwd: (key) => shortcuts.copyCwdOf(key),
});

const keyboards = createKeyboards({
    ...dockedHost(),
    input: (key, text) => {
        setFocused(key);
        space?.controller(key)?.input(text);
    },
});

// ---------------------------------------------------------------------------
// Terminal lifecycle lives in terms.ts (definitions, sessions, close
// paths); focus, frame status and screen wiring live in focus.ts (mounted
// below, once overlays and find exist).

// ---------------------------------------------------------------------------
// Selection geometry. The selection/IME surfaces themselves (layer, caret
// textarea, painting) live in overlays.ts; find-in-terminal lives in find.ts.

/** Selection/find quad tints: the CSS mixes the DOM layer used, over the theme accent. */
const tint = (percent: number): string =>
    `color-mix(in srgb, ${THEME.accent} ${percent}%, transparent)`;

/** Selection + IME surfaces (see overlays.ts); all geometry stays with the host. */
const overlays = mountOverlays({
    stage,
    defOf,
    focusedDef: () => {
        const key = focusedKey();
        return key ? defOf(key) : undefined;
    },
    gridOf: (def) => gridOf(def),
    cellWorldRect,
    cellRect: cellScreenRect,
    setOverlayQuads: (quads: readonly OverlayQuad[]) => {
        if (supports(renderer.capabilities, 'overlayQuads')) renderer.setOverlayQuads?.(quads);
    },
    selectionTint: tint(26),
    defRect: (def) => {
        const rect = worldRects.get(def.key);
        return rect ? worldRectToScreen(rect) : undefined;
    },
    snapshotOf,
    typeText: (text) => typeText(text),
    repaint: () => paintOverlays(),
});

/** Find-in-terminal over kept history (see find.ts); geometry stays with the host. */
const find = mountFind({
    bar: el('findbar'),
    input: el<HTMLInputElement>('find-input'),
    count: el('find-count'),
    caseButton: el('find-case'),
    prevButton: el('find-prev'),
    nextButton: el('find-next'),
    closeButton: el('find-close'),
    defOf,
    focusedKey,
    screenLines: linesOf,
    cellWorldRect,
    quad: (quad) => overlays.quad(quad),
    tints: { find: tint(30), findCurrent: tint(55), findStroke: THEME.accent },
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
    broadcastEl: el('broadcast'),
    status,
});

/** The sessions a paste or composed input goes to: broadcast, else the focused one. */
const focusedDefs = (): readonly TermDef[] =>
    focus.broadcastOn() ? terms.defs : terms.defs.filter((def) => def.key === focusedKey());

const typeText = (text: string): void => {
    for (const def of focusedDefs()) space?.controller(def.key)?.input(text);
};

const addNote = (): void => notes?.add(camera.centre());

// ---------------------------------------------------------------------------
// Rename prompt + shortcut help: transient screen-space tools like find.

const bars = mountBars({
    bar: el('renamebar'),
    input: el<HTMLInputElement>('rename-input'),
    okButton: el('rename-ok'),
    cancelButton: el('rename-cancel'),
    helpBar: el('helpbar'),
    helpToggle: el('help-toggle'),
    defOf,
    focusedKey,
    closeFind: () => find.close(),
    focusIme: () => overlays.focusIme(),
    settled: settleLayout,
    status,
});

const adjustFont = (step: number): void => {
    const key = focusedKey();
    if (!key) {
        status('focus a terminal first — then size its font');
        return;
    }
    satellites.act(key, step > 0 ? 'font-up' : 'font-down');
};

const shortcuts = mountShortcuts({
    defOf,
    focusedKey,
    broadcastOn: () => focus.broadcastOn(),
    focusedDefs,
    setFocused,
    controllerOf,
    keyAtPointer,
    inFrameChrome: (clientX, clientY) => {
        const point = worldAt(clientX, clientY);
        return point ? overChrome(point) : false;
    },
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
    setFocused,
    cellAtPointer,
    cellIn,
    gridOf,
    linesOf,
    linkAt,
    setHoverLink,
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
    defOf,
    statusOf: (key) => focus.statusOf(key),
    worldRectOf: (key) => noteRect(key) ?? worldRects.get(key),
    pxPerUnit,
    worldAt,
    colors: DOCKED_COLORS,
    fontFamily: THEME.fontFamily,
    onNodePointerDown,
    onNodeClick,
    onNodeDoubleClick,
    onHoverChange,
    applyFrameNodes: (changedNodes, removedIds) => {
        renderer.applyPatch?.({
            nodes: { added: [], removed: removedIds, changed: changedNodes },
            edges: { added: [], removed: [], changed: [] },
        });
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
        // Titlebar font steppers take the satellite's own path (settle+status).
        if (action === 'font-down' || action === 'font-up') {
            satellites.act(key, action);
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
        // Zoom-to only frames the window (and focuses it for typing);
        // opening the control satellite is the ⚙ head button's job alone.
        setFocused(key);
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
    await renderer.mount(stage, { theme: THEME, projection: '2d', a11yMirror: true });
    // The core minimap: a thumbnail overview whose drag pans this camera,
    // wheel zooms it and × collapses it to a chip. Its own guards below
    // keep the host's pointer/key routing out of its corner.
    const sg = renderer.getSpaceGraph();
    if (sg) {
        // Off unless the header `map` opted in before (it also spends a
        // second scene pass per throttled tick whenever it is on).
        const enabled = storedJson(MINIMAP_KEY) === true;
        minimap = new MinimapPlugin({
            position: 'bottom-right',
            size: 150,
            margin: 12,
            zoom: 600,
            alpha: 0.92,
            enabled,
            // Theme canvas colour, so the card thumbnails read against it.
            bgColor: LIGHT_SCHEME ? 0xeceff3 : 0x0e1013,
        });
        await sg.pluginManager.use(minimap);
        setPressed(el('minimap-toggle'), enabled);
    }
    notes = mountNotes({
        stage,
        projectWorld,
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
    paintMode();
    createSpace();
    // The space was not bound during its first fragment render: project now.
    reproject();
    for (const def of terms.defs) focus.wireScreen(def);
    status(
        terms.mode() === 'pty'
            ? 'real shells via pty host — click a terminal to type'
            : 'pty host offline — simulated shells',
    );

    // Affordance outlines are backend-drawn from declared affordances
    // (matrices select, frames move/resize/activate areas, notes select);
    // backdrop/row nodes declare nothing and stay unframed.
    renderer.on('viewportChange', () => {
        paintOverlays();
    });
    frames.syncChrome();
    fitAll(0);
    status('camera free — click a terminal to type · hover a head/corner for grips');

    requestAnimationFrame(() => {
        paintOverlays();
    });

    mountClock({
        terms,
        space: () => space,
        find,
        frames: () => frames,
        markOutput: (def) => focus.markOutput(def),
        repaint: paintOverlays,
        status,
    });
    installApi({
        renderer,
        space: () => space,
        metaframes: () => activeHoverFrames(),
        notes: () => notes,
        terms,
        satellites,
        keyboards,
        bars,
        shortcuts,
        overlays,
        frames,
        focusedKey,
        defOf,
        statusOf: (key) => focus.statusOf(key),
        setFocused,
        settleLayout,
        fitAll,
        fitTerminal,
        fitPanel,
        toggleBroadcast: () => focus.toggleBroadcast(),
        addNote,
    });
};

for (const [id, onClick] of [
    ['add-terminal', () => terms.addTerminal(focusedKey())],
    ['add-note', addNote],
    ['tile', () => terms.tileAll()],
    ['fit', () => fitAll()],
] as const)
    el<HTMLButtonElement>(id).addEventListener('click', onClick);

el<HTMLButtonElement>('minimap-toggle').addEventListener('click', () => {
    if (!minimap) return;
    const on = !minimap.settings.enabled;
    minimap.setEnabled(on);
    setPressed(el('minimap-toggle'), on);
    storeJson(MINIMAP_KEY, on);
});

void boot().catch((error: unknown) => status(`mount failed: ${String(error)}`));
