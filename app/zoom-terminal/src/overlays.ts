import type { OverlayQuad } from '@spacegraphjs/renderer';
import { selectionRuns, type Grid } from './cell-math';
import type { CellRectFn, CellScreenRectFn } from './geometry';
import type { TermDef } from './layout';
import { terminalCellSelectionText, type TerminalCell } from 'spacegraphjs/terminal';
import type { ScreenRect } from './util';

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

type Selection = {
    readonly key: string;
    readonly anchor: TerminalCell;
    readonly focus: TerminalCell;
};

type OverlaySnapshot = {
    readonly lines: readonly { readonly text: string }[];
    readonly cursor: { readonly x: number; readonly y: number } | null | undefined;
};

type OverlaysHost = {
    readonly stage: HTMLElement;
    defOf(key: string): TermDef | undefined;
    focusedDef(): TermDef | undefined;
    gridOf(def: TermDef): Grid | undefined;
    /** A cell block's world rect, from the window's model rect and grid metrics. */
    cellWorldRect: CellRectFn;
    /** A cell block's screen rect (the IME anchor only). */
    cellRect: CellScreenRectFn;
    /** Push this paint's world-rect quads to the renderer's overlay. */
    setOverlayQuads(quads: readonly OverlayQuad[]): void;
    /** The drag's snap guides, painted with the selection. */
    guideQuads(): readonly OverlayQuad[];
    /** The live theme tint at an opacity percent (read on every paint). */
    tint(percent: number): string;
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
    /** Repaint every overlay; find matches paint through the quad sink. */
    paintOverlays(paintFindMatches: (quad: (quad: OverlayQuad) => void) => void): void;
    focusIme(): void;
    blurIme(): void;
    isComposing(): boolean;
};

export const mountOverlays = (host: OverlaysHost): Overlays => {
    let selection: Selection | undefined;
    let selecting = false;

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
        if (!rect) {
            // A focused def with no projected rect has no caret to follow:
            // hide the anchor instead of leaving it at the previous cell.
            ime.style.left = '-40px';
            ime.style.top = '-40px';
            return;
        }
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
        paintOverlays: (paintFindMatches) => {
            const collected: OverlayQuad[] = [];
            const quad = (value: OverlayQuad): void => {
                collected.push(value);
            };
            const def = selection ? host.defOf(selection.key) : undefined;
            const grid = def ? host.gridOf(def) : undefined;
            if (def && grid && selection) {
                for (const run of selectionRuns(selection, grid.columns)) {
                    const rect = host.cellWorldRect(def, run.from, run.y, run.to - run.from, 1);
                    if (rect) collected.push({ ...rect, fill: host.tint(26) });
                }
            }
            paintFindMatches(quad);
            for (const line of host.guideQuads()) collected.push(line);
            host.setOverlayQuads(collected);
            placeIme();
        },
        focusIme: () => ime.focus({ preventScroll: true }),
        blurIme: () => ime.blur(),
        isComposing: () => composing,
    };
};
