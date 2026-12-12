import {
    terminalTuiLinkAt,
    type TerminalLinkRange,
    type TerminalTuiLinkHit,
    type TerminalTuiSnapshot,
} from 'spacegraphjs/terminal';
import type { ProjectionSeam } from './host';

/**
 * The hovered bare URL in a window: its segment underlines, and a click opens
 * it. The snapshot comes from the host; a changed range re-projects once.
 */

type LinkHover = {
    /** The bare-URL range under the pointer in this window, if any. */
    of(key: string): TerminalLinkRange | null;
    /** Underline state for the hovered segment (`undefined` clears). */
    set(next: { key: string; range: TerminalLinkRange } | undefined): void;
    /** The bare URL covering a cell, resolved against the painted segments. */
    at(key: string, x: number, y: number): TerminalTuiLinkHit | undefined;
};

export const mountLinkHover = (
    host: ProjectionSeam & { snapshotOf(key: string): TerminalTuiSnapshot | undefined },
): LinkHover => {
    let hover: { key: string; range: TerminalLinkRange } | undefined;

    /** Whether two hovered URL segments address the same range. */
    const same = (
        a: { key: string; range: TerminalLinkRange } | undefined,
        b: { key: string; range: TerminalLinkRange } | undefined,
    ): boolean =>
        a === b ||
        (!!a &&
            !!b &&
            a.key === b.key &&
            a.range.y === b.range.y &&
            a.range.start === b.range.start &&
            a.range.end === b.range.end);

    return {
        of: (key) => (hover?.key === key ? hover.range : null),
        set: (next) => {
            if (same(hover, next)) return;
            hover = next;
            host.reproject();
        },
        at: (key, x, y) => {
            const snapshot = host.snapshotOf(key);
            return snapshot ? terminalTuiLinkAt(snapshot, x, y) : undefined;
        },
    };
};
