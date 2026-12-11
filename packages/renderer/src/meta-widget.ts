/**
 * A generic frame for any rectangular DOM widget: drag by its head
 * (`[data-meta-drag]`), resize from its corner (`[data-meta-resize]`),
 * collapse via `[data-meta-collapse]`, and adjust its own font size via
 * `[data-meta-font-up]` / `[data-meta-font-down]` (readout in
 * `[data-meta-font-readout]`). Position, size, font, and collapse state
 * persist per instance under `pi-repl:metawidget:<key>` — instances never
 * share font or geometry state. The body is marked `[data-meta-body]` or
 * `.meta-body` and hides when collapsed.
 */
import { storedJson, storeJson } from './index';

export type MetaWidgetState = {
    left?: number;
    top?: number;
    width: number;
    height: number;
    font: number;
    collapsed?: boolean;
};

/** A widget's live rect in its stage's own space (renderer HUD units). */
export type MetaWidgetRect = {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
};

export type MetaWidgetHandle = {
    readonly state: MetaWidgetState;
    setFont: (px: number) => void;
    toggleCollapse: () => void;
    /** Live rect in stage space — hosts read geometry from the mounter, never measuring the DOM card themselves. */
    rect: () => MetaWidgetRect;
};

const loadState = (key: string, fallback: MetaWidgetState): MetaWidgetState => {
    const parsed = storedJson(key);
    return parsed == null ? fallback : (parsed as MetaWidgetState);
};

export const mountMetaWidget = (
    root: HTMLElement,
    opts: {
        readonly key: string;
        readonly stage: HTMLElement;
        readonly minWidth?: number;
        readonly minHeight?: number;
        readonly defaultWidth?: number;
        readonly defaultHeight?: number;
        /** Geometry for a first mount, before the instance has any stored state. */
        readonly initial?: Partial<MetaWidgetState>;
        /** Caller-owned state: the panel uses it and never touches storage. */
        readonly state?: MetaWidgetState;
        /** Caller-owned persistence: called instead of writing storage. */
        readonly onChange?: (state: MetaWidgetState) => void;
        /** Storage key for widget-owned state. Default `pi-repl:metawidget:<key>`. */
        readonly storageKey?: string;
    },
): MetaWidgetHandle => {
    const external = opts.state;
    const storageKey = opts.storageKey ?? `pi-repl:metawidget:${opts.key}`;
    const minWidth = opts.minWidth ?? 260;
    const minHeight = opts.minHeight ?? 110;
    const state: MetaWidgetState =
        external ??
        loadState(storageKey, {
            width: opts.defaultWidth ?? root.offsetWidth ?? 520,
            height: opts.defaultHeight ?? root.offsetHeight ?? 190,
            font: 13,
            ...opts.initial,
        });
    const save = (): void => {
        if (external) {
            opts.onChange?.(state);
            return;
        }
        storeJson(storageKey, state);
    };
    const apply = (): void => {
        root.style.setProperty('--meta-font', `${state.font}px`);
        root.style.width = `${state.width}px`;
        if (!state.collapsed) root.style.height = `${state.height}px`;
        if (state.left !== undefined && state.top !== undefined) {
            root.style.left = `${state.left}px`;
            root.style.top = `${state.top}px`;
            root.style.right = 'auto';
            root.style.bottom = 'auto';
        }
        root.classList.toggle('collapsed', Boolean(state.collapsed));
        const fontReadout = root.querySelector('[data-meta-font-readout]');
        if (fontReadout) fontReadout.textContent = `${state.font}px`;
        const collapse = root.querySelector<HTMLElement>('[data-meta-collapse]');
        if (collapse) collapse.textContent = state.collapsed ? '▴' : '▾';
    };
    const rect = (): MetaWidgetRect => {
        const stageRect = opts.stage.getBoundingClientRect();
        const box = root.getBoundingClientRect();
        return {
            left: Math.round(box.left - stageRect.left),
            top: Math.round(box.top - stageRect.top),
            width: Math.round(box.width),
            height: Math.round(box.height),
        };
    };
    const captureRect = (): void => {
        const box = rect();
        state.left = box.left;
        state.top = box.top;
        state.width = box.width;
        if (!state.collapsed) state.height = box.height;
    };
    const setFont = (px: number): void => {
        state.font = Math.min(20, Math.max(10, px));
        apply();
        save();
    };
    const toggleCollapse = (): void => {
        if (!state.collapsed) captureRect();
        state.collapsed = !state.collapsed;
        apply();
        save();
    };

    apply();

    const head = root.querySelector<HTMLElement>('[data-meta-drag]');
    if (head) {
        let drag: { x: number; y: number; left: number; top: number; w: number } | undefined;
        head.addEventListener('pointerdown', (event) => {
            if ((event.target as HTMLElement).closest('button')) return;
            const stageRect = opts.stage.getBoundingClientRect();
            const rect = root.getBoundingClientRect();
            drag = {
                x: event.clientX,
                y: event.clientY,
                left: rect.left - stageRect.left,
                top: rect.top - stageRect.top,
                w: rect.width,
            };
            head.setPointerCapture(event.pointerId);
            event.preventDefault();
        });
        head.addEventListener('pointermove', (event) => {
            if (!drag) return;
            const stage = opts.stage;
            root.style.left = `${Math.min(Math.max(0, stage.clientWidth - drag.w), Math.max(0, drag.left + event.clientX - drag.x))}px`;
            root.style.top = `${Math.min(Math.max(0, stage.clientHeight - 36), Math.max(0, drag.top + event.clientY - drag.y))}px`;
            root.style.right = 'auto';
            root.style.bottom = 'auto';
        });
        head.addEventListener('pointerup', () => {
            if (!drag) return;
            drag = undefined;
            captureRect();
            save();
        });
    }

    const resize = root.querySelector<HTMLElement>('[data-meta-resize]');
    if (resize) {
        let drag: { x: number; y: number; w: number; h: number } | undefined;
        resize.addEventListener('pointerdown', (event) => {
            const rect = root.getBoundingClientRect();
            drag = { x: event.clientX, y: event.clientY, w: rect.width, h: rect.height };
            resize.setPointerCapture(event.pointerId);
            event.preventDefault();
            event.stopPropagation();
        });
        resize.addEventListener('pointermove', (event) => {
            if (!drag) return;
            const stage = opts.stage;
            root.style.width = `${Math.min(stage.clientWidth - 24, Math.max(minWidth, drag.w + event.clientX - drag.x))}px`;
            root.style.height = `${Math.min(stage.clientHeight - 24, Math.max(minHeight, drag.h + event.clientY - drag.y))}px`;
        });
        resize.addEventListener('pointerup', () => {
            if (!drag) return;
            drag = undefined;
            captureRect();
            save();
        });
    }

    root.querySelector('[data-meta-font-up]')?.addEventListener('click', () =>
        setFont(state.font + 1),
    );
    root.querySelector('[data-meta-font-down]')?.addEventListener('click', () =>
        setFont(state.font - 1),
    );
    root.querySelector('[data-meta-collapse]')?.addEventListener('click', () => toggleCollapse());

    return { state, setFont, toggleCollapse, rect };
};
