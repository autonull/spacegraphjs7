/**
 * Window frames as native nodes: one `frame` RenderNode per window (see
 * FrameNode in core), drawn by the renderer as a canvas-texture chrome plate
 * over the window's matrix node. The head strip is the move area, the corner
 * past the plate edge is the resize area, and every head button is a
 * `role: 'button'` hit area — attribution rides click/press events as
 * `areaId`, so no DOM element measures or routes anything here. Pointer
 * gestures start from the renderer's press events (area + pointerId) and
 * drive world deltas through the host's `worldAt`; stacking is per-window
 * z bands by stack index (frame at rank, screen at rank + 0.5, notes last)
 * so a raised window's head wins over neighbours' screens.
 */
import { clamp, type RenderNode } from '@spacegraphjs/renderer';
import { FRAME_METRICS } from 'spacegraphjs/nodes';
import type { TermDef } from './layout';
import type { ChromeColors } from './theme';
import { FRAME_SUFFIX, frameId, keyOfSuffixed, NOTE_PREFIX } from './node-ids';
import { cellHeight, cellWidth, type WorldRect } from './render';
import { snapTo, type SnapGuide, type SnapTolerance } from './snap';
import { measureSyncChrome } from './stats';
import {
    MAX_COLUMNS,
    MAX_ROWS,
    MAX_SCALE,
    MIN_COLUMNS,
    MIN_ROWS,
    MIN_SCALE,
    NOTE_MIN_HEIGHT,
    onDomChrome,
    scaleLabel,
    trackPresses,
} from './util';

export const HEAD_H = FRAME_METRICS.headH;

export type FrameStatus = {
    /** Output arrived since the window was last focused. */
    readonly unread: boolean;
    /** Producing output right now. */
    readonly busy: boolean;
    /** How long the window has been quiet, e.g. `3m`; empty while busy. */
    readonly idle: string;
    /** Where the view sits when scrolled back through history. */
    readonly scroll?: { readonly offset: number; readonly total: number };
};

export type FrameAction =
    | 'focus'
    | 'close'
    | 'pin'
    | 'anchor'
    | 'copy'
    | 'bottom'
    | 'panel'
    | 'keyboard'
    | 'font-down'
    | 'font-up';

type FramePress = { id: string; areaId?: string; pointerId?: number };
type FrameHover = { id?: string; areaId?: string };

type FramesHost = {
    readonly stage: HTMLElement;
    readonly keys: () => readonly string[];
    defOf(key: string): TermDef | undefined;
    /** The zoom band: at glyph only a short title and the unread dot draw. */
    band(): 'dot' | 'glyph' | 'card';
    /** The window a note is anchored to, when any. */
    noteTargetOf(key: string): string | undefined;
    readonly statusOf: (key: string) => FrameStatus;
    /** The window's world rect (matrix bounds for terminals, card rect for notes). */
    readonly worldRectOf: (key: string) => WorldRect | undefined;
    readonly pxPerUnit: () => { readonly sx: number; readonly sy: number } | undefined;
    readonly worldAt: (clientX: number, clientY: number) => { x: number; y: number } | undefined;
    /** The winning area id of a live frame node at a world point (`move`, `resize`, …). */
    areaAt(nodeId: string, point: { x: number; y: number }): string | undefined;
    /** A live frame node's area rect in world units, for anchors. */
    areaRectOf(nodeId: string, areaId: string): WorldRect | undefined;
    readonly colors: ChromeColors;
    readonly fontFamily: string;
    /** The boxes a dragged box snaps to (other windows and notes). */
    snapTargets(key: string): readonly WorldRect[];
    /** The snap distance per axis, for 8 screen pixels. */
    snapTolerance(): SnapTolerance;
    /** The live guides, or none when a drag ends. */
    setGuides(guides: readonly SnapGuide[]): void;
    onMove(key: string, dxWorld: number, dyWorld: number): void;
    /** A title bar was grabbed: this window is the one being worked with. */
    onGrab?(key: string): void;
    onResize(key: string, columns: number, rows: number): void;
    onNoteResize(key: string, width: number, height: number): void;
    onScale(key: string, scale: number): void;
    onSettled(key: string): void;
    onAction(key: string, action: FrameAction): void;
    onNodePointerDown(handler: (payload: FramePress) => void): void;
    onNodeClick(handler: (payload: FramePress) => void): void;
    onNodeDoubleClick(handler: (payload: FramePress) => void): void;
    onHoverChange(handler: (payload: FrameHover) => void): void;
    /** Apply changed/added frame specs and removed frame ids as a patch. */
    applyFrameNodes(nodes: readonly RenderNode[], removedIds: readonly string[]): void;
};

export type FramesHandle = {
    /** Frame specs for the render model (projection extra nodes). */
    nodes(): RenderNode[];
    /** Rebuild frame specs and patch the changed ones into the renderer. */
    syncChrome(): void;
    setFocused(key: string | undefined): void;
    /** Whether a world point is over frame chrome (head strip, grip, pip). */
    chromeAt(point: { x: number; y: number }): boolean;
    /** A world anchor on the frame, for tests/scripts (head centre, grip centre). */
    anchorPoint(key: string, part: 'head' | 'grip'): { x: number; y: number } | undefined;
    /** The frame area currently hovered, for tests/scripts. */
    hoverState(): { key: string; areaId?: string } | undefined;
};

type Gesture = {
    key: string;
    mode: 'move' | 'resize' | 'scale';
    pointerId: number;
    startClient: { x: number; y: number };
    startWorld: { x: number; y: number };
    applied: { x: number; y: number };
    targets: readonly WorldRect[];
    tolerance: SnapTolerance;
    moved: boolean;
    columns: number;
    rows: number;
    scale: number;
    widthPx: number;
    rect: WorldRect;
};

const chip = (id: string, text: string, tone: 'accent' | 'muted') => ({
    type: 'chip' as const,
    id,
    text,
    tone,
});

const button = (act: FrameAction, label: string, ariaLabel: string, pressed?: boolean) => ({
    type: 'button' as const,
    act,
    label,
    ariaLabel,
    ...(pressed ? { pressed: true } : {}),
});

const scrollOffsetOf = (status: FrameStatus): number => status.scroll?.offset ?? 0;

/** The one status pip: scrolled-back count, else unread, else busy. */
const pipOf = (def: TermDef | undefined, status: FrameStatus) => {
    if (!def) return undefined;
    const offset = scrollOffsetOf(status);
    if (offset) return { tone: 'back' as const, text: `↑${offset}` };
    if (status.unread) return { tone: 'unread' as const };
    if (status.busy) return { tone: 'busy' as const };
    return undefined;
};

const leftItemsOf = (def: TermDef | undefined, status: FrameStatus) =>
    def
        ? [
              ...(status.unread || status.busy
                  ? [
                        chip(
                            'activity',
                            status.unread ? '●' : '○',
                            status.unread ? 'accent' : 'muted',
                        ),
                    ]
                  : []),
              ...(status.idle ? [chip('idle', status.idle, 'muted')] : []),
              button('font-down', '−', 'Decrease font size (Ctrl+Shift+-)'),
              chip('scale', scaleLabel(def.scale), 'accent'),
              button('font-up', '+', 'Increase font size (Ctrl+Shift+=)'),
          ]
        : [];

/** The glyph band: one short title and the unread/busy dot, no buttons. */
const glyphItemsOf = (status: FrameStatus) =>
    status.unread || status.busy
        ? [chip('activity', status.unread ? '●' : '○', status.unread ? 'accent' : 'muted')]
        : [];

const shortTitle = (title: string): string =>
    title.length > 16 ? `${title.slice(0, 15)}…` : title;

const rightItemsOf = (
    def: TermDef | undefined,
    status: FrameStatus,
    noteTarget: string | undefined,
) => {
    const offset = scrollOffsetOf(status);
    const close = button('close', '×', 'Close');
    if (!def)
        return [
            button(
                'anchor',
                '⚓',
                noteTarget ? 'Release the window anchor' : 'Anchor to the window under the note',
                noteTarget !== undefined,
            ),
            button('copy', '⧉', 'Copy note text'),
            button('pin', '⇲', 'Pin over the space'),
            close,
        ];
    return [
        chip('size', `${def.columns}×${def.rows}`, 'muted'),
        ...(offset
            ? [button('bottom', `↑${offset}`, `${offset} lines back — click for the newest output`)]
            : []),
        button(
            'keyboard',
            '⌨',
            'Toggle on-screen keyboard (Ctrl+Shift+K)',
            def.keyboardOpen ?? false,
        ),
        button('panel', '⚙', 'Toggle control satellite', def.panelOpen ?? false),
        button('focus', '⤢', 'Focus keyboard / dive (double-click head)'),
        close,
    ];
};

export const mountFrames = (host: FramesHost): FramesHandle => {
    let focusedKey: string | undefined;
    let prevSpecs = new Map<string, string>();
    let gesture: Gesture | undefined;
    let hover: { key: string; areaId?: string } | undefined;
    const pressAt = trackPresses(host.stage);

    /** The gesture a press on `areaId` starts; Shift grows a terminal's font. */
    const gestureModeOf = (
        key: string,
        areaId: string | undefined,
        shift: boolean,
    ): 'move' | 'resize' | 'scale' | undefined => {
        if (areaId === 'move') return 'move';
        if (areaId !== 'resize') return undefined;
        return shift && host.defOf(key) ? 'scale' : 'resize';
    };

    const beginGesture = (
        key: string,
        mode: 'move' | 'resize' | 'scale',
        pointerId: number,
        press: { x: number; y: number },
    ): void => {
        const rect = host.worldRectOf(key);
        const startWorld = host.worldAt(press.x, press.y);
        if (!rect || !startWorld) return;
        const def = host.defOf(key);
        gesture = {
            key,
            mode,
            pointerId,
            startClient: press,
            startWorld,
            applied: { x: rect.x, y: rect.y },
            targets: host.snapTargets(key),
            tolerance: host.snapTolerance(),
            moved: false,
            columns: def?.columns ?? 0,
            rows: def?.rows ?? 0,
            scale: def?.scale ?? 1,
            widthPx: Math.abs(host.pxPerUnit()?.sx ?? 1) * rect.width,
            rect,
        };
    };

    /** Act on a press in a frame area: grab on the pip, else begin its gesture. */
    const beginAt = (
        key: string,
        areaId: string,
        pointerId: number,
        press: { x: number; y: number; shift: boolean } | undefined,
    ): void => {
        if (areaId === 'pip') {
            host.onGrab?.(key);
            return;
        }
        if (!press) return;
        const mode = gestureModeOf(key, areaId, press.shift);
        if (!mode) return;
        if (mode === 'move') host.onGrab?.(key);
        beginGesture(key, mode, pointerId, press);
    };

    // Renderer presses carry no client coordinates; the stage capture record
    // (which fires before the canvas handler) supplies them by pointerId.
    // Grip/pip presses are also resolved here: they sit over the matrix DOM,
    // which intercepts the press before the canvas (and core) ever sees it.
    host.stage.addEventListener(
        'pointerdown',
        (event) => {
            // A press on a note card, the minimap or the header belongs to that
            // DOM chrome, never to a frame grip underneath it.
            if (onDomChrome(event)) return;
            const press = { x: event.clientX, y: event.clientY, shift: event.shiftKey };
            const point = host.worldAt(event.clientX, event.clientY);
            if (!point) return;
            // Keys arrive bottom-to-top; grips and pips are hit topmost-first.
            for (const key of [...host.keys()].reverse()) {
                const areaId = host.areaAt(frameId(key), point);
                // Only grip and pip presses reach here: everything else in
                // the head belongs to the node's own press handler.
                if (areaId === 'resize' || areaId === 'pip') {
                    beginAt(key, areaId, event.pointerId, press);
                    return;
                }
            }
        },
        true,
    );

    const buildSpec = (key: string, index: number): RenderNode | undefined => {
        const band = host.band();
        // At dot the window is its content only; the frame draws nothing.
        if (band === 'dot') return undefined;
        const rect = host.worldRectOf(key);
        if (!rect) return undefined;
        const def = host.defOf(key);
        const status = host.statusOf(key);
        const title = def?.title ?? key.replace(NOTE_PREFIX, 'note ');
        // At glyph the head always shows, but only as a short title + dot.
        const glyph = band === 'glyph';
        const pip = glyph ? undefined : pipOf(def, status);
        return {
            id: frameId(key),
            kind: 'frame',
            label: title,
            // Per-window z band (keys arrive in stack order): frame plate at
            // rank, its screen at rank + 0.5 — see render.ts matrixNode.
            position: [rect.x + rect.width / 2, rect.y + rect.height / 2 + HEAD_H / 2, index],
            size: [rect.width, rect.height, 1],
            interactive: true,
            affordances: ['move'],
            data: {
                headH: HEAD_H,
                title: glyph ? shortTitle(title) : title,
                focused: focusedKey === key,
                alwaysHead: glyph || !def,
                fontFamily: host.fontFamily,
                colors: host.colors,
                left: glyph ? glyphItemsOf(status) : leftItemsOf(def, status),
                right: glyph
                    ? []
                    : rightItemsOf(def, status, def ? undefined : host.noteTargetOf(key)),
                ...(pip ? { pip } : {}),
            },
        };
    };

    const buildSpecs = (): RenderNode[] =>
        host.keys().flatMap((key, index) => {
            const spec = buildSpec(key, index);
            return spec ? [spec] : [];
        });

    /** Spec ids and their serialized shapes, for the changed-only patch. */
    const specIndex = (specs: readonly RenderNode[]): Map<string, string> =>
        new Map(specs.map((spec) => [spec.id, JSON.stringify(spec)]));

    const syncChrome = (): void =>
        measureSyncChrome(() => {
            const specs = buildSpecs();
            const next = specIndex(specs);
            const changed = specs.filter((spec) => prevSpecs.get(spec.id) !== next.get(spec.id));
            const removed = [...prevSpecs.keys()].filter((id) => !next.has(id));
            prevSpecs = next;
            if (changed.length || removed.length) host.applyFrameNodes(changed, removed);
        });

    const nodes = (): RenderNode[] => {
        const specs = buildSpecs();
        prevSpecs = specIndex(specs);
        return specs;
    };

    host.onNodePointerDown((payload) => {
        const key = keyOfSuffixed(payload.id, FRAME_SUFFIX);
        const areaId = payload.areaId;
        if (!key || !areaId) return;
        beginAt(key, areaId, payload.pointerId ?? -1, pressAt(payload.pointerId));
    });

    host.onNodeClick((payload) => {
        const key = keyOfSuffixed(payload.id, FRAME_SUFFIX);
        if (!key || !payload.areaId) return;
        if (payload.areaId === 'move' || payload.areaId === 'resize' || payload.areaId === 'pip')
            return;
        host.onAction(key, payload.areaId as FrameAction);
    });

    host.onNodeDoubleClick((payload) => {
        const key = keyOfSuffixed(payload.id, FRAME_SUFFIX);
        if (key && payload.areaId === 'move') host.onAction(key, 'focus');
    });

    host.onHoverChange((payload) => {
        const key = keyOfSuffixed(payload.id, FRAME_SUFFIX);
        hover = key ? { key, ...(payload.areaId ? { areaId: payload.areaId } : {}) } : undefined;
    });

    window.addEventListener('pointermove', (event) => {
        if (!gesture || event.pointerId !== gesture.pointerId) return;
        const world = host.worldAt(event.clientX, event.clientY);
        if (!world) return;
        const g = gesture;
        if (g.mode === 'move') {
            const raw = {
                ...g.rect,
                x: g.rect.x + world.x - g.startWorld.x,
                y: g.rect.y + world.y - g.startWorld.y,
            };
            // Alt is the drag's own escape hatch: the box follows the pointer.
            const snap = event.altKey
                ? { dx: 0, dy: 0, guides: [] }
                : snapTo(raw, g.targets, g.tolerance);
            const next = { x: raw.x + snap.dx, y: raw.y + snap.dy };
            const dx = next.x - g.applied.x;
            const dy = next.y - g.applied.y;
            g.applied = next;
            host.setGuides(snap.guides);
            if (dx || dy) {
                host.onMove(g.key, dx, dy);
                g.moved = true;
            }
            return;
        }
        if (g.mode === 'scale') {
            const ratio = (g.widthPx + (event.clientX - g.startClient.x)) / Math.max(1, g.widthPx);
            host.onScale(g.key, clamp(g.scale * ratio, MIN_SCALE, MAX_SCALE));
            g.moved = true;
            return;
        }
        const dx = world.x - g.startWorld.x;
        const dy = world.y - g.startWorld.y;
        if (!host.defOf(g.key)) {
            host.onNoteResize(
                g.key,
                g.rect.width + dx,
                Math.max(NOTE_MIN_HEIGHT, g.rect.height - dy),
            );
            g.moved = true;
            return;
        }
        const columns = clamp(
            Math.round(g.columns + dx / cellWidth(g.scale)),
            MIN_COLUMNS,
            MAX_COLUMNS,
        );
        const rows = clamp(Math.round(g.rows - dy / cellHeight(g.scale)), MIN_ROWS, MAX_ROWS);
        const def = host.defOf(g.key);
        if (def && (columns !== def.columns || rows !== def.rows)) {
            host.onResize(g.key, columns, rows);
            g.moved = true;
        }
    });

    const endGesture = (event: PointerEvent): void => {
        if (!gesture || event.pointerId !== gesture.pointerId) return;
        const g = gesture;
        gesture = undefined;
        host.setGuides([]);
        if (g.moved) host.onSettled(g.key);
    };
    window.addEventListener('pointerup', endGesture);
    window.addEventListener('pointercancel', endGesture);

    const chromeAt = (point: { x: number; y: number }): boolean =>
        host.keys().some((key) => host.areaAt(frameId(key), point) !== undefined);

    return {
        nodes,
        syncChrome,
        setFocused: (key) => {
            focusedKey = key;
            syncChrome();
        },
        chromeAt,
        anchorPoint: (key, part) => {
            const rect = host.areaRectOf(frameId(key), part === 'head' ? 'move' : 'resize');
            return rect ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : undefined;
        },
        hoverState: () => hover,
    };
};
