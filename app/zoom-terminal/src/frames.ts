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
import type { WallConfig } from './settings';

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

export type FrameAction = 'focus' | 'close' | 'pin' | 'bottom';

export type FramesHost = {
    readonly stage: HTMLElement;
    readonly keys: () => readonly string[];
    readonly kindOf: (key: string) => FrameKind;
    readonly titleOf: (key: string) => string;
    readonly statusOf: (key: string) => FrameStatus;
    /** The wall at this window: the global config plus its own override. */
    readonly wallOf: (key: string) => WallConfig;
    /** Terminal grid size. */
    readonly sizeOf: (key: string) => { readonly columns: number; readonly rows: number };
    readonly scaleOf: (key: string) => number;
    /** A window's rect in the stage's own coordinate space (the canvas origin). */
    readonly rectOf: (
        key: string,
    ) => { left: number; top: number; width: number; height: number } | undefined;
    readonly pxPerUnit: () => { readonly sx: number; readonly sy: number } | undefined;
    /** World units per terminal cell at the window's own scale. */
    readonly cellOf: (key: string) => { readonly charW: number; readonly lineH: number };
    /** A note's size in world units. */
    readonly noteSizeOf: (key: string) => { readonly width: number; readonly height: number };
    /** Get elevation order for z-index stacking. */
    readonly orderOf?: (key: string) => number | undefined;
    /** Global wall config for floor/guides toggles. */
    readonly wallConfig?: () => WallConfig;
    /** Check if a window/note is pinned (screen-fixed). */
    readonly isPinned?: (key: string) => boolean;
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
    /** Output arrived in an unfocused window: flash its plate, no new layer. */
    flash(key: string): void;
    /** Update floor grid CSS variables from camera position. */
    updateFloor(pxPerUnit: { sx: number; sy: number }, viewport: { x: number; y: number }): void;
    /** Show/hide drag guides. */
    setGuides(guides: { x?: number; y?: number }[] | null): void;
};

const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value));

const MIN_NOTE_HEIGHT = 80;

type FrameDom = {
    frame: HTMLElement;
    head: HTMLElement;
    pip: HTMLElement;
    title: HTMLElement;
    size: HTMLElement;
    scale: HTMLElement;
    activity: HTMLElement;
    idle: HTMLElement;
    scroll: HTMLElement;
    /** The head's height, measured once: every frame must not reflow for it. */
    lift?: number;
};

export const mountFrames = (host: FramesHost): FramesHandle => {
    const doms = new Map<string, FrameDom>();
    let rectQueued = false;
    let focusedKey: string | undefined;

    // Guide elements for snap alignment during drag
    const guideLayer = document.createElement('div');
    guideLayer.className = 'zt-guides';
    guideLayer.style.cssText = `
        position: absolute;
        top: 0; left: 0; right: 0; bottom: 0;
        pointer-events: none;
        z-index: 1000;
    `;
    host.stage.append(guideLayer);
    const guides: HTMLElement[] = [];

    /** Find snap guides for a dragged rect against other surfaces. */
    const findSnapGuides = (
        dragKey: string,
        dragRect: { left: number; top: number; width: number; height: number },
        pxPerUnit: { sx: number; sy: number },
    ): { x?: number; y?: number }[] => {
        const threshold = 4 / Math.abs(pxPerUnit.sx); // world units
        const guideLines: { x?: number; y?: number }[] = [];
        const dragEdges = {
            left: dragRect.left,
            right: dragRect.left + dragRect.width,
            top: dragRect.top,
            bottom: dragRect.top + dragRect.height,
            centerX: dragRect.left + dragRect.width / 2,
            centerY: dragRect.top + dragRect.height / 2,
        };
        for (const key of host.keys()) {
            if (key === dragKey) continue;
            const rect = host.rectOf(key);
            if (!rect) continue;
            const otherEdges = {
                left: rect.left,
                right: rect.left + rect.width,
                top: rect.top,
                bottom: rect.top + rect.height,
                centerX: rect.left + rect.width / 2,
                centerY: rect.top + rect.height / 2,
            };
            // Check vertical alignment (left/right/center edges)
            if (Math.abs(dragEdges.left - otherEdges.left) < threshold) {
                guideLines.push({ x: otherEdges.left, y: undefined });
            }
            if (Math.abs(dragEdges.right - otherEdges.right) < threshold) {
                guideLines.push({ x: otherEdges.right, y: undefined });
            }
            if (Math.abs(dragEdges.centerX - otherEdges.centerX) < threshold) {
                guideLines.push({ x: otherEdges.centerX, y: undefined });
            }
            // Check horizontal alignment (top/bottom/center edges)
            if (Math.abs(dragEdges.top - otherEdges.top) < threshold) {
                guideLines.push({ x: undefined, y: otherEdges.top });
            }
            if (Math.abs(dragEdges.bottom - otherEdges.bottom) < threshold) {
                guideLines.push({ x: undefined, y: otherEdges.bottom });
            }
            if (Math.abs(dragEdges.centerY - otherEdges.centerY) < threshold) {
                guideLines.push({ x: undefined, y: otherEdges.centerY });
            }
        }
        return guideLines;
    };

    const headFor = (kind: FrameKind, key: string): string => {
        const pinned = host.isPinned?.(key) ?? false;
        const pinTitle = pinned ? 'Drop the terminal into the space' : 'Pin over the screen';
        const pinIcon = pinned ? '⇱' : '⇲';
        return `<div class="pane-head" data-metaframe-move>` +
            `<span class="pane-title"></span>` +
            (kind === 'terminal'
                ? `<span class="zt-activity" hidden></span><span class="zt-idle"></span>` +
                  `<span class="pane-spacer"></span><span class="pane-scale" title="Font size" hidden></span>` +
                  `<span class="pane-size" title="Grid size"></span>` +
                  `<button type="button" class="zt-scroll" data-act="bottom" hidden></button>` +
                  `<button type="button" data-act="focus" title="Focus keyboard / dive (double-click head)">⤢</button>` +
                  `<button type="button" data-act="pin" title="${pinTitle}">${pinIcon}</button>`
                : `<span class="pane-spacer"></span>` +
                  `<button type="button" data-act="pin" title="${pinTitle}">${pinIcon}</button>`) +
            `<button type="button" data-act="close" title="Close">×</button>` +
            `</div>`;
    };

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
            headFor(kind, key) +
            `<span class="zt-pip" aria-hidden="true" hidden></span>` +
            `<div class="pane-resize" data-metaframe-resize aria-hidden="true" title="Drag to resize the grid${kind === 'terminal' ? ' · Shift-drag for the font size' : ''}"></div>`;
        host.stage.append(frame);
        const dom: FrameDom = {
            frame,
            head: frame.querySelector<HTMLElement>('.pane-head')!,
            pip: frame.querySelector<HTMLElement>('.zt-pip')!,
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
        const head = dom.head;
        // The pip is inside the frame at rest, so a window needs no visible
        // head to say it has output; pressing it makes this window the target.
        dom.pip.addEventListener('pointerdown', (event) => {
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
                // Draw snap guides
                const wall = host.wallConfig?.();
                if (wall?.guides) {
                    const rect = host.rectOf(key);
                    if (rect) {
                        const guides = findSnapGuides(key, rect, scale);
                        setGuides(guides);
                    }
                }
                requestAnimationFrame(() => refreshRects());
            }
        });
        head.addEventListener('pointerup', () => {
            if (!drag) return;
            const moved = drag.moved;
            drag = undefined;
            setGuides(null);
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
                host.onScale(key, clamp(rDrag.startScale * ratio, 0.6, 1.8));
                return;
            }
            // World Y projects screen-up (sy < 0): pulling the corner down-screen grows the window.
            if (kind === 'note') {
                // World units grow with the pointer's screen travel at this zoom.
                host.onNoteResize(
                    key,
                    rDrag.noteWidth + (event.clientX - rDrag.x) / Math.abs(px.sx),
                    Math.max(
                        MIN_NOTE_HEIGHT,
                        rDrag.noteHeight + (event.clientY - rDrag.y) / Math.abs(px.sy),
                    ),
                );
                // Draw snap guides for note resize
                const wall = host.wallConfig?.();
                if (wall?.guides) {
                    const rect = host.rectOf(key);
                    if (rect) {
                        // Calculate projected rect after resize
                        const newWidth = rDrag.noteWidth + (event.clientX - rDrag.x) / Math.abs(px.sx);
                        const newHeight = Math.max(
                            MIN_NOTE_HEIGHT,
                            rDrag.noteHeight + (event.clientY - rDrag.y) / Math.abs(px.sy),
                        );
                        const projectedRect = { ...rect, width: newWidth * px.sx, height: newHeight * Math.abs(px.sy) };
                        const guides = findSnapGuides(key, projectedRect, px);
                        setGuides(guides);
                    }
                }
                requestAnimationFrame(() => refreshRects());
                return;
            }
            const cell = host.cellOf(key);
            const columns = clamp(
                Math.round(rDrag.columns + (event.clientX - rDrag.x) / px.sx / cell.charW),
                24,
                180,
            );
            const rows = clamp(
                Math.round(rDrag.rows + (event.clientY - rDrag.y) / Math.abs(px.sy) / cell.lineH),
                8,
                60,
            );
            if (columns !== host.sizeOf(key).columns || rows !== host.sizeOf(key).rows) {
                host.onResize(key, columns, rows);
                // Draw snap guides for terminal resize
                const wall = host.wallConfig?.();
                if (wall?.guides) {
                    const rect = host.rectOf(key);
                    if (rect) {
                        // Estimate projected rect after resize
                        const newWidth = (columns * cell.charW) * px.sx;
                        const newHeight = (rows * cell.lineH) * Math.abs(px.sy);
                        const projectedRect = { ...rect, width: newWidth, height: newHeight };
                        const guides = findSnapGuides(key, projectedRect, px);
                        setGuides(guides);
                    }
                }
                requestAnimationFrame(() => refreshRects());
            }
        });
        grip.addEventListener('pointerup', () => {
            if (!rDrag) return;
            rDrag = undefined;
            setGuides(null);
            host.onSettled(key);
        });

        frame.addEventListener('click', (event) => {
            const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset[
                'act'
            ];
            if (act === 'focus' || act === 'close' || act === 'pin' || act === 'bottom')
                host.onAction(key, act);
        });
        return dom;
    };

    const refreshRects = (): void => {
        const live = new Set(host.keys());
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
            // Z-index from elevation order: higher order = front
            if (host.orderOf) {
                const order = host.orderOf(key);
                if (order !== undefined) dom.frame.style.zIndex = String(order);
            }
            // The pill floats above the surface; near the top edge it would be
            // clipped by the viewport, so it tucks inside instead. The lift is
            // the pill's own height, measured once: reading it on every camera
            // frame would force a synchronous layout of every plate.
            dom.lift ??= dom.head.offsetHeight + 8;
            dom.frame.classList.toggle('head-inside', rect.top < dom.lift);
            if (dom.frame.dataset['mfActive'] === 'true') anyActive = true;
        }
        for (const [key, dom] of [...doms]) {
            if (!live.has(key)) {
                dom.frame.remove();
                doms.delete(key);
            }
        }
        if (anyActive && !rectQueued) {
            rectQueued = true;
            requestAnimationFrame(() => {
                rectQueued = false;
                refreshRects();
            });
        }
    };

    const flashTimers = new Map<string, ReturnType<typeof setTimeout>>();

    /** Output in an unfocused window: animate its plate, then settle it. */
    const flash = (key: string): void => {
        const dom = doms.get(key);
        if (!dom || !host.wallOf(key).flash) return;
        // Reduced motion keeps the edge (which still says what changed) but
        // never animates the plate.
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        dom.frame.dataset['flash'] = 'true';
        clearTimeout(flashTimers.get(key));
        const ms =
            Number.parseFloat(getComputedStyle(dom.frame).getPropertyValue('--zt-flash-ms')) || 320;
        flashTimers.set(
            key,
            setTimeout(() => {
                delete dom.frame.dataset['flash'];
                flashTimers.delete(key);
            }, ms),
        );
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
            const wall = host.wallOf(key);
            const scrolled = (status.scroll?.offset ?? 0) > 0;
            const state = scrolled
                ? 'back'
                : status.unread
                  ? 'unread'
                  : status.busy
                    ? 'busy'
                    : 'idle';
            // The plate carries the status: CSS draws the edge and the flash
            // from it, so the wall has no separate layer.
            dom.frame.dataset['edge'] = wall.edge ? 'true' : 'false';
            dom.frame.dataset['status'] = state;
            // The pip is the always-visible status: a filled dot after output,
            // an arrow when the view is not following the live screen.
            dom.pip.hidden = !wall.pip;
            // A filled pip says "output", a ring says "busy", and an arrow
            // says "this view is not following the live screen".
            dom.pip.textContent = scrolled ? '↑' : '';
            dom.pip.classList.toggle('busy', status.busy && !status.unread && !scrolled);
            dom.pip.classList.toggle('unread', status.unread);
            dom.pip.classList.toggle('back', scrolled);
            dom.pip.title = scrolled
                ? `${status.scroll?.offset ?? 0} lines back — click for the newest output`
                : status.unread
                  ? 'Output since you last looked'
                  : status.busy
                    ? 'Producing output'
                    : 'Idle';
            dom.pip.setAttribute('aria-label', `${host.titleOf(key)} ${dom.pip.title}`);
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
            // Update pin button for terminals and notes
            const pinned = host.isPinned?.(key) ?? false;
            const pinButton = dom.head.querySelector<HTMLButtonElement>('[data-act="pin"]');
            if (pinButton) {
                pinButton.textContent = pinned ? '⇱' : '⇲';
                pinButton.title = pinned ? 'Drop into the space' : 'Pin over the screen';
            }
        }
        refreshRects();
    };

    /** Update floor grid CSS variables from camera position. */
    const updateFloor = (
        pxPerUnit: { sx: number; sy: number },
        viewport: { x: number; y: number },
    ): void => {
        const wall = host.wallConfig?.();
        if (!wall?.floor) {
            host.stage.style.removeProperty('--zt-floor-size');
            host.stage.style.removeProperty('--zt-floor-x');
            host.stage.style.removeProperty('--zt-floor-y');
            host.stage.style.removeProperty('--zt-floor-alpha');
            return;
        }
        const size = 70 * pxPerUnit.sx;
        host.stage.style.setProperty('--zt-floor-size', `${size}px`);
        host.stage.style.setProperty('--zt-floor-x', `${viewport.x}px`);
        host.stage.style.setProperty('--zt-floor-y', `${viewport.y}px`);
        host.stage.style.setProperty('--zt-floor-alpha', '0.06');
    };

    /** Show/hide drag guides. */
    const setGuides = (guideLines: { x?: number; y?: number }[] | null): void => {
        const wall = host.wallConfig?.();
        if (!wall?.guides) {
            for (const g of guides) g.remove();
            guides.length = 0;
            return;
        }
        // Clear existing
        for (const g of guides) g.remove();
        guides.length = 0;
        if (!guideLines) return;
        // Create new guide lines
        for (const line of guideLines) {
            const el = document.createElement('div');
            el.className = 'zt-guide';
            el.style.cssText = `
                position: absolute;
                background: var(--tg-accent, #7cc4ff);
                opacity: 0.6;
                pointer-events: none;
            `;
            if (line.x !== undefined) {
                el.style.left = `${line.x}px`;
                el.style.top = '0';
                el.style.width = '1px';
                el.style.height = '100%';
            } else if (line.y !== undefined) {
                el.style.left = '0';
                el.style.top = `${line.y}px`;
                el.style.width = '100%';
                el.style.height = '1px';
            }
            guideLayer.append(el);
            guides.push(el);
        }
    };

    return {
        refreshRects,
        syncChrome,
        setFocused: (key) => {
            focusedKey = key;
            syncChrome();
        },
        flash,
        updateFloor,
        setGuides,
    };
};
