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
 *   server → {type:'exit', code, message?}  // message: why it ended (e.g. spawn failed)
 */
import { createServer } from 'node:http';
import { existsSync, readlinkSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { WebSocketServer, type WebSocket } from 'ws';
// @xterm/headless is CJS: the named ESM export does not exist at runtime.
import xtermHeadless from '@xterm/headless';
import type { Terminal } from '@xterm/headless';
import * as pty from 'node-pty';
import { clamp } from '@spacegraphjs/renderer';
import type { ScreenCause } from '../src/session';
import { terminalMirrorSnapshot } from 'spacegraphjs/terminal';
import {
    MIRROR_MAX_COLUMNS,
    MIRROR_MAX_ROWS,
    MIRROR_MIN_COLUMNS,
    MIRROR_MIN_ROWS,
} from '../src/util';

const { Terminal: TerminalCtor } = xtermHeadless;

const PORT = Number(process.env.ZOOM_TERMINAL_PTY_PORT ?? 5190);
const HOST = '127.0.0.1';
const SHELL =
    process.env.ZOOM_TERMINAL_SHELL || process.env.SHELL || userInfo().shell || '/bin/bash';
const SCROLLBACK = Number(process.env.ZOOM_TERMINAL_SCROLLBACK ?? 5000);

/** One axis of a client-requested grid, clamped to what a mirror can hold. */
const clampAxis = (value: number | undefined, fallback: number, min: number, max: number): number =>
    clamp(
        typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : fallback,
        min,
        max,
    );

const clampSize = (msg: { cols?: number; rows?: number }): { cols: number; rows: number } => ({
    cols: clampAxis(msg.cols, 80, MIRROR_MIN_COLUMNS, MIRROR_MAX_COLUMNS),
    rows: clampAxis(msg.rows, 24, MIRROR_MIN_ROWS, MIRROR_MAX_ROWS),
});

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

    const push = (cause: ScreenCause): void => {
        if (!term || ws.readyState !== ws.OPEN) return;
        if (proc) {
            try {
                cwd = readlinkSync(`/proc/${proc.pid}/cwd`);
            } catch {
                // Not every platform exposes a process directory; keep the last value.
            }
        }
        ws.send(
            JSON.stringify({
                type: 'screen',
                cause,
                cwd,
                title: winTitle,
                ...terminalMirrorSnapshot(term, viewTop),
            }),
        );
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
                const [file, args] = msg.command
                    ? [msg.command, [...(msg.args ?? [])]]
                    : [SHELL, []];
                proc?.kill();
                proc = undefined;
                if (pushTimer) clearTimeout(pushTimer);
                pushTimer = undefined;
                viewTop = undefined;
                cwd = '';
                winTitle = '';
                historyCache = undefined;
                historyCacheRev = -1;
                historyRev = 0;
                let nextProc: pty.IPty;
                try {
                    nextProc = pty.spawn(file, args, {
                        name: 'xterm-256color',
                        cols,
                        rows,
                        cwd: msg.cwd && existsSync(msg.cwd) ? msg.cwd : homedir(),
                        env: { ...process.env, TERM: 'xterm-256color' },
                    });
                } catch (error) {
                    const detail = error instanceof Error ? error.message : String(error);
                    if (ws.readyState === ws.OPEN)
                        ws.send(
                            JSON.stringify({
                                type: 'exit',
                                code: 127,
                                message: `spawn failed: ${detail}`,
                            }),
                        );
                    ws.close();
                    return;
                }
                term = new TerminalCtor({
                    cols,
                    rows,
                    allowProposedApi: true,
                    scrollback: SCROLLBACK,
                });
                proc = nextProc;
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
    ws.on('error', () => {
        if (pushTimer) clearTimeout(pushTimer);
        proc?.kill();
    });
});

http.listen(PORT, HOST, () => {
    console.log(`zoom-terminal pty host on http://${HOST}:${PORT} (shell: ${SHELL})`);
});
