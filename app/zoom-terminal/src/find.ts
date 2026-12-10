import type { ScreenRect } from './overlays';
import type { TermSession } from './session';
import { findMatches, type FindMatch } from './text';
import { clamp } from './util';

/**
 * Find-in-terminal: matches over a window's kept history (absolute line
 * indices), stepping that scrolls the window to off-screen hits, and
 * painting through the host's overlay layer. The host owns the window
 * geometry; this module owns the find bar, its state, and the scan cache.
 */

export type FindDef = {
    readonly key: string;
    readonly rows: number;
    readonly shell: TermSession;
};

export type FindHost<Def extends FindDef> = {
    readonly bar: HTMLElement;
    readonly input: HTMLInputElement;
    readonly count: HTMLElement;
    readonly caseButton: HTMLElement;
    readonly prevButton: HTMLElement;
    readonly nextButton: HTMLElement;
    readonly closeButton: HTMLElement;
    defOf(key: string): Def | undefined;
    focusedKey(): string | undefined;
    /** Visible screen lines, for sessions that cannot expose history yet. */
    screenLines(key: string): readonly string[] | undefined;
    cellRect(def: Def, x: number, y: number, columns: number, rows: number): ScreenRect | undefined;
    block(className: string, rect: ScreenRect): void;
    /** Repaint every overlay (find matches included). */
    repaint(): void;
    focusIme(): void;
    status(text: string): void;
};

export type Find = {
    /** The window find is bound to, when the bar is open. */
    activeKey(): string | undefined;
    toggle(): void;
    close(): void;
    /** Rescan (or reuse the cached scan); stepping keeps the current match. */
    refresh(resetIndex?: boolean): void;
    /** Refresh only when `key` is the find window; answers whether it did. */
    refreshIfActive(key: string): boolean;
    paintMatches(): void;
};

type FindState = {
    key: string;
    query: string;
    matches: FindMatch[];
    index: number;
    insensitive: boolean;
};

export const mountFind = <Def extends FindDef>(host: FindHost<Def>): Find => {
    let state: FindState | undefined;
    /** Last scan, reused while the history array, query and case mode are unchanged. */
    let cache:
        | { lines: readonly string[]; query: string; insensitive: boolean; matches: FindMatch[] }
        | undefined;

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
        // Output frames refresh find on every push; a PTY dump (throttled to
        // 1/s) keeps its array identity between dumps, so unchanged history
        // + query reuses the last scan instead of re-matching the scrollback.
        const found =
            history &&
            cache?.lines === history &&
            cache.query === state.query &&
            cache.insensitive === state.insensitive
                ? cache.matches
                : findMatches(lines, state.query, state.insensitive);
        if (history)
            cache = {
                lines: history,
                query: state.query,
                insensitive: state.insensitive,
                matches: found,
            };
        state.matches = history
            ? found
            : found.map((match) => ({ ...match, y: match.y + viewTop }));
        if (state.index >= state.matches.length)
            state.index = Math.max(0, state.matches.length - 1);
        host.count.textContent = state.query
            ? state.matches.length
                ? `${state.index + 1}/${state.matches.length}`
                : '0/0'
            : '';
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
        host.bar.hidden = true;
        host.input.value = '';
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
        state = { key, query: '', matches: [], index: 0, insensitive: false };
        host.caseButton.setAttribute('aria-pressed', 'false');
        host.bar.hidden = false;
        host.input.value = '';
        refresh();
        host.repaint();
        host.input.focus();
        host.input.select();
    };

    host.input.addEventListener('input', () => {
        if (!state) return;
        state.query = host.input.value;
        refresh();
        host.repaint();
    });
    host.input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            step(event.shiftKey ? -1 : 1);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            close();
        }
    });
    host.caseButton.addEventListener('click', () => {
        if (!state) return;
        state.insensitive = !state.insensitive;
        host.caseButton.setAttribute('aria-pressed', String(state.insensitive));
        refresh();
        host.repaint();
    });
    host.nextButton.addEventListener('click', () => step(1));
    host.prevButton.addEventListener('click', () => step(-1));
    host.closeButton.addEventListener('click', close);

    return {
        activeKey: () => state?.key,
        toggle: () => (state ? close() : open()),
        close,
        refresh,
        refreshIfActive: (key) => {
            if (state?.key !== key) return false;
            refresh(false);
            return true;
        },
        paintMatches: () => {
            if (!state) return;
            const def = host.defOf(state.key);
            if (!def) return;
            const top = def.shell.viewTop?.() ?? 0;
            state.matches.forEach((match, i) => {
                const y = match.y - top;
                if (y < 0 || y >= def.rows) return;
                const rect = host.cellRect(def, match.x, y, match.len, 1);
                if (rect)
                    host.block(
                        i === state?.index ? 'zt-find-match zt-find-current' : 'zt-find-match',
                        rect,
                    );
            });
        },
    };
};
