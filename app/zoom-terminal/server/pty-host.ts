/**
 * PTY host: one WebSocket = one real shell/program under node-pty, mirrored
 * through a headless xterm so clients receive styled screen snapshots the
 * SpaceGraph terminal bridge can project as row nodes.
 *
 * Dev tool: binds 127.0.0.1 only. Whoever can reach this port can run commands
 * as the user who launched it — never expose it beyond localhost.
 *
 * Protocol (JSON):
 *   client → {type:'spawn', cols, rows, cwd?, command?, args?}
 *   client → {type:'input', data} | {type:'resize', cols, rows}
 *   client → {type:'scroll', delta}   // positive = back through history
 *   client → {type:'bottom'}          // follow new output again
 *   client → {type:'history'}         // dump every kept buffer line (find)
 *   client → {type:'kill'}
 *   server → {type:'history', rev, lines:[string]}  // absolute buffer lines, oldest first;
 *                                // unchanged buffer → {type:'history', rev} with no lines
 *   server → {type:'screen', cols, rows, top, history, altScreen, mouse, bracketedPaste, appCursor, cursor, lines:[{text, runs}]}
 *   server → {type:'exit', code}
 */
import { createServer } from 'node:http';
import { readlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { WebSocketServer, type WebSocket } from 'ws';
// @xterm/headless is CJS: the named ESM export does not exist at runtime.
import xtermHeadless from '@xterm/headless';
import type { Terminal } from '@xterm/headless';
import * as pty from 'node-pty';
import type { ScreenCause } from '../src/session';
import {
    clamp,
    MIRROR_MAX_COLUMNS,
    MIRROR_MAX_ROWS,
    MIRROR_MIN_COLUMNS,
    MIRROR_MIN_ROWS,
} from '../src/util';

const { Terminal: TerminalCtor } = xtermHeadless;

const PORT = Number(process.env.ZOOM_TERMINAL_PTY_PORT ?? 5190);
const HOST = '127.0.0.1';
const SHELL = process.env.ZOOM_TERMINAL_SHELL || process.env.SHELL || '/bin/bash';
const SCROLLBACK = Number(process.env.ZOOM_TERMINAL_SCROLLBACK ?? 5000);

/** Client-requested grid, clamped to what a mirror can hold. */
const clampSize = (msg: { cols?: number; rows?: number }): { cols: number; rows: number } => ({
    cols: clamp(Math.floor(msg.cols ?? 80), MIRROR_MIN_COLUMNS, MIRROR_MAX_COLUMNS),
    rows: clamp(Math.floor(msg.rows ?? 24), MIRROR_MIN_ROWS, MIRROR_MAX_ROWS),
});

type Run = {
    start: number;
    end: number;
    text: string;
    fg: string;
    bg: string;
    bold: boolean;
    dim: boolean;
    italic: boolean;
    underline: boolean;
    inverse: boolean;
    strike: boolean;
};

const PALETTE16: readonly string[] = [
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
const PALETTE256: readonly string[] = Array.from({ length: 256 }, (_, index) => {
    if (index < 16) return PALETTE16[index]!;
    if (index >= 232) {
        const gray = 8 + (index - 232) * 10;
        return `rgb(${gray},${gray},${gray})`;
    }
    const n = index - 16;
    const channel = (v: number): number => (v === 0 ? 0 : 55 + v * 40);
    return `rgb(${channel(Math.floor(n / 36))},${channel(Math.floor((n % 36) / 6))},${channel(n % 6)})`;
});

const colorOf = (
    cell: {
        isFgDefault(): boolean;
        isFgPalette(): boolean;
        getFgColor(): number;
        isBgDefault(): boolean;
        isBgPalette(): boolean;
        getBgColor(): number;
    },
    side: 'fg' | 'bg',
): string => {
    const isDefault = side === 'fg' ? cell.isFgDefault() : cell.isBgDefault();
    if (isDefault) return 'default';
    const value = side === 'fg' ? cell.getFgColor() : cell.getBgColor();
    const isPalette = side === 'fg' ? cell.isFgPalette() : cell.isBgPalette();
    if (isPalette) return PALETTE256[value & 0xff]!;
    const r = (value >> 16) & 0xff;
    const g = (value >> 8) & 0xff;
    const b = value & 0xff;
    return `rgb(${r},${g},${b})`;
};

type CellStyle = Omit<Run, 'start' | 'end' | 'text'>;

const sameStyle = (a: CellStyle, b: CellStyle): boolean =>
    a.fg === b.fg &&
    a.bg === b.bg &&
    a.bold === b.bold &&
    a.dim === b.dim &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.inverse === b.inverse &&
    a.strike === b.strike;

/** Why a frame was sent, in the client's own vocabulary (see session.ts). */
type PushCause = ScreenCause;

/**
 * The client's window over the buffer. `top` is an absolute buffer line; while it
 * equals `baseY` the client follows new output, so a client that never scrolls
 * never sees a stale frame.
 */
const snapshot = (
    term: Terminal,
    viewTop: number | undefined,
    cwd: string,
    winTitle: string,
    cause: PushCause,
): Record<string, unknown> => {
    const buffer = term.buffer.active;
    const alternate = buffer.type === 'alternate';
    const baseY = buffer.baseY;
    const top = Math.min(viewTop ?? baseY, baseY);
    const following = top >= baseY;
    const lines: { text: string; runs: Run[] }[] = [];
    for (let y = 0; y < term.rows; y += 1) {
        const line = buffer.getLine(top + y);
        const runs: Run[] = [];
        let previous: Run | undefined;
        for (let x = 0; x < term.cols; x += 1) {
            const cell = line?.getCell(x);
            const width = cell?.getWidth() ?? 1;
            if (!cell || width === 0) continue;
            const chars = cell.getChars().padEnd(width, ' ');
            const style: CellStyle = {
                fg: colorOf(cell, 'fg'),
                bg: colorOf(cell, 'bg'),
                bold: cell.isBold() === 1,
                dim: cell.isDim() === 1,
                italic: cell.isItalic() === 1,
                underline: cell.isUnderline() === 1,
                inverse: cell.isInverse() === 1,
                strike: cell.isStrikethrough() === 1,
            };
            if (previous && previous.end === x && sameStyle(previous, style)) {
                previous.end = x + width;
                previous.text += chars;
            } else {
                previous = { start: x, end: x + width, text: chars, ...style };
                runs.push(previous);
            }
        }
        lines.push({ text: line?.translateToString(true) ?? '', runs });
    }
    return {
        type: 'screen',
        cause,
        cols: term.cols,
        rows: term.rows,
        top,
        // Lines above the window: what the client can still scroll back through.
        history: baseY,
        altScreen: alternate,
        // A program that tracks the mouse owns the wheel; so does the alternate screen.
        mouse: term.modes.mouseTrackingMode !== 'none',
        // Programs negotiate paste framing (DECSET 2004) before they can parse it.
        bracketedPaste: term.modes.bracketedPasteMode,
        appCursor: term.modes.applicationCursorKeysMode,
        // The cursor belongs to the live screen only.
        cursor: following ? { x: buffer.cursorX, y: buffer.cursorY } : null,
        cwd,
        title: winTitle,
        lines,
    };
};

const http = createServer((req, res) => {
    if (req.url === '/pty-health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, shell: SHELL }));
        return;
    }
    res.writeHead(404);
    res.end();
});

// Browsers always send an Origin on WebSocket handshakes: only local dev
// pages may open a shell. Non-browser clients send none and are local
// processes already — the port must still never leave loopback.
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const wss = new WebSocketServer({
    server: http,
    path: '/pty',
    verifyClient: ({ origin }: { readonly origin?: string }) =>
        !origin || LOCAL_ORIGIN.test(origin),
});

wss.on('connection', (ws: WebSocket) => {
    let proc: pty.IPty | undefined;
    let term: Terminal | undefined;
    let pushTimer: NodeJS.Timeout | undefined;
    /** Absolute buffer line at the top of the client's view; undefined = follow. */
    let viewTop: number | undefined;
    /** The program's working directory; read per frame, which is one syscall. */
    let cwd = '';
    /** Window title the program set via OSC 0/2 (vim, ssh, …); '' = none. */
    let winTitle = '';
    /** Cached history dump + the buffer revision it was built at. */
    let historyCache: string[] | undefined;
    let historyCacheRev = -1;
    let historyRev = 0;

    const push = (cause: PushCause): void => {
        if (!term || ws.readyState !== ws.OPEN) return;
        if (proc) {
            try {
                cwd = readlinkSync(`/proc/${proc.pid}/cwd`);
            } catch {
                // Not every platform exposes a process directory; keep the last value.
            }
        }
        ws.send(JSON.stringify(snapshot(term, viewTop, cwd, winTitle, cause)));
    };
    const schedulePush = (): void => {
        if (pushTimer) return;
        pushTimer = setTimeout(() => {
            pushTimer = undefined;
            push('output');
        }, 16);
    };

    ws.on('message', (raw) => {
        let msg: {
            type?: string;
            cols?: number;
            rows?: number;
            cwd?: string;
            command?: string;
            args?: readonly string[];
            data?: string;
            delta?: number;
        };
        try {
            msg = JSON.parse(String(raw)) as typeof msg;
        } catch {
            return;
        }
        switch (msg.type) {
            case 'spawn': {
                const { cols, rows } = clampSize(msg);
                term = new TerminalCtor({
                    cols,
                    rows,
                    allowProposedApi: true,
                    scrollback: SCROLLBACK,
                });
                const [file, args] = msg.command
                    ? [msg.command, [...(msg.args ?? [])]]
                    : [SHELL, []];
                proc = pty.spawn(file, args, {
                    name: 'xterm-256color',
                    cols,
                    rows,
                    cwd: msg.cwd && msg.cwd.length ? msg.cwd : homedir(),
                    env: { ...process.env, TERM: 'xterm-256color' },
                });
                // Mirror replies (capability answers the program queries for).
                term.onData((data) => proc?.write(data));
                term.onTitleChange((title) => {
                    winTitle = title;
                    push('title');
                });
                proc.onData((data) => {
                    historyRev += 1;
                    if (process.env.ZT_DEBUG)
                        console.log('[pty]', file, data.length, JSON.stringify(data.slice(0, 60)));
                    term?.write(data, () => schedulePush());
                });
                proc.onExit(({ exitCode }) => {
                    push('exit');
                    if (ws.readyState === ws.OPEN) {
                        ws.send(JSON.stringify({ type: 'exit', code: exitCode }));
                        ws.close();
                    }
                });
                // Prime the client even if the shell is slow to paint.
                setTimeout(() => push('prime'), 60);
                return;
            }
            case 'input':
                // Typing returns to the live screen, as it does in a real terminal.
                viewTop = undefined;
                proc?.write(msg.data ?? '');
                return;
            case 'resize': {
                const { cols, rows } = clampSize(msg);
                term?.resize(cols, rows);
                proc?.resize(cols, rows);
                historyRev += 1;
                push('resize');
                return;
            }
            case 'scroll': {
                const buffer = term?.buffer.active;
                if (!buffer) return;
                // Positive delta goes back through history; 0 is the live screen.
                const next = Math.min(
                    buffer.baseY,
                    Math.max(0, (viewTop ?? buffer.baseY) - Math.trunc(msg.delta ?? 0)),
                );
                viewTop = next >= buffer.baseY ? undefined : next;
                push('scroll');
                return;
            }
            case 'bottom':
                viewTop = undefined;
                push('bottom');
                return;
            case 'history': {
                // Absolute buffer lines for find-in-scrollback: index aligns
                // with the `top` a screen snapshot reports. The dump is
                // rebuilt only when the buffer changed since the last one
                // (output or resize bump the revision); an unchanged buffer
                // answers with the bare revision, and the client keeps its
                // copy — no rescan, no re-transfer, while find sits idle.
                const buffer = term?.buffer.active;
                if (!buffer || ws.readyState !== ws.OPEN) return;
                if (!historyCache || historyCacheRev !== historyRev) {
                    const lines: string[] = [];
                    for (let y = 0; y < buffer.baseY + term!.rows; y += 1)
                        lines.push(buffer.getLine(y)?.translateToString(true) ?? '');
                    historyCache = lines;
                    historyCacheRev = historyRev;
                    ws.send(JSON.stringify({ type: 'history', rev: historyRev, lines }));
                } else {
                    ws.send(JSON.stringify({ type: 'history', rev: historyRev }));
                }
                return;
            }
            case 'kill':
                proc?.kill();
                return;
            default:
                return;
        }
    });

    ws.on('close', () => {
        if (pushTimer) clearTimeout(pushTimer);
        proc?.kill();
    });
});

http.listen(PORT, HOST, () => {
    console.log(`zoom-terminal pty host on http://${HOST}:${PORT} (shell: ${SHELL})`);
});
