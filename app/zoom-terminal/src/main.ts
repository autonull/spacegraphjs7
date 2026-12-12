import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import {
    el,
    parseJson,
    supports,
    type OverlayQuad,
    type RenderModel,
} from '@spacegraphjs/renderer';
import {
    mountTerminalTuiSpace,
    type TerminalCell,
    type TerminalTuiSpaceController,
} from 'spacegraphjs/terminal';
import { mountBoot } from './boot';
import { createCamera } from './camera';
import { mountChromeTheme } from './chrome-theme';
import { mountMenus } from './menus';
import { HEAD_H } from './frames';
import { mountFrameHost } from './frame-host';
import { mountLinkHover } from './link-hover';
import { mountMetaframes } from './metaframes';
import { mountPointer } from './pointer';
import { mountBars } from './bars';
import { mountShortcuts } from './shortcuts';
import { installApi } from './api';
import { mountFocus } from './focus';
import type { NotesController } from './notes';
import { mountNotesLock } from './notes-lock';
import { createSatellites } from './satellite';
import { createKeyboards } from './keyboard';
import { cellHeight, cellWidth, mountProjection } from './render';
import { mountOverlays } from './overlays';
import { mountFind } from './find';
import { createTerms, toSpaceTerminal } from './terms';
import { createGeometry } from './geometry';
import { persistLayout, zAsc, zDesc, type TermDef } from './layout';
import { areaIdAt } from './live-node';
import { createPageSink, rendererEvent } from './page-sink';
import { mountModeChip } from './mode-chip';
import { CHROME, THEME, applyTheme, type ChromeTheme } from './theme';
import { insideRect, type Rect } from './util';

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

/** Live hover affordances (the `metaframes()` surface). */
const metaframes = mountMetaframes(renderer);

const statusEl = el('status');
const liveEl = el('a11y-live');

/** The menubar line, mirrored to the polite live region for screen readers. */
const status = (text: string): void => {
    if (statusEl.textContent !== text) {
        statusEl.textContent = text;
        // One short fade per change: a cue for status, never a loop.
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
            statusEl.animate?.([{ opacity: 0.55 }, { opacity: 1 }], {
                duration: 140,
                easing: 'ease-out',
            });
    }
    if (liveEl.textContent !== text) liveEl.textContent = text;
};

mountMenus(el('menubar'));
const notesLock = mountNotesLock({
    button: el('notes-lock'),
    notes: () => notes,
    status,
});

/** The space's live views and focus seams, shared by every mount below. */
const snapshotOf = (key: string) => space?.snapshot(key);
const linesOf = (key: string) => snapshotOf(key)?.lines.map((line) => line.text);
const controllerOf = (key: string) => space?.controller(key);
const projectWorld = (point: readonly [number, number, number]) => renderer.projectWorld?.(point);
const setFocused = (key: string | undefined): void => focus.set(key);
const focusedKey = (): string | undefined => focus.key();

/** The hovered bare URL in a window (see link-hover.ts). */
const linkHover = mountLinkHover({ snapshotOf, reproject: () => reproject() });

const terms = createTerms({
    space: () => space,
    wireScreen: (def) => focus.wireScreen(def),
    setFocused,
    syncChrome: () => {
        frames?.syncChrome();
        paintMode();
    },
    saveLayout: () => saveLayout(),
    status,
    fitTerminal: (key) => fitTerminal(key),
    relayout: () => relayout(),
    viewport: () => renderer.getViewport?.(),
    onRemoved: (key) => {
        worldRects.delete(key);
        if (overlays.getSelection()?.key === key) overlays.dropSelection();
        if (focusedKey() === key) setFocused(undefined);
        // A find bar for the closed window has nothing left to search.
        if (find.refreshIfActive(key)) find.close();
        requestAnimationFrame(() => {
            frames?.syncChrome();
            paintOverlays();
        });
    },
});

const { defOf } = terms;

/** The header mode chip, painted by its module (declared after `terms`). */
const paintMode = (): void => modeChip.paint();

const modeChip = mountModeChip({ chip: el('mode'), terms, status });

/** Persist the layout (see layout.ts). */
const saveLayout = (): void => persistLayout(terms.defs);

// ---------------------------------------------------------------------------
// Sink + projection (host owns offsets; applied once in project())

const pageSink = createPageSink(renderer);

/** Model-space bounds per terminal, filled by `project()` from the row nodes. */
const worldRects = new Map<string, Rect>();

/** Set once the space is mounted: notes re-project only after that. */
let mounted = false;

const projection = mountProjection({
    defs: () => terms.defs,
    snapshotOf,
    focusedKey,
    hoverLinkOf: linkHover.of,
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
    defsDesc: () => zDesc(terms.defs),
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

const project = (): RenderModel => {
    mounted = true;
    return projection.project();
};

/** Re-project the space without waiting for a terminal to produce output. */
const reproject = (): void => {
    if (mounted) renderer.setModel(project());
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

// Camera fits (see camera.ts): everything frames through these three.
const camera = createCamera({
    renderer,
    defs: () => terms.defs,
    noteKeys: () => notes?.keys() ?? [],
});
const { fitAll, fitTerminal, fitPanel } = camera;

const onNodePointerDown = rendererEvent(renderer, 'nodePointerDown');
const onNodeClick = rendererEvent(renderer, 'nodeClick');

/** Notes stack above every terminal: a point on a note belongs to the note. */
const overNote = (point: TerminalCell): boolean => notes?.contains(point) ?? false;

/** Whether a world point is over a DOM card (matrix/note) that intercepts presses. */
const overDomSurface = (point: { x: number; y: number }): boolean =>
    overNote(point) || [...worldRects.values()].some((rect) => insideRect(point.x, point.y, rect));

/** Frame chrome, or a docked plate, at a world point: not terminal content. */
const overChrome = (point: { x: number; y: number }): boolean =>
    (frames?.chromeAt(point) ?? false) || satellites.contains(point) || keyboards.contains(point);

/** The docked-plate host both satellites share (panel, keyboard). */
const dockedHost = {
    stage,
    defOf,
    termSize: (def: TermDef) => ({
        width: def.columns * cellWidth(def.scale),
        height: def.rows * cellHeight(def.scale),
    }),
    pxPerUnit: () => pxPerUnit(),
    worldAt,
    overDom: overDomSurface,
    areaAt: (nodeId: string, point: { x: number; y: number }) => areaIdAt(renderer, nodeId, point),
    colors: CHROME,
    fontFamily: THEME.fontFamily,
    onNodePointerDown,
    onNodeClick,
    fit: (key: string) => fitPanel(key),
    status,
    settled: settleLayout,
    reproject,
};

const satellites = createSatellites({
    ...dockedHost,
    resize: (key, columns, rows) => space?.resize(key, columns, rows),
    duplicate: (key) => terms.duplicateTerminal(key),
    rename: (key) => bars.openRename(key),
    copyCwd: (key) => shortcuts.copyCwdOf(key),
});

const keyboards = createKeyboards({
    ...dockedHost,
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
    typeText: (text) => focus.typeText(text),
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
    tints: { find: tint(30), findCurrent: tint(55), findStroke: THEME.accent },
    cancelRename: () => bars.cancelRename(),
    repaint: () => paintOverlays(),
    focusIme: () => overlays.focusIme(),
    status,
});

/** Repaint the screen-space overlays: selection, find matches, IME caret. */
const paintOverlays = (): void => overlays.paintOverlays(find.paintMatches);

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
    focusedDefs: () => focus.focusedDefs(),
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
    linkAt: linkHover.at,
    setHoverLink: linkHover.set,
    overlays,
});

// ---------------------------------------------------------------------------
// Frames host

/** Frame stacking order, mirroring projection: terminals by z, notes last. */
const frameKeys = (): readonly string[] => [
    ...zAsc(terms.defs).map((def) => def.key),
    ...(notes?.keys() ?? []),
];

const frames = mountFrameHost({
    stage,
    renderer,
    colors: CHROME,
    fontFamily: THEME.fontFamily,
    keys: frameKeys,
    defOf,
    statusOf: (key) => focus.statusOf(key),
    worldRectOf: (key) => notes?.rectOf(key) ?? worldRects.get(key),
    pxPerUnit,
    worldAt,
    space: () => space,
    notes: () => notes,
    terms,
    shortcuts,
    satellites,
    keyboards,
    setFocused,
    fitPanel,
    relayout,
    saveLayout,
    syncChrome: () => frames.syncChrome(),
    status,
});

// ---------------------------------------------------------------------------
// Theme menu (live; canvas tokens, frame chrome and note cards follow)

const applyChromeTheme = (name: ChromeTheme): void => {
    const next = applyTheme(name);
    renderer.setTheme(next);
    reproject();
    frames.syncChrome();
    paintOverlays();
};

mountChromeTheme({
    minimal: el('theme-minimal'),
    friendly: el('theme-friendly'),
    apply: applyChromeTheme,
    status,
});

// ---------------------------------------------------------------------------
// Boot

const boot = async (): Promise<void> => {
    notes = await mountBoot({
        renderer,
        stage,
        terms,
        focus,
        find,
        frames: () => frames,
        space: () => space,
        program: programParam,
        args: argsParam,
        modeParam,
        projectWorld,
        worldAt,
        pxPerUnit,
        createSpace,
        reproject,
        paintOverlays,
        paintMode,
        fitAll,
        status,
        setNotes: (value) => {
            notes = value;
        },
    });
    notesLock.paint();
    installApi({
        renderer,
        space: () => space,
        metaframes: () => metaframes.active(),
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
        addNote,
    });
};

for (const [id, onClick] of [
    ['add-terminal', () => terms.addTerminal(focusedKey())],
    [
        'duplicate-terminal',
        () => {
            const key = focusedKey();
            if (key) terms.duplicateTerminal(key);
            else status('focus a terminal first — then duplicate it');
        },
    ],
    ['rename-terminal', () => bars.openRename()],
    [
        'close-terminal',
        () => {
            const key = focusedKey();
            if (key) terms.removeTerminal(key);
            else status('nothing focused to close');
        },
    ],
    ['reopen-terminal', () => terms.reopenClosed()],
    ['add-note', addNote],
    ['tile', () => terms.tileAll()],
    ['fit', () => fitAll()],
] as const)
    el<HTMLButtonElement>(id).addEventListener('click', onClick);

void boot().catch((error: unknown) => status(`mount failed: ${String(error)}`));
