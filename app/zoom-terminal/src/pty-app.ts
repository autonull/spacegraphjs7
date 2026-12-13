import type { TerminalTuiApp, TerminalTuiCell } from 'spacegraphjs/terminal';
import { terminalTuiApplicationCursorSequence, terminalTuiPaste } from 'spacegraphjs/terminal';
import { sequenceForShortcut } from './keys';
import { ptyEndpoint, ptyProtocols } from './pty-endpoint';
import type { PtyHostMessage, PtyScreenMessage, ScreenCause } from './pty-protocol';
import { createScreenEmitter, type TermSession } from './session';
import { parseJson } from '@spacegraphjs/renderer';

/**
 * A real shell/program as a `TerminalTuiApp`: the host (server/sessions.ts)
 * owns the PTY + headless-xterm mirror and pushes styled screen snapshots;
 * this adapter answers the bridge's screen()/cell() reads from that mirror
 * and forwards input/resize back over the same socket.
 *
 * The shell outlives the socket: closing the page or calling `detach`
 * releases the session (the host keeps it for its TTL), and `reconnect`
 * replays the retained screen. The layout records the session id so a
 * host session id is remembered beside the layout, so a reload reattaches
 * instead of opening a second shell.
 */

/** One host message as read off the wire: every field is optional JSON. */
type LooseHostMessage = {
    readonly type?: PtyHostMessage['type'];
    readonly cols?: number;
    readonly rows?: number;
    readonly cause?: ScreenCause;
    readonly cursor?: { x: number; y: number } | null;
    readonly lines?: unknown;
    readonly sessionId?: string;
    readonly reason?: string;
    readonly code?: number;
    readonly message?: string;
};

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
        /** A host session to reattach on the first connect (a reload keeps it). */
        readonly sessionId?: string;
        /** The host named the session: the layout records the id. */
        readonly onSession?: (sessionId: string) => void;
        /** A reattach failed: the host relaunched the saved program. */
        readonly onLost?: () => void;
    } = {},
): TermSession => {
    let cols = columns;
    let rowCount = rows;
    let screen: PtyScreenMessage | undefined;
    let cursor: { x: number; y: number } | null = null;
    let sessionId = opts.sessionId;
    let isExited = false;
    let isDetached = false;
    let isDisconnected = false;
    /** The client asked for a release and has not asked to attach again. */
    let released = false;
    let disposed = false;
    let dump: string[] | undefined;
    let lastDumpAt = 0;
    let lastOutputAt = 0;
    /** Bytes typed while detached: replayed once the host listens again. */
    let queued = '';
    let ws: WebSocket | undefined;
    const emitter = createScreenEmitter();

    /** A blank mirror for a transport that died before its first frame. */
    const emptyScreen = (): PtyScreenMessage => ({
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

    /** Stamp one line over the mirror screen (disconnect / detach notices). */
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

    /** Stamp the final line and tell the bridge the screen changed. */
    const conclude = (text: string, state: 'exit' | 'detached' | 'disconnected'): void => {
        if (state === 'exit') isExited = true;
        else if (state === 'detached') isDetached = true;
        else isDisconnected = true;
        stampScreen(text);
        if (state !== 'exit' && screen) screen = { ...screen, cursor: null };
        emitter.notify('exit');
    };

    const endpoint = ptyEndpoint(location.search, location.origin);
    const url = endpoint.ws;
    const protocols = ptyProtocols(endpoint.token);
    const send = (msg: Record<string, unknown>): void => {
        if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    };
    const spawnMessage = () => ({
        type: 'spawn',
        cols,
        rows: rowCount,
        cwd: opts.cwd,
        command: opts.command,
        args: opts.args,
    });

    /**
     * The transport died under a live program: say so on screen instead of
     * freezing silently. The window stays capturable by undo-close because
     * the program did not end on its own; typing reconnects.
     */
    const markDisconnected = (socket: WebSocket): void => {
        if (ws !== socket) return;
        ws = undefined;
        if (disposed || isExited || isDetached) return;
        conclude('[pty disconnected]', 'disconnected');
    };

    /** The session is gone from the host: relaunch the saved program. */
    const relaunch = (): void => {
        if (disposed || isExited) return;
        isDetached = false;
        isDisconnected = false;
        queued = '';
        opts.onLost?.();
        released = false;
        if (ws?.readyState === WebSocket.OPEN) send(spawnMessage());
        else connect();
    };

    const onMessage = (socket: WebSocket, event: MessageEvent): void => {
        if (ws !== socket) return;
        const parsed = parseJson(String(event.data));
        if (!parsed || typeof parsed !== 'object') return;
        const msg = parsed as LooseHostMessage;
        if (msg.type === 'screen' && Array.isArray(msg.lines)) {
            // A frame already in flight when we released the session must not
            // overwrite the detach notice with the pre-detach mirror.
            if (released) return;
            const frame = parsed as PtyScreenMessage;
            cols = frame.cols ?? cols;
            rowCount = frame.rows ?? rowCount;
            cursor = frame.cursor ?? null;
            screen = frame;
            if (frame.cause === 'output') lastOutputAt = Date.now();
            emitter.notify(frame.cause ?? 'output');
            return;
        }
        if (msg.type === 'attached') {
            // A reply already in flight when we released the session says
            // nothing about the release; only a fresh attach revives it.
            if (released || typeof msg.sessionId !== 'string') return;
            const changed = sessionId !== msg.sessionId;
            sessionId = msg.sessionId;
            isDetached = false;
            isDisconnected = false;
            // The id is remembered beside the layout: a reload reattaches
            // this shell.
            if (changed) opts.onSession?.(sessionId);
            // Bytes typed while detached only make sense now that the host
            // listens again.
            const typed = queued;
            queued = '';
            if (typed) send({ type: 'input', data: typed });
            return;
        }
        if (msg.type === 'history') {
            // A revision-only reply means the buffer is unchanged: keep
            // the dump (and its identity, which the find memo keys on).
            if (Array.isArray(msg.lines))
                dump = msg.lines.filter((line): line is string => typeof line === 'string');
            emitter.notify('scroll');
            return;
        }
        if (msg.type === 'detached') {
            // Another tab took the session: keep the window and its screen.
            if (disposed || isExited || isDetached) return;
            released = true;
            conclude(`[pty detached — ${msg.reason ?? 'released'}]`, 'detached');
            return;
        }
        if (msg.type === 'lost') relaunch();
        if (msg.type === 'exit' && !isExited)
            conclude(
                msg.message ? `[${msg.message}]` : `[process exited (${msg.code ?? '?'})]`,
                'exit',
            );
    };

    const connect = (attachId?: string): void => {
        const socket = new WebSocket(url, [...protocols]);
        ws = socket;
        socket.addEventListener('open', () => {
            if (ws !== socket) return;
            // Undefined options drop out of the JSON: absent means default.
            if (attachId) send({ type: 'attach', sessionId: attachId, cols, rows: rowCount });
            else send(spawnMessage());
        });
        socket.addEventListener('message', (event) => onMessage(socket, event));
        socket.addEventListener('error', () => markDisconnected(socket));
        socket.addEventListener('close', () => markDisconnected(socket));
    };
    connect(sessionId);

    const input = (data: string): void => {
        // A dead transport swallows bytes silently; the window reports it,
        // so refuse the input instead of pretending the shell heard it.
        if (isExited || isDisconnected) return;
        if (isDetached) {
            // Typing into a detached window reattaches it: the shell is
            // still running, and the keystrokes reach it once attached.
            queued += data;
            reconnect();
            return;
        }
        // Typing returns to the live screen; the mirror drops its own view.
        if (screen && screen.top < screen.history) {
            screen = { ...screen, top: screen.history, cursor: null };
            emitter.notify('bottom');
        }
        send({ type: 'input', data });
    };

    /** Reattach the detached session, or reconnect a dropped transport. */
    const reconnect = (): void => {
        if (disposed || isExited || !sessionId) return;
        released = false;
        if (ws?.readyState === WebSocket.OPEN) {
            // The host still knows the socket: one attach replays the
            // retained screen over the same transport.
            send({ type: 'attach', sessionId, cols, rows: rowCount });
            return;
        }
        connect(sessionId);
    };

    /** Release the session: the shell keeps running for a reattach. */
    const detach = (): void => {
        if (disposed || isExited || isDetached) return;
        released = true;
        isDetached = true;
        queued = '';
        send({ type: 'detach' });
        // Keep the socket: a reattach replays over it, and closing the
        // window still reaches the host to end the shell.
        conclude('[pty detached]', 'detached');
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
        detached: () => isDetached,
        sessionId: () => sessionId,
        sever: detach,
        detach,
        reconnect,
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
            ws?.close();
            ws = undefined;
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
