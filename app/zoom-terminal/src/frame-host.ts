import type { RenderNode } from '@spacegraphjs/renderer';
import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import { mountFrames, type FrameAction, type FramesHandle, type FrameStatus } from './frames';
import type { Keyboards } from './keyboard';
import type { TermDef } from './layout';
import type { NotesController } from './notes';
import { rendererEvent } from './page-sink';
import type { SnapGuide, SnapTolerance } from './snap';
import type { Satellites } from './satellite';
import type { Shortcuts } from './shortcuts';
import type { Terms } from './terms';
import type { ChromeColors } from './theme';
import { scaleLabel, type Rect } from './util';
import { areaIdAt, areaWorldRect } from './live-node';

/**
 * The frame host: mounts the window frames and owns every frame action
 * (close, copy, pin, font, panel, keyboard, focus, dive). It reads the live
 * window, notes and chrome state through the host context; main keeps the UI
 * construction and the shared mode chip.
 */

type FrameHostContext = {
    readonly stage: HTMLElement;
    readonly renderer: SpaceGraphRenderer;
    readonly colors: ChromeColors;
    readonly fontFamily: string;
    readonly keys: () => readonly string[];
    defOf(key: string): TermDef | undefined;
    /** The zoom band: at glyph only a short title and the unread dot draw. */
    band(): 'dot' | 'glyph' | 'card';
    statusOf(key: string): FrameStatus;
    worldRectOf(key: string): Rect | undefined;
    pxPerUnit(): { readonly sx: number; readonly sy: number } | undefined;
    worldAt(clientX: number, clientY: number): { x: number; y: number } | undefined;
    /** The boxes a dragged box snaps to (other windows and notes). */
    snapTargets(key: string): readonly Rect[];
    /** The snap distance per axis, for 8 screen pixels. */
    snapTolerance(): SnapTolerance;
    /** The live guides, or none when a drag ends. */
    setGuides(guides: readonly SnapGuide[]): void;
    space(): TerminalTuiSpaceController | undefined;
    notes(): NotesController | undefined;
    terms: Pick<Terms, 'removeTerminal'>;
    shortcuts: Pick<Shortcuts, 'copyNoteText'>;
    satellites: Pick<Satellites, 'act' | 'toggle'>;
    keyboards: Pick<Keyboards, 'toggle'>;
    setFocused(key: string): void;
    /** Remember the camera before a dive so back can return. */
    rememberCamera(): void;
    fitPanel(key: string): void;
    relayout(): void;
    saveLayout(): void;
    syncChrome(): void;
    status(text: string): void;
};

export const mountFrameHost = (host: FrameHostContext): FramesHandle => {
    const notes = () => host.notes();

    /** One frame action: a mapping keeps every `FrameAction` answered. */
    const actions: Record<FrameAction, (key: string, def: TermDef | undefined) => void> = {
        close: (key, def) => (def ? host.terms.removeTerminal(key) : notes()?.remove(key)),
        copy: (key) => host.shortcuts.copyNoteText(key),
        pin: (key) => notes()?.togglePin(key),
        anchor: (key) => notes()?.anchor(key),
        // Titlebar font steppers take the satellite's own path (settle + status).
        'font-down': (key) => host.satellites.act(key, 'font-down'),
        'font-up': (key) => host.satellites.act(key, 'font-up'),
        bottom: (_key, def) => {
            if (!def) return;
            def.shell.follow?.();
            host.syncChrome();
        },
        panel: (key) => host.satellites.toggle(key),
        keyboard: (key) => host.keyboards.toggle(key),
        focus: (key, def) => {
            host.rememberCamera();
            if (!def) {
                host.renderer.fit([key], { padding: 48, duration: 0.45 });
                return;
            }
            // Zoom-to only frames the window (and focuses it for typing);
            // opening the control satellite is the ⚙ head button's job alone.
            host.setFocused(key);
            host.fitPanel(key);
        },
    };

    const frames = mountFrames({
        stage: host.stage,
        keys: host.keys,
        defOf: host.defOf,
        band: host.band,
        noteTargetOf: (key) => notes()?.targetOf(key),
        statusOf: host.statusOf,
        worldRectOf: host.worldRectOf,
        pxPerUnit: host.pxPerUnit,
        worldAt: host.worldAt,
        snapTargets: host.snapTargets,
        snapTolerance: host.snapTolerance,
        setGuides: host.setGuides,
        areaAt: (nodeId, point) => areaIdAt(host.renderer, nodeId, point),
        areaRectOf: (nodeId, areaId) => areaWorldRect(host.renderer, nodeId, areaId),
        colors: host.colors,
        fontFamily: host.fontFamily,
        onNodePointerDown: rendererEvent(host.renderer, 'nodePointerDown'),
        onNodeClick: rendererEvent(host.renderer, 'nodeClick'),
        onNodeDoubleClick: rendererEvent(host.renderer, 'nodeDoubleClick'),
        onHoverChange: rendererEvent(host.renderer, 'hoverChange'),
        applyFrameNodes: (changedNodes: readonly RenderNode[], removedIds: readonly string[]) => {
            host.renderer.applyPatch?.({
                nodes: { added: [], removed: removedIds, changed: changedNodes },
                edges: { added: [], removed: [], changed: [] },
            });
        },
        onGrab: (key) => {
            // Grabbing a note's head moves the note; grabbing a window's head
            // also makes that window the typing target.
            if (host.defOf(key)) host.setFocused(key);
        },
        onMove: (key, dx, dy) => {
            const def = host.defOf(key);
            if (!def) {
                notes()?.move(key, dx, dy);
                return;
            }
            def.offset = [def.offset[0] + dx, def.offset[1] + dy];
            host.relayout();
        },
        onResize: (key, columns, rows) => {
            const def = host.defOf(key);
            const space = host.space();
            if (!def || !space) return;
            def.columns = columns;
            def.rows = rows;
            // The program decides its own reflow; the grid box follows immediately.
            space.resize(key, columns, rows);
            host.relayout();
        },
        onNoteResize: (key, width, height) => notes()?.resize(key, width, height),
        onScale: (key, scale) => {
            // Font size is the host's own em: no re-mount, no grid change. The
            // node box (and the world rect) regrows with it.
            const def = host.defOf(key);
            if (!def) return;
            def.scale = scale;
            host.relayout();
            host.status(`${def.title} font ${scaleLabel(scale)}`);
        },
        onSettled: host.saveLayout,
        onAction: (key, action) => actions[action](key, host.defOf(key)),
    });

    // The zoom band changes what a frame draws: sync chrome on a crossing only.
    let band = host.band();
    host.renderer.on('viewportChange', () => {
        const next = host.band();
        if (next === band) return;
        band = next;
        frames.syncChrome();
    });

    return frames;
};
