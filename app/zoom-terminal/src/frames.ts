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
import { cellHeight, cellWidth, type WorldRect } from './render';
import {
    MAX_COLUMNS,
    MAX_ROWS,
    MAX_SCALE,
    MIN_COLUMNS,
    MIN_ROWS,
    MIN_SCALE,
    NOTE_MIN_HEIGHT,
} from './util';

export { FRAME_METRICS };
export const HEAD_H = FRAME_METRICS.headH;

export type FrameKind = 'terminal' | 'note';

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
    readonly colors: {
        readonly panel: string;
        readonly line: string;
        readonly accent: string;
        readonly muted: string;
        readonly text: string;
    };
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

const FRAME_SUFFIX = ':frame';
const keyOfFrame = (id: string): string | undefined =>
    id.endsWith(FRAME_SUFFIX) ? id.slice(0, -FRAME_SUFFIX.length) : undefined;

export const mountFrames = (host: FramesHost): FramesHandle => {
    const kindOf = (key: string): FrameKind => (host.defOf(key) ? 'terminal' : 'note');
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
        const pipW =
            (status.scroll?.offset ?? 0) > 0
                ? String(status.scroll!.offset).length * 7 + 16
                : FRAME_METRICS.pipSize;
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
                status.unread || status.busy || (status.scroll?.offset ?? 0) > 0
                    ? {
                          x: right - FRAME_METRICS.pipPad - pipW,
                          y: top - FRAME_METRICS.pipPad - FRAME_METRICS.pipSize,
                          width: pipW,
                          height: FRAME_METRICS.pipSize,
                      }
                    : undefined,
        };
    };
    const inside = (
        point: { x: number; y: number },
        r: { x: number; y: number; width: number; height: number },
    ): boolean =>
        point.x >= r.x && point.x <= r.x + r.width && point.y >= r.y && point.y <= r.y + r.height;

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
            for (const key of host.keys()) {
                const chrome = chromeRectsOf(key);
                if (!chrome) continue;
                if (inside(point, chrome.grip)) {
                    beginGesture(
                        key,
                        event.shiftKey && host.defOf(key) ? 'scale' : 'resize',
                        event.pointerId,
                        press,
                    );
                    return;
                }
                if (chrome.pip && inside(point, chrome.pip)) {
                    host.onGrab?.(key);
                    return;
                }
            }
        },
        true,
    );
    const dropPress = (event: PointerEvent): void => {
        presses.delete(event.pointerId);
    };
    host.stage.addEventListener('pointerup', dropPress, true);
    host.stage.addEventListener('pointercancel', dropPress, true);

    const buildSpec = (key: string, index: number): RenderNode | undefined => {
        const rect = host.worldRectOf(key);
        if (!rect) return undefined;
        const def = host.defOf(key);
        const kind: FrameKind = def ? 'terminal' : 'note';
        const status = host.statusOf(key);
        const scrolledBack = (status.scroll?.offset ?? 0) > 0;
        const pip = !def
            ? undefined
            : scrolledBack
              ? { tone: 'back' as const, text: `↑${status.scroll!.offset}` }
              : status.unread
                ? { tone: 'unread' as const }
                : status.busy
                  ? { tone: 'busy' as const }
                  : undefined;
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
        const left =
            kind === 'terminal' && def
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
        const right =
            kind === 'terminal' && def
                ? [
                      chip('size', `${def.columns}×${def.rows}`, 'muted'),
                      ...(scrolledBack
                          ? [
                                button(
                                    'bottom',
                                    `↑${status.scroll!.offset}`,
                                    `${status.scroll!.offset} lines back — click for the newest output`,
                                ),
                            ]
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
                  ]
                : [
                      button('copy', '⧉', 'Copy note text'),
                      button('pin', '⇲', 'Pin over the space'),
                      button('close', '×', 'Close'),
                  ];
        return {
            id: `${key}${FRAME_SUFFIX}`,
            kind: 'frame',
            label: def?.title ?? key.replace('note:', 'note '),
            // Per-window z band (keys arrive in stack order): frame plate at
            // rank, its screen at rank + 0.5 — see render.ts matrixNode.
            position: [rect.x + rect.width / 2, rect.y + rect.height / 2 + HEAD_H / 2, index],
            size: [rect.width, rect.height, 1],
            interactive: true,
            affordances: ['move'],
            data: {
                headH: HEAD_H,
                title: def?.title ?? key.replace('note:', 'note '),
                focused: focusedKey === key,
                alwaysHead: kind === 'note',
                fontFamily: host.fontFamily,
                colors: host.colors,
                left,
                right,
                ...(pip ? { pip } : {}),
            },
        };
    };

    const buildSpecs = (): RenderNode[] =>
        host
            .keys()
            .map((key, index) => buildSpec(key, index))
            .filter((spec): spec is RenderNode => spec !== undefined);

    const syncChrome = (): void => {
        const specs = buildSpecs();
        const changed: RenderNode[] = [];
        const next = new Map<string, string>();
        for (const spec of specs) {
            const json = JSON.stringify(spec);
            next.set(spec.id, json);
            if (prevSpecs.get(spec.id) !== json) changed.push(spec);
        }
        const removed = [...prevSpecs.keys()].filter((id) => !next.has(id));
        prevSpecs = next;
        if (changed.length || removed.length) host.applyFrameNodes(changed, removed);
    };

    const nodes = (): RenderNode[] => {
        const specs = buildSpecs();
        prevSpecs = new Map(specs.map((spec) => [spec.id, JSON.stringify(spec)]));
        return specs;
    };

    host.onNodePointerDown((payload) => {
        const key = payload.id ? keyOfFrame(payload.id) : undefined;
        if (!key) return;
        if (payload.areaId === 'pip') {
            host.onGrab?.(key);
            return;
        }
        if (payload.areaId !== 'move' && payload.areaId !== 'resize') return;
        const press = presses.get(payload.pointerId ?? -1);
        if (!press) return;
        if (payload.areaId === 'move') host.onGrab?.(key);
        beginGesture(
            key,
            payload.areaId === 'resize' && press.shift && host.defOf(key)
                ? 'scale'
                : payload.areaId === 'resize'
                  ? 'resize'
                  : 'move',
            payload.pointerId ?? -1,
            press,
        );
    });

    host.onNodeClick((payload) => {
        const key = payload.id ? keyOfFrame(payload.id) : undefined;
        if (!key || !payload.areaId) return;
        if (payload.areaId === 'move' || payload.areaId === 'resize' || payload.areaId === 'pip')
            return;
        host.onAction(key, payload.areaId as FrameAction);
    });

    host.onNodeDoubleClick((payload) => {
        const key = payload.id ? keyOfFrame(payload.id) : undefined;
        if (key && payload.areaId === 'move') host.onAction(key, 'focus');
    });

    host.onHoverChange((payload) => {
        const key = payload.id ? keyOfFrame(payload.id) : undefined;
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
        if (kindOf(g.key) === 'note') {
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
            if (!chrome) continue;
            if (inside(point, chrome.head) || inside(point, chrome.grip)) return true;
            if (chrome.pip && inside(point, chrome.pip)) return true;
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
