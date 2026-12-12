import type { TerminalTuiApp, TerminalTuiCell } from 'spacegraphjs/terminal';
import { terminalTuiApplicationCursorSequence, terminalTuiPaste } from 'spacegraphjs/terminal';
import { sequenceForShortcut } from './keys';
import { createScreenEmitter, type PtyScreen, type TermSession } from './session';
import { parseJson } from '@spacegraphjs/renderer';

/**
 * A real shell/program as a `TerminalTuiApp`: the server (server/pty-host.ts)
 * owns the PTY + headless-xterm mirror and pushes styled screen snapshots;
 * this adapter answers the bridge's screen()/cell() reads from that mirror
 * and forwards input/resize back over the same socket.
 *
 * The mirror keeps scrollback, so the session also owns history: the wheel
 * scrolls it unless the program claims the mouse or runs full-screen, and
 * `history()` reports where the view sits for the window's own chrome.
 */

const DEFAULT_CELL: TerminalTuiCell = {
    text: ' ',
    fg: 'default',
    bg: 'default',
    bold: false,
    dim: false,
    italic: false,
    underline: false,
    inverse: false,
    strikethrough: false,
    link: '',
};

export const createPtySession = (
    columns: number,
    rows: number,
    opts: {
        readonly cwd?: string;
        readonly command?: string;
        readonly args?: readonly string[];
    } = {},
): TermSession => {
    let cols = columns;
    let rowCount = rows;
    let screen: PtyScreen | undefined;
    let cursor: { x: number; y: number } | null = null;
    let isExited = false;
    let isDisconnected = false;
    let disposed = false;
    let dump: string[] | undefined;
    let lastDumpAt = 0;
    let lastOutputAt = 0;
    const emitter = createScreenEmitter();

    /** A blank mirror for a transport that died before its first frame. */
    const emptyScreen = (): PtyScreen => ({
        type: 'screen',
        cause: 'exit',
        cols,
        rows: rowCount,
        top: 0,
        history: 0,
        altScreen: false,
        mouse: false,
        bracketedPaste: false,
        appCursor: false,
        cursor: null,
        lines: [],
    });

    /** Stamp one line over the mirror screen (disconnect / exit notices). */
    const stampScreen = (text: string): void => {
        const current = screen ?? emptyScreen();
        const lines = [...current.lines];
        while (lines.length < rowCount) lines.push({ text: '', runs: [] });
        lines[rowCount - 1] = {
            text,
            // One default-styled run over the whole notice: an empty run list
            // would read back as blanks, so the notice would never paint.
            runs: [
                {
                    start: 0,
                    end: text.length,
                    text,
                    fg: 'default',
                    bg: 'default',
                    bold: false,
                    dim: false,
                    italic: false,
                    underline: false,
                    inverse: false,
                    strike: false,
                },
            ],
        };
        screen = { ...current, lines };
    };

    /** Stamp the final line and tell the host the session ended. */
    const conclude = (text: string, disconnected = false): void => {
        if (disconnected) isDisconnected = true;
        stampScreen(text);
        if (disconnected && screen) screen = { ...screen, cursor: null };
        emitter.notify('exit');
    };

    /**
     * The transport died under a live program: say so on screen instead of
     * freezing silently. Mirrors the `exit` path, but `exited()` stays false
     * so the host captures the window for undo-close rather than dropping it.
     */
    const markDisconnected = (): void => {
        if (disposed || isExited || isDisconnected) return;
        conclude('[pty disconnected]', true);
    };

    const url = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/pty`;
    const ws = new WebSocket(url);
    const send = (msg: Record<string, unknown>): void => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    };
    ws.addEventListener('open', () => {
        // Undefined options drop out of the JSON: absent means default.
        send({
            type: 'spawn',
            cols,
            rows: rowCount,
            cwd: opts.cwd,
            command: opts.command,
            args: opts.args,
        });
    });
    ws.addEventListener('message', (event) => {
        const parsed = parseJson(String(event.data));
        if (!parsed || typeof parsed !== 'object') return;
        const msg = parsed as Omit<Partial<PtyScreen>, 'type'> & {
            type?: string;
            code?: number;
            message?: string;
        };
        if (msg.type === 'screen' && msg.lines) {
            cols = msg.cols ?? cols;
            rowCount = msg.rows ?? rowCount;
            cursor = msg.cursor ?? null;
            screen = msg as PtyScreen;
            if (msg.cause === 'output') lastOutputAt = Date.now();
            emitter.notify(msg.cause ?? 'output');
            return;
        }
        if (msg.type === 'history') {
            // A revision-only reply means the buffer is unchanged: keep
            // the dump (and its identity, which the find memo keys on).
            const raw = (msg as { lines?: unknown }).lines;
            if (Array.isArray(raw))
                dump = raw.filter((line): line is string => typeof line === 'string');
            emitter.notify('scroll');
            return;
        }
        if (msg.type === 'exit') {
            isExited = true;
            conclude(msg.message ? `[${msg.message}]` : `[process exited (${msg.code ?? '?'})]`);
        }
    });
    ws.addEventListener('error', markDisconnected);
    ws.addEventListener('close', markDisconnected);

    const input = (data: string): void => {
        // A dead transport swallows bytes silently; the window is closing, so
        // refuse the input instead of pretending the shell heard it.
        if (isExited || isDisconnected) return;
        // Typing returns to the live screen; the mirror drops its own view.
        if (screen && screen.top < screen.history) {
            screen = { ...screen, top: screen.history, cursor: null };
            emitter.notify('bottom');
        }
        send({ type: 'input', data });
    };

    const app: TerminalTuiApp = {
        screen: () => {
            const out: string[] = [];
            for (let y = 0; y < rowCount; y += 1) out.push(screen?.lines[y]?.text ?? '');
            return out;
        },
        cell: (x, y) => {
            const runs = screen?.lines[y]?.runs ?? [];
            for (const run of runs) {
                // Runs ascend by start column: past x nothing can match.
                if (run.start > x) break;
                if (x >= run.end) continue;
                const offset = x - run.start;
                const text = run.text[offset] ?? ' ';
                return {
                    text,
                    fg: run.fg,
                    bg: run.bg,
                    bold: run.bold,
                    dim: run.dim,
                    italic: run.italic,
                    underline: run.underline,
                    inverse: run.inverse,
                    strikethrough: run.strike,
                    link: '',
                };
            }
            return DEFAULT_CELL;
        },
        press: (shortcut) => input(sequenceForShortcut(shortcut)),
        type: (text) => input(text),
        // Only bare key sequences are rewritten: a paste carries its own bytes.
        input: (data) =>
            input(
                screen?.appCursor && data.length === 3
                    ? terminalTuiApplicationCursorSequence(data)
                    : data,
            ),
        click: (x, y) => {
            input(`\x1b[<0;${x + 1};${y + 1}M\x1b[<0;${x + 1};${y + 1}m`);
        },
        wheel: (x, y, direction) => {
            input(`\x1b[<${direction === 'up' ? 64 : 65};${x + 1};${y + 1}M`);
        },
        resize: (columns, newRows) => {
            cols = columns;
            rowCount = newRows;
            send({ type: 'resize', cols: columns, rows: newRows });
        },
        advance: () => undefined,
        copied: () => [],
        focus: () => false,
        focused: () => '',
        graphics: () => '',
        frame: {
            get cursor() {
                return cursor;
            },
            get rect() {
                return { columns: cols, rows: rowCount };
            },
        },
    };

    return {
        app,
        tick: () => false,
        busy: () => !isExited && !isDisconnected && Date.now() - lastOutputAt < 1500,
        exited: () => isExited,
        disconnected: () => isDisconnected,
        sever: () => ws.close(),
        historyLines: () => dump,
        requestHistory: () => {
            // Find refreshes on every output frame; a full-buffer dump per
            // frame would flood the socket. One dump a second is plenty.
            if (Date.now() - lastDumpAt < 1000) return;
            lastDumpAt = Date.now();
            send({ type: 'history' });
        },
        viewTop: () => screen?.top,
        dispose: () => {
            disposed = true;
            send({ type: 'kill' });
            ws.close();
            emitter.clear();
        },
        onScreen: emitter.onScreen,
        wheel: (x, y, direction, lines) => {
            if (!screen) return true;
            if (screen.altScreen || screen.mouse) {
                app.wheel(x, y, direction);
                return true;
            }
            send({ type: 'scroll', delta: direction === 'up' ? lines : -lines });
            return true;
        },
        scroll: (delta) => send({ type: 'scroll', delta }),
        history: () =>
            screen ? { offset: screen.history - screen.top, total: screen.history } : undefined,
        follow: () => send({ type: 'bottom' }),
        cwd: () => screen?.cwd,
        title: () => screen?.title || undefined,
        tracksMouse: () => screen?.mouse ?? false,
        paste: (text) => (screen?.bracketedPaste ? terminalTuiPaste(text) : text),
        snapshotState: () => ({
            cwd: screen?.cwd,
            lines: app.screen().map((line) => line.trimEnd()),
        }),
        restore: () => undefined,
    };
};
