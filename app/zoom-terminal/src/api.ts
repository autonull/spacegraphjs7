import { projectWorldRect } from '@spacegraphjs/renderer';
import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { Bars } from './bars';
import type { FrameStatus, FramesHandle } from './frames';
import type { Keyboards } from './keyboard';
import { areaWorldRect } from './live-node';
import { frameId, screenId } from './node-ids';
import type { TermDef } from './layout';
import type { NotesController } from './notes';
import type { Overlays } from './overlays';
import type { Satellites } from './satellite';
import type { Shortcuts } from './shortcuts';
import type { SnapGuide } from './snap';
import type { Rect } from './util';
import { stats } from './stats';
import type { Terms } from './terms';
import type { Workspace } from './workspace';
import type { WorkspaceMenu } from './workspace-menu';

/**
 * The `__zt` window API: the test/script surface over the live host —
 * definitions, focus, text, fits, copy, satellites, notes and the
 * capability list. Everything here reads or drives the host through the
 * same seams the UI does; nothing reaches past them.
 */

type ApiHost = {
    readonly renderer: SpaceGraphRenderer;
    /** The live space, for terminal screen text. */
    space(): TerminalTuiSpaceController | undefined;
    metaframes(): { pointerId: number; affordance: string; key: string }[];
    notes(): NotesController | undefined;
    terms: Terms;
    satellites: Satellites;
    keyboards: Keyboards;
    bars: Pick<Bars, 'rename'>;
    shortcuts: Pick<Shortcuts, 'copySelection'>;
    overlays: Pick<Overlays, 'getSelection' | 'textOf'>;
    frames: Pick<FramesHandle, 'anchorPoint' | 'hoverState'>;
    focusedKey(): string | undefined;
    defOf(key: string): TermDef | undefined;
    statusOf(key: string): FrameStatus;
    setFocused(key: string | undefined): void;
    /** The live drag guides, in world coordinates. */
    guides(): readonly SnapGuide[];
    settleLayout(): void;
    fitAll(): void;
    fitTerminal(key: string): void;
    fitPanel(key: string): void;
    undo(): void;
    redo(): void;
    back(): void;
    canUndo(): boolean;
    canRedo(): boolean;
    addNote(): void;
    wall: Workspace;
    workspaceMenu: WorkspaceMenu;
};

const CAPABILITIES: readonly string[] = [
    'pty',
    'focus',
    'broadcast',
    'chords',
    'paste',
    'ime',
    'selection',
    'copy',
    'copy-cwd',
    'copy-note',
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
    'keyboard-repeat',
    'find',
    'find-case',
    'reopen',
    'duplicate',
    'rename',
    'links',
    'scrollback-find',
    'help',
    'disconnect',
    'reattach',
    'raise',
    'parking',
    'motion',
    'snap',
    'undo',
    'redo',
    'back',
    'wall',
    'minimap',
    'themes',
    'notes-readonly',
    'menus',
    'notifications',
    'install',
    'summon',
];

export const installApi = (host: ApiHost): void => {
    const api = createApi(host);
    (window as unknown as { __zt: ZtApi }).__zt = api;
};

/** The live `__zt` surface: every method reads or drives the host in place. */
const createApi = (host: ApiHost) => {
    const { terms, satellites, keyboards } = host;
    const areaRectOf = (nodeId: string, areaId: string) =>
        areaWorldRect(host.renderer, nodeId, areaId);
    /** A live node area's centre on screen. */
    const centreOfArea = (nodeId: string, areaId: string) => {
        const rect = areaRectOf(nodeId, areaId);
        return rect ? centreOf(rect) : undefined;
    };
    /** The stage canvas origin, so stage-local points become client points. */
    const canvasOrigin = () =>
        host.renderer.getSpaceGraph()?.renderer.renderer.domElement.getBoundingClientRect();
    const screenPointOf = (world: { x: number; y: number }) => {
        const point = host.renderer.projectWorld([world.x, world.y, 0]);
        const dom = canvasOrigin();
        return point && dom ? { x: point.x + dom.left, y: point.y + dom.top } : undefined;
    };
    /** A world rect as a client box: the renderer's projection plus the canvas origin. */
    const screenBoxOf = (rect: Rect) => {
        const box = projectWorldRect((point) => host.renderer.projectWorld(point), rect);
        const dom = canvasOrigin();
        return box && dom
            ? {
                  x: box.left + dom.left,
                  y: box.top + dom.top,
                  width: box.width,
                  height: box.height,
              }
            : undefined;
    };
    /** A world rect's centre on screen. */
    const centreOf = (rect: Rect) =>
        screenPointOf({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
    /** Release a PTY window's session: the shell keeps running for a reattach. */
    const detachPty = (key: string) => host.defOf(key)?.shell.detach?.();
    return {
        ready: true,
        renderer: host.renderer,
        metaframes: () => host.metaframes(),
        mode: () => terms.mode(),
        defs: () =>
            terms.defs.map(({ key, title, columns, rows, scale, offset, kind }) => ({
                key,
                title,
                columns,
                rows,
                scale,
                offset,
                kind,
            })),
        focused: () => host.focusedKey(),
        text: (key: string) =>
            (host.space()?.snapshot(key)?.lines ?? []).map((line) => line.text).join('\n'),
        addTerminal: (size?: { columns?: number; rows?: number }) =>
            terms.addTerminal(undefined, size),
        duplicate: (key: string) => terms.duplicateTerminal(key),
        rename: (key: string, title: string) => host.bars.rename(key, title),
        severPty: detachPty,
        detachPty,
        attachPty: (key: string) => host.defOf(key)?.shell.reconnect?.(),
        sessionId: (key: string) => host.defOf(key)?.shell.sessionId?.(),
        closedCount: () => terms.closedCount(),
        fitAll: () => host.fitAll(),
        fitTerminal: (key: string) => host.fitTerminal(key),
        fitPanel: (key: string) => host.fitPanel(key),
        undo: () => host.undo(),
        redo: () => host.redo(),
        back: () => host.back(),
        canUndo: () => host.canUndo(),
        canRedo: () => host.canRedo(),
        tileAll: () => terms.tileAll(),
        setFocused: (key: string | undefined) => host.setFocused(key),
        notes: () => host.notes()?.keys() ?? [],
        cwd: (key: string) => host.defOf(key)?.shell.cwd?.(),
        scroll: (key: string, delta: number) => host.defOf(key)?.shell.scroll?.(delta),
        history: (key: string) => host.defOf(key)?.shell.history?.(),
        status: (key: string) => host.statusOf(key),
        selection: () => {
            const sel = host.overlays.getSelection();
            return sel ? { key: sel.key, text: host.overlays.textOf(sel) } : undefined;
        },
        copy: () => host.shortcuts.copySelection(),
        screenBox: (key: string) => {
            // The matrix is a canvas plane now: its screen box comes from the
            // model rect projected, like dock areas — no DOM node to measure.
            const node = host.renderer.getModel()?.nodes.find((n) => n.id === screenId(key));
            if (!node) return undefined;
            const [cx, cy] = node.position;
            const [w, h] = node.size ?? [0, 0];
            return screenBoxOf({ x: cx - w / 2, y: cy - h / 2, width: w, height: h });
        },
        framePoint: (key: string, areaId: string) => {
            // Head/grip anchors are host geometry; buttons and the pip are
            // core-generated areas, resolved through the live frame node.
            if (areaId === 'head' || areaId === 'grip') {
                const world = host.frames.anchorPoint(key, areaId);
                return world ? screenPointOf(world) : undefined;
            }
            return centreOfArea(frameId(key), areaId);
        },
        // Docked plate areas are core-generated, resolved live like frame areas.
        dockPoint: centreOfArea,
        dockArea: (id: string, areaId: string) => {
            const rect = areaRectOf(id, areaId);
            return rect ? screenBoxOf(rect) : undefined;
        },
        frameHover: () => host.frames.hoverState(),
        guides: () => host.guides(),
        capabilities: () => [...CAPABILITIES],
        addNote: () => host.addNote(),
        stats: () => stats(),
        workspace: () => ({
            name: host.wall.doc().name,
            slug: host.wall.slug,
            workspaces: [...host.wall.index().slugs],
        }),
        saveWorkspaceAs: (name: string) => host.workspaceMenu.saveAs(name),
        switchWorkspace: (name: string) => host.workspaceMenu.switchTo(name),
        resetWorkspace: () => host.workspaceMenu.reset(),
        exportWorkspace: () => host.workspaceMenu.exportJson(),
        importWorkspace: (text: string) => host.workspaceMenu.importJson(text),
        panels: () => satellites.openKeys(terms.defs),
        panelOpen: (key: string) => host.defOf(key)?.panelOpen ?? false,
        togglePanel: (key: string) => satellites.toggle(key),
        keyboards: () => keyboards.openKeys(terms.defs),
        keyboardOpen: (key: string) => host.defOf(key)?.keyboardOpen ?? false,
        toggleKeyboard: (key: string) => keyboards.toggle(key),
    };
};

/** The window surface tests and scripts drive, as `installApi` publishes it. */
export type ZtApi = ReturnType<typeof createApi>;
