/**
 * Pure text helpers for the zoom-terminal host: word/selection geometry,
 * find matching, URL runs and saved-layout validation. No DOM, no space,
 * no session state — every function maps plain strings to plain values so
 * the vitest suite can pin the behaviour without a browser.
 */

import {
    clamp,
    MIRROR_MAX_COLUMNS,
    MIRROR_MAX_ROWS,
    MIRROR_MIN_COLUMNS,
    MIRROR_MIN_ROWS,
} from './util';

export type CellPoint = { readonly x: number; readonly y: number };

export type TextSelection = { readonly anchor: CellPoint; readonly focus: CellPoint };

export const escapeHtml = (text: string): string =>
    text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

/** Reading order: the earlier cell is the anchor, whatever the drag order was. */
export const selectionOrder = (value: TextSelection): { from: CellPoint; to: CellPoint } =>
    value.anchor.y < value.focus.y ||
    (value.anchor.y === value.focus.y && value.anchor.x <= value.focus.x)
        ? { from: value.anchor, to: value.focus }
        : { from: value.focus, to: value.anchor };

/** The characters a selection covers, trailing blanks trimmed as a copy would. */
export const selectionText = (lines: readonly string[], value: TextSelection): string => {
    const { from, to } = selectionOrder(value);
    const out: string[] = [];
    for (let y = from.y; y <= to.y; y += 1) {
        const text = lines[y] ?? '';
        const start = y === from.y ? from.x : 0;
        const end = y === to.y ? Math.max(to.x + 1, start) : text.length;
        out.push(text.slice(start, end).trimEnd());
    }
    return out.join('\n');
};

/** Word characters for a double-click selection: a path stays one word. */
const WORD = /[\p{L}\p{N}_./~-]/u;

/** The word around column `x` in a row, as a column range. */
export const wordAt = (text: string, x: number): { readonly from: number; readonly to: number } => {
    const from = clamp(x, 0, Math.max(0, text.length - 1));
    if (!WORD.test(text[from] ?? '')) return { from, to: Math.min(text.length, from + 1) };
    let start = from;
    while (start > 0 && WORD.test(text[start - 1]!)) start -= 1;
    let end = from + 1;
    while (end < text.length && WORD.test(text[end]!)) end += 1;
    return { from: start, to: end };
};

export type FindMatch = { readonly x: number; readonly y: number; readonly len: number };

/** Every non-overlapping occurrence of `query`, in reading order. */
export const findMatches = (
    lines: readonly string[],
    query: string,
    caseInsensitive = false,
): FindMatch[] => {
    const matches: FindMatch[] = [];
    if (!query) return matches;
    const needle = caseInsensitive ? query.toLowerCase() : query;
    lines.forEach((text, y) => {
        const haystack = caseInsensitive ? text.toLowerCase() : text;
        let from = 0;
        for (;;) {
            const at = haystack.indexOf(needle, from);
            if (at < 0) break;
            matches.push({ x: at, y, len: query.length });
            from = at + Math.max(1, query.length);
        }
    });
    return matches;
};

export type UrlRun = { readonly start: number; readonly end: number; readonly text: string };

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

/** Drop closers that outnumber their openers: `(see https://x.test/a)` links only the URL. */
const trimCloser = (url: string, open: string, close: string): string => {
    while (url.endsWith(close) && url.split(close).length > url.split(open).length)
        url = url.slice(0, -1);
    return url;
};

export const urlRuns = (text: string): UrlRun[] => {
    const runs: UrlRun[] = [];
    for (const found of text.matchAll(URL_PATTERN)) {
        let url = found[0];
        url = url.replace(TRAILING_PUNCTUATION, '');
        url = trimCloser(trimCloser(url, '(', ')'), '[', ']');
        if (url.length > 'https://'.length)
            runs.push({ start: found.index, end: found.index + url.length, text: url });
    }
    return runs;
};

export type SavedTerm = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    /** Parked satellite offset from its default spot, when head-dragged. */
    panelOffset?: [number, number];
    /** Custom program for a PTY window (absent = the user's shell). */
    command?: string;
    args?: readonly string[];
    /** The user renamed this window; a program-set title must not override. */
    titleCustom?: boolean;
    keyboardOpen?: boolean;
    /** Parked keyboard offset from its docked spot, when head-dragged. */
    keyboardOffset?: [number, number];
    cwd?: string;
    lines?: readonly string[];
    panelOpen?: boolean;
    panelSide?: 'left' | 'right';
};

export const finiteNumber = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** The string entries of an unknown array value, or undefined when it is not one. */
const stringsOf = (value: unknown): string[] | undefined =>
    Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === 'string')
        : undefined;

const pairOf = (value: unknown): [number, number] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const first = finiteNumber(value[0]);
    const second = finiteNumber(value[1]);
    return first !== undefined && second !== undefined ? [first, second] : undefined;
};

/**
 * Validate a parsed saved layout (the `layout-v2` value, or any older shape
 * a previous build wrote): entries with a usable key/title/grid/offset
 * survive with dead fields stripped, the rest are dropped. Booting on a
 * legacy or corrupt value must always yield sane definitions or `undefined`.
 */
export const sanitizeSavedTerms = (value: unknown): SavedTerm[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const terms: SavedTerm[] = [];
    const seen = new Set<string>();
    for (const entry of value) {
        if (!entry || typeof entry !== 'object') continue;
        const raw = entry as Record<string, unknown>;
        const offset = pairOf(raw['offset']);
        const panelOffset = pairOf(raw['panelOffset']);
        const keyboardOffset = pairOf(raw['keyboardOffset']);
        const columns = finiteNumber(raw['columns']);
        const rows = finiteNumber(raw['rows']);
        const scale = finiteNumber(raw['scale']);
        if (
            typeof raw['key'] !== 'string' ||
            !raw['key'] ||
            // ':' is the node-id separator (`key:screen`); such a key breaks lookup.
            raw['key'].includes(':') ||
            seen.has(raw['key']) ||
            typeof raw['title'] !== 'string' ||
            !raw['title'] ||
            columns === undefined ||
            rows === undefined ||
            scale === undefined ||
            !offset ||
            columns < 1 ||
            rows < 1 ||
            scale <= 0
        )
            continue;
        seen.add(raw['key']);
        const lines = stringsOf(raw['lines']);
        const args = stringsOf(raw['args']);
        terms.push({
            key: raw['key'],
            title: raw['title'],
            // Clamp to the mirror's own bounds: a corrupt huge grid must not
            // allocate a giant matrix (the server clamps its side likewise).
            columns: clamp(Math.round(columns), MIRROR_MIN_COLUMNS, MIRROR_MAX_COLUMNS),
            rows: clamp(Math.round(rows), MIRROR_MIN_ROWS, MIRROR_MAX_ROWS),
            scale: clamp(scale, 0.4, 2.5),
            offset,
            ...(panelOffset ? { panelOffset } : {}),
            ...(raw['keyboardOpen'] === true ? { keyboardOpen: true } : {}),
            ...(keyboardOffset ? { keyboardOffset } : {}),
            ...(typeof raw['cwd'] === 'string' ? { cwd: raw['cwd'] } : {}),
            ...(lines?.length ? { lines } : {}),
            ...(raw['panelOpen'] === true ? { panelOpen: true } : {}),
            ...(raw['panelSide'] === 'left' || raw['panelSide'] === 'right'
                ? { panelSide: raw['panelSide'] }
                : {}),
            ...(typeof raw['command'] === 'string' && raw['command']
                ? { command: raw['command'] }
                : {}),
            ...(args?.length ? { args } : {}),
            ...(raw['titleCustom'] === true ? { titleCustom: true } : {}),
        });
    }
    return terms.length ? terms : undefined;
};
