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

export const terminalTextWidth = (text: string, widthOf: TerminalCharWidth = unitWidth): number =>
    [...text].reduce((total, character) => total + Math.max(0, widthOf(character)), 0);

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
    let row = '';
    let start = 0;
    let index = 0;
    let width = 0;
    for (const character of text) {
        const measure = Math.max(0, widthOf(character));
        if (row && width + measure > limit) {
            rows.push({ text: row, start, end: index, width });
            row = '';
            start = index;
            width = 0;
        }
        row += character;
        width += measure;
        index += character.length;
    }
    if (row || !rows.length) rows.push({ text: row, start, end: index, width });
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
    const rows = terminalWrapRows(text, terminalColumns(grid, octave), widthOf).length;
    const width = clamp(
        terminalTextWidth(text, widthOf) * charWidth + grid.gutter,
        grid.minWidth * scale,
        grid.maxWidth * scale,
    );
    return [width, Math.max(lineHeight, rows * lineHeight + grid.gutter * scale)];
};
