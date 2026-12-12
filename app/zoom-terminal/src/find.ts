import { clamp, type OverlayQuad } from '@spacegraphjs/renderer';
import type { CellRectFn } from './geometry';
import type { TermDef } from './layout';
import { terminalFindInLines, type TerminalLineMatch } from 'spacegraphjs/terminal';
import { barKeys, closeBar, openBar, setPressed } from './util';

/**
 * Find-in-terminal: matches over a window's kept history (absolute line
 * indices), stepping that scrolls the window to off-screen hits, and
 * painting through the host's overlay layer. The host owns the window
 * geometry; this module owns the find bar, its state, and the scan cache.
 */

export type FindHost = {
    readonly bar: HTMLElement;
    readonly input: HTMLInputElement;
    readonly count: HTMLElement;
    readonly caseButton: HTMLElement;
    readonly prevButton: HTMLElement;
    readonly nextButton: HTMLElement;
    readonly closeButton: HTMLElement;
    defOf(key: string): TermDef | undefined;
    focusedKey(): string | undefined;
    /** Opening find closes the rename prompt: one transient bar at a time. */
    cancelRename(): void;
    /** Visible screen lines, for sessions that cannot expose history yet. */
    screenLines(key: string): readonly string[] | undefined;
    cellWorldRect: CellRectFn;
    readonly tints: { find: string; findCurrent: string; findStroke: string };
    /** Repaint every overlay (find matches included). */
    repaint(): void;
    focusIme(): void;
    status(text: string): void;
};

export type Find = {
    toggle(): void;
    close(): void;
    /** Rescan (or reuse the cached scan); stepping keeps the current match. */
    refresh(resetIndex?: boolean): void;
    /** Refresh only when `key` is the find window; answers whether it did. */
    refreshIfActive(key: string): boolean;
    /** Paint matches through the overlay's quad sink. */
    paintMatches(quad: (quad: OverlayQuad) => void): void;
};

type FindState = {
    key: string;
    query: string;
    matches: TerminalLineMatch[];
    index: number;
    insensitive: boolean;
};

export const mountFind = (host: FindHost): Find => {
    let state: FindState | undefined;
    /** Last scan, reused while the history array, query and case mode are unchanged. */
    let cache:
        | {
              lines: readonly string[];
              query: string;
              insensitive: boolean;
              matches: TerminalLineMatch[];
          }
        | undefined;

    /**
     * Matches for the current query: over `history` when the session keeps any,
     * else the visible screen. A PTY history dump keeps its array identity
     * between dumps, so an unchanged history + query reuses the last scan.
     */
    const scan = (
        history: readonly string[] | undefined,
        lines: readonly string[],
    ): TerminalLineMatch[] => {
        if (!state) return [];
        const query = state.query;
        const insensitive = state.insensitive;
        if (!history) return terminalFindInLines(lines, query, insensitive);
        if (cache?.lines === history && cache.query === query && cache.insensitive === insensitive)
            return cache.matches;
        const matches = terminalFindInLines(lines, query, insensitive);
        cache = { lines: history, query, insensitive, matches };
        return matches;
    };

    /** The `n/total` readout, empty while there is no query. */
    const paintCount = (): void => {
        if (!state) return;
        host.count.textContent = state.query
            ? state.matches.length
                ? `${state.index + 1}/${state.matches.length}`
                : '0/0'
            : '';
    };

    /** Scroll the find window until its current match is on screen. */
    const ensureVisible = (): void => {
        if (!state) return;
        const def = host.defOf(state.key);
        const match = state.matches[state.index];
        if (!def || !match || !def.shell.scroll) return;
        const top = def.shell.viewTop?.() ?? 0;
        if (match.y >= top && match.y < top + def.rows) return;
        const maxTop = top + (def.shell.history?.()?.offset ?? 0);
        const desired = clamp(match.y - (def.rows - 2), 0, maxTop);
        // Positive scroll goes back through history on both session kinds.
        def.shell.scroll(top - desired);
    };

    /**
     * Recompute matches for the query over the window's kept history,
     * falling back to the visible screen for sessions that cannot expose
     * history yet. Painting maps absolute → visible.
     */
    const refresh = (resetIndex = true): void => {
        if (!state) return;
        if (resetIndex) state.index = 0;
        const def = host.defOf(state.key);
        if (!def) return;
        // A PTY dump round-trips; the session throttles re-requests itself.
        def.shell.requestHistory?.();
        const history = def.shell.historyLines?.();
        const viewTop = def.shell.viewTop?.() ?? 0;
        const lines = history ?? host.screenLines(state.key) ?? [];
        const found = scan(history, lines);
        state.matches = history
            ? found
            : found.map((match) => ({ ...match, y: match.y + viewTop }));
        if (state.index >= state.matches.length)
            state.index = Math.max(0, state.matches.length - 1);
        paintCount();
        if (resetIndex) ensureVisible();
    };

    const step = (delta: number): void => {
        if (!state?.matches.length) return;
        const count = state.matches.length;
        state.index = (state.index + delta + count) % count;
        refresh(false);
        ensureVisible();
        host.repaint();
    };

    const close = (): void => {
        if (!state) return;
        state = undefined;
        closeBar(host.bar, host.input);
        host.count.textContent = '';
        host.repaint();
        if (host.focusedKey()) host.focusIme();
    };

    const open = (): void => {
        const key = host.focusedKey();
        if (!key) {
            host.status('focus a terminal first — then find in it');
            return;
        }
        host.cancelRename();
        state = { key, query: '', matches: [], index: 0, insensitive: false };
        setPressed(host.caseButton, false);
        openBar(host.bar, host.input);
        refresh();
        host.repaint();
    };

    host.input.addEventListener('input', () => {
        if (!state) return;
        state.query = host.input.value;
        refresh();
        host.repaint();
    });
    barKeys(host.input, (event) => step(event.shiftKey ? -1 : 1), close);
    host.caseButton.addEventListener('click', () => {
        if (!state) return;
        state.insensitive = !state.insensitive;
        setPressed(host.caseButton, state.insensitive);
        host.status(state.insensitive ? 'find: ignoring case' : 'find: matching case');
        refresh();
        host.repaint();
    });
    host.nextButton.addEventListener('click', () => step(1));
    host.prevButton.addEventListener('click', () => step(-1));
    host.closeButton.addEventListener('click', close);

    return {
        toggle: () => (state ? close() : open()),
        close,
        refresh,
        refreshIfActive: (key) => {
            if (state?.key !== key) return false;
            refresh(false);
            return true;
        },
        paintMatches: (quad) => {
            if (!state) return;
            const def = host.defOf(state.key);
            if (!def) return;
            const top = def.shell.viewTop?.() ?? 0;
            state.matches.forEach((match, i) => {
                const y = match.y - top;
                if (y < 0 || y >= def.rows) return;
                const rect = host.cellWorldRect(def, match.x, y, match.len, 1);
                if (!rect) return;
                quad(
                    i === state?.index
                        ? { ...rect, fill: host.tints.findCurrent, stroke: host.tints.findStroke }
                        : { ...rect, fill: host.tints.find },
                );
            });
        },
    };
};
