import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { Bars } from './bars';
import type { FrameStatus, FramesHandle } from './frames';
import type { Keyboards } from './keyboard';
import type { TermDef } from './layout';
import type { NotesController } from './notes';
import type { Overlays } from './overlays';
import type { Satellites } from './satellite';
import type { Shortcuts } from './shortcuts';
import type { Terms } from './terms';

/**
 * The `__zt` window API: the test/script surface over the live host —
 * definitions, focus, text, fits, copy, satellites, notes and the
 * capability list. Everything here reads or drives the host through the
 * same seams the UI does; nothing reaches past them.
 */

export type ApiHost = {
    readonly renderer: SpaceGraphRenderer;
    space(): TerminalTuiSpaceController | undefined;
    metaframes(): { pointerId: number; affordance: string; key: string }[];
    notes(): NotesController | undefined;
    terms: Terms;
    satellites: Satellites;
    keyboards: Keyboards;
    bars: Pick<Bars, 'toggleHelp' | 'rename'>;
    shortcuts: Pick<Shortcuts, 'copySelection'>;
    overlays: Pick<Overlays, 'getSelection' | 'textOf'>;
    frames: Pick<FramesHandle, 'anchorPoint' | 'hoverState'>;
    focusedKey(): string | undefined;
    defOf(key: string): TermDef | undefined;
    statusOf(key: string): FrameStatus;
    setFocused(key: string | undefined): void;
    settleLayout(): void;
    fitAll(): void;
    fitTerminal(key: string): void;
    fitPanel(key: string): void;
    toggleBroadcast(): void;
    addNote(): void;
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
    'raise',
    'parking',
    'motion',
    'wall',
    'minimap',
];

export const installApi = (host: ApiHost): void => {
    const { terms, satellites, keyboards } = host;
    /** A core-generated area's world rect, resolved on the live node. */
    const areaWorldRect = (
        nodeId: string,
        areaId: string,
    ): { x: number; y: number; width: number; height: number } | undefined => {
        const node = host.renderer
            .getSpaceGraph()
            ?.graph.queryEngine.getNode(nodeId) as
            | {
                  position: { x: number; y: number };
                  data: {
                      hitAreas?: { id: string; x: number; y: number; width: number; height: number }[];
                  };
              }
            | undefined;
        const area = node?.data?.hitAreas?.find((candidate) => candidate.id === areaId);
        return node && area
            ? {
                  x: node.position.x + area.x,
                  y: node.position.y + area.y,
                  width: area.width,
                  height: area.height,
              }
            : undefined;
    };
    const screenPointOf = (world: { x: number; y: number }) => {
        const point = host.renderer.projectWorld?.([world.x, world.y, 0]);
        const rect = host.renderer
            .getSpaceGraph()
            ?.renderer.renderer.domElement.getBoundingClientRect();
        return point && rect ? { x: point.x + rect.left, y: point.y + rect.top } : undefined;
    };
    (window as unknown as { __zt: unknown }).__zt = {
        ready: true,
        renderer: host.renderer,
        space: () => host.space(),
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
        active: () => host.space()?.active() ?? '',
        focused: () => host.focusedKey(),
        text: (key: string) =>
            (host.space()?.snapshot(key)?.lines ?? []).map((line) => line.text).join('\n'),
        addTerminal: (size?: { columns?: number; rows?: number }) =>
            terms.addTerminal(undefined, size),
        duplicate: (key: string) => terms.duplicateTerminal(key),
        rename: (key: string, title: string) => host.bars.rename(key, title),
        severPty: (key: string) => host.defOf(key)?.shell.sever?.(),
        toggleHelp: () => host.bars.toggleHelp(),
        removeTerminal: (key: string) => terms.removeTerminal(key),
        reopenClosed: () => terms.reopenClosed(),
        closedCount: () => terms.closedCount(),
        fitAll: () => host.fitAll(),
        fitTerminal: (key: string) => host.fitTerminal(key),
        fitPanel: (key: string) => host.fitPanel(key),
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
            const node = host.renderer.getModel()?.nodes.find((n) => n.id === `${key}:screen`);
            if (!node) return undefined;
            const [cx, cy] = node.position;
            const [w, h] = node.size ?? [0, 0];
            const a = screenPointOf({ x: cx - w / 2, y: cy - h / 2 });
            const b = screenPointOf({ x: cx + w / 2, y: cy + h / 2 });
            return a && b
                ? {
                      x: Math.min(a.x, b.x),
                      y: Math.min(a.y, b.y),
                      width: Math.abs(b.x - a.x),
                      height: Math.abs(b.y - a.y),
                  }
                : undefined;
        },
        framePoint: (key: string, areaId: string) => {
            // Head/grip anchors are host geometry; buttons and the pip are
            // core-generated areas, resolved through the live frame node.
            const rect = areaWorldRect(`${key}:frame`, areaId);
            const world =
                areaId === 'head' || areaId === 'grip'
                    ? host.frames.anchorPoint(key, areaId)
                    : rect
                      ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
                      : undefined;
            return world ? screenPointOf(world) : undefined;
        },
        dockPoint: (id: string, areaId: string) => {
            // Docked plate areas are core-generated, resolved live like frame areas.
            const rect = areaWorldRect(id, areaId);
            return rect
                ? screenPointOf({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 })
                : undefined;
        },
        dockArea: (id: string, areaId: string) => {
            const rect = areaWorldRect(id, areaId);
            if (!rect) return undefined;
            const a = screenPointOf({ x: rect.x, y: rect.y });
            const b = screenPointOf({ x: rect.x + rect.width, y: rect.y + rect.height });
            return a && b
                ? {
                      x: Math.min(a.x, b.x),
                      y: Math.min(a.y, b.y),
                      width: Math.abs(b.x - a.x),
                      height: Math.abs(b.y - a.y),
                  }
                : undefined;
        },
        frameHover: () => host.frames.hoverState(),
        capabilities: () => [...CAPABILITIES],
        toggleBroadcast: () => host.toggleBroadcast(),
        addNote: () => host.addNote(),
        panels: () => satellites.openKeys(terms.defs),
        panelOpen: (key: string) => host.defOf(key)?.panelOpen ?? false,
        togglePanel: (key: string) => satellites.toggle(key),
        keyboards: () => keyboards.openKeys(terms.defs),
        keyboardOpen: (key: string) => host.defOf(key)?.keyboardOpen ?? false,
        toggleKeyboard: (key: string) => keyboards.toggle(key),
    };
};
