import { clamp } from '../utils/math';

export type TerminalGrid = {
    readonly charWidth: number;
    readonly lineHeight: number;
    readonly gutter: number;
    readonly minWidth: number;
    readonly maxWidth: number;
};

export const terminalGrid = (options: Partial<TerminalGrid> = {}): TerminalGrid => ({
    charWidth: options.charWidth ?? 8.2,
    lineHeight: options.lineHeight ?? 16,
    gutter: options.gutter ?? 12,
    minWidth: options.minWidth ?? 180,
    maxWidth: options.maxWidth ?? 520,
});

/** The monospace stack terminal surfaces measure and paint with. */
export const TERMINAL_FONT_FAMILY =
    'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

/** Line pitch in ems for terminal text. */
export const TERMINAL_LEADING = 1.3;

const advanceCache = new Map<string, number>();

/** Cell advance in ems for a monospace stack, measured once on a canvas (0.6em without a DOM). */
export const terminalAdvanceEm = (fontFamily = TERMINAL_FONT_FAMILY): number => {
    const cached = advanceCache.get(fontFamily);
    if (cached) return cached;
    const context =
        typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    const value = !context
        ? 0.6
        : ((context.font = `100px ${fontFamily}`),
          context.measureText('MMMMMMMMMM').width / 1000 || 0.6);
    advanceCache.set(fontFamily, value);
    return value;
};

let emCache: number | undefined;

/** World units per em at scale 1: the graph container's inherited font size (13px fallback). */
export const terminalEm = (): number => {
    if (emCache) return emCache;
    const host =
        typeof document === 'undefined'
            ? undefined
            : (document.getElementById('graph') ?? document.body);
    emCache = (host ? Number.parseFloat(getComputedStyle(host).fontSize) : NaN) || 13;
    return emCache;
};

/** Code-point width: 1 by default, 2 for wide glyphs, 0 for combining marks. */
export type TerminalCharWidth = (character: string) => number;
const unitWidth: TerminalCharWidth = () => 1;

export const terminalTextWidth = (text: string, widthOf: TerminalCharWidth = unitWidth): number => {
    let total = 0;
    for (const character of text) total += Math.max(0, widthOf(character));
    return total;
};

/** A wrapped row keeps its character offsets so text spans stay addressable. */
export type TerminalWrapRow = {
    readonly text: string;
    /** Start offset in the original text, in UTF-16 code units. */
    readonly start: number;
    /** Exclusive end offset in the original text. */
    readonly end: number;
    /** Display width consumed by the row. */
    readonly width: number;
};

export const terminalWrapRows = (
    text: string,
    columns: number,
    widthOf: TerminalCharWidth = unitWidth,
): readonly TerminalWrapRow[] => {
    if (!text.length) return [{ text: '', start: 0, end: 0, width: 0 }];
    if (columns <= 0)
        return [{ text, start: 0, end: text.length, width: terminalTextWidth(text, widthOf) }];
    const limit = Math.max(1, Math.floor(columns));
    const rows: TerminalWrapRow[] = [];
    let start = 0;
    let index = 0;
    let width = 0;
    let rowChars = 0;
    for (const character of text) {
        const measure = Math.max(0, widthOf(character));
        if (rowChars > 0 && width + measure > limit) {
            rows.push({ text: text.slice(start, index), start, end: index, width });
            start = index;
            width = 0;
            rowChars = 0;
        }
        width += measure;
        rowChars++;
        index += character.length;
    }
    if (index > start || !rows.length)
        rows.push({ text: text.slice(start, index), start, end: index, width });
    return rows;
};

/** Wrap by display width so each span still maps back to an entry-id and offset. */
export const terminalWrap = (
    text: string,
    columns: number,
    widthOf: TerminalCharWidth = unitWidth,
): readonly string[] => terminalWrapRows(text, columns, widthOf).map((row) => row.text);

/** Columns available to a line at an octave; the one source for geometry and wrap rows. */
export const terminalColumns = (grid: TerminalGrid = terminalGrid(), octave = 0): number => {
    const scale = 2 ** clamp(octave, -2, 0);
    return Math.max(1, Math.floor((grid.maxWidth - grid.gutter) / (grid.charWidth * scale)));
};

export const terminalLineSize = (
    text: string,
    grid: TerminalGrid = terminalGrid(),
    octave = 0,
    widthOf: TerminalCharWidth = unitWidth,
): readonly [number, number] => {
    const scale = 2 ** clamp(octave, -2, 0);
    const charWidth = grid.charWidth * scale;
    const lineHeight = grid.lineHeight * scale;
    // One wrapping pass measures both the row count and the total text width (the rows
    // partition the text, so their widths sum to the whole).
    const wrapped = terminalWrapRows(text, terminalColumns(grid, octave), widthOf);
    const textWidth = wrapped.reduce((total, row) => total + row.width, 0);
    const width = clamp(
        textWidth * charWidth + grid.gutter,
        grid.minWidth * scale,
        grid.maxWidth * scale,
    );
    return [width, Math.max(lineHeight, wrapped.length * lineHeight + grid.gutter * scale)];
};

export type UrlRun = { readonly start: number; readonly end: number; readonly text: string };

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

/** Drop closers that outnumber their openers: `(see https://x.test/a)` links only the URL. */
const trimUrlCloser = (url: string, open: string, close: string): string => {
    while (url.endsWith(close) && url.split(close).length > url.split(open).length)
        url = url.slice(0, -1);
    return url;
};

/** Bare `http(s)://` runs in a line of text, trailing punctuation and unmatched closers trimmed. */
export const urlRuns = (text: string): UrlRun[] => {
    const runs: UrlRun[] = [];
    for (const found of text.matchAll(URL_PATTERN)) {
        let url = found[0];
        url = url.replace(TRAILING_PUNCTUATION, '');
        url = trimUrlCloser(trimUrlCloser(url, '(', ')'), '[', ']');
        if (url.length > 'https://'.length)
            runs.push({ start: found.index, end: found.index + url.length, text: url });
    }
    return runs;
};

/** One rendered grid cell: column `x`, row `y` (the addressing a projected matrix uses). */
export type TerminalCell = { readonly x: number; readonly y: number };

/** A drag selection over rendered rows, endpoints in either order. */
export type TerminalCellSelection = {
    readonly anchor: TerminalCell;
    readonly focus: TerminalCell;
};

/** Reading order: the earlier cell first, whichever end was dragged. */
export const terminalCellSelectionOrder = (
    value: TerminalCellSelection,
): { readonly from: TerminalCell; readonly to: TerminalCell } =>
    value.anchor.y < value.focus.y ||
    (value.anchor.y === value.focus.y && value.anchor.x <= value.focus.x)
        ? { from: value.anchor, to: value.focus }
        : { from: value.focus, to: value.anchor };

/** The characters a cell selection covers, trailing blanks trimmed as a copy would. */
export const terminalCellSelectionText = (
    lines: readonly string[],
    value: TerminalCellSelection,
): string => {
    const { from, to } = terminalCellSelectionOrder(value);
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
const WORD_CHAR = /[\p{L}\p{N}_./~-]/u;

/** The word around column `x` in a row, as a column range. */
export const terminalWordAt = (
    text: string,
    x: number,
): { readonly from: number; readonly to: number } => {
    const from = clamp(x, 0, Math.max(0, text.length - 1));
    if (!WORD_CHAR.test(text[from] ?? '')) return { from, to: Math.min(text.length, from + 1) };
    let start = from;
    while (start > 0 && WORD_CHAR.test(text[start - 1]!)) start -= 1;
    let end = from + 1;
    while (end < text.length && WORD_CHAR.test(text[end]!)) end += 1;
    return { from: start, to: end };
};

/** One non-overlapping find hit in rendered rows: column, row and length. */
export type TerminalLineMatch = { readonly x: number; readonly y: number; readonly len: number };

/** Every occurrence of `query` in plain rows, in reading order. */
export const terminalFindInLines = (
    lines: readonly string[],
    query: string,
    caseInsensitive = false,
): TerminalLineMatch[] => {
    const matches: TerminalLineMatch[] = [];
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
