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
