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
