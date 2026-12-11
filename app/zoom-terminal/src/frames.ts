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
import {
    MAX_COLUMNS,
    MAX_ROWS,
    MAX_SCALE,
    MIN_COLUMNS,
    MIN_ROWS,
    MIN_SCALE,
    NOTE_MIN_HEIGHT,
    forgetPresses,
    insideRect,
} from './util';

export { FRAME_METRICS };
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
    'focus' | 'close' | 'pin' | 'copy' | 'bottom' | 'panel' | 'keyboard' | 'font-down' | 'font-up';

type FramePress = { id: string; areaId?: string; pointerId?: number };
type FrameHover = { id?: string; areaId?: string };

export type FramesHost = {
    readonly stage: HTMLElement;
    readonly keys: () => readonly string[];
    defOf(key: string): TermDef | undefined;
    readonly statusOf: (key: string) => FrameStatus;
    /** The window's world rect (matrix bounds for terminals, card rect for notes). */
    readonly worldRectOf: (key: string) => WorldRect | undefined;
    readonly pxPerUnit: () => { readonly sx: number; readonly sy: number } | undefined;
    readonly worldAt: (clientX: number, clientY: number) => { x: number; y: number } | undefined;
    readonly colors: ChromeColors;
    readonly fontFamily: string;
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
    lastWorld: { x: number; y: number };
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
              chip('scale', `${def.scale.toFixed(2)}×`, 'accent'),
              button('font-up', '+', 'Increase font size (Ctrl+Shift+=)'),
          ]
        : [];

const rightItemsOf = (def: TermDef | undefined, status: FrameStatus) => {
    const offset = scrollOffsetOf(status);
    if (!def)
        return [
            button('copy', '⧉', 'Copy note text'),
            button('pin', '⇲', 'Pin over the space'),
            button('close', '×', 'Close'),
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
        button('close', '×', 'Close'),
    ];
};

export const mountFrames = (host: FramesHost): FramesHandle => {
    let focusedKey: string | undefined;
    let prevSpecs = new Map<string, string>();
    let gesture: Gesture | undefined;
    let hover: { key: string; areaId?: string } | undefined;
    const presses = new Map<number, { x: number; y: number; shift: boolean }>();

    /** World rects of a frame's chrome parts (y-up min corner), for hit tests. */
    const chromeRectsOf = (key: string) => {
        const rect = host.worldRectOf(key);
        if (!rect) return undefined;
        const right = rect.x + rect.width;
        const top = rect.y + rect.height;
        const status = host.statusOf(key);
        const scrollOffset = scrollOffsetOf(status);
        const pipW =
            scrollOffset > 0 ? String(scrollOffset).length * 7 + 16 : FRAME_METRICS.pipSize;
        return {
            rect,
            head: { x: rect.x, y: top, width: rect.width, height: HEAD_H },
            grip: {
                x: right - FRAME_METRICS.gripSize,
                y: rect.y - FRAME_METRICS.gripOverhang,
                width: FRAME_METRICS.gripSize + FRAME_METRICS.gripOverhang,
                height: FRAME_METRICS.gripSize + FRAME_METRICS.gripOverhang,
            },
            pip:
                status.unread || status.busy || scrollOffset > 0
                    ? {
                          x: right - FRAME_METRICS.pipPad - pipW,
                          y: top - FRAME_METRICS.pipPad - FRAME_METRICS.pipSize,
                          width: pipW,
                          height: FRAME_METRICS.pipSize,
                      }
                    : undefined,
        };
    };

    /** The chrome part a world point lands on: grip and pip first, the head last. */
    const hitAreaOf = (
        point: { x: number; y: number },
        chrome: NonNullable<ReturnType<typeof chromeRectsOf>>,
    ): 'grip' | 'pip' | 'head' | undefined => {
        for (const part of ['grip', 'pip'] as const) {
            const rect = chrome[part];
            if (rect && insideRect(point.x, point.y, rect)) return part;
        }
        return insideRect(point.x, point.y, chrome.head) ? 'head' : undefined;
    };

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
            lastWorld: startWorld,
            moved: false,
            columns: def?.columns ?? 0,
            rows: def?.rows ?? 0,
            scale: def?.scale ?? 1,
            widthPx: Math.abs(host.pxPerUnit()?.sx ?? 1) * rect.width,
            rect,
        };
    };

    // Renderer presses carry no client coordinates; the stage capture record
    // (which fires before the canvas handler) supplies them by pointerId.
    // Grip/pip presses are also resolved here: they sit over the matrix DOM,
    // which intercepts the press before the canvas (and core) ever sees it.
    host.stage.addEventListener(
        'pointerdown',
        (event) => {
            const press = { x: event.clientX, y: event.clientY, shift: event.shiftKey };
            presses.set(event.pointerId, press);
            const point = host.worldAt(event.clientX, event.clientY);
            if (!point) return;
            // Keys arrive bottom-to-top; grips and pips are hit topmost-first.
            for (const key of [...host.keys()].reverse()) {
                const chrome = chromeRectsOf(key);
                if (!chrome) continue;
                const hit = hitAreaOf(point, chrome);
                if (hit === 'grip') {
                    beginGesture(
                        key,
                        gestureModeOf(key, 'resize', event.shiftKey) ?? 'resize',
                        event.pointerId,
                        press,
                    );
                    return;
                }
                if (hit === 'pip') {
                    host.onGrab?.(key);
                    return;
                }
            }
        },
        true,
    );
    forgetPresses(host.stage, presses);

    const buildSpec = (key: string, index: number): RenderNode | undefined => {
        const rect = host.worldRectOf(key);
        if (!rect) return undefined;
        const def = host.defOf(key);
        const status = host.statusOf(key);
        const title = def?.title ?? key.replace(NOTE_PREFIX, 'note ');
        const pip = pipOf(def, status);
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
                title,
                focused: focusedKey === key,
                alwaysHead: !def,
                fontFamily: host.fontFamily,
                colors: host.colors,
                left: leftItemsOf(def, status),
                right: rightItemsOf(def, status),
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

    const syncChrome = (): void => {
        const specs = buildSpecs();
        const next = specIndex(specs);
        const changed = specs.filter((spec) => prevSpecs.get(spec.id) !== next.get(spec.id));
        const removed = [...prevSpecs.keys()].filter((id) => !next.has(id));
        prevSpecs = next;
        if (changed.length || removed.length) host.applyFrameNodes(changed, removed);
    };

    const nodes = (): RenderNode[] => {
        const specs = buildSpecs();
        prevSpecs = specIndex(specs);
        return specs;
    };

    host.onNodePointerDown((payload) => {
        const key = keyOfSuffixed(payload.id, FRAME_SUFFIX);
        if (!key) return;
        if (payload.areaId === 'pip') {
            host.onGrab?.(key);
            return;
        }
        if (payload.areaId !== 'move' && payload.areaId !== 'resize') return;
        const press = presses.get(payload.pointerId ?? -1);
        if (!press) return;
        const mode = gestureModeOf(key, payload.areaId, press.shift);
        if (!mode) return;
        if (mode === 'move') host.onGrab?.(key);
        beginGesture(key, mode, payload.pointerId ?? -1, press);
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
            const dx = world.x - g.lastWorld.x;
            const dy = world.y - g.lastWorld.y;
            g.lastWorld = world;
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
        if (g.moved) host.onSettled(g.key);
    };
    window.addEventListener('pointerup', endGesture);
    window.addEventListener('pointercancel', endGesture);

    const chromeAt = (point: { x: number; y: number }): boolean => {
        for (const key of host.keys()) {
            const chrome = chromeRectsOf(key);
            if (chrome && hitAreaOf(point, chrome)) return true;
        }
        return false;
    };

    return {
        nodes,
        syncChrome,
        setFocused: (key) => {
            focusedKey = key;
            syncChrome();
        },
        chromeAt,
        anchorPoint: (key, part) => {
            const rect = host.worldRectOf(key);
            if (!rect) return undefined;
            return part === 'head'
                ? { x: rect.x + rect.width / 2, y: rect.y + rect.height + HEAD_H / 2 }
                : {
                      x: rect.x + rect.width - FRAME_METRICS.gripSize / 2,
                      y: rect.y + FRAME_METRICS.gripSize / 2,
                  };
        },
        hoverState: () => hover,
    };
};
