import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { el, supports, type OverlayQuad, type RenderModel } from '@spacegraphjs/renderer';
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
import { createCommands } from './commands';
import { mountPalette, type Palette } from './palette';
import { mountProfiles } from './profiles';
import { mountShortcuts } from './shortcuts';
import { guideQuads, type SnapGuide, type SnapTolerance } from './snap';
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
import { createHistory } from './history';
import { persistLayout, savedTermOf, zAsc, zDesc, type TermDef } from './layout';
import { areaIdAt } from './live-node';
import { createPageSink, rendererEvent, zoomBand } from './page-sink';
import { measureDefsDesc, measureHoverLink, measureProjection } from './stats';
import { mountModeChip } from './mode-chip';
import { mountNotifications } from './notify';
import { permalinkOf } from './permalink';
import { mountShell } from './shell-pwa';
import { CHROME, THEME, applyTheme, type ChromeTheme } from './theme';
import { insideAnyRect, insideRect, needFocus, type Rect } from './util';
import { wall, type Note, type SavedTerm } from './workspace';
import { mountWorkspaceMenu } from './workspace-menu';

/**
 * Zooming terminal: several shell TUI apps in one SpaceGraph, each framed by
 * a MetaFrame-owned plate (move head / resize corner), click-to-type routing
 * with Esc release. Layout, sim-scrollback and notes persistence are on.
 */

/** The graph stage every host module mounts into. */
const stage = el('graph');

// ---------------------------------------------------------------------------
// Terminal definitions + persistence

let space: TerminalTuiSpaceController | undefined;
let notes: NotesController | undefined;

const renderer = new SpaceGraphRenderer();

/** Live hover affordances (the `metaframes()` surface). */
const metaframes = mountMetaframes(renderer);

const statusEl = el('status');
const liveEl = el('a11y-live');

/** Say something to screen readers without rewriting the menubar hint. */
const announce = (text: string): void => {
    if (liveEl.textContent !== text) liveEl.textContent = text;
};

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
    announce(text);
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

/** The one host seam object every mount spreads beside its own config. */
const seams = {
    defs: (): readonly TermDef[] => terms.defs,
    defOf: (key: string): TermDef | undefined => terms.defOf(key),
    focusedKey,
    setFocused,
    rememberCamera: (): void => camera.remember(),
    status,
    space: () => space,
    reproject: (): void => reproject(),
    fitAll: (): void => camera.fitAll(),
    fitTerminal: (key: string): void => camera.fitTerminal(key),
    fitPanel: (key: string): void => camera.fitPanel(key),
    fitNote: (key: string): void => camera.fitNote(key),
    settled: (): void => settleLayout(),
    saveLayout: (): void => saveLayout(),
    relayout: (): void => relayout(),
};

/** Run an action on the focused window; say what needs one when none is focused. */
const withFocused = (action: string, fn: (key: string) => void): void => {
    const key = focusedKey();
    if (key) fn(key);
    else needFocus(status, action);
};

/** The hovered bare URL in a window (see link-hover.ts). */
const linkHover = mountLinkHover({ snapshotOf, reproject: () => reproject() });

const terms = createTerms({
    ...seams,
    wireScreen: (def) => focus.wireScreen(def),
    syncChrome: () => {
        frames?.syncChrome();
        modeChip.paint();
    },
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

/** Unread windows notify a hidden tab (see notify.ts); the focused one never does. */
const notifications = mountNotifications({
    toggle: el<HTMLButtonElement>('notifications-toggle'),
    unreadTitles: () =>
        terms.defs.filter((def) => def.unread && def.key !== focusedKey()).map((def) => def.title),
    status,
});

/** One layout snapshot: windows, notes and focus; text stays out of it. */
type LayoutState = {
    readonly terms: readonly SavedTerm[];
    readonly notes: readonly Note[];
    readonly focused?: string;
};
const captureLayout = (): LayoutState => {
    const focused = focusedKey();
    return {
        terms: terms.layoutOf(),
        notes: notes?.snapshot() ?? [],
        ...(focused ? { focused } : {}),
    };
};
/** The layout a commit compares: placement and existence, never text. */
const layoutSignature = (state: LayoutState): string =>
    JSON.stringify({
        terms: state.terms.map(
            ({
                key,
                offset,
                columns,
                rows,
                scale,
                panelOpen,
                panelSide,
                panelOffset,
                keyboardOpen,
                keyboardOffset,
            }) => [
                key,
                offset,
                columns,
                rows,
                scale,
                panelOpen,
                panelSide,
                panelOffset,
                keyboardOpen,
                keyboardOffset,
            ],
        ),
        notes: state.notes.map(({ id, target, data }) => [
            id,
            target,
            data.x,
            data.y,
            data.width,
            data.height,
            data.pinned,
            data.anchor,
        ]),
        focused: state.focused,
    });
const layoutHistory = createHistory(captureLayout, { max: 50, signature: layoutSignature });
/** A restore must not record itself: every write here is history-driven. */
let restoring = false;

const modeChip = mountModeChip({ chip: el('mode'), terms, status });

/** Persist the layout (see layout.ts): every write is one history commit. */
const saveLayout = (): void => {
    persistLayout(terms.defs);
    if (!restoring) layoutHistory.commit();
};

/** Persist everything live before a document operation reads it back. */
const saveNow = (): void => {
    saveLayout();
    notes?.flush();
    wall.flush();
};
/** Put one layout snapshot back: placement, existence and notes. */
const applyLayoutState = (state: LayoutState): void => {
    restoring = true;
    try {
        terms.restoreLayout(state.terms);
        notes?.restore(state.notes);
        setFocused(state.focused);
        relayout();
        frames?.syncChrome();
        saveNow();
    } finally {
        restoring = false;
    }
};
const undoLayout = (): void => {
    const state = layoutHistory.undo();
    if (!state) return status('nothing to undo');
    applyLayoutState(state);
    status('undid the last layout change');
};
const redoLayout = (): void => {
    const state = layoutHistory.redo();
    if (!state) return status('nothing to redo');
    applyLayoutState(state);
    status('redid the layout change');
};
const back = (): void => {
    if (camera.back()) status('back to the previous view');
    else status('no earlier view');
};
/** Esc released the keyboard: the camera owns undo, fit and back. */
const cameraMode = (event: KeyboardEvent): boolean => {
    if (event.altKey || event.metaKey) return false;
    if (event.ctrlKey) {
        if (event.code !== 'KeyZ') return false;
        // No redo means Ctrl+Shift+Z is still the reopen chord; only a
        // pending redo makes it the camera's. The undo key stays dead when
        // there is nothing to undo, so it cannot swallow a program key.
        if (event.shiftKey) {
            if (!layoutHistory.canRedo()) return false;
            redoLayout();
            return true;
        }
        if (!layoutHistory.canUndo()) return false;
        undoLayout();
        return true;
    }
    if (event.key === 'f') {
        const key = focus.last();
        if (key && defOf(key)) fitTerminal(key);
        else fitAll();
        return true;
    }
    if (event.key === 'F') {
        fitAll();
        return true;
    }
    if (event.key === 'Backspace') {
        back();
        return true;
    }
    return false;
};

// ---------------------------------------------------------------------------
// Sink + projection (host owns offsets; applied once in project())

const pageSink = createPageSink(renderer);

/** Model-space bounds per terminal, filled by `project()` from the row nodes. */
const worldRects = new Map<string, Rect>();

/** Set once the space is mounted: notes re-project only after that. */
let mounted = false;

const projection = mountProjection({
    ...seams,
    snapshotOf,
    hoverLinkOf: linkHover.of,
    // Satellites and frames are ordinary graph nodes in this same projection.
    extraNodes: (list) => [
        ...satellites.nodes(list),
        ...keyboards.nodes(list),
        ...(notes?.nodes(terms.defs.length) ?? []),
        ...(frames?.nodes() ?? []),
    ],
    extraEdges: (list) => [...satellites.edges(list), ...keyboards.edges(list)],
    worldRects,
});

const geometry = createGeometry({
    projectWorld,
    worldRects,
    defsDesc: () => measureDefsDesc(() => zDesc(terms.defs)),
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
    return measureProjection(() => projection.project());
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
const { fitAll, fitTerminal, fitPanel, fitNote } = camera;

const onNodePointerDown = rendererEvent(renderer, 'nodePointerDown');
const onNodeClick = rendererEvent(renderer, 'nodeClick');

/** Notes stack above every terminal: a point on a note belongs to the note. */
const overNote = (point: TerminalCell): boolean => notes?.contains(point) ?? false;

/** Whether a world point is over a DOM card (matrix/note) that intercepts presses. */
const overDomSurface = (point: { x: number; y: number }): boolean =>
    overNote(point) || insideAnyRect(point.x, point.y, worldRects.values());

/** Frame chrome, or a docked plate, at a world point: not terminal content. */
const overChrome = (point: { x: number; y: number }): boolean =>
    (frames?.chromeAt(point) ?? false) || satellites.contains(point) || keyboards.contains(point);

/** The docked-plate host both satellites share (panel, keyboard). */
const dockedHost = {
    ...seams,
    stage,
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
/** Live snap guides for the window drag (see snap.ts): world lines. */
let guides: readonly SnapGuide[] = [];
/** 8 screen pixels in world units on each axis, for the snap. */
const snapTolerance = (): SnapTolerance => {
    const scale = pxPerUnit();
    return scale
        ? {
              x: 8 / Math.max(1e-9, Math.abs(scale.sx)),
              y: 8 / Math.max(1e-9, Math.abs(scale.sy)),
          }
        : { x: 0, y: 0 };
};
/** Every box a dragged window or note snaps to: the rest of the space. */
const snapTargets = (key: string): readonly Rect[] => [
    ...terms.defs.flatMap((def) => {
        const rect = worldRects.get(def.key);
        return def.key === key || !rect ? [] : [rect];
    }),
    ...(notes?.keys() ?? []).flatMap((note) => {
        const rect = notes?.rectOf(note);
        return note === key || !rect ? [] : [rect];
    }),
];
/** The guides as overlay quads, one screen pixel wide. */
const guideQuadsOf = (): readonly OverlayQuad[] => {
    const scale = pxPerUnit();
    if (!scale || !guides.length) return [];
    const thickness = 1 / Math.max(Math.abs(scale.sx), Math.abs(scale.sy));
    return guideQuads(guides, thickness, tint(72));
};
const setGuides = (next: readonly SnapGuide[]): void => {
    if (next === guides) return;
    guides = next;
    paintOverlays();
};

/** Selection + IME surfaces (see overlays.ts); all geometry stays with the host. */
const overlays = mountOverlays({
    ...seams,
    stage,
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
    guideQuads: guideQuadsOf,
    tint,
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
    ...seams,
    bar: el('findbar'),
    input: el<HTMLInputElement>('find-input'),
    count: el('find-count'),
    caseButton: el('find-case'),
    prevButton: el('find-prev'),
    nextButton: el('find-next'),
    closeButton: el('find-close'),
    screenLines: linesOf,
    cellWorldRect,
    tint,
    cancelRename: () => bars.cancelRename(),
    repaint: () => paintOverlays(),
    focusIme: () => overlays.focusIme(),
});

/** Repaint the screen-space overlays: selection, find matches, IME caret. */
const paintOverlays = (): void => overlays.paintOverlays(find.paintMatches);

/** Focus, broadcast, frame status and screen wiring (see focus.ts). */
const focus = mountFocus({
    ...seams,
    terms,
    overlays,
    find,
    frames: () => frames,
    reproject,
    repaint: paintOverlays,
    broadcastEl: el('broadcast'),
    announce,
    notify: () => notifications.output(),
});

const addNote = (): void => notes?.add(camera.centre());

// ---------------------------------------------------------------------------
// Rename prompt + shortcut help: transient screen-space tools like find.

const bars = mountBars({
    ...seams,
    bar: el('renamebar'),
    input: el<HTMLInputElement>('rename-input'),
    okButton: el('rename-ok'),
    cancelButton: el('rename-cancel'),
    helpBar: el('helpbar'),
    helpToggle: el('help-toggle'),
    closeFind: () => find.close(),
    focusIme: () => overlays.focusIme(),
});

const adjustFont = (step: number): void =>
    withFocused('size its font', (key) => satellites.act(key, step > 0 ? 'font-up' : 'font-down'));

const profiles = mountProfiles({
    bar: el('profilebar'),
    list: el('profile-list'),
    cancelButton: el('profile-cancel'),
    defOf,
    focusedKey,
    addFromProfile: (profile) => void terms.createFromProfile(profile),
    restart: (key) => terms.restartTerminal(key),
    status,
    focusIme: () => overlays.focusIme(),
});

let palette: Palette | undefined;

const commands = createCommands({
    ...seams,
    terms,
    overlays,
    find,
    bars,
    panel: satellites,
    keyboard: keyboards,
    adjustFont,
    addNote,
    undoLayout,
    redoLayout,
    back,
    toggleBroadcast: () => focus.toggleBroadcast(),
    noteText: (key) => notes?.textOf(key),
    palette: { open: () => palette?.open() },
});

const shortcuts = mountShortcuts(
    {
        ...seams,
        terms,
        broadcastOn: () => focus.broadcastOn(),
        focusedDefs: () => focus.focusedDefs(),
        controllerOf,
        keyAtPointer,
        inFrameChrome: (clientX, clientY) => {
            const point = worldAt(clientX, clientY);
            return point ? overChrome(point) : false;
        },
        overlays,
        bars,
        cameraMode,
    },
    commands,
);

palette = mountPalette({
    ...seams,
    root: el('palette'),
    input: el<HTMLInputElement>('palette-input'),
    list: el('palette-list'),
    commands: commands.entries,
    linesOf,
    notes: () => notes,
    rememberCamera: () => camera.remember(),
    focusIme: () => overlays.focusIme(),
});

const shell = mountShell({
    toggle: el<HTMLButtonElement>('install-toggle'),
    summon: (query) => palette?.open(query),
    status,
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
    linkAt: (key, x, y) => measureHoverLink(() => linkHover.at(key, x, y)),
    setHoverLink: linkHover.set,
    overlays,
});

// ---------------------------------------------------------------------------
// Frames host

const frames = mountFrameHost({
    ...seams,
    terms,
    stage,
    renderer,
    colors: CHROME,
    fontFamily: THEME.fontFamily,
    // Frame stacking order, mirroring projection: terminals by z, notes last.
    keys: () => [...zAsc(terms.defs).map((def) => def.key), ...(notes?.keys() ?? [])],
    band: () => zoomBand(renderer.getViewport?.()?.zoom ?? 1),
    statusOf: (key) => focus.statusOf(key),
    worldRectOf: (key) => notes?.rectOf(key) ?? worldRects.get(key),
    pxPerUnit,
    worldAt,
    snapTargets,
    snapTolerance,
    setGuides,
    notes: () => notes,
    shortcuts,
    satellites,
    keyboards,
    syncChrome: () => frames.syncChrome(),
});

// ---------------------------------------------------------------------------
// Theme menu (live; canvas tokens, frame chrome and note cards follow)

const applyChromeTheme = (name: ChromeTheme): void => {
    renderer.setTheme(applyTheme(name));
    reproject();
    frames.syncChrome();
    paintOverlays();
};

const chromeThemeMenu = mountChromeTheme({
    minimal: el('theme-minimal'),
    friendly: el('theme-friendly'),
    apply: applyChromeTheme,
    status,
});
// ---------------------------------------------------------------------------
// Workspace menu (the document: save as, switch, reset, export/import)
const workspaceMenu = mountWorkspaceMenu({
    trigger: el('workspace-trigger'),
    bar: el('workspacebar'),
    input: el<HTMLInputElement>('workspace-input'),
    okButton: el('workspace-ok'),
    cancelButton: el('workspace-cancel'),
    saveAsButton: el('workspace-save-as'),
    switchButton: el('workspace-switch'),
    resetButton: el('workspace-reset'),
    newWindowButton: el('workspace-new-window'),
    permalinkButton: el('workspace-permalink'),
    exportButton: el('workspace-export'),
    importButton: el('workspace-import'),
    wall,
    saveNow,
    permalink: () => {
        const viewport = renderer.getViewport();
        const focused = focusedKey();
        return permalinkOf({
            slug: wall.slug,
            zoom: viewport.zoom,
            center: [viewport.center[0], viewport.center[1], viewport.center[2]],
            ...(focused ? { focus: focused } : {}),
        });
    },
    status,
});
// A second tab on this wall writes the document: last write wins, and this
// tab stops writing its stale copy only when the user reloads.
wall.watch(() => status('workspace changed in another tab — reload to see it'));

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
        projectWorld,
        worldAt,
        pxPerUnit,
        // The window under a note: notes are excluded from this query, or a
        // note could never anchor to the window beneath its own box.
        defAt: (point) =>
            zDesc(terms.defs).find((def) => {
                const rect = worldRects.get(def.key);
                return rect ? insideRect(point.x, point.y, rect) : false;
            })?.key,
        rectOf: (key) => worldRects.get(key),
        send: (key, text) => {
            setFocused(key);
            space?.controller(key)?.input(text);
        },
        unreadMarkers: () =>
            terms.defs.flatMap((def) => {
                const rect = worldRects.get(def.key);
                return def.unread && rect
                    ? [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }]
                    : [];
            }),
        createSpace,
        reproject,
        paintOverlays,
        paintMode: () => modeChip.paint(),
        fitAll,
        status,
        onNoteLayout: saveLayout,
        applyView: (view) => {
            const key =
                view.focus && terms.defs.some((def) => def.key === view.focus)
                    ? view.focus
                    : undefined;
            if (key) setFocused(key);
            renderer.setViewport({
                zoom: view.zoom,
                center: [view.center[0], view.center[1], view.center[2]],
            });
        },
        setNotes: (value) => {
            notes = value;
        },
    });
    notesLock.paint();
    chromeThemeMenu.syncSaved();
    const notice = wall.notice();
    if (notice) status(notice);
    // The boot layout is the history baseline: the first gesture adds an entry.
    layoutHistory.reset();
    installApi({
        ...seams,
        terms,
        renderer,
        metaframes: () => metaframes.active(),
        notes: () => notes,
        satellites,
        keyboards,
        bars,
        shortcuts,
        overlays,
        frames,
        statusOf: (key) => focus.statusOf(key),
        guides: () => guides,
        undo: undoLayout,
        redo: redoLayout,
        back,
        canUndo: () => layoutHistory.canUndo(),
        canRedo: () => layoutHistory.canRedo(),
        settleLayout,
        addNote,
        wall,
        workspaceMenu,
    });
    // The wall is mounted: a shell shortcut's summon can open the palette.
    shell.ready();
};

for (const [id, onClick] of [
    ['add-terminal', () => terms.addTerminal(focusedKey())],
    [
        'duplicate-terminal',
        () => withFocused('duplicate it', (key) => terms.duplicateTerminal(key)),
    ],
    ['rename-terminal', () => bars.openRename()],
    ['close-terminal', () => withFocused('close it', (key) => terms.removeTerminal(key))],
    ['reopen-terminal', () => terms.reopenClosed()],
    ['save-profile', () => profiles.save()],
    ['new-profile', () => profiles.open()],
    ['restart-terminal', () => profiles.restartFocused()],
    ['add-note', addNote],
    ['tile', () => terms.tileAll()],
    ['fit', () => fitAll()],
] as const)
    el<HTMLButtonElement>(id).addEventListener('click', onClick);

void boot().catch((error: unknown) => status(`mount failed: ${String(error)}`));
