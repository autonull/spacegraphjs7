/**
 * Pop-out control panel per terminal: a world-space surface docked beside its
 * window, so zooming packs a dense control stack into a small region of the
 * space and spreads it comfortable at close zoom. The panel is ordinary DOM
 * glued to its projected rect (the frames.ts pattern), which keeps sliders
 * live while the terminal next to it stays in use. Dragging its head moves
 * the whole assembly; every control writes through the host, the same paths
 * the frame grips use.
 */

export type PanelField = 'scale' | 'columns' | 'rows' | 'leading' | 'panelWidth' | 'opacity' | 'contrast';

export type PanelState = {
    readonly title: string;
    readonly scale: number;
    readonly columns: number;
    readonly rows: number;
    readonly leading: number;
    readonly panelWidth: number;
    readonly opacity: number;
    readonly contrast: number;
    readonly tint: string;
    readonly panelSide: 'left' | 'right';
    readonly flash: boolean;
};

export type PanelsHost = {
    readonly stage: HTMLElement;
    /** Terminal keys whose panel is open. */
    keys(): readonly string[];
    /** A panel surface's rect in the stage's own screen space. */
    rectOf(key: string): { left: number; top: number; width: number; height: number } | undefined;
    orderOf?(key: string): number | undefined;
    pxPerUnit(): { readonly sx: number; readonly sy: number } | undefined;
    stateOf(key: string): PanelState | undefined;
    /** Live slider value (fires continuously while dragging). */
    onField(key: string, field: PanelField, value: number): void;
    /** Slider released: persist. */
    onFieldSettled(key: string): void;
    onTint(key: string, tint: string): void;
    onSide(key: string, side: 'left' | 'right'): void;
    onFlash(key: string, flash: boolean): void;
    onMove(key: string, dx: number, dy: number): void;
    onSettled(key: string): void;
    onFit(key: string): void;
    onDive(key: string): void;
    onDuplicate(key: string): void;
    onReset(key: string): void;
    onClose(key: string): void;
};

export type PanelsHandle = {
    sync(): void;
    refreshRects(): void;
    dispose(): void;
};

export const PANEL_TINTS: readonly { readonly name: string; readonly value: string }[] = [
    { name: 'Graphite', value: '#16191d' },
    { name: 'Dim', value: '#0b0d10' },
    { name: 'Slate', value: '#1b2634' },
    { name: 'Moss', value: '#162019' },
    { name: 'Plum', value: '#211a26' },
];

const FIELDS: readonly {
    readonly field: PanelField;
    readonly label: string;
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly format: (value: number) => string;
}[] = [
    { field: 'scale', label: 'Font size', min: 0.55, max: 1.9, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
    { field: 'columns', label: 'Columns', min: 24, max: 180, step: 1, format: (v) => `${Math.round(v)}` },
    { field: 'rows', label: 'Rows', min: 8, max: 60, step: 1, format: (v) => `${Math.round(v)}` },
    { field: 'leading', label: 'Line height', min: 1, max: 1.6, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
    { field: 'panelWidth', label: 'Panel width', min: 170, max: 380, step: 5, format: (v) => `${Math.round(v)}` },
    { field: 'opacity', label: 'Surface opacity', min: 0.35, max: 1, step: 0.05, format: (v) => `${Math.round(v * 100)}%` },
    { field: 'contrast', label: 'Contrast', min: 0.7, max: 1.6, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
];

const fieldOf = (field: string): (typeof FIELDS)[number] | undefined =>
    FIELDS.find((candidate) => candidate.field === field);

const panelKey = (key: string): string => `${key}:panel`;

export const mountPanels = (host: PanelsHost): PanelsHandle => {
    const elements = new Map<string, HTMLElement>();

    const rowFor = (field: (typeof FIELDS)[number]): string =>
        `<label class="zt-panel-row"><span>${field.label}</span><output data-out="${field.field}"></output>` +
        `<input type="range" data-field="${field.field}" min="${field.min}" max="${field.max}" step="${field.step}" aria-label="${field.label} slider"></label>`;

    const build = (key: string): HTMLElement => {
        const el = document.createElement('div');
        el.className = 'zt-panel';
        el.dataset['ztPanel'] = key;
        el.setAttribute('data-metaframe-owner', panelKey(key));
        el.innerHTML =
            `<div class="zt-panel-head" data-panel-drag>` +
            `<span class="zt-panel-title"></span>` +
            `<button type="button" data-act="fit" title="Fit terminal and panel">⛶</button>` +
            `<button type="button" data-act="close" title="Close panel">×</button></div>` +
            `<div class="zt-panel-body">` +
            FIELDS.map(rowFor).join('') +
            `<label class="zt-panel-row"><span>Tint</span>` +
            `<select data-field="tint" aria-label="Background tint">` +
            PANEL_TINTS.map((tint) => `<option value="${tint.value}">${tint.name}</option>`).join('') +
            `</select></label>` +
            `<div class="zt-panel-row"><span>Panel side</span>` +
            `<span class="zt-panel-seg"><button type="button" data-side="left">◧ Left</button>` +
            `<button type="button" data-side="right">Right ◨</button></span></div>` +
            `<label class="zt-panel-row zt-panel-check"><input type="checkbox" data-field="flash">` +
            `<span>Flash on output</span></label>` +
            `</div>` +
            `<div class="zt-panel-foot">` +
            `<button type="button" data-act="fit">Fit both</button>` +
            `<button type="button" data-act="dive">Dive</button>` +
            `<button type="button" data-act="duplicate">Duplicate</button>` +
            `<button type="button" data-act="reset">Reset look</button>` +
            `</div>`;

        el.addEventListener('input', (event) => {
            const input = (event.target as HTMLElement).closest<HTMLInputElement>('input[data-field]');
            if (!input || input.type !== 'range') return;
            const spec = fieldOf(input.dataset['field'] ?? '');
            if (!spec) return;
            const value = Number(input.value);
            const out = el.querySelector<HTMLElement>(`[data-out="${spec.field}"]`);
            if (out) out.textContent = spec.format(value);
            host.onField(key, spec.field, value);
        });
        el.addEventListener('change', (event) => {
            const target = event.target as HTMLElement;
            const input = target.closest<HTMLInputElement | HTMLSelectElement>('[data-field]');
            if (!input) return;
            const field = input.dataset['field'];
            if (field === 'tint' && input instanceof HTMLSelectElement) host.onTint(key, input.value);
            else if (field === 'flash' && input instanceof HTMLInputElement)
                host.onFlash(key, input.checked);
            else host.onFieldSettled(key);
        });
        el.addEventListener('click', (event) => {
            const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
            if (!button) return;
            const side = button.dataset['side'];
            if (side === 'left' || side === 'right') {
                host.onSide(key, side);
                return;
            }
            switch (button.dataset['act']) {
                case 'fit':
                    host.onFit(key);
                    break;
                case 'dive':
                    host.onDive(key);
                    break;
                case 'duplicate':
                    host.onDuplicate(key);
                    break;
                case 'reset':
                    host.onReset(key);
                    break;
                case 'close':
                    host.onClose(key);
                    break;
            }
        });

        // Dragging the head moves the terminal (and this panel with it).
        const head = el.querySelector<HTMLElement>('[data-panel-drag]')!;
        let drag: { x: number; y: number; moved: boolean } | undefined;
        head.addEventListener('pointerdown', (event) => {
            if ((event.target as HTMLElement).closest('button')) return;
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
            }
        });
        head.addEventListener('pointerup', () => {
            if (!drag) return;
            const moved = drag.moved;
            drag = undefined;
            if (moved) host.onSettled(key);
        });

        host.stage.append(el);
        // Forward Ctrl+wheel to the renderer's canvas so camera zoom works over panels.
        el.addEventListener('wheel', (event) => {
            if (event.ctrlKey) {
                const canvas = host.stage.querySelector('canvas');
                if (canvas) {
                    const forwarded = new WheelEvent('wheel', {
                        deltaX: event.deltaX,
                        deltaY: event.deltaY,
                        deltaZ: event.deltaZ,
                        deltaMode: event.deltaMode,
                        clientX: event.clientX,
                        clientY: event.clientY,
                        ctrlKey: true,
                        shiftKey: event.shiftKey,
                        altKey: event.altKey,
                        metaKey: event.metaKey,
                        bubbles: true,
                        cancelable: true,
                        composed: true,
                    });
                    canvas.dispatchEvent(forwarded);
                }
            }
        }, { passive: false });
        return el;
    };

    const syncOne = (key: string, el: HTMLElement): void => {
        const state = host.stateOf(key);
        if (!state) return;
        el.dataset['side'] = state.panelSide;
        const title = el.querySelector<HTMLElement>('.zt-panel-title');
        if (title) title.textContent = `${state.title} controls`;
        for (const spec of FIELDS) {
            const input = el.querySelector<HTMLInputElement>(`input[data-field="${spec.field}"]`);
            const out = el.querySelector<HTMLElement>(`[data-out="${spec.field}"]`);
            const value = state[spec.field];
            if (input && document.activeElement !== input) input.value = String(value);
            if (out) out.textContent = spec.format(value);
        }
        const tint = el.querySelector<HTMLSelectElement>('select[data-field="tint"]');
        if (tint) tint.value = state.tint;
        const flash = el.querySelector<HTMLInputElement>('input[data-field="flash"]');
        if (flash) flash.checked = state.flash;
        for (const button of el.querySelectorAll<HTMLButtonElement>('[data-side]')) {
            button.setAttribute('aria-pressed', String(button.dataset['side'] === state.panelSide));
        }
    };

    const refreshRects = (): void => {
        for (const [key, el] of elements) {
            const rect = host.rectOf(key);
            el.hidden = !rect;
            if (!rect) continue;
            el.style.left = `${rect.left}px`;
            el.style.top = `${rect.top}px`;
            el.style.width = `${rect.width}px`;
            el.style.height = `${rect.height}px`;
            const order = host.orderOf?.(key);
            if (order !== undefined) el.style.zIndex = String(order + 1);
        }
    };

    return {
        sync: () => {
            const live = new Set(host.keys());
            for (const [key, el] of [...elements]) {
                if (!live.has(key)) {
                    el.remove();
                    elements.delete(key);
                }
            }
            for (const key of live) {
                const el = elements.get(key) ?? build(key);
                elements.set(key, el);
                syncOne(key, el);
            }
            refreshRects();
        },
        refreshRects,
        dispose: () => {
            for (const el of elements.values()) el.remove();
            elements.clear();
        },
    };
};
