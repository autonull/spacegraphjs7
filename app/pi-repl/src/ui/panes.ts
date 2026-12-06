/**
 * Transcript pane frames: the movable/resizable/font-sized windows over
 * contiguous slices of the spine. This module owns only DOM + pointer
 * wiring (heads, corner grips, rect gluing); pane state, split/merge
 * policy, and rendering stay with the host via callbacks.
 */
export type Pane = {
    id: string;
    from: number;
    to: number | null;
    x: number;
    y: number;
    scale: number;
    font: number;
};

export type PanesHost = {
    stage: HTMLElement;
    panes: Pane[];
    lineIds: () => Map<string, string[]>;
    featureEnabled: (id: string) => boolean;
    pxPerUnit: () => { sx: number; sy: number } | undefined;
    /** Rebuild the graph model (during drag/resize/font gestures). */
    onMutated: () => void;
    /** Persist pane state (gesture end / font change). */
    onSettled: () => void;
    onSplit: (paneId: string) => void;
    onMerge: (paneId: string) => void;
};

export type PanesHandle = { refreshRects: () => void };

const PANE_BUTTONS = [
    { act: 'font-down', id: 'frame-font-down', text: 'A−', label: 'Decrease pane font' },
    { act: 'font-up', id: 'frame-font-up', text: 'A+', label: 'Increase pane font' },
    { act: 'split', text: '⧉', title: 'Split pane after the selected line' },
    { act: 'merge', text: 'Merge', title: 'Merge with the next pane' },
] as const;

type PaneDom = {
    frame: HTMLElement;
    head: HTMLElement;
    title: HTMLElement;
    readout: HTMLElement;
    split: HTMLButtonElement;
    merge: HTMLButtonElement;
};

export const mountPanes = (host: PanesHost): PanesHandle => {
    const paneDoms = new Map<string, PaneDom>();
    let rectQueued = false;

    const refreshRects = (): void => {
        const stageRect = host.stage.getBoundingClientRect();
        const lineIds = host.lineIds();
        let anyActive = false;
        host.panes.forEach((pane, idx) => {
            const dom = ensurePaneDom(pane);
            dom.title.textContent =
                host.panes.length === 1 ? 'Transcript' : `Transcript ${idx + 1}/${host.panes.length}`;
            dom.readout.textContent = `${pane.font}px`;
            dom.split.hidden =
                !host.featureEnabled('pane-split') || (lineIds.get(pane.id)?.length ?? 0) < 2;
            dom.merge.hidden =
                !host.featureEnabled('pane-merge') || idx === host.panes.length - 1;
            const ids = lineIds.get(pane.id) ?? [];
            const first = ids[0];
            const last = ids.at(-1);
            if (!host.featureEnabled('transcript-frame') || !first || !last) {
                dom.frame.hidden = true;
                return;
            }
            const rectOf = (id: string) =>
                document.querySelector(`[data-node-id="${id}"]`)?.getBoundingClientRect();
            const a = rectOf(first);
            const b = rectOf(last);
            if (!a || !b) {
                dom.frame.hidden = true;
                return;
            }
            const left = Math.min(a.left, b.left) - stageRect.left - 12;
            const top = Math.min(a.top, b.top) - stageRect.top - 34;
            const right = Math.max(a.right, b.right) - stageRect.left + 12;
            const bottom = Math.max(a.bottom, b.bottom) - stageRect.top + 12;
            dom.frame.hidden = false;
            dom.frame.style.left = `${left}px`;
            dom.frame.style.top = `${top}px`;
            dom.frame.style.width = `${right - left}px`;
            dom.frame.style.height = `${bottom - top}px`;
            if (dom.frame.dataset['mfActive'] === 'true') anyActive = true;
        });
        for (const [id, dom] of [...paneDoms]) {
            if (!host.panes.some((pane) => pane.id === id)) {
                dom.frame.remove();
                paneDoms.delete(id);
            }
        }
        // While a pointer holds any pane's metaframe, keep re-gluing every
        // pane rect each frame so transitions/drags never leave them behind.
        if (anyActive && !rectQueued) {
            rectQueued = true;
            requestAnimationFrame(() => {
                rectQueued = false;
                refreshRects();
            });
        }
    };

    const ensurePaneDom = (pane: Pane): PaneDom => {
        const existing = paneDoms.get(pane.id);
        if (existing) return existing;
        const legacy = pane.id === 'main';
        const frame = document.createElement('div');
        frame.className = 'pane-frame';
        frame.dataset['paneId'] = pane.id;
        frame.setAttribute('data-metaframe-owner', legacy ? 'Transcript' : 'Pane');
        frame.setAttribute('aria-label', legacy ? 'Transcript frame' : 'Transcript pane');
        if (legacy) frame.id = 'transcript-frame';
        frame.innerHTML = `<div class="pane-head" data-meta-drag data-metaframe-move${
            legacy ? ' id="frame-head"' : ''
        }><span class="pane-title">Transcript</span><span class="pane-font-readout"${
            legacy ? ' id="frame-font-readout"' : ''
        }>${pane.font}px</span>${PANE_BUTTONS.map(
            (b) =>
                `<button type="button" data-act="${b.act}"${
                    legacy && 'id' in b ? ` id="${b.id}"` : ''
                }${'title' in b ? ` title="${b.title}"` : ''}${
                    'label' in b ? ` aria-label="${b.label}"` : ''
                }>${b.text}</button>`,
        ).join('')}</div><div class="pane-resize" data-metaframe-resize${
            legacy ? ' id="frame-resize"' : ''
        } aria-hidden="true"></div>`;
        host.stage.append(frame);
        const head = frame.querySelector<HTMLElement>('.pane-head')!;
        const title = frame.querySelector<HTMLElement>('.pane-title')!;
        const readout = frame.querySelector<HTMLElement>('.pane-font-readout')!;
        const split = frame.querySelector<HTMLButtonElement>('[data-act="split"]')!;
        const merge = frame.querySelector<HTMLButtonElement>('[data-act="merge"]')!;
        const dom: PaneDom = { frame, head, title, readout, split, merge };
        paneDoms.set(pane.id, dom);

        let drag: { x: number; y: number; fx: number; fy: number } | undefined;
        head.addEventListener('pointerdown', (event) => {
            if ((event.target as HTMLElement).closest('button')) return;
            drag = { x: event.clientX, y: event.clientY, fx: pane.x, fy: pane.y };
            head.setPointerCapture(event.pointerId);
            event.preventDefault();
        });
        head.addEventListener('pointermove', (event) => {
            if (!drag) return;
            const scale = host.pxPerUnit();
            if (!scale) return;
            pane.x = drag.fx + (event.clientX - drag.x) / scale.sx;
            pane.y = drag.fy + (event.clientY - drag.y) / scale.sy;
            host.onMutated();
            requestAnimationFrame(refreshRects);
        });
        head.addEventListener('pointerup', () => {
            if (!drag) return;
            drag = undefined;
            host.onSettled();
        });

        const resize = frame.querySelector<HTMLElement>('.pane-resize')!;
        let rDrag: { x: number; w: number; scale: number } | undefined;
        resize.addEventListener('pointerdown', (event) => {
            const rect = frame.getBoundingClientRect();
            rDrag = { x: event.clientX, w: rect.width, scale: pane.scale };
            resize.setPointerCapture(event.pointerId);
            event.preventDefault();
            event.stopPropagation();
        });
        resize.addEventListener('pointermove', (event) => {
            if (!rDrag || !rDrag.w) return;
            pane.scale = Math.min(
                2.2,
                Math.max(0.45, rDrag.scale * ((rDrag.w + event.clientX - rDrag.x) / rDrag.w)),
            );
            host.onMutated();
            requestAnimationFrame(refreshRects);
        });
        resize.addEventListener('pointerup', () => {
            if (!rDrag) return;
            rDrag = undefined;
            host.onSettled();
        });

        frame.addEventListener('click', (event) => {
            const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')
                ?.dataset['act'];
            if (act === 'font-up' || act === 'font-down') {
                pane.font = Math.min(22, Math.max(10, pane.font + (act === 'font-up' ? 1 : -1)));
                readout.textContent = `${pane.font}px`;
                host.onSettled();
                host.onMutated();
            } else if (act === 'split') {
                host.onSplit(pane.id);
            } else if (act === 'merge') {
                host.onMerge(pane.id);
            }
        });
        return dom;
    };

    return { refreshRects };
};
