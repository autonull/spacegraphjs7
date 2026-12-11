/**
 * Hover-activated affordance frames ("metaframes").
 *
 * A metaframe is invisible until a pointer is over its target. It then
 * draws a subtle, border-only, color-coded outline with a one-icon chip
 * naming what the target offers (no fill, no words):
 *
 *   select   (blue)    click to select / expand        cursor: pointer
 *   zoom     (violet)  scroll or pinch to change band  cursor: zoom-in
 *   move     (amber)   drag to reposition              cursor: grab
 *   resize   (green)   drag the corner to rescale      cursor: nwse-resize
 *   activate (rose)    press the control               cursor: pointer
 *
 * Frames are pooled per pointer: each active pointer (the mouse, a pen,
 * or each finger of a multitouch gesture) owns its own frame element, so
 * simultaneous cursors can light up different targets at once instead of
 * stealing one shared highlight. Released frames return to the pool.
 *
 * Targets declare themselves declaratively:
 *   [data-metaframe="select|zoom|move|resize|activate"] — frame this element
 *   [data-metaframe-move] / [data-metaframe-resize] — frame the owning
 *       [data-metaframe-owner] ancestor (e.g. a widget head / corner grip)
 *   <button>, links, inputs — framed as `activate` around themselves
 *
 * The OS cursor is singular, so the stage cursor follows the most recent
 * pointer; the per-pointer frames are what disambiguate multiple cursors.
 *
 * The stylesheet is renderer-owned: `mountMetaframes` injects
 * `METAFRAME_CSS` once, so hosts declare affordances only and theme via
 * the `--accent` / `--panel` vars the rules fall back through.
 */
export type MetaframeAffordance = 'select' | 'zoom' | 'move' | 'resize' | 'activate';

/**
 * The one metaframe stylesheet, injected by `mountMetaframes` (idempotent
 * per document): frame borders, the zoom wash, the resize nub, the label
 * chip and the stage cursors. Affordance colours arrive per frame via
 * `--mf-color`; hosts theme through `--accent` / `--panel`.
 */
export const METAFRAME_CSS = `
.metaframe {
    position: absolute;
    z-index: 1000;
    pointer-events: none;
    border: 1px solid color-mix(in srgb, var(--mf-color, var(--accent, #5b8cff)) 62%, transparent);
    opacity: 0;
    transition: opacity 0.16s ease;
}
.metaframe.on {
    opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
    .metaframe {
        transition: none;
    }
}
.metaframe[data-affordance='zoom'] {
    background: color-mix(in srgb, var(--mf-color, var(--accent, #5b8cff)) 9%, transparent);
}
.metaframe[data-affordance='resize']::after {
    content: '';
    position: absolute;
    right: -1px;
    bottom: -1px;
    width: 7px;
    height: 7px;
    background: color-mix(in srgb, var(--mf-color, var(--accent, #5b8cff)) 80%, transparent);
}
.metaframe-label {
    position: absolute;
    top: -23px;
    left: 0;
    white-space: nowrap;
    font: 600 10px/1.5 ui-monospace, monospace;
    letter-spacing: 0.02em;
    color: var(--mf-color);
    background: var(--panel, #16191d);
    border: 1px solid color-mix(in srgb, var(--mf-color, var(--accent, #5b8cff)) 62%, transparent);
    padding: 1px 6px;
    font-size: 11px;
}
.metaframe.label-inside .metaframe-label {
    top: 4px;
}
[data-mf-cursor='select'],
[data-mf-cursor='activate'] {
    cursor: pointer;
}
[data-mf-cursor='move'] {
    cursor: grab;
}
[data-mf-cursor='resize'] {
    cursor: nwse-resize;
}
[data-mf-cursor='zoom'] {
    cursor: zoom-in;
}
`;

const METAFRAME_STYLE_ID = 'sg-metaframe-css';

/** Inject `METAFRAME_CSS` once per document (no-op without a DOM). */
const ensureMetaframeCss = (): void => {
    if (typeof document === 'undefined' || document.getElementById(METAFRAME_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = METAFRAME_STYLE_ID;
    style.textContent = METAFRAME_CSS;
    document.head.append(style);
};

export const AFFORDANCES: Record<
    MetaframeAffordance,
    { color: string; icon: string; cursor: string }
> = {
    select: { color: '#5b8cff', icon: '👆', cursor: 'pointer' },
    zoom: { color: '#a678ff', icon: '🔍', cursor: 'zoom-in' },
    move: { color: '#e8a33d', icon: '✋', cursor: 'grab' },
    resize: { color: '#2fbf8f', icon: '🤏', cursor: 'nwse-resize' },
    activate: { color: '#e35d7a', icon: '🔘', cursor: 'pointer' },
};

export type MetaframeInfo = { pointerId: number; affordance: MetaframeAffordance; key: string };

export type MetaframeHandle = {
    /** Frames currently shown, one per active pointer. */
    active: () => MetaframeInfo[];
    /** Re-pin every live frame to its target (call after camera moves). */
    refresh: () => void;
    /** Hide the frame owned by one pointer; other pointers keep theirs. */
    release: (pointerId: number) => void;
    destroy: () => void;
};

type LiveFrame = {
    el: HTMLElement;
    label: HTMLElement;
    affordance: MetaframeAffordance;
    /** Element the outline hugs; re-queried by nodeId after re-renders. */
    target: HTMLElement;
    owner: HTMLElement | null;
    nodeId: string | undefined;
    /** Stable target key for hosts: node id, owner id, 'canvas', or ''. */
    key: string;
};

const isAffordance = (value: string | null): value is MetaframeAffordance =>
    value !== null && value in AFFORDANCES;

const ownerOf = (el: HTMLElement): HTMLElement | null =>
    el.closest<HTMLElement>('[data-metaframe-owner]');

type Resolution = {
    affordance: MetaframeAffordance;
    target: HTMLElement;
    owner: HTMLElement | null;
    nodeId: string | undefined;
    key: string;
};

const resolve = (
    stage: HTMLElement,
    raw: EventTarget | null,
    affordancesForNode?: (nodeId: string) => readonly string[] | undefined,
): Resolution | undefined => {
    let node = raw instanceof Element ? raw : null;
    while (node && stage.contains(node)) {
        const el = node as HTMLElement;
        if (el.hasAttribute('data-metaframe-resize')) {
            const owner = ownerOf(el);
            return {
                affordance: 'resize',
                target: owner ?? el,
                owner,
                nodeId: undefined,
                key: owner?.id ?? '',
            };
        }
        if (el.hasAttribute('data-metaframe-move')) {
            const owner = ownerOf(el);
            return {
                affordance: 'move',
                target: owner ?? el,
                owner,
                nodeId: undefined,
                key: owner?.id ?? '',
            };
        }
        if (el.closest('button, a[href], input, textarea, select, [role="button"]') === el) {
            return {
                affordance: 'activate',
                target: el,
                owner: ownerOf(el),
                nodeId: undefined,
                key: ownerOf(el)?.id ?? el.id,
            };
        }
        const declaredForNode = el.dataset.nodeId
            ? affordancesForNode?.(el.dataset.nodeId)?.[0]
            : undefined;
        if (declaredForNode && isAffordance(declaredForNode)) {
            return {
                affordance: declaredForNode,
                target: el,
                owner: ownerOf(el),
                nodeId: el.dataset.nodeId,
                key: el.dataset.nodeId ?? '',
            };
        }
        const declared = el.getAttribute('data-metaframe');
        if (isAffordance(declared)) {
            const nodeId =
                el.dataset.nodeId ?? el.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
            return {
                affordance: declared,
                target: el,
                owner: ownerOf(el),
                nodeId,
                key: nodeId ?? (declared === 'zoom' ? 'canvas' : ''),
            };
        }
        if (el === stage) break;
        node = el.parentElement;
    }
    return undefined;
};

export const mountMetaframes = (
    stage: HTMLElement,
    opts?: {
        readonly disabledAffordances?: ReadonlySet<MetaframeAffordance>;
        /** Declared affordances per graph node id (library RenderNode.affordances). */
        readonly affordancesForNode?: (nodeId: string) => readonly string[] | undefined;
    },
): MetaframeHandle => {
    ensureMetaframeCss();
    const disabled = opts?.disabledAffordances ?? new Set<MetaframeAffordance>();
    const affordancesForNode = opts?.affordancesForNode;
    const live = new Map<number, LiveFrame>();
    const free: HTMLElement[] = [];

    const createFrame = (): LiveFrame => {
        const el = document.createElement('div');
        el.className = 'metaframe';
        el.dataset.metaframeFrame = '';
        el.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'metaframe-label';
        el.append(label);
        stage.append(el);
        return {
            el,
            label,
            affordance: 'select',
            target: stage,
            owner: null,
            nodeId: undefined,
            key: '',
        };
    };

    const syncOwners = (): void => {
        for (const owner of stage.querySelectorAll('[data-mf-active]')) {
            owner.removeAttribute('data-mf-active');
        }
        for (const frame of live.values()) frame.owner?.setAttribute('data-mf-active', 'true');
    };

    const pin = (frame: LiveFrame): void => {
        const stageRect = stage.getBoundingClientRect();
        const rect = frame.target.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const pad = frame.affordance === 'resize' ? 0 : 2;
        const left = rect.left - stageRect.left - pad;
        const top = rect.top - stageRect.top - pad;
        frame.el.style.left = `${left}px`;
        frame.el.style.top = `${top}px`;
        frame.el.style.width = `${rect.width + pad * 2}px`;
        frame.el.style.height = `${rect.height + pad * 2}px`;
        // Keep the label clear of an external head pill (e.g. the transcript
        // frame's header floats above its box) by tucking it just inside.
        const head = frame.owner?.querySelector<HTMLElement>('[data-metaframe-move]');
        const externalHead = head ? head.getBoundingClientRect().top < rect.top - 4 : false;
        frame.el.classList.toggle('label-inside', top < 26 || externalHead);
        const info = AFFORDANCES[frame.affordance];
        frame.el.style.setProperty('--mf-color', info.color);
        frame.label.textContent = info.icon;
    };

    const show = (pointerId: number, hit: Resolution): void => {
        if (disabled.has(hit.affordance)) {
            release(pointerId);
            return;
        }
        let frame = live.get(pointerId);
        if (!frame) {
            const pooled = free.pop();
            frame = pooled
                ? {
                      el: pooled,
                      label: pooled.querySelector<HTMLElement>('.metaframe-label')!,
                      affordance: hit.affordance,
                      target: hit.target,
                      owner: hit.owner,
                      nodeId: hit.nodeId,
                      key: hit.key,
                  }
                : createFrame();
            if (pooled && !pooled.isConnected) stage.append(pooled);
            live.set(pointerId, frame);
        }
        frame.affordance = hit.affordance;
        frame.target = hit.target;
        frame.owner = hit.owner;
        frame.nodeId = hit.nodeId;
        frame.key = hit.key;
        frame.el.dataset.pointerId = String(pointerId);
        frame.el.dataset.affordance = hit.affordance;
        pin(frame);
        frame.el.classList.add('on');
        kickTracking();
        stage.dataset.mfCursor = hit.affordance;
        syncOwners();
    };

    const release = (pointerId: number): void => {
        const frame = live.get(pointerId);
        if (!frame) return;
        live.delete(pointerId);
        frame.el.classList.remove('on');
        frame.el.removeAttribute('data-pointer-id');
        frame.el.removeAttribute('data-affordance');
        free.push(frame.el);
        syncOwners();
        if (live.size === 0) delete stage.dataset.mfCursor;
    };

    // Tracked mouse points let refresh() create a frame when layout motion
    // slides a target under a stationary cursor (no pointermove fires).
    const trackedMouse = new Map<number, { x: number; y: number }>();

    const refresh = (): void => {
        for (const [pointerId, point] of trackedMouse) {
            if (live.has(pointerId)) continue;
            const target = document.elementFromPoint(point.x, point.y);
            const hit = target ? resolve(stage, target, affordancesForNode) : undefined;
            if (hit) show(pointerId, hit);
        }
        for (const [pointerId, frame] of [...live]) {
            if (!frame.target.isConnected && frame.nodeId) {
                const next = stage.querySelector<HTMLElement>(
                    `[data-node-id="${CSS.escape(frame.nodeId)}"]`,
                );
                if (!next) {
                    release(pointerId);
                    continue;
                }
                frame.target = next;
            }
            if (!frame.target.isConnected) {
                release(pointerId);
                continue;
            }
            pin(frame);
        }
    };

    // Live frames re-pin every animation frame while any pointer holds
    // one: camera glides and node-transition animations move targets
    // without pointermove/viewport events, and a stale border left behind
    // by its moving target reads as broken. The loop stops when the last
    // frame releases.
    let tracking = 0;
    const kickTracking = (): void => {
        if (tracking) return;
        const tick = (): void => {
            refresh();
            tracking = live.size > 0 || trackedMouse.size > 0 ? requestAnimationFrame(tick) : 0;
        };
        tracking = requestAnimationFrame(tick);
    };

    const onPoint = (event: PointerEvent): void => {
        if (event.pointerType === 'mouse') {
            trackedMouse.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (!live.has(event.pointerId)) kickTracking();
        }
        // Touch/pen pointers exist only while pressed; a mouse move is a
        // hover. Either way this pointer owns the frame it lights up.
        const hit = resolve(stage, event.target, affordancesForNode);
        if (!hit) {
            release(event.pointerId);
            return;
        }
        show(event.pointerId, hit);
    };

    const onUp = (event: PointerEvent): void => {
        if (event.pointerType === 'mouse') return;
        // A released finger stops pointing; a released mouse button is
        // still hovering where it stopped.
        if (event.pointerType !== 'mouse') release(event.pointerId);
    };
    const onLeave = (event: PointerEvent): void => {
        if (event.pointerType === 'mouse') {
            trackedMouse.delete(event.pointerId);
            release(event.pointerId);
        }
    };

    stage.addEventListener('pointermove', onPoint);
    stage.addEventListener('pointerdown', onPoint);
    stage.addEventListener('pointerleave', onLeave);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    return {
        active: () =>
            [...live.entries()].map(([pointerId, frame]) => ({
                pointerId,
                affordance: frame.affordance,
                key: frame.key,
            })),
        refresh,
        release,
        destroy: () => {
            stage.removeEventListener('pointermove', onPoint);
            stage.removeEventListener('pointerdown', onPoint);
            stage.removeEventListener('pointerleave', onLeave);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
            cancelAnimationFrame(tracking);
            tracking = 0;
            for (const id of [...live.keys()]) release(id);
            for (const el of free) el.remove();
        },
    };
};
