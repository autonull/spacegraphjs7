import type { OverlayQuad } from '@spacegraphjs/renderer';
import type { TermDef } from './layout';
import {
    terminalCellSelectionOrder,
    terminalCellSelectionText,
    type TerminalCell,
} from 'spacegraphjs/terminal';

/**
 * Screen-space overlays: the host's own pointer and IME surfaces over the
 * space. Selection (and find matches, through the same `quad` seam) paint
 * as renderer overlay quads in world rects — the adapter projects and
 * tracks the camera, so no DOM layer measures pixels here. A caret-anchored
 * textarea makes IME composition (and dictation, and mobile keyboards)
 * possible at all — the browser only composes into an editable element,
 * and its position is where the candidate window opens; that anchor is the
 * one place a cell rect converts to screen pixels, at the DOM boundary.
 * Both live outside the model, so the terminal grid stays the model's
 * business only. Find-match painting stays with the host (it owns find
 * state) and plugs into `paintOverlays`.
 */

export type Selection = {
    readonly key: string;
    readonly anchor: TerminalCell;
    readonly focus: TerminalCell;
};

export type ScreenRect = { left: number; top: number; width: number; height: number };

export type OverlaySnapshot = {
    readonly lines: readonly { readonly text: string }[];
    readonly cursor: { readonly x: number; readonly y: number } | null | undefined;
};

export type OverlaysHost = {
    readonly stage: HTMLElement;
    defOf(key: string): TermDef | undefined;
    focusedDef(): TermDef | undefined;
    gridOf(def: TermDef): { readonly columns: number; readonly rows: number } | undefined;
    /** A cell block's world rect, from the window's model rect and grid metrics. */
    cellWorldRect(
        def: TermDef,
        x: number,
        y: number,
        columns: number,
        rows: number,
    ): { x: number; y: number; width: number; height: number } | undefined;
    /** A cell block's screen rect (the IME anchor only). */
    cellRect(
        def: TermDef,
        x: number,
        y: number,
        columns: number,
        rows: number,
    ): ScreenRect | undefined;
    /** Push this paint's world-rect quads to the renderer's overlay. */
    setOverlayQuads(quads: readonly OverlayQuad[]): void;
    readonly selectionTint: string;
    /** A window's whole model rect on screen (the IME fallback anchor). */
    defRect(def: TermDef): ScreenRect | undefined;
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
    /** Add one world-rect quad to the current paint (find matches use this too). */
    quad(quad: OverlayQuad): void;
    paintOverlays(paintFindMatches: () => void): void;
    focusIme(): void;
    blurIme(): void;
    isComposing(): boolean;
};

export const mountOverlays = (host: OverlaysHost): Overlays => {
    let selection: Selection | undefined;
    let selecting = false;
    /** The quad list being collected by the paint in flight, if any. */
    let collecting: OverlayQuad[] | undefined;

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

    const quad = (value: OverlayQuad): void => {
        collecting?.push(value);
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
            return snap
                ? terminalCellSelectionText(
                      snap.lines.map((line) => line.text),
                      value,
                  )
                : '';
        },
        quad,
        paintOverlays: (paintFindMatches) => {
            const collected: OverlayQuad[] = [];
            collecting = collected;
            const def = selection ? host.defOf(selection.key) : undefined;
            const grid = def ? host.gridOf(def) : undefined;
            if (def && grid && selection) {
                const { from, to } = terminalCellSelectionOrder(selection);
                for (let y = from.y; y <= to.y; y += 1) {
                    // A multi-line selection covers the tail of the first row, whole
                    // middle rows, and the head of the last: reading order, not block.
                    const start = y === from.y ? from.x : 0;
                    const end = y === to.y ? to.x + 1 : grid.columns;
                    if (end <= start) continue;
                    const rect = host.cellWorldRect(def, start, y, end - start, 1);
                    if (rect) collected.push({ ...rect, fill: host.selectionTint });
                }
            }
            paintFindMatches();
            collecting = undefined;
            host.setOverlayQuads(collected);
            placeIme();
        },
        focusIme: () => ime.focus({ preventScroll: true }),
        blurIme: () => ime.blur(),
        isComposing: () => composing,
    };
};
