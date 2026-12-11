/**
 * Window frames over the space: one overlay plate per window, glued to the
 * window's projected rect (the panes.ts pattern from pi-repl). The head is the
 * move grip, the corner is the resize grip, and both are metaframe affordance
 * targets so hovering them lights the same amber/green frames as everything
 * else in the space.
 *
 * A frame serves either a terminal (size readout, activity, history chip) or a
 * note (pin toggle); geometry policy stays with the host through callbacks.
 * This module owns DOM and pointer wiring only.
 */
import { clamp } from '@spacegraphjs/renderer';
import type { TermDef } from './layout';
import { cellHeight, cellWidth } from './render';
import {
    actOf,
    DEFAULT_COLUMNS,
    DEFAULT_ROWS,
    targetOf,
    MAX_COLUMNS,
    MAX_ROWS,
    MAX_SCALE,
    MIN_COLUMNS,
    MIN_ROWS,
    MIN_SCALE,
    NOTE_MIN_HEIGHT,
    place,
    setPressed,
} from './util';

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

export type FrameAction = 'focus' | 'close' | 'pin' | 'copy' | 'bottom' | 'panel' | 'keyboard';

export type FramesHost = {
    readonly stage: HTMLElement;
    readonly keys: () => readonly string[];
    /** The window's definition; terminals have one, notes do not (kind follows). */
    defOf(key: string): TermDef | undefined;
    readonly statusOf: (key: string) => FrameStatus;
    /** A window's rect in the stage's own coordinate space (the canvas origin). */
    readonly rectOf: (
        key: string,
    ) => { left: number; top: number; width: number; height: number } | undefined;
    readonly pxPerUnit: () => { readonly sx: number; readonly sy: number } | undefined;
    /** A note's size in world units. */
    readonly noteSizeOf: (key: string) => { readonly width: number; readonly height: number };
    onMove(key: string, dxWorld: number, dyWorld: number): void;
    /** A title bar was grabbed: this window is the one being worked with. */
    onGrab?(key: string): void;
    onResize(key: string, columns: number, rows: number): void;
    onNoteResize(key: string, width: number, height: number): void;
    onScale(key: string, scale: number): void;
    onSettled(key: string): void;
    onAction(key: string, action: FrameAction): void;
};

export type FramesHandle = {
    refreshRects(): void;
    syncChrome(): void;
    setFocused(key: string | undefined): void;
};

type FrameDom = {
    frame: HTMLElement;
    head: HTMLElement;
    pip?: HTMLElement;
    panel?: HTMLElement;
    keyboard?: HTMLElement;
    title: HTMLElement;
    size: HTMLElement;
    scale: HTMLElement;
    activity: HTMLElement;
    idle: HTMLElement;
    scroll: HTMLElement;
};

/**
 * Capture-drag wiring shared by the head and corner grips: `start` claims
 * the gesture (undefined = not ours), move/end run under pointer capture.
 */
const bindDrag = <S>(
    el: HTMLElement,
    start: (event: PointerEvent) => S | undefined,
    move: (event: PointerEvent, state: S) => void,
    end?: (state: S) => void,
    stop = false,
): void => {
    let state: S | undefined;
    el.addEventListener('pointerdown', (event) => {
        const next = start(event);
        if (next === undefined) return;
        state = next;
        el.setPointerCapture(event.pointerId);
        event.preventDefault();
        if (stop) event.stopPropagation();
    });
    el.addEventListener('pointermove', (event) => {
        if (state) move(event, state);
    });
    const up = (): void => {
        if (!state) return;
        const done = state;
        state = undefined;
        end?.(done);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
};

export const mountFrames = (host: FramesHost): FramesHandle => {
    const doms = new Map<string, FrameDom>();
    const kindOf = (key: string): FrameKind => (host.defOf(key) ? 'terminal' : 'note');
    const sizeOf = (key: string): { columns: number; rows: number } => {
        const def = host.defOf(key);
        return {
            columns: def?.columns ?? DEFAULT_COLUMNS,
            rows: def?.rows ?? DEFAULT_ROWS,
        };
    };
    let rectQueued = false;
    let restackQueued = false;
    let lastOrder = '';
    let focusedKey: string | undefined;

    const headFor = (kind: FrameKind): string =>
        `<div class="pane-head" data-metaframe-move>` +
        `<span class="pane-title"></span>` +
        (kind === 'terminal'
            ? `<span class="zt-activity" hidden></span><span class="zt-idle"></span>` +
              `<span class="pane-spacer"></span><span class="pane-scale" title="Font size" hidden></span>` +
              `<span class="pane-size" title="Grid size"></span>` +
              `<button type="button" class="zt-scroll" data-act="bottom" hidden></button>` +
              `<button type="button" data-act="keyboard" title="Toggle on-screen keyboard (Ctrl+Shift+K)" aria-label="Toggle on-screen keyboard">⌨</button>` +
              `<button type="button" data-act="panel" title="Control satellite: font and grid steppers beside the window (Ctrl+Shift+P)" aria-label="Toggle control satellite">⚙</button>` +
              `<button type="button" data-act="focus" title="Focus keyboard / dive (double-click head)">⤢</button>`
            : `<span class="pane-spacer"></span>` +
              `<button type="button" data-act="copy" title="Copy note text" aria-label="Copy note text">⧉</button>` +
              `<button type="button" data-act="pin" title="Pin over the screen">⇲</button>`) +
        `<button type="button" data-act="close" title="Close">×</button>` +
        `</div>`;

    const ensureDom = (key: string): FrameDom => {
        const existing = doms.get(key);
        if (existing) return existing;
        const kind = kindOf(key);
        const frame = document.createElement('div');
        frame.className = 'pane-frame';
        frame.dataset['ztKey'] = key;
        frame.setAttribute('data-metaframe-owner', key);
        frame.setAttribute('aria-label', `${kind === 'note' ? 'Note' : 'Terminal window'} ${key}`);
        // The surface is the window's content area as one element: its rect is
        // the block's rect by construction, so pointer hit-testing has a single
        // target to resolve cells against. It is not a metaframe affordance: a
        // click types, so a tinted "zoom" wash over the text would lie.
        frame.innerHTML =
            `<div class="pane-surface"></div>` +
            headFor(kind) +
            (kind === 'terminal' ? `<span class="zt-pip" hidden aria-hidden="true"></span>` : ``) +
            `<div class="pane-resize" data-metaframe-resize aria-hidden="true" title="Drag to resize the grid${kind === 'terminal' ? ' · Shift-drag for the font size' : ''}"></div>`;
        host.stage.append(frame);
        const head = frame.querySelector<HTMLElement>('.pane-head')!;
        // Terminal-only spans are absent on notes: an unattached span keeps
        // the sync path branch-free (it is never appended or read there).
        const pick = (selector: string): HTMLElement =>
            frame.querySelector<HTMLElement>(selector) ?? document.createElement('span');
        const dom: FrameDom = {
            frame,
            head,
            pip: frame.querySelector<HTMLElement>('.zt-pip') ?? undefined,
            panel: frame.querySelector<HTMLElement>('[data-act="panel"]') ?? undefined,
            keyboard: frame.querySelector<HTMLElement>('[data-act="keyboard"]') ?? undefined,
            title: frame.querySelector<HTMLElement>('.pane-title')!,
            size: pick('.pane-size'),
            scale: pick('.pane-scale'),
            activity: pick('.zt-activity'),
            idle: pick('.zt-idle'),
            scroll: pick('.zt-scroll'),
        };
        doms.set(key, dom);
        dom.pip?.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            event.stopPropagation();
            host.onGrab?.(key);
        });
        bindDrag(
            head,
            (event) => {
                if (targetOf(event)?.closest('button')) return undefined;
                host.onGrab?.(key);
                return { x: event.clientX, y: event.clientY, moved: false };
            },
            (event, drag) => {
                const scale = host.pxPerUnit();
                if (!scale) return;
                const dx = (event.clientX - drag.x) / scale.sx;
                const dy = (event.clientY - drag.y) / scale.sy;
                if (dx || dy) {
                    host.onMove(key, dx, dy);
                    drag.x = event.clientX;
                    drag.y = event.clientY;
                    drag.moved = true;
                    queueRects();
                }
            },
            (drag) => {
                if (drag.moved) host.onSettled(key);
            },
        );
        head.addEventListener('dblclick', () => host.onAction(key, 'focus'));

        const grip = frame.querySelector<HTMLElement>('.pane-resize')!;
        bindDrag(
            grip,
            (event) => {
                const size = sizeOf(key);
                const note = kind === 'note' ? host.noteSizeOf(key) : { width: 0, height: 0 };
                // Width comes from the model-projected rect, not a DOM measurement.
                return {
                    x: event.clientX,
                    y: event.clientY,
                    columns: size.columns,
                    rows: size.rows,
                    width: host.rectOf(key)?.width ?? 0,
                    noteWidth: note.width,
                    noteHeight: note.height,
                    scaleMode: event.shiftKey && kind === 'terminal',
                    startScale: host.defOf(key)?.scale ?? 1,
                };
            },
            (event, rDrag) => {
                const px = host.pxPerUnit();
                if (!px) return;
                if (rDrag.scaleMode) {
                    const ratio =
                        (rDrag.width + (event.clientX - rDrag.x)) / Math.max(1, rDrag.width);
                    host.onScale(key, clamp(rDrag.startScale * ratio, MIN_SCALE, MAX_SCALE));
                    return;
                }
                // World Y projects screen-up (sy < 0): pulling the corner down-screen grows the window.
                if (kind === 'note') {
                    // World units grow with the pointer's screen travel at this zoom.
                    host.onNoteResize(
                        key,
                        rDrag.noteWidth + (event.clientX - rDrag.x) / Math.abs(px.sx),
                        Math.max(
                            NOTE_MIN_HEIGHT,
                            rDrag.noteHeight + (event.clientY - rDrag.y) / Math.abs(px.sy),
                        ),
                    );
                    queueRects();
                    return;
                }
                const scale = host.defOf(key)?.scale ?? 1;
                const columns = clamp(
                    Math.round(
                        rDrag.columns + (event.clientX - rDrag.x) / px.sx / cellWidth(scale),
                    ),
                    MIN_COLUMNS,
                    MAX_COLUMNS,
                );
                const rows = clamp(
                    Math.round(
                        rDrag.rows +
                            (event.clientY - rDrag.y) / Math.abs(px.sy) / cellHeight(scale),
                    ),
                    MIN_ROWS,
                    MAX_ROWS,
                );
                const current = sizeOf(key);
                if (columns !== current.columns || rows !== current.rows) {
                    host.onResize(key, columns, rows);
                    queueRects();
                }
            },
            () => host.onSettled(key),
            true,
        );

        frame.addEventListener('click', (event) => {
            const act = actOf(event) as FrameAction | undefined;
            if (act) host.onAction(key, act);
        });
        return dom;
    };

    /**
     * A terminal plate under a note must not slice its head/surface across
     * the note card: frames are a layer above the graph nodes, so without
     * clipping, chrome wins over note bodies it sits underneath (09-note).
     * The head floats above the plate (negative local y), so the outer
     * path extends up to include it; note rects become evenodd holes.
     */
    const clipAgainstNotes = (
        rect: { left: number; top: number; width: number; height: number },
        holes: readonly { left: number; top: number; width: number; height: number }[],
        headHeight: number,
    ): string => {
        const covering = holes.filter(
            (hole) =>
                hole.left < rect.left + rect.width &&
                hole.left + hole.width > rect.left &&
                hole.top < rect.top + rect.height &&
                hole.top + hole.height > rect.top,
        );
        if (!covering.length) return '';
        const n2 = (n: number): number => Math.round(n * 100) / 100;
        const outer = `M0 ${n2(-headHeight)}H${n2(rect.width)}V${n2(rect.height)}H0Z`;
        const cuts = covering
            .map(
                (hole) =>
                    `M${n2(hole.left - rect.left)} ${n2(hole.top - rect.top)}` +
                    `H${n2(hole.left + hole.width - rect.left)}` +
                    `V${n2(hole.top + hole.height - rect.top)}` +
                    `H${n2(hole.left - rect.left)}Z`,
            )
            .join('');
        return `path(evenodd, "${outer}${cuts}")`;
    };

    /** Coalesce rect refreshes into one frame (drags can queue many). */
    const queueRects = (): void => {
        if (rectQueued) return;
        rectQueued = true;
        requestAnimationFrame(() => {
            rectQueued = false;
            refreshRects();
        });
    };

    const refreshRects = (): void => {
        const live = new Set(host.keys());
        const noteRects = [...live].flatMap((key) => {
            if (kindOf(key) !== 'note') return [];
            const rect = host.rectOf(key);
            return rect ? [rect] : [];
        });
        let anyActive = false;
        for (const key of live) {
            const dom = ensureDom(key);
            const rect = host.rectOf(key);
            if (!rect) {
                dom.frame.hidden = true;
                continue;
            }
            // `rectOf` answers in the stage's coordinate space already. The
            // plate is the window, exactly: no inset, so the surface and the
            // matrix share one rect at any fractional camera zoom.
            dom.frame.hidden = false;
            place(dom.frame, rect);
            // The pill floats above the surface; near the top edge it would be
            // clipped by the viewport, so it tucks inside instead. The lift is
            // the pill's own measured height — chrome sizing, not world geometry.
            const head = dom.head;
            const lift = head.offsetHeight + 8;
            dom.frame.classList.toggle('head-inside', rect.top < lift);
            // Notes stack above terminals (projection order): clip this
            // plate where a note card covers it. Notes are never clipped.
            dom.frame.style.clipPath =
                kindOf(key) === 'terminal'
                    ? clipAgainstNotes(rect, noteRects, head.offsetHeight + 2)
                    : '';
            if (dom.frame.dataset['mfActive'] === 'true') anyActive = true;
        }
        for (const [key, dom] of [...doms]) {
            if (!live.has(key)) {
                dom.frame.remove();
                doms.delete(key);
            }
        }
        if (anyActive) queueRects();
    };

    const syncChrome = (): void => {
        for (const key of host.keys()) {
            const dom = ensureDom(key);
            const def = host.defOf(key);
            const kind = def ? 'terminal' : 'note';
            dom.title.textContent = def?.title ?? key.replace('note:', 'note ');
            dom.frame.classList.toggle('zt-focused', focusedKey === key);
            dom.frame.classList.toggle('zt-note-frame', kind === 'note');
            if (kind !== 'terminal') continue;
            const size = sizeOf(key);
            const scale = def?.scale ?? 1;
            const status = host.statusOf(key);
            if (dom.panel) setPressed(dom.panel, def?.panelOpen ?? false);
            if (dom.keyboard) setPressed(dom.keyboard, def?.keyboardOpen ?? false);
            const scroll = status.scroll;
            const unreadTitle = 'Output since you last looked';
            const busyTitle = 'Producing output';
            // The pip is the at-rest status: the head fades, the pip stays.
            if (dom.pip) {
                const scrolledBack = (scroll?.offset ?? 0) > 0;
                dom.pip.hidden = !(status.unread || status.busy || scrolledBack);
                dom.pip.textContent = scrolledBack ? '↑' : '';
                dom.pip.classList.toggle('unread', status.unread);
                dom.pip.classList.toggle('busy', status.busy && !status.unread && !scrolledBack);
                dom.pip.classList.toggle('back', scrolledBack);
                dom.pip.title = scrolledBack
                    ? `${scroll?.offset ?? 0} lines back — click to focus`
                    : status.unread
                      ? `${unreadTitle} — click to focus`
                      : busyTitle;
            }
            dom.size.textContent = `${size.columns}×${size.rows}`;
            dom.scale.hidden = Math.abs(scale - 1) < 0.01;
            dom.scale.textContent = `${scale.toFixed(2)}×`;
            dom.activity.hidden = !(status.unread || status.busy);
            dom.activity.textContent = status.unread ? '●' : '○';
            dom.activity.classList.toggle('unread', status.unread);
            dom.activity.title = status.unread ? unreadTitle : busyTitle;
            dom.idle.textContent = status.idle;
            dom.scroll.hidden = !scroll || scroll.offset <= 0;
            if (scroll && scroll.offset > 0) {
                dom.scroll.textContent = `↑${scroll.offset}`;
                dom.scroll.title = `${scroll.offset} lines back — click for the newest output`;
            }
        }
        // Plate order follows the host's stacking order (`keys()`:
        // terminals by raise-on-focus, notes last), never focused-last —
        // a focused terminal must not leapfrog a note that covers it.
        // Deferred a frame: moving plates under an in-flight pointerdown
        // (focus arrives from the press itself) would swallow that press.
        // Skipped when the order is unchanged: re-appending the plate being
        // dragged (syncChrome runs per move) would break its pointer capture.
        const order = host.keys().join('|');
        if (order !== lastOrder) lastOrder = order;
        else {
            refreshRects();
            return;
        }
        if (!restackQueued) {
            restackQueued = true;
            requestAnimationFrame(() => {
                restackQueued = false;
                for (const key of host.keys()) {
                    const dom = doms.get(key);
                    if (dom?.frame.isConnected) host.stage.append(dom.frame);
                }
            });
        }
        refreshRects();
    };

    return {
        refreshRects,
        syncChrome,
        setFocused: (key) => {
            focusedKey = key;
            syncChrome();
        },
    };
};
