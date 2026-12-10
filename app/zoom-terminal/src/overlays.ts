import { selectionOrder, selectionText, type CellPoint } from './text';

/**
 * Screen-space overlays: the host's own pointer and IME surfaces over the
 * space. The selection layer paints drag/word/line selections as cell
 * blocks, and a caret-anchored textarea makes IME composition (and
 * dictation, and mobile keyboards) possible at all — the browser only
 * composes into an editable element, and its position is where the
 * candidate window opens. Both live outside the model, so the terminal
 * grid stays the model's business only. Find-match painting stays with the
 * host (it owns find state) and plugs into `paintOverlays`.
 */

export type Selection = {
    readonly key: string;
    readonly anchor: CellPoint;
    readonly focus: CellPoint;
};

export type ScreenRect = { left: number; top: number; width: number; height: number };

export type OverlayDef = {
    readonly key: string;
    readonly title: string;
    readonly scale: number;
};

export type OverlaySnapshot = {
    readonly lines: readonly { readonly text: string }[];
    readonly cursor: { readonly x: number; readonly y: number } | null | undefined;
};

export type OverlaysHost<Def extends OverlayDef> = {
    readonly stage: HTMLElement;
    defOf(key: string): Def | undefined;
    focusedDef(): Def | undefined;
    gridOf(def: Def): { readonly columns: number; readonly rows: number } | undefined;
    /** A cell block's screen rect, from the window's model rect and grid metrics. */
    cellRect(
        def: Def,
        x: number,
        y: number,
        columns: number,
        rows: number,
    ): ScreenRect | undefined;
    /** A window's whole model rect on screen (the IME fallback anchor). */
    defRect(def: Def): ScreenRect | undefined;
    snapshotOf(key: string): OverlaySnapshot | undefined;
    /** Committed composed/pasted text goes to the focused session(s). */
    typeText(text: string): void;
    /** Repaint every overlay (selection cleared, IME moved, …). */
    repaint(): void;
};

export type Overlays = {
    getSelection(): Selection | undefined;
    /** Set the selection and repaint (the gesture paths' one-write form). */
    select(selection: Selection): void;
    setSelection(selection: Selection | undefined): void;
    /** Repaint every overlay through the host. */
    repaint(): void;
    isSelecting(): boolean;
    setSelecting(selecting: boolean): void;
    /** Forget the selection without repainting (callers repaint after). */
    dropSelection(): void;
    /** Forget the selection and repaint; no-op when there is none. */
    clearSelection(): void;
    /** The characters a selection covers, trailing blanks trimmed as a copy would. */
    textOf(selection: Selection): string;
    /** One painted block on the overlay layer (find matches use this too). */
    block(className: string, rect: ScreenRect): void;
    paintOverlays(paintFindMatches: () => void): void;
    focusIme(): void;
    blurIme(): void;
    isComposing(): boolean;
};

export const mountOverlays = <Def extends OverlayDef>(host: OverlaysHost<Def>): Overlays => {
    let selection: Selection | undefined;
    let selecting = false;

    const layer = document.createElement('div');
    layer.className = 'zt-selection-layer';
    host.stage.append(layer);

    // A caret-anchored textarea is what makes an IME (and dictation, and a
    // mobile keyboard) possible at all: the browser only composes into an
    // editable element, and its position is where the candidate window opens.
    const ime = document.createElement('textarea');
    ime.className = 'zt-ime';
    ime.setAttribute('aria-hidden', 'true');
    ime.tabIndex = -1;
    ime.autocapitalize = 'off';
    ime.autocomplete = 'off';
    ime.spellcheck = false;
    ime.rows = 1;
    host.stage.append(ime);
    let composing = false;

    const block = (className: string, rect: ScreenRect): void => {
        const el = document.createElement('div');
        el.className = className;
        el.style.left = `${rect.left}px`;
        el.style.top = `${rect.top}px`;
        el.style.width = `${rect.width}px`;
        el.style.height = `${rect.height}px`;
        layer.append(el);
    };

    /** Anchor the IME at the focused terminal's cursor cell, or hide it. */
    const placeIme = (): void => {
        const def = host.focusedDef();
        if (!def) {
            ime.style.left = '-40px';
            ime.style.top = '-40px';
            return;
        }
        const cursor = host.snapshotOf(def.key)?.cursor;
        const rect =
            (cursor ? host.cellRect(def, cursor.x, cursor.y, 1, 1) : undefined) ??
            host.defRect(def);
        if (!rect) return;
        ime.style.left = `${rect.left}px`;
        ime.style.top = `${rect.top}px`;
        ime.style.height = `${Math.max(1, rect.height)}px`;
    };

    const dropSelection = (): void => {
        selection = undefined;
        selecting = false;
    };

    ime.addEventListener('compositionstart', () => {
        composing = true;
    });
    ime.addEventListener('compositionend', () => {
        composing = false;
    });
    ime.addEventListener('input', (event) => {
        // Preedit updates are composing input: sending them would type romanized
        // fragments. The commit arrives with `isComposing` false, whatever the
        // browser's order of `compositionend` and `input`.
        if ((event as InputEvent).isComposing) return;
        const text = ime.value;
        ime.value = '';
        if (text) host.typeText(text);
    });

    return {
        getSelection: () => selection,
        select: (value) => {
            selection = value;
            host.repaint();
        },
        repaint: () => host.repaint(),
        setSelection: (value) => {
            selection = value;
        },
        isSelecting: () => selecting,
        setSelecting: (value) => {
            selecting = value;
        },
        dropSelection,
        clearSelection: () => {
            if (!selection) return;
            dropSelection();
            host.repaint();
        },
        textOf: (value) => {
            const snap = host.snapshotOf(value.key);
            return snap ? selectionText(snap.lines.map((line) => line.text), value) : '';
        },
        block,
        paintOverlays: (paintFindMatches) => {
            layer.replaceChildren();
            const def = selection ? host.defOf(selection.key) : undefined;
            const grid = def ? host.gridOf(def) : undefined;
            if (def && grid && selection) {
                const { from, to } = selectionOrder(selection);
                for (let y = from.y; y <= to.y; y += 1) {
                    // A multi-line selection covers the tail of the first row, whole
                    // middle rows, and the head of the last: reading order, not block.
                    const start = y === from.y ? from.x : 0;
                    const end = y === to.y ? to.x + 1 : grid.columns;
                    if (end <= start) continue;
                    const rect = host.cellRect(def, start, y, end - start, 1);
                    if (rect) block('zt-selection', rect);
                }
            }
            paintFindMatches();
            placeIme();
        },
        focusIme: () => ime.focus({ preventScroll: true }),
        blurIme: () => ime.blur(),
        isComposing: () => composing,
    };
};
