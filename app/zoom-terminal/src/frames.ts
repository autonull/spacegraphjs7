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
import {
    clamp,
    MAX_COLUMNS,
    MAX_ROWS,
    MAX_SCALE,
    MIN_COLUMNS,
    MIN_ROWS,
    MIN_SCALE,
    NOTE_MIN_HEIGHT,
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
    readonly kindOf: (key: string) => FrameKind;
    readonly titleOf: (key: string) => string;
    readonly statusOf: (key: string) => FrameStatus;
    /** Terminal grid size. */
    readonly sizeOf: (key: string) => { readonly columns: number; readonly rows: number };
    readonly scaleOf: (key: string) => number;
    /** Whether this terminal's control satellite is open (head button state). */
    readonly panelOpenOf?: (key: string) => boolean;
    /** Whether this terminal's on-screen keyboard is open (head button state). */
    readonly keyboardOpenOf?: (key: string) => boolean;
    /** A window's rect in the stage's own coordinate space (the canvas origin). */
    readonly rectOf: (
        key: string,
    ) => { left: number; top: number; width: number; height: number } | undefined;
    readonly pxPerUnit: () => { readonly sx: number; readonly sy: number } | undefined;
    /** World units per terminal cell at the window's own scale. */
    readonly cellOf: (key: string) => { readonly charW: number; readonly lineH: number };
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

export const mountFrames = (host: FramesHost): FramesHandle => {
    const doms = new Map<string, FrameDom>();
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
        const kind = host.kindOf(key);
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
        const dom: FrameDom = {
            frame,
            head,
            pip: frame.querySelector<HTMLElement>('.zt-pip') ?? undefined,
            panel: frame.querySelector<HTMLElement>('[data-act="panel"]') ?? undefined,
            keyboard: frame.querySelector<HTMLElement>('[data-act="keyboard"]') ?? undefined,
            title: frame.querySelector<HTMLElement>('.pane-title')!,
            size: frame.querySelector<HTMLElement>('.pane-size') ?? document.createElement('span'),
            scale:
                frame.querySelector<HTMLElement>('.pane-scale') ?? document.createElement('span'),
            activity:
                frame.querySelector<HTMLElement>('.zt-activity') ?? document.createElement('span'),
            idle: frame.querySelector<HTMLElement>('.zt-idle') ?? document.createElement('span'),
            scroll:
                frame.querySelector<HTMLElement>('.zt-scroll') ?? document.createElement('span'),
        };
        doms.set(key, dom);
        dom.pip?.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            event.stopPropagation();
            host.onGrab?.(key);
        });
        let drag: { x: number; y: number; moved: boolean } | undefined;
        head.addEventListener('pointerdown', (event) => {
            if ((event.target as HTMLElement).closest('button')) return;
            host.onGrab?.(key);
            drag = { x: event.clientX, y: event.clientY, moved: false };
            head.setPointerCapture(event.pointerId);
            event.preventDefault();
        });
        head.addEventListener('pointermove', (event) => {
            if (!drag) return;
            const scale = host.pxPerUnit();
            if (!scale) return;
            const dx = (event.clientX - drag.x) / scale.sx;
            const dy = (event.clientY - drag.y) / scale.sy;
            if (dx || dy) {
                host.onMove(key, dx, dy);
                drag = { x: event.clientX, y: event.clientY, moved: true };
                queueRects();
            }
        });
        head.addEventListener('pointerup', () => {
            if (!drag) return;
            const moved = drag.moved;
            drag = undefined;
            if (moved) host.onSettled(key);
        });
        head.addEventListener('dblclick', () => host.onAction(key, 'focus'));

        const grip = frame.querySelector<HTMLElement>('.pane-resize')!;
        let rDrag:
            | {
                  x: number;
                  y: number;
                  columns: number;
                  rows: number;
                  /** Screen width of the window at pointerdown (scale mode). */
                  width: number;
                  /** World size of a note at pointerdown. */
                  noteWidth: number;
                  noteHeight: number;
                  scaleMode: boolean;
                  startScale: number;
              }
            | undefined;
        grip.addEventListener('pointerdown', (event) => {
            const size = host.sizeOf(key);
            const note = kind === 'note' ? host.noteSizeOf(key) : { width: 0, height: 0 };
            // Width comes from the model-projected rect, not a DOM measurement.
            const rect = host.rectOf(key);
            rDrag = {
                x: event.clientX,
                y: event.clientY,
                columns: size.columns,
                rows: size.rows,
                width: rect?.width ?? 0,
                noteWidth: note.width,
                noteHeight: note.height,
                scaleMode: event.shiftKey && kind === 'terminal',
                startScale: host.scaleOf(key),
            };
            grip.setPointerCapture(event.pointerId);
            event.preventDefault();
            event.stopPropagation();
        });
        grip.addEventListener('pointermove', (event) => {
            if (!rDrag) return;
            const px = host.pxPerUnit();
            if (!px) return;
            if (rDrag.scaleMode) {
                const ratio = (rDrag.width + (event.clientX - rDrag.x)) / Math.max(1, rDrag.width);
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
            const cell = host.cellOf(key);
            const columns = clamp(
                Math.round(rDrag.columns + (event.clientX - rDrag.x) / px.sx / cell.charW),
                MIN_COLUMNS,
                MAX_COLUMNS,
            );
            const rows = clamp(
                Math.round(rDrag.rows + (event.clientY - rDrag.y) / Math.abs(px.sy) / cell.lineH),
                MIN_ROWS,
                MAX_ROWS,
            );
            const current = host.sizeOf(key);
            if (columns !== current.columns || rows !== current.rows) {
                host.onResize(key, columns, rows);
                queueRects();
            }
        });
        grip.addEventListener('pointerup', () => {
            if (!rDrag) return;
            rDrag = undefined;
            host.onSettled(key);
        });

        frame.addEventListener('click', (event) => {
            const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset[
                'act'
            ] as FrameAction | undefined;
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
            if (host.kindOf(key) !== 'note') return [];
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
            dom.frame.style.left = `${rect.left}px`;
            dom.frame.style.top = `${rect.top}px`;
            dom.frame.style.width = `${rect.width}px`;
            dom.frame.style.height = `${rect.height}px`;
            // The pill floats above the surface; near the top edge it would be
            // clipped by the viewport, so it tucks inside instead. The lift is
            // the pill's own measured height — chrome sizing, not world geometry.
            const head = dom.head;
            const lift = head.offsetHeight + 8;
            dom.frame.classList.toggle('head-inside', rect.top < lift);
            // Notes stack above terminals (projection order): clip this
            // plate where a note card covers it. Notes are never clipped.
            dom.frame.style.clipPath =
                host.kindOf(key) === 'terminal'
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
            const kind = host.kindOf(key);
            dom.title.textContent = host.titleOf(key);
            dom.frame.classList.toggle('zt-focused', focusedKey === key);
            dom.frame.classList.toggle('zt-note-frame', kind === 'note');
            if (kind !== 'terminal') continue;
            const size = host.sizeOf(key);
            const scale = host.scaleOf(key);
            const status = host.statusOf(key);
            dom.panel?.setAttribute(
                'aria-pressed',
                String(host.panelOpenOf?.(key) ?? false),
            );
            dom.keyboard?.setAttribute(
                'aria-pressed',
                String(host.keyboardOpenOf?.(key) ?? false),
            );
            // The pip is the at-rest status: the head fades, the pip stays.
            if (dom.pip) {
                const scrolledBack = (status.scroll?.offset ?? 0) > 0;
                dom.pip.hidden = !(status.unread || status.busy || scrolledBack);
                dom.pip.textContent = scrolledBack ? '↑' : '';
                dom.pip.classList.toggle('unread', status.unread);
                dom.pip.classList.toggle('busy', status.busy && !status.unread && !scrolledBack);
                dom.pip.classList.toggle('back', scrolledBack);
                dom.pip.title = scrolledBack
                    ? `${status.scroll?.offset ?? 0} lines back — click to focus`
                    : status.unread
                      ? 'Output since you last looked — click to focus'
                      : 'Producing output';
            }
            dom.size.textContent = `${size.columns}×${size.rows}`;
            dom.scale.hidden = Math.abs(scale - 1) < 0.01;
            dom.scale.textContent = `${scale.toFixed(2)}×`;
            dom.activity.hidden = !(status.unread || status.busy);
            dom.activity.textContent = status.unread ? '●' : '○';
            dom.activity.classList.toggle('unread', status.unread);
            dom.activity.title = status.unread
                ? 'Output since you last looked'
                : 'Producing output';
            dom.idle.textContent = status.idle;
            const scroll = status.scroll;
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
