import { escapeHtml, SAFE_HREF } from '../markup';
import type {
    GraphSpec,
    NodeSpec,
    TerminalGlyphRow,
    TerminalGlyphRun,
    TerminalLinkRange,
} from '../types';

export type { TerminalGlyphRow, TerminalGlyphRun, TerminalLinkRange } from '../types';
import { mountTerminalSink, terminalOverlays, terminalSpec } from './mount';
import type { TerminalController, TerminalHooks, TerminalSink } from './mount';
import type { TerminalLayout } from './layout';
import { DEFAULT_RUNG_IDS } from '../representations/ladder';
import { lineGlyph, terminalPalette } from './render';
import type { TerminalPalette } from './render';
import { terminalGrid, urlRuns } from './text';
import type { TerminalGrid } from './text';
import type { TerminalLine } from './types';

/**
 * One screen cell of a headless TUI app: its text and packed style, as `tui`'s
 * `createTestApp().cell(x, y)` reports it. `fg`/`bg` are `'default'`, a 0–255 palette
 * index, or `#rrggbb`. Structural on purpose: this module never imports a TUI runtime,
 * so hosts supply the app (for example `createTestApp` from `tui`, or an in-process
 * test double) and the library stays dependency-free.
 */
export type TerminalTuiCell = {
    readonly text: string;
    readonly fg: string | number;
    readonly bg: string | number;
    readonly bold: boolean;
    readonly dim: boolean;
    readonly italic: boolean;
    readonly underline: boolean;
    readonly inverse: boolean;
    readonly strikethrough: boolean;
    readonly link: string;
};

/** The headless-app surface the bridge drives: read styled cells back, send input in. */
export type TerminalTuiApp = {
    /** Screen rows as plain text, trailing spaces trimmed. */
    screen(): readonly string[];
    /** The cell at column `x`, row `y` (0-based from the top left). */
    cell(x: number, y: number): TerminalTuiCell;
    /** Presses one key by shortcut name (`'enter'`, `'ctrl+k'`, `'x'`). */
    press(shortcut: string): void;
    /** Types text one keystroke at a time. */
    type(text: string): void;
    /** Sends raw terminal input (escape sequences, bracketed paste). */
    input(data: string): void;
    /** Clicks the left button on a cell: a press and a release. */
    click(x: number, y: number): void;
    /** Turns the wheel once over a cell. */
    wheel(x: number, y: number, direction: 'up' | 'down'): void;
    /** Changes the screen size, as a terminal resize would. */
    resize?(columns: number, rows: number): void;
    /** Advances an fps/animation clock and draws. */
    advance?(ms: number): void;
    /** Clipboard texts the app copied since the last call, oldest first. */
    copied?(): readonly string[];
    /** Moves focus to a part by id; false when it is not drawn or takes no keys. */
    focus?(id: string): boolean;
    /** The id of the part with focus. */
    focused?(): string;
    /** Drains pending graphics-protocol output (kitty APC escapes), or `''`. */
    graphics?(): string;
    /**
     * Where the app's cursor sits after the last draw, when it reports one, and the
     * grid size in cells (`frame.rect` in `tui`), which counts wide characters twice
     * where `screen()` text does not.
     */
    readonly frame?: {
        readonly cursor?: { readonly x: number; readonly y: number } | null;
        readonly rect?: { readonly columns?: number; readonly rows?: number };
    };
};

/** A maximal run of equally styled cells in one row; `start`/`end` are cell columns. */
export type TerminalTuiRun = {
    readonly start: number;
    readonly end: number;
    readonly text: string;
    readonly cell: TerminalTuiCell;
    /** True for the single cell under the app's cursor, split out of its run. */
    readonly cursor?: boolean;
    /** True for kitty-graphics placeholder cells; hosts draw the decoded image over them. */
    readonly graphic?: boolean;
};

export type TerminalTuiRow = {
    readonly y: number;
    readonly text: string;
    readonly runs: readonly TerminalTuiRun[];
};

export type TerminalTuiSnapshotOptions = {
    /** Line id prefix; line `y` is `${idPrefix}:${y}`. Default `'tui'`. */
    readonly idPrefix?: string;
    /** `TerminalLine.kind` for every row. Default `'tui'`. */
    readonly kind?: string;
    /** Drop trailing blank rows instead of keeping the full fixed grid. */
    readonly trimTrailingBlank?: boolean;
};

export type TerminalTuiSnapshot = {
    readonly columns: number;
    readonly rows: readonly TerminalTuiRow[];
    readonly lines: readonly TerminalLine[];
    readonly cursor: { readonly x: number; readonly y: number } | null;
    /** Text-and-style key of every run; equal fingerprints mean an unchanged screen. */
    readonly fingerprint: string;
};

/** Kitty graphics placeholder cells start with this code point (plus row/column diacritics). */
const GRAPHIC_PLACEHOLDER = '\u{10eeee}';

const styleKey = (cell: TerminalTuiCell): string =>
    [
        cell.fg,
        cell.bg,
        cell.bold,
        cell.dim,
        cell.italic,
        cell.underline,
        cell.inverse,
        cell.strikethrough,
        cell.link,
    ].join('|');

const isBlankRun = (run: TerminalTuiRun): boolean =>
    !run.graphic &&
    run.text.trim() === '' &&
    run.cell.fg === 'default' &&
    run.cell.bg === 'default' &&
    !run.cell.inverse &&
    !run.cursor;

/** One line per screen row: committed, addressable, searchable like any terminal line. */
export const terminalTuiSnapshot = (
    app: TerminalTuiApp,
    options: TerminalTuiSnapshotOptions = {},
): TerminalTuiSnapshot => {
    const text = app.screen();
    const columns =
        app.frame?.rect?.columns ?? text.reduce((max, row) => Math.max(max, [...row].length), 0);
    const cursor = app.frame?.cursor ?? null;
    const rows: TerminalTuiRow[] = text.map((rowText, y) => {
        const runs: TerminalTuiRun[] = [];
        for (let x = 0; x < columns; x++) {
            const cell = app.cell(x, y);
            const atCursor = cursor?.x === x && cursor?.y === y;
            const last = runs.at(-1);
            if (last && !atCursor && !last.cursor && styleKey(last.cell) === styleKey(cell)) {
                runs[runs.length - 1] = { ...last, end: x + 1, text: last.text + cell.text };
            } else {
                runs.push({
                    start: x,
                    end: x + 1,
                    text: cell.text,
                    cell,
                    ...(atCursor ? { cursor: true } : {}),
                    ...(cell.text.startsWith(GRAPHIC_PLACEHOLDER) ? { graphic: true } : {}),
                });
            }
        }
        // Trailing default-styled blanks carry no information; styled ones (a selection
        // bar, a highlight) stay.
        while (runs.length > 1 && isBlankRun(runs.at(-1)!)) runs.pop();
        return { y, text: rowText, runs };
    });
    let visible = rows;
    if (options.trimTrailingBlank) {
        let end = rows.length;
        while (end > 0 && rows[end - 1]!.text.trim() === '') end--;
        visible = rows.slice(0, end);
    }
    const prefix = options.idPrefix ?? 'tui';
    const lines = visible.map((row) => ({
        id: `${prefix}:${row.y}`,
        kind: options.kind ?? 'tui',
        status: 'complete',
        label: `${prefix} ${row.y + 1}`,
        text: row.text,
    }));
    const fingerprint = visible
        .map((row) => row.runs.map((run) => `${run.text}\u0001${styleKey(run.cell)}`).join(''))
        .join('\n');
    return { columns, rows: visible, lines, cursor, fingerprint };
};

export const terminalTuiLines = (
    app: TerminalTuiApp,
    options: TerminalTuiSnapshotOptions = {},
): readonly TerminalLine[] => terminalTuiSnapshot(app, options).lines;

/**
 * A headless-terminal mirror screen (the `@xterm/headless` shape, structural
 * on purpose — this module never imports a terminal runtime): styled rows
 * as coalesced runs over the client's scrollback window. Hosts mirror a
 * real PTY through such a terminal and ship these snapshots to a client
 * adapter, which answers the bridge's `screen()`/`cell()` reads from them.
 */
export type TerminalMirrorCell = {
    getChars(): string;
    getWidth(): number;
    isFgDefault(): boolean;
    isFgPalette(): boolean;
    getFgColor(): number;
    isBgDefault(): boolean;
    isBgPalette(): boolean;
    getBgColor(): number;
    isBold(): number;
    isDim(): number;
    isItalic(): number;
    isUnderline(): number;
    isInverse(): number;
    isStrikethrough(): number;
};

export type TerminalMirrorLine = {
    getCell(x: number): TerminalMirrorCell | undefined;
    translateToString(trim: boolean): string;
};

export type TerminalMirrorBuffer = {
    readonly type: string;
    readonly baseY: number;
    readonly cursorX: number;
    readonly cursorY: number;
    getLine(y: number): TerminalMirrorLine | undefined;
};

export type TerminalMirrorTerminal = {
    readonly cols: number;
    readonly rows: number;
    readonly buffer: { readonly active: TerminalMirrorBuffer };
    readonly modes: {
        readonly mouseTrackingMode: string;
        readonly bracketedPasteMode: boolean;
        readonly applicationCursorKeysMode: boolean;
    };
};

/** One styled run of a mirror row. */
export type TerminalMirrorRun = {
    readonly start: number;
    readonly end: number;
    readonly text: string;
    readonly fg: string;
    readonly bg: string;
    readonly bold: boolean;
    readonly dim: boolean;
    readonly italic: boolean;
    readonly underline: boolean;
    readonly inverse: boolean;
    readonly strike: boolean;
};

export type TerminalMirrorSnapshot = {
    readonly cols: number;
    readonly rows: number;
    /** Absolute buffer line at the top of this window. */
    readonly top: number;
    /** Lines above the window: how far back the view can still go. */
    readonly history: number;
    readonly altScreen: boolean;
    readonly mouse: boolean;
    /** The program negotiated bracketed paste, so pasted text is framed. */
    readonly bracketedPaste: boolean;
    readonly appCursor: boolean;
    /** The cursor belongs to the live screen only; null while scrolled back. */
    readonly cursor: { readonly x: number; readonly y: number } | null;
    readonly lines: readonly {
        readonly text: string;
        readonly runs: readonly TerminalMirrorRun[];
    }[];
};

const MIRROR_PALETTE16: readonly string[] = [
    '#000000',
    '#cd0000',
    '#00cd00',
    '#cdcd00',
    '#0000ee',
    '#cd00cd',
    '#00cdcd',
    '#e5e5e5',
    '#7f7f7f',
    '#ff0000',
    '#00ff00',
    '#ffff00',
    '#5c5cff',
    '#ff00ff',
    '#00ffff',
    '#ffffff',
];

/** The full 256-colour palette, resolved once instead of per cell. */
const MIRROR_PALETTE256: readonly string[] = Array.from({ length: 256 }, (_, index) => {
    if (index < 16) return MIRROR_PALETTE16[index]!;
    if (index >= 232) {
        const gray = 8 + (index - 232) * 10;
        return `rgb(${gray},${gray},${gray})`;
    }
    const n = index - 16;
    const channel = (v: number): number => (v === 0 ? 0 : 55 + v * 40);
    return `rgb(${channel(Math.floor(n / 36))},${channel(Math.floor((n % 36) / 6))},${channel(n % 6)})`;
});

const mirrorColorOf = (cell: TerminalMirrorCell, side: 'fg' | 'bg'): string => {
    const isDefault = side === 'fg' ? cell.isFgDefault() : cell.isBgDefault();
    if (isDefault) return 'default';
    const value = side === 'fg' ? cell.getFgColor() : cell.getBgColor();
    const isPalette = side === 'fg' ? cell.isFgPalette() : cell.isBgPalette();
    if (isPalette) return MIRROR_PALETTE256[value & 0xff]!;
    const r = (value >> 16) & 0xff;
    const g = (value >> 8) & 0xff;
    const b = value & 0xff;
    return `rgb(${r},${g},${b})`;
};

type MirrorCellStyle = Omit<TerminalMirrorRun, 'start' | 'end' | 'text'>;

const sameMirrorStyle = (a: MirrorCellStyle, b: MirrorCellStyle): boolean =>
    a.fg === b.fg &&
    a.bg === b.bg &&
    a.bold === b.bold &&
    a.dim === b.dim &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.inverse === b.inverse &&
    a.strike === b.strike;

/**
 * One mirror frame over the client's window: `viewTop` is an absolute buffer
 * line, and while it equals `baseY` the client follows new output, so a
 * client that never scrolls never sees a stale frame.
 */
export const terminalMirrorSnapshot = (
    term: TerminalMirrorTerminal,
    viewTop: number | undefined,
): TerminalMirrorSnapshot => {
    const buffer = term.buffer.active;
    const baseY = buffer.baseY;
    const top = Math.min(viewTop ?? baseY, baseY);
    const following = top >= baseY;
    const lines: { text: string; runs: TerminalMirrorRun[] }[] = [];
    for (let y = 0; y < term.rows; y += 1) {
        const line = buffer.getLine(top + y);
        const runs: TerminalMirrorRun[] = [];
        let previous: TerminalMirrorRun | undefined;
        for (let x = 0; x < term.cols; x += 1) {
            const cell = line?.getCell(x);
            const width = cell?.getWidth() ?? 1;
            if (!cell || width === 0) continue;
            const chars = cell.getChars().padEnd(width, ' ');
            const style: MirrorCellStyle = {
                fg: mirrorColorOf(cell, 'fg'),
                bg: mirrorColorOf(cell, 'bg'),
                bold: cell.isBold() === 1,
                dim: cell.isDim() === 1,
                italic: cell.isItalic() === 1,
                underline: cell.isUnderline() === 1,
                inverse: cell.isInverse() === 1,
                strike: cell.isStrikethrough() === 1,
            };
            if (previous && previous.end === x && sameMirrorStyle(previous, style)) {
                previous = { ...previous, end: x + width, text: previous.text + chars };
                runs[runs.length - 1] = previous;
            } else {
                previous = { start: x, end: x + width, text: chars, ...style };
                runs.push(previous);
            }
        }
        lines.push({ text: line?.translateToString(true) ?? '', runs });
    }
    return {
        cols: term.cols,
        rows: term.rows,
        top,
        // Lines above the window: what the client can still scroll back through.
        history: baseY,
        altScreen: buffer.type === 'alternate',
        // A program that tracks the mouse owns the wheel; so does the alternate screen.
        mouse: term.modes.mouseTrackingMode !== 'none',
        // Programs negotiate paste framing (DECSET 2004) before they can parse it.
        bracketedPaste: term.modes.bracketedPasteMode,
        appCursor: term.modes.applicationCursorKeysMode,
        cursor: following ? { x: buffer.cursorX, y: buffer.cursorY } : null,
        lines,
    };
};

const ANSI_BASIC = [
    '#000000',
    '#800000',
    '#008000',
    '#808000',
    '#000080',
    '#800080',
    '#008080',
    '#c0c0c0',
    '#808080',
    '#ff0000',
    '#00ff00',
    '#ffff00',
    '#0000ff',
    '#ff00ff',
    '#00ffff',
    '#ffffff',
];
const ANSI_CUBE = [0, 95, 135, 175, 215, 255];

/** CSS colour for a cell colour: hex passes through, palette indexes resolve, default is unset. */
export const terminalTuiColor = (color: string | number): string | undefined => {
    if (typeof color === 'string') return color === 'default' ? undefined : color;
    if (color < 16) return ANSI_BASIC[color];
    if (color >= 232) {
        const level = 8 + (color - 232) * 10;
        return `rgb(${level},${level},${level})`;
    }
    const value = color - 16;
    const channel = (step: number): number => ANSI_CUBE[Math.floor(value / step) % 6]!;
    return `rgb(${channel(36)},${channel(6)},${channel(1)})`;
};

// Inverse against a default colour resolves through the host's `--tg-fg`/`--tg-bg`.
const runFg = (cell: TerminalTuiCell): string | undefined =>
    terminalTuiColor(cell.inverse ? cell.bg : cell.fg) ??
    (cell.inverse ? 'var(--tg-bg,transparent)' : undefined);

const runBg = (cell: TerminalTuiCell): string | undefined =>
    terminalTuiColor(cell.inverse ? cell.fg : cell.bg) ??
    (cell.inverse ? 'var(--tg-fg,inherit)' : undefined);

const runAttrs = (cell: TerminalTuiCell): string[] =>
    [
        cell.bold ? 'font-weight:700' : undefined,
        cell.dim ? 'opacity:.65' : undefined,
        cell.italic ? 'font-style:italic' : undefined,
        cell.underline ? 'text-decoration:underline' : undefined,
        cell.strikethrough ? 'text-decoration:line-through' : undefined,
    ].filter((value): value is string => value !== undefined);

const runStyle = (cell: TerminalTuiCell): string => {
    const fg = runFg(cell);
    const bg = runBg(cell);
    const declarations = [
        fg ? `color:${fg}` : undefined,
        bg ? `background:${bg}` : undefined,
        ...runAttrs(cell),
    ].filter(Boolean);
    return declarations.length ? ` style="${declarations.join(';')}"` : '';
};

/**
 * Styled markup for one row: runs merged, text escaped, unsafe links degraded
 * to text. `matches` are character ranges into the row text, marked in place.
 */
export const terminalTuiRowHTML = (
    row: TerminalTuiRow,
    matches: readonly (readonly [number, number])[] = [],
    options: { readonly maxChars?: number; readonly changed?: boolean } = {},
): string => {
    const segments: { text: string; marked: boolean; run: TerminalTuiRun }[] = [];
    let charPos = 0;
    for (const run of row.runs) {
        const runStart = charPos;
        const runEnd = charPos + run.text.length;
        charPos = runEnd;
        if (run.graphic || !matches.length) {
            segments.push({ text: run.text, marked: false, run });
            continue;
        }
        const cuts = new Set([runStart, runEnd]);
        for (const [start, end] of matches) {
            if (start > runStart && start < runEnd) cuts.add(start);
            if (end > runStart && end < runEnd) cuts.add(end);
        }
        const ordered = [...cuts].sort((a, b) => a - b);
        for (let index = 0; index + 1 < ordered.length; index++) {
            const from = ordered[index]!;
            const to = ordered[index + 1]!;
            segments.push({
                text: run.text.slice(from - runStart, to - runStart),
                marked: matches.some(([start, end]) => from >= start && to <= end),
                run,
            });
        }
    }
    let remaining = options.maxChars ?? Infinity;
    const parts: string[] = [];
    for (const { text, marked, run } of segments) {
        if (remaining <= 0) break;
        // Graphic placeholders carry no glyphs; keep the columns as spaces and let
        // the host draw the decoded image over the run's span.
        if (run.graphic) {
            parts.push(
                `<span class="tg-tui-graphic">${' '.repeat(Math.max(0, run.end - run.start))}</span>`,
            );
            continue;
        }
        const clipped = text.slice(0, remaining);
        remaining -= clipped.length;
        const escaped = escapeHtml(clipped);
        const markedHtml = marked ? `<mark class="tg-tui-match">${escaped}</mark>` : escaped;
        const linked =
            run.cell.link && SAFE_HREF.test(run.cell.link)
                ? `<a href="${escapeHtml(run.cell.link)}">${markedHtml}</a>`
                : markedHtml;
        parts.push(
            `<span${run.cursor ? ' class="tg-tui-cursor"' : ''}${runStyle(run.cell)}>${linked}</span>`,
        );
    }
    if (options.maxChars !== undefined && remaining <= 0 && row.text.length > options.maxChars)
        parts.push('<span>…</span>');
    const basis = options.maxChars === undefined ? '' : ' tg-tui-short';
    const changed = options.changed ? ' tg-tui-changed' : '';
    return `<span class="tg-tui-row${basis}${changed}">${parts.join('')}</span>`;
};

/** One run's text-layer markup: foreground/attributes only, bare URLs linked on request. */
const matrixRunHtml = (run: TerminalTuiRun, linkBareUrls: boolean): string => {
    const fg = runFg(run.cell);
    const style = [fg ? `color:${fg}` : undefined, ...runAttrs(run.cell)].join(';');
    const attr = style ? ` style="${style}"` : '';
    const span = (part: string): string => `<span${attr}>${escapeHtml(part)}</span>`;
    if (!linkBareUrls) return span(run.text);
    const urls = urlRuns(run.text);
    if (!urls.length) return span(run.text);
    let html = '';
    let at = 0;
    for (const url of urls) {
        html += span(run.text.slice(at, url.start));
        html +=
            `<span${attr}>` +
            `<a href="${escapeHtml(url.text)}" target="_blank" rel="noopener">${escapeHtml(url.text)}</a></span>`;
        at = url.end;
    }
    return html + span(run.text.slice(at));
};

export type TerminalTuiMatrixOptions = {
    /** Cell width in px at the host's font scale: rects and the text flow share it. */
    readonly cellWidth: number;
    /** Cell (line) height in px: rects are exactly one line pitch tall. */
    readonly cellHeight: number;
    /** Link bare `http(s)://` runs in the text (OSC-8 cell links stay the row path's job). */
    readonly linkBareUrls?: boolean;
};

/**
 * The whole snapshot as ONE matrix node, for hosts that project a single
 * block per terminal instead of one node per row: cell backgrounds as exact
 * row-height rects under one `<pre>` text flow, so no per-row box can seam,
 * alias or drift at fractional zoom. Inline backgrounds stop at the font
 * box and leave a gap between rows; the rects do not.
 *
 * Host CSS (the host owns the box; this owns only the markup):
 * `.tg-tui-cells` absolute, inset 0, pointer-events none; its `<i>` absolute
 * blocks; `.tg-tui-text` absolute, inset 0, margin 0, `white-space: pre`,
 * overflow hidden, inheriting the host font; `.tg-tui-cell-cursor` paints
 * the cursor cell (the host chooses the paint).
 */
export const terminalTuiMatrixHTML = (
    snapshot: TerminalTuiSnapshot,
    options: TerminalTuiMatrixOptions,
): string => {
    const { cellWidth, cellHeight } = options;
    const cells: string[] = [];
    const lines: string[] = [];
    for (const row of snapshot.rows) {
        const runs: string[] = [];
        for (const run of row.runs) {
            const left = run.start * cellWidth;
            const top = row.y * cellHeight;
            const bg = runBg(run.cell);
            if (bg)
                cells.push(
                    `<i style="left:${left}px;top:${top}px;width:${(run.end - run.start) * cellWidth}px;height:${cellHeight}px;background:${bg}"></i>`,
                );
            if (run.cursor)
                cells.push(
                    `<i class="tg-tui-cell-cursor" style="left:${left}px;top:${top}px;width:${cellWidth}px;height:${cellHeight}px"></i>`,
                );
            if (run.graphic) {
                runs.push(' '.repeat(run.end - run.start));
                continue;
            }
            runs.push(matrixRunHtml(run, options.linkBareUrls === true));
        }
        lines.push(runs.join(''));
    }
    return (
        `<div class="tg-tui-matrix"><div class="tg-tui-cells">${cells.join('')}</div>` +
        `<pre class="tg-tui-text">${lines.join('\n')}</pre></div>`
    );
};

export type TerminalTuiMatrixRunsOptions = {
    /** Split bare `http(s)://` runs into `link` segments (the matrix parity rule). */
    readonly linkBareUrls?: boolean;
};

const glyphCodePoints = (text: string): number => [...text].length;

const glyphStyleOf = (cell: TerminalTuiCell): Omit<TerminalGlyphRun, 'start' | 'end' | 'text'> => {
    const fg = runFg(cell);
    const bg = runBg(cell);
    return {
        ...(fg ? { fg } : {}),
        ...(bg ? { bg } : {}),
        ...(cell.bold ? { bold: true } : {}),
        ...(cell.dim ? { dim: true } : {}),
        ...(cell.italic ? { italic: true } : {}),
        ...(cell.underline ? { underline: true } : {}),
        ...(cell.strikethrough ? { strikethrough: true } : {}),
    };
};

/**
 * The whole snapshot as structured glyph runs — the `terminalTuiMatrixHTML`
 * content without markup, for hosts that draw the matrix as renderer text
 * (world-unit cell rects from the same runs, one texture, no row boxes).
 * Colours are the resolved CSS colours the markup carries, inverse-default
 * `var(--tg-*)` sentinels included; the drawing host resolves those against
 * its own fg/bg tokens.
 */
export const terminalTuiMatrixRuns = (
    snapshot: TerminalTuiSnapshot,
    options: TerminalTuiMatrixRunsOptions = {},
): readonly TerminalGlyphRow[] =>
    snapshot.rows.map((row) => ({
        y: row.y,
        runs: row.runs.flatMap((run): TerminalGlyphRun[] => {
            const style = glyphStyleOf(run.cell);
            if (run.graphic)
                return [{ start: run.start, end: run.end, text: '', ...style, graphic: true }];
            const base = { ...style, ...(run.cursor ? { cursor: true } : {}) };
            if (!options.linkBareUrls)
                return [{ start: run.start, end: run.end, text: run.text, ...base }];
            const urls = urlRuns(run.text);
            if (!urls.length) return [{ start: run.start, end: run.end, text: run.text, ...base }];
            const segments: TerminalGlyphRun[] = [];
            let at = 0;
            let cell = run.start;
            const push = (from: number, to: number, link?: string): void => {
                if (to <= from) return;
                const text = run.text.slice(from, to);
                const width = glyphCodePoints(text);
                segments.push({
                    start: cell,
                    end: cell + width,
                    text,
                    ...base,
                    ...(link ? { link } : {}),
                });
                cell += width;
            };
            for (const url of urls) {
                push(at, url.start);
                push(url.start, url.end, url.text);
                at = url.end;
            }
            push(at, run.text.length);
            return segments;
        }),
    }));

export type TerminalTuiLinkHit = TerminalLinkRange & { readonly url: string };

/**
 * The bare URL covering cell (`x`, `y`), in cell space — the same linkify
 * rule the matrix draws by, so a canvas-text host resolves clicks and hover
 * against exactly the segments it painted. OSC-8 cell links are not resolved
 * here (the row path's job, as in the matrix).
 */
export const terminalTuiLinkAt = (
    snapshot: TerminalTuiSnapshot,
    x: number,
    y: number,
): TerminalTuiLinkHit | undefined => {
    const row = snapshot.rows.find((candidate) => candidate.y === y);
    if (!row) return undefined;
    for (const run of row.runs) {
        if (run.graphic || x < run.start || x >= run.end) continue;
        for (const url of urlRuns(run.text)) {
            const start = run.start + glyphCodePoints(run.text.slice(0, url.start));
            const end = start + glyphCodePoints(url.text);
            if (x >= start && x < end) return { y, start, end, url: url.text };
        }
        return undefined;
    }
    return undefined;
};

/**
 * A `terminalSpec` render function over a snapshot, keyed by the line's row id
 * suffix. `matches` maps line id to character ranges to mark in the row.
 * Semantic zoom follows the shared ladder: the dot rung collapses each row to
 * its first glyph, the glyph rung caps rows at a short styled excerpt, and
 * higher rungs render full rows. `changedRows` marks recently changed rows.
 */
export const terminalTuiLineHTML =
    (
        snapshot: TerminalTuiSnapshot,
        matches?: ReadonlyMap<string, readonly (readonly [number, number])[]>,
        band?: string,
        changedRows?: ReadonlySet<number>,
    ) =>
    (line: TerminalLine): string => {
        const y = Number(line.id.slice(line.id.lastIndexOf(':') + 1));
        const row = Number.isInteger(y)
            ? snapshot.rows.find((candidate) => candidate.y === y)
            : undefined;
        if (!row) return escapeHtml(line.text);
        const at = band
            ? (DEFAULT_RUNG_IDS as readonly string[]).indexOf(band)
            : DEFAULT_RUNG_IDS.length - 1;
        if (at === 0) {
            const glyph = row.text.trim().charAt(0) || lineGlyph(line);
            const escaped = escapeHtml(row.text);
            return `<span class="tg-glyph-only" aria-label="${escaped}" title="${escaped}">${escapeHtml(glyph)}</span>`;
        }
        const changed = changedRows?.has(row.y);
        if (at === 1)
            return terminalTuiRowHTML(row, undefined, {
                maxChars: 20,
                ...(changed !== undefined ? { changed } : {}),
            });
        return terminalTuiRowHTML(row, matches?.get(line.id), {
            ...(changed !== undefined ? { changed } : {}),
        });
    };

/** Keyboard-event-shaped input; structural so hosts and tests need no DOM event. */
export type TerminalTuiKeyInput = {
    readonly key: string;
    readonly ctrlKey?: boolean;
    readonly altKey?: boolean;
    readonly metaKey?: boolean;
    readonly shiftKey?: boolean;
};

const KEY_ESCAPES: Readonly<Record<string, string>> = {
    Enter: '\r',
    Tab: '\t',
    Backspace: '\x7f',
    Escape: '\x1b',
    Delete: '\x1b[3~',
    Insert: '\x1b[2~',
    Home: '\x1b[H',
    End: '\x1b[F',
    PageUp: '\x1b[5~',
    PageDown: '\x1b[6~',
    ArrowUp: '\x1b[A',
    ArrowDown: '\x1b[B',
    ArrowRight: '\x1b[C',
    ArrowLeft: '\x1b[D',
    F1: '\x1bOP',
    F2: '\x1bOQ',
    F3: '\x1bOR',
    F4: '\x1bOS',
    F5: '\x1b[15~',
    F6: '\x1b[17~',
    F7: '\x1b[18~',
    F8: '\x1b[19~',
    F9: '\x1b[20~',
    F10: '\x1b[21~',
    F11: '\x1b[23~',
    F12: '\x1b[24~',
};
const IGNORED_KEYS = new Set([
    'Shift',
    'Control',
    'Alt',
    'Meta',
    'CapsLock',
    'Dead',
    'Unidentified',
]);

/** The terminal input for a key event, or `undefined` when the host should keep its default. */
export const terminalTuiKeyEscape = (input: TerminalTuiKeyInput): string | undefined => {
    if (IGNORED_KEYS.has(input.key) || input.metaKey) return undefined;
    const escape = input.key === 'Tab' && input.shiftKey ? '\x1b[Z' : KEY_ESCAPES[input.key];
    if (escape) return input.altKey && !input.ctrlKey ? `\x1b${escape}` : escape;
    if (input.key.length !== 1) return undefined;
    if (input.ctrlKey) {
        const code = input.key.toLowerCase().charCodeAt(0);
        if (code >= 97 && code <= 122) return String.fromCharCode(code - 96);
        const punctuated: Readonly<Record<string, number>> = {
            '[': 27,
            '\\': 28,
            ']': 29,
            '^': 30,
            _: 31,
            ' ': 0,
        };
        const control = punctuated[input.key];
        return control === undefined ? undefined : String.fromCharCode(control);
    }
    return input.altKey ? `\x1b${input.key}` : input.key;
};

const APPLICATION_CURSOR: Readonly<Record<string, string>> = {
    '\x1b[A': '\x1bOA',
    '\x1b[B': '\x1bOB',
    '\x1b[C': '\x1bOC',
    '\x1b[D': '\x1bOD',
    '\x1b[H': '\x1bOH',
    '\x1b[F': '\x1bOF',
};

/**
 * DECCKM: a program that negotiated application-cursor mode expects SS3
 * arrows/seek keys, not CSI. Rewrite a bare CSI cursor sequence for it;
 * every other sequence passes through untouched.
 */
export const terminalTuiApplicationCursorSequence = (data: string): string =>
    APPLICATION_CURSOR[data] ?? data;

/** Bracketed-paste framing a key reader can take as one paste, not as keystrokes. */
export const terminalTuiPaste = (text: string): string => `\x1b[200~${text}\x1b[201~`;

/**
 * The key release for a key event (kitty `CSI code ; modifiers : 3 u` form), for apps
 * created with held-key tracking. `undefined` when the host should keep its default.
 */
export const terminalTuiKeyReleaseEscape = (input: TerminalTuiKeyInput): string | undefined => {
    if (IGNORED_KEYS.has(input.key) || input.metaKey) return undefined;
    const modifiers =
        1 + (input.shiftKey ? 1 : 0) + (input.altKey ? 2 : 0) + (input.ctrlKey ? 4 : 0);
    const csi = (params: string, final: string): string => `\x1b[${params};${modifiers}:3${final}`;
    const named: Readonly<Record<string, string>> = {
        Enter: csi('13', 'u'),
        Tab: csi('9', 'u'),
        Escape: csi('27', 'u'),
        Backspace: csi('127', 'u'),
        ArrowUp: csi('1', 'A'),
        ArrowDown: csi('1', 'B'),
        ArrowRight: csi('1', 'C'),
        ArrowLeft: csi('1', 'D'),
        Home: csi('1', 'H'),
        End: csi('1', 'F'),
        Delete: csi('3', '~'),
        Insert: csi('2', '~'),
        PageUp: csi('5', '~'),
        PageDown: csi('6', '~'),
        F1: csi('1', 'P'),
        F2: csi('1', 'Q'),
        F3: csi('1', 'R'),
        F4: csi('1', 'S'),
        F5: csi('15', '~'),
        F6: csi('17', '~'),
        F7: csi('18', '~'),
        F8: csi('19', '~'),
        F9: csi('20', '~'),
        F10: csi('21', '~'),
        F11: csi('23', '~'),
        F12: csi('24', '~'),
    };
    if (named[input.key]) return named[input.key];
    if (input.key.length !== 1) return undefined;
    return csi(String(input.key.toLowerCase().codePointAt(0)), 'u');
};

export type TerminalTuiMouseButton = 'left' | 'middle' | 'right' | 'none';
export type TerminalTuiMouseAction =
    | 'press'
    | 'release'
    | 'move'
    | 'drag'
    | 'wheel-up'
    | 'wheel-down'
    | 'wheel-left'
    | 'wheel-right';

/** An SGR mouse report for a cell counted from 0, as a terminal would send it. */
export const terminalTuiMouseEscape = (
    x: number,
    y: number,
    button: TerminalTuiMouseButton = 'left',
    action: TerminalTuiMouseAction = 'press',
): string => {
    const base = { left: 0, middle: 1, right: 2, none: 3 }[button];
    const wheels: Partial<Record<TerminalTuiMouseAction, number>> = {
        'wheel-up': 64,
        'wheel-down': 65,
        'wheel-left': 66,
        'wheel-right': 67,
    };
    const code = wheels[action] ?? (action === 'move' || action === 'drag' ? 32 + base : base);
    const final = action === 'release' ? 'm' : 'M';
    return `\x1b[<${code};${Math.max(0, x | 0) + 1};${Math.max(0, y | 0) + 1}${final}`;
};

/** One decoded kitty-graphics image: raw RGBA pixels, row by row from the top left. */
export type TerminalTuiImage = {
    readonly id: number;
    readonly width: number;
    readonly height: number;
    readonly rgba: Uint8Array;
};

/**
 * Drains and decodes the app's pending graphics transmissions (raw RGBA, `f=32`).
 * Transmissions arrive once per image; hosts cache by `id` and draw over the
 * snapshot's graphic runs. Placement and delete commands carry no pixels.
 */
export const terminalTuiGraphics = (app: TerminalTuiApp): readonly TerminalTuiImage[] => {
    const drain = app.graphics?.() ?? '';
    const images: { id: number; width: number; height: number; parts: string[] }[] = [];
    const byID = new Map<number, (typeof images)[number]>();
    // eslint-disable-next-line no-control-regex -- Kitty graphics escape sequences are ESC-prefixed by protocol.
    for (const match of drain.matchAll(/\x1b_G([^\x1b;]*);([^\x1b]*?)(?=\x1b\\|\x1b_G|$)/g)) {
        const keys = Object.fromEntries(match[1]!.split(',').map((pair) => pair.split('=')));
        if (keys['a'] === 't' && keys['f'] === '32') {
            const image = {
                id: Number(keys['i'] ?? 0),
                width: Number(keys['s'] ?? 0),
                height: Number(keys['v'] ?? 0),
                parts: [match[2]!],
            };
            images.push(image);
            byID.set(image.id, image);
        } else if (keys['a'] === undefined && keys['m'] !== undefined) {
            byID.get(images.at(-1)?.id ?? -1)?.parts.push(match[2]!);
        }
    }
    return images.map((image) => {
        const binary = atob(image.parts.join(''));
        const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
        return {
            id: image.id,
            width: image.width,
            height: image.height,
            rgba: bytes.slice(0, image.width * image.height * 4),
        };
    });
};

/** The cell under a pixel offset inside a laid-out grid, or `undefined` outside it. */
export const terminalTuiCellAt = (
    offsetX: number,
    offsetY: number,
    cellWidth: number,
    cellHeight: number,
    columns: number,
    rows: number,
): { readonly x: number; readonly y: number } | undefined => {
    if (cellWidth <= 0 || cellHeight <= 0) return undefined;
    const x = Math.floor(offsetX / cellWidth);
    const y = Math.floor(offsetY / cellHeight);
    return x >= 0 && y >= 0 && x < columns && y < rows ? { x, y } : undefined;
};

/**
 * One recorded interaction with a terminal app, at the app-call level, so a
 * recorded sequence replays by re-issuing the same calls. Keyboard and mouse
 * events record as the terminal input they were translated to.
 */
export type TerminalTuiSessionEvent =
    | { readonly type: 'press'; readonly shortcut: string }
    | { readonly type: 'type'; readonly text: string }
    | { readonly type: 'input'; readonly data: string }
    | { readonly type: 'click'; readonly x: number; readonly y: number }
    | {
          readonly type: 'wheel';
          readonly x: number;
          readonly y: number;
          readonly direction: 'up' | 'down';
      }
    | { readonly type: 'resize'; readonly columns: number; readonly rows: number };

/**
 * Durable-session seam (stub): sinks receive every interaction in order. Today
 * capture is in-memory only via `terminalTuiSessionStub`; persistence and
 * replay as kernel ops are future work behind this same interface.
 */
export type TerminalTuiSessionSink = {
    record(event: TerminalTuiSessionEvent): void;
};

/** In-memory session sink for captures and tests; nothing persists yet. */
export const terminalTuiSessionStub = (): TerminalTuiSessionSink & {
    readonly events: readonly TerminalTuiSessionEvent[];
} => {
    const events: TerminalTuiSessionEvent[] = [];
    return {
        events,
        record: (event) => {
            events.push(event);
        },
    };
};

/** Replays recorded session events onto an app, in order. */
export const terminalTuiReplay = (
    app: TerminalTuiApp,
    events: readonly TerminalTuiSessionEvent[],
): void => {
    for (const event of events) {
        switch (event.type) {
            case 'press':
                app.press(event.shortcut);
                break;
            case 'type':
                app.type(event.text);
                break;
            case 'input':
                app.input(event.data);
                break;
            case 'click':
                app.click(event.x, event.y);
                break;
            case 'wheel':
                app.wheel(event.x, event.y, event.direction);
                break;
            case 'resize':
                app.resize?.(event.columns, event.rows);
                break;
        }
    }
};

/**
 * Overlay nodes spanning contiguous graphic-placeholder rows, one per range.
 * `images` maps transmission id to a host-resolved URL (or lists URLs in range
 * order). Placement comes from the layout's per-line placements.
 */
export const terminalTuiGraphicOverlays = (
    snapshot: TerminalTuiSnapshot,
    images: ReadonlyMap<number, string> | readonly string[],
    layout: TerminalLayout,
    prefix = 'tui',
): readonly NodeSpec[] => {
    const urls: readonly string[] =
        images instanceof Map ? [...images.values()] : (images as readonly string[]);
    if (!urls.length) return [];
    const ranges: { first: number; last: number }[] = [];
    for (const row of snapshot.rows.filter((candidate) =>
        candidate.runs.some((run) => run.graphic),
    )) {
        const range = ranges.at(-1);
        if (range && row.y === range.last + 1) range.last = row.y;
        else ranges.push({ first: row.y, last: row.y });
    }
    return ranges.flatMap((range, index) => {
        const url = urls[index] ?? urls[0]!;
        const first = layout.placements.get(`${prefix}:${range.first}`);
        const last = layout.placements.get(`${prefix}:${range.last}`);
        if (!first || !last) return [];
        const rows = snapshot.rows.slice(range.first, range.last + 1);
        const span = rows.flatMap((row) => row.runs.filter((run) => run.graphic));
        const start = Math.min(...span.map((run) => run.start));
        const end = Math.max(...span.map((run) => run.end));
        const charWidth = first.size[0] / Math.max(1, snapshot.columns);
        const width = (end - start) * charWidth;
        const height = Math.abs(last.position[1] - first.position[1]) + first.size[1];
        const centerX = first.position[0] + ((start + end) / 2 - snapshot.columns / 2) * charWidth;
        return [
            {
                id: `${prefix}-image:${index}`,
                type: 'HtmlNode',
                label: 'image',
                position: [centerX, (first.position[1] + last.position[1]) / 2, 1],
                data: {
                    html: `<img src="${escapeHtml(url)}" alt="" style="display:block;width:100%;height:100%">`,
                    useRawHtml: true,
                    showControls: false,
                    pointerEvents: 'none',
                    width,
                    height,
                    style: { borderRadius: '0' },
                },
            } satisfies NodeSpec,
        ];
    });
};

export type TerminalTuiHooks<Model = GraphSpec> = TerminalHooks<Model> & {
    readonly snapshot?: TerminalTuiSnapshotOptions;
    readonly grid?: TerminalGrid;
    /** Optional session recorder; see `TerminalTuiSessionSink` (stub). */
    readonly session?: TerminalTuiSessionSink;
    /**
     * Resolves a decoded graphics image to a displayable URL. When given, the
     * controller drains graphics transmissions and overlays them on the
     * placeholder rows in its default projection.
     */
    readonly imageUrl?: (image: TerminalTuiImage) => string | undefined;
    /** Search-match ranges per line id, marked in the default projection. */
    readonly matches?: (
        snapshot: TerminalTuiSnapshot,
    ) => ReadonlyMap<string, readonly (readonly [number, number])[]>;
    /** Row indices changed recently, highlighted in the default projection. */
    readonly changedRows?: (snapshot: TerminalTuiSnapshot) => ReadonlySet<number>;
    /**
     * Semantic zoom in the default projection: rows collapse to glyphs/excerpts
     * on low ladder rungs. Off by default — a terminal is an app surface, so
     * hosts opt in when they want transcript-style zoom behaviour.
     */
    readonly lod?: boolean;
    /**
     * Fit every row node to the app's column count, so the fixed grid keeps its shape
     * in the space. Hosts that prefer transcript-style ragged widths pass `false`.
     * Default `true`.
     */
    readonly fitWidth?: boolean;
};

export type TerminalTuiController = TerminalController & {
    /** The app being projected. */
    readonly app: TerminalTuiApp;
    /** The latest snapshot taken from the app. */
    snapshot(): TerminalTuiSnapshot;
    /**
     * Re-reads the app's screen and re-projects it. An unchanged screen (same text,
     * styles and cursor) skips the projection, so animation ticks stay cheap;
     * pass `true` to force one.
     */
    refreshFromApp(force?: boolean): void;
    press(shortcut: string): void;
    type(text: string): void;
    input(data: string): void;
    /** Sends one key-event-shaped input; false when the host should keep its default. */
    key(input: TerminalTuiKeyInput): boolean;
    /** Sends the key's release (for held-key apps); false when not handled. */
    keyup(input: TerminalTuiKeyInput): boolean;
    clickCell(x: number, y: number): void;
    wheelCell(x: number, y: number, direction: 'up' | 'down'): void;
    mouseDown(x: number, y: number, button?: TerminalTuiMouseButton): void;
    mouseUp(x: number, y: number, button?: TerminalTuiMouseButton): void;
    mouseMove(x: number, y: number, button?: TerminalTuiMouseButton): void;
    /** Clipboard texts the app copied since the last call, oldest first. */
    copied(): readonly string[];
    /** Moves focus to a part by id; false when the app cannot focus it. */
    focusPart(id: string): boolean;
    /** The id of the part with focus, or `''`. */
    focusedPart(): string;
    resize(columns: number, rows: number): void;
    advance(ms: number): void;
};

/**
 * Drives a headless TUI app through a `TerminalSink`: every screen row becomes a line
 * node in the host's space, input methods forward to the app and re-project. The
 * `project` hook still wins when given, so hosts keep full layout control.
 */
export const mountTerminalTui = <Model = GraphSpec>(
    app: TerminalTuiApp,
    sink: TerminalSink<Model>,
    hooks: TerminalTuiHooks<Model> = {},
): TerminalTuiController => {
    let snapshot = terminalTuiSnapshot(app, hooks.snapshot);
    const imageUrls = new Map<number, string>();
    const palette: TerminalPalette =
        typeof hooks.palette === 'string'
            ? terminalPalette(hooks.palette)
            : (hooks.palette ?? terminalPalette('classic'));
    const controller = mountTerminalSink<Model>(sink, {
        ...hooks,
        palette,
        project:
            hooks.project ??
            ((context) => {
                const base = hooks.grid ?? terminalGrid();
                const width = snapshot.columns * base.charWidth + base.gutter;
                const grid =
                    hooks.fitWidth === false ? base : { ...base, minWidth: width, maxWidth: width };
                const projected = terminalSpec(context.lines, {
                    grid,
                    ...(hooks.lane !== undefined ? { lane: hooks.lane } : {}),
                    range: context.window,
                    gaps: context.gaps,
                    // The sink controller owns range selection; the projection context
                    // carries the selector result, so select-revealed overlays key off it.
                    overlays: terminalOverlays(context.overlays, {
                        band: context.band,
                        selected: new Set(context.selection?.lines.map((line) => line.id)),
                    }),
                    glyphs: palette.glyphs,
                    band: context.band,
                    render: terminalTuiLineHTML(
                        snapshot,
                        hooks.matches?.(snapshot),
                        hooks.lod ? context.band : undefined,
                        hooks.changedRows?.(snapshot),
                    ),
                    ...(context.selection !== undefined ? { selection: context.selection } : {}),
                });
                if (imageUrls.size)
                    projected.spec.nodes?.push(
                        ...terminalTuiGraphicOverlays(
                            snapshot,
                            imageUrls,
                            projected.layout,
                            hooks.snapshot?.idPrefix ?? 'tui',
                        ),
                    );
                return projected.spec as Model;
            }),
    });
    let projected = '';
    let projectedImages = 0;
    const refreshFromApp = (force = false): void => {
        if (hooks.imageUrl)
            for (const image of terminalTuiGraphics(app)) {
                const url = hooks.imageUrl(image);
                if (url) imageUrls.set(image.id, url);
            }
        snapshot = terminalTuiSnapshot(app, hooks.snapshot);
        if (!force && snapshot.fingerprint === projected && imageUrls.size === projectedImages)
            return;
        projected = snapshot.fingerprint;
        projectedImages = imageUrls.size;
        controller.setLines(snapshot.lines);
    };
    const forward = (send: () => void, event?: TerminalTuiSessionEvent): void => {
        if (event) hooks.session?.record(event);
        send();
        refreshFromApp();
    };
    const sendInput = (data: string): void =>
        forward(() => app.input(data), { type: 'input', data });
    refreshFromApp();
    return {
        ...controller,
        app,
        snapshot: () => snapshot,
        refreshFromApp,
        press: (shortcut) => forward(() => app.press(shortcut), { type: 'press', shortcut }),
        type: (text) => forward(() => app.type(text), { type: 'type', text }),
        input: (data) => sendInput(data),
        key: (input) => {
            const data = terminalTuiKeyEscape(input);
            if (data === undefined) return false;
            sendInput(data);
            return true;
        },
        keyup: (input) => {
            const data = terminalTuiKeyReleaseEscape(input);
            if (data === undefined) return false;
            sendInput(data);
            return true;
        },
        clickCell: (x, y) => forward(() => app.click(x, y), { type: 'click', x, y }),
        wheelCell: (x, y, direction) =>
            forward(() => app.wheel(x, y, direction), { type: 'wheel', x, y, direction }),
        mouseDown: (x, y, button) => {
            sendInput(terminalTuiMouseEscape(x, y, button, 'press'));
        },
        mouseUp: (x, y, button) => {
            sendInput(terminalTuiMouseEscape(x, y, button, 'release'));
        },
        mouseMove: (x, y, button) => {
            sendInput(terminalTuiMouseEscape(x, y, button ?? 'none', button ? 'drag' : 'move'));
        },
        copied: () => [...(app.copied?.() ?? [])],
        focusPart: (id) => {
            if (!app.focus?.(id)) return false;
            refreshFromApp();
            return true;
        },
        focusedPart: () => app.focused?.() ?? '',
        resize: (columns, rows) =>
            forward(() => app.resize?.(columns, rows), { type: 'resize', columns, rows }),
        advance: (ms) => forward(() => app.advance?.(ms)),
    };
};

export type TerminalTuiSpaceTerminal = {
    readonly key: string;
    readonly app: TerminalTuiApp;
    /** World offset added to every row node of this terminal. */
    readonly offset?: readonly [number, number];
    readonly snapshot?: TerminalTuiSnapshotOptions;
    readonly grid?: TerminalGrid;
    readonly fitWidth?: boolean;
    readonly imageUrl?: (image: TerminalTuiImage) => string | undefined;
    readonly session?: TerminalTuiSessionSink;
    readonly matches?: (
        snapshot: TerminalTuiSnapshot,
    ) => ReadonlyMap<string, readonly (readonly [number, number])[]>;
    readonly changedRows?: (snapshot: TerminalTuiSnapshot) => ReadonlySet<number>;
};

export type TerminalTuiSpaceOptions<Model = GraphSpec> = {
    /** Static graph merged into every combined model, after the terminal rows. */
    readonly graph?: GraphSpec;
    /** Combines per-terminal specs into the sink model; defaults to concatenating nodes and edges. */
    readonly project?: (specs: readonly GraphSpec[]) => Model;
    /** Shared bridge hooks for every terminal (per-terminal fields above win). */
    readonly shared?: Omit<TerminalTuiHooks<Model>, 'project'>;
    /** Called when a terminal becomes active by click routing. */
    readonly onFocus?: (key: string, id: string) => void;
};

export type TerminalTuiSpaceController = {
    readonly terminals: ReadonlyMap<string, TerminalTuiController>;
    /** Key of the terminal that keyboard/pointer helpers route to. */
    active(): string;
    controller(key: string): TerminalTuiController | undefined;
    /** Makes a terminal active; false when the key is unknown. */
    focusTerminal(key: string): boolean;
    resize(key: string, columns: number, rows: number): void;
    /** Mounts another terminal into the space; false when its key is already present. */
    addTerminal(terminal: TerminalTuiSpaceTerminal): boolean;
    /** Unmounts a terminal and re-renders without it; false when the key is unknown. */
    removeTerminal(key: string): boolean;
    /** Advances every terminal's clock. */
    advance(ms: number): void;
    snapshot(key: string): TerminalTuiSnapshot | undefined;
    destroy(): void;
};

/**
 * Several terminal apps in one space: each mounts through `mountTerminalTui`
 * behind a shim sink that offsets its rows into a shared fragment, and the
 * fragments (plus an optional static graph) combine into one sink model.
 * Node clicks route by line-id prefix (`<key>:<row>` by default), which also
 * tracks the active terminal for hosts that forward raw keyboard input.
 */
export const mountTerminalTuiSpace = <Model = GraphSpec>(
    terminals: readonly TerminalTuiSpaceTerminal[],
    sink: TerminalSink<Model>,
    options: TerminalTuiSpaceOptions<Model> = {},
): TerminalTuiSpaceController => {
    const fragments = new Map<string, GraphSpec>();
    const controllers = new Map<string, TerminalTuiController>();
    const clickHandlers = new Map<string, (id: string) => void>();
    const bandHandlers = new Set<(band: string) => void>();
    let activeKey = terminals[0]?.key ?? '';
    let clickOff: (() => void) | undefined;
    let bandOff: (() => void) | undefined;

    const defs = [...terminals];
    const renderCombined = (): void => {
        const specs = defs
            .map((terminal) => fragments.get(terminal.key))
            .filter((spec): spec is GraphSpec => spec !== undefined);
        if (options.project) {
            sink.render(options.project(specs));
            return;
        }
        sink.render({
            nodes: [...specs.flatMap((spec) => spec.nodes ?? []), ...(options.graph?.nodes ?? [])],
            edges: [...specs.flatMap((spec) => spec.edges ?? []), ...(options.graph?.edges ?? [])],
        } as Model);
    };

    const prefixOf = (terminal: TerminalTuiSpaceTerminal): string =>
        terminal.snapshot?.idPrefix ?? terminal.key;

    const mountOne = (terminal: TerminalTuiSpaceTerminal): void => {
        const shim: TerminalSink<GraphSpec> = {
            render: (spec) => {
                const [ox, oy] = terminal.offset ?? [0, 0];
                fragments.set(
                    terminal.key,
                    ox || oy
                        ? {
                              ...spec,
                              nodes: (spec.nodes ?? []).map((node) => ({
                                  ...node,
                                  ...(node.position
                                      ? {
                                            position: [
                                                node.position[0] + ox,
                                                node.position[1] + oy,
                                                node.position[2],
                                            ] as const,
                                        }
                                      : {}),
                              })),
                          }
                        : spec,
                );
                renderCombined();
            },
            show: (id, visible) => sink.show(id, visible),
            select: (target) => sink.select(target),
            onNodeClick: (callback) => {
                clickHandlers.set(terminal.key, callback);
                clickOff ??= sink.onNodeClick((id) => {
                    console.log('[tui.ts shim] node clicked:', id);
                    for (const candidate of defs) {
                        if (!id.startsWith(`${prefixOf(candidate)}:`)) continue;
                        console.log('[tui.ts shim] matched terminal:', candidate.key);
                        activeKey = candidate.key;
                        clickHandlers.get(candidate.key)?.(id);
                        options.onFocus?.(candidate.key, id);
                        break;
                    }
                });
                return () => {
                    clickHandlers.delete(terminal.key);
                };
            },
            onZoomBand: (callback) => {
                bandHandlers.add(callback);
                bandOff ??= sink.onZoomBand((band) =>
                    bandHandlers.forEach((handler) => handler(band)),
                );
                return () => {
                    bandHandlers.delete(callback);
                };
            },
        };
        const tuiGrid = terminal.grid ?? options.shared?.grid;
        const tuiFitWidth = terminal.fitWidth ?? options.shared?.fitWidth;
        const tuiImageUrl = terminal.imageUrl ?? options.shared?.imageUrl;
        const tuiSession = terminal.session ?? options.shared?.session;
        const tuiMatches = terminal.matches ?? options.shared?.matches;
        const tuiChangedRows = terminal.changedRows ?? options.shared?.changedRows;
        controllers.set(
            terminal.key,
            mountTerminalTui<GraphSpec>(terminal.app, shim, {
                ...options.shared,
                ...(tuiGrid !== undefined ? { grid: tuiGrid } : {}),
                ...(tuiFitWidth !== undefined ? { fitWidth: tuiFitWidth } : {}),
                snapshot: { idPrefix: terminal.key, ...terminal.snapshot },
                ...(tuiImageUrl !== undefined ? { imageUrl: tuiImageUrl } : {}),
                ...(tuiSession !== undefined ? { session: tuiSession } : {}),
                ...(tuiMatches !== undefined ? { matches: tuiMatches } : {}),
                ...(tuiChangedRows !== undefined ? { changedRows: tuiChangedRows } : {}),
                onReveal: (id) => {
                    activeKey = terminal.key;
                    options.shared?.onReveal?.(id);
                },
            }),
        );
    };
    defs.forEach(mountOne);

    return {
        terminals: controllers,
        active: () => activeKey,
        controller: (key) => controllers.get(key),
        focusTerminal: (key) => {
            if (!controllers.has(key)) return false;
            activeKey = key;
            return true;
        },
        resize: (key, columns, rows) => controllers.get(key)?.resize(columns, rows),
        addTerminal: (terminal) => {
            if (controllers.has(terminal.key)) return false;
            defs.push(terminal);
            mountOne(terminal);
            return true;
        },
        removeTerminal: (key) => {
            const controller = controllers.get(key);
            if (!controller) return false;
            controller.destroy();
            controllers.delete(key);
            fragments.delete(key);
            clickHandlers.delete(key);
            defs.splice(
                defs.findIndex((candidate) => candidate.key === key),
                1,
            );
            if (activeKey === key) activeKey = defs[0]?.key ?? '';
            renderCombined();
            return true;
        },
        advance: (ms) => controllers.forEach((terminal) => terminal.advance(ms)),
        snapshot: (key) => controllers.get(key)?.snapshot(),
        destroy: () => {
            controllers.forEach((terminal) => terminal.destroy());
            clickOff?.();
            bandOff?.();
        },
    };
};
