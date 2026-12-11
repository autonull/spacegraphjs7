import type { Geometry } from './geometry';
import type { Overlays } from './overlays';
import type { TermDef } from './layout';
import {
    terminalWordAt,
    type TerminalCell,
    type TerminalLinkRange,
    type TerminalTuiLinkHit,
} from 'spacegraphjs/terminal';
import { wheelLines } from './cell-math';

/**
 * Pointer gestures over the space: press-to-focus, drag-select, mouse
 * reporting to programs that asked for it, wheel history, and double-/
 * triple-click word/line selection. The cell under the pointer comes from
 * the host's geometry; this module owns the gesture state (dragging,
 * selecting) and the routing between selection and mouse reports.
 */

type PointerCell = NonNullable<ReturnType<Geometry['cellAtPointer']>>;

export type PointerHost = {
    readonly stage: HTMLElement;
    defOf(key: string): TermDef | undefined;
    setFocused(key: string): void;
    cellAtPointer(event: PointerEvent | WheelEvent | MouseEvent): PointerCell | undefined;
    cellIn(def: TermDef, clientX: number, clientY: number): TerminalCell | undefined;
    gridOf(def: TermDef): { readonly columns: number; readonly rows: number } | undefined;
    /** Visible screen lines, for word selection. */
    linesOf(key: string): readonly string[] | undefined;
    /** The bare URL covering a cell, resolved against the painted segments. */
    linkAt(key: string, x: number, y: number): TerminalTuiLinkHit | undefined;
    /** Underline state for the hovered URL segment (`undefined` clears). */
    setHoverLink(next: { key: string; range: TerminalLinkRange } | undefined): void;
    overlays: Overlays;
};

export const mountPointer = (host: PointerHost): void => {
    const { stage, overlays } = host;
    let mouseDragging = false;

    stage.addEventListener(
        'pointerdown',
        (event) => {
            const cell = host.cellAtPointer(event);
            if (!cell) return;
            host.setFocused(cell.key);
            // A clicked link opens in a new tab: focus the window, but hand
            // the press to the URL instead of swallowing it as selection or
            // mouse input (the canvas glyphs carry no anchors to defer to).
            const link = host.linkAt(cell.key, cell.x, cell.y);
            if (link) {
                window.open(link.url, '_blank', 'noopener');
                return;
            }
            host.setHoverLink(undefined);
            const def = host.defOf(cell.key);
            if (!def) return;
            // A program that tracks the mouse owns the pointer; Shift (or a plain
            // shell that never asked) selects text instead of reporting a press.
            if (event.shiftKey || !def.shell.tracksMouse()) {
                const point = host.cellIn(def, event.clientX, event.clientY);
                if (!point) return;
                overlays.setSelecting(true);
                const current = overlays.getSelection();
                overlays.select({
                    key: cell.key,
                    // Shift extends an existing selection in the same window.
                    anchor: current?.key === cell.key ? current.anchor : point,
                    focus: point,
                });
            } else {
                mouseDragging = true;
                cell.target.mouseDown(cell.x, cell.y, 'left');
                // A sim app's mouse-down focuses the part under the pointer
                // (the log viewport), stealing keys from its prompt part;
                // the click that focuses the window must land typing in the
                // prompt, so re-assert it after the press is forwarded.
                if (def.kind === 'sim') def.shell.app.focus?.(`${def.key}-input`);
            }
            event.preventDefault();
            event.stopPropagation();
        },
        true,
    );

    window.addEventListener('pointermove', (event) => {
        const current = overlays.getSelection();
        if (overlays.isSelecting() && current) {
            const def = host.defOf(current.key);
            const point = def ? host.cellIn(def, event.clientX, event.clientY) : undefined;
            if (!point || (point.x === current.focus.x && point.y === current.focus.y)) return;
            overlays.select({ ...current, focus: point });
            return;
        }
        if (!mouseDragging) {
            // Hovered URL segments underline (host state; the screen node
            // repaints only when the hovered range actually changes).
            const cell = host.cellAtPointer(event);
            const link = cell ? host.linkAt(cell.key, cell.x, cell.y) : undefined;
            host.setHoverLink(
                cell && link
                    ? { key: cell.key, range: { y: link.y, start: link.start, end: link.end } }
                    : undefined,
            );
            return;
        }
        const cell = host.cellAtPointer(event);
        if (cell) cell.target.mouseMove(cell.x, cell.y, 'left');
    });

    window.addEventListener('pointerup', (event) => {
        if (overlays.isSelecting()) {
            overlays.setSelecting(false);
            const current = overlays.getSelection();
            // A click without a drag selects nothing: it only focuses.
            if (
                current &&
                current.anchor.x === current.focus.x &&
                current.anchor.y === current.focus.y
            )
                overlays.clearSelection();
            else overlays.repaint();
            return;
        }
        if (!mouseDragging) return;
        mouseDragging = false;
        const cell = host.cellAtPointer(event);
        if (cell) cell.target.mouseUp(cell.x, cell.y, 'left');
    });

    stage.addEventListener(
        'wheel',
        (event) => {
            // Ctrl+wheel is the camera's: over a window that covers the viewport it
            // is the only way to zoom the space itself. Not consumed here, so the
            // renderer's own wheel handling still sees it.
            if (event.ctrlKey) return;
            const cell = host.cellAtPointer(event);
            if (!cell) return;
            const def = host.defOf(cell.key);
            if (!def) return;
            overlays.clearSelection();
            const direction = event.deltaY > 0 ? 'down' : 'up';
            // History first: a session that keeps scrollback owns the wheel unless
            // its program claimed it, and Shift always reaches that history even
            // when the program tracks the mouse. Scrolling never steals focus.
            const lines = wheelLines(event.deltaY, def.rows, event.shiftKey);
            if (event.shiftKey && def.shell.scroll)
                def.shell.scroll(direction === 'up' ? lines : -lines);
            else if (!def.shell.wheel?.(cell.x, cell.y, direction, lines))
                cell.target.wheelCell(cell.x, cell.y, direction);
            event.preventDefault();
            event.stopPropagation();
        },
        { capture: true, passive: false },
    );

    stage.addEventListener('dblclick', (event) => {
        // Double-click the title bar dives (frames.ts); double-click the text
        // selects the word under the pointer, as any terminal does. Diving the
        // camera on a text double-click would lose the word you aimed at.
        const cell = host.cellAtPointer(event);
        if (!cell) return;
        const word = terminalWordAt(host.linesOf(cell.key)?.[cell.y] ?? '', cell.x);
        overlays.select({
            key: cell.key,
            anchor: { x: word.from, y: cell.y },
            focus: { x: Math.max(word.from, word.to - 1), y: cell.y },
        });
        event.preventDefault();
    });

    // Triple-click selects the whole line, as in every other terminal. It lands
    // after the third pointerdown has already begun a fresh drag-selection, so
    // it simply overrides whatever that drag (or the double-click) produced.
    stage.addEventListener('click', (event) => {
        if (event.detail !== 3) return;
        const cell = host.cellAtPointer(event);
        const def = cell ? host.defOf(cell.key) : undefined;
        const grid = def ? host.gridOf(def) : undefined;
        if (!cell || !def || !grid) return;
        overlays.select({
            key: cell.key,
            anchor: { x: 0, y: cell.y },
            focus: { x: grid.columns - 1, y: cell.y },
        });
        event.preventDefault();
    });
};
