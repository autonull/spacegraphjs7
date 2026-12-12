import { randomUUID } from 'node:crypto';
import { existsSync, readlinkSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import * as pty from 'node-pty';
import xtermHeadless from '@xterm/headless';
import type { Terminal } from '@xterm/headless';
import { clamp } from '@spacegraphjs/renderer';
import type { PtyGrid, PtyHostMessage, PtyStats, ScreenCause } from '../src/pty-protocol';
import { terminalMirrorSnapshot } from '../../../src/terminal/mirror.ts';
import {
    MIRROR_MAX_COLUMNS,
    MIRROR_MAX_ROWS,
    MIRROR_MIN_COLUMNS,
    MIRROR_MIN_ROWS,
} from '../src/util';
import { cwdFromOsc7, reapable } from './session-rules';

/**
 * The PTY session registry: one unguessable id per shell, its headless-xterm
 * mirror and scrollback, the client attached to it right now, and the push
 * loop that snapshots the mirror for that client. A socket close detaches
 * (the shell keeps running for `ZOOM_TERMINAL_SESSION_TTL`), a `kill` ends
 * the shell, and only one client drives a session at a time.
 */

const { Terminal: TerminalCtor } = xtermHeadless;

/** The shell a session opens when its program names none. */
export const SHELL =
    process.env.ZOOM_TERMINAL_SHELL || process.env.SHELL || userInfo().shell || '/bin/bash';

const SCROLLBACK = Number(process.env.ZOOM_TERMINAL_SCROLLBACK ?? 5000);
/** How long a detached session keeps its shell; 0 retires it on detach. */
const TTL = Number(process.env.ZOOM_TERMINAL_SESSION_TTL ?? 600_000);
/** Detached sessions kept beside the TTL, oldest retired first. */
const MAX_DETACHED = Number(process.env.ZOOM_TERMINAL_MAX_DETACHED ?? 8);
const SWEEP_MS = 500;

/** The transport side of one attached client: a socket, not the registry. */
export type SessionClient = {
    send(message: PtyHostMessage): void;
    close(): void;
};

/** What a spawn asks for: a grid, a cwd and an optional program. */
export type SpawnSpec = PtyGrid & {
    readonly cwd?: string;
    readonly command?: string;
    readonly args?: readonly string[];
};

type Session = {
    readonly id: string;
    proc?: pty.IPty;
    term?: Terminal;
    client?: SessionClient;
    pushTimer?: NodeJS.Timeout;
    /** Absolute buffer line at the top of the client's view; undefined = follow. */
    viewTop?: number;
    cwd: string;
    /** True once the program reported its cwd (OSC 7); `/proc` is a fallback. */
    cwdReported: boolean;
    title: string;
    historyCache?: string[];
    historyCacheRev: number;
    historyRev: number;
    /** When the client left; undefined while attached. */
    detachedAt?: number;
    cols: number;
    rows: number;
};

/** One socket's session commands; every one is scoped to that socket. */
export type PtyConnection = {
    spawn(spec: SpawnSpec): void;
    attach(sessionId: string, grid: PtyGrid): void;
    input(data: string): void;
    resize(grid: PtyGrid): void;
    scroll(delta: number): void;
    bottom(): void;
    history(): void;
    /** Keep the shell for a reattach: the window may come back. */
    detach(): void;
    /** End the shell and its mirror. */
    kill(): void;
    /** The socket closed: a detach, never a kill. */
    close(): void;
};

export type Sessions = {
    connect(client: SessionClient): PtyConnection;
    stats(): PtyStats;
};

/** One axis of a client-requested grid, clamped to what a mirror can hold. */
const clampAxis = (value: number | undefined, fallback: number, min: number, max: number): number =>
    clamp(
        typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : fallback,
        min,
        max,
    );

const clampSize = (grid: PtyGrid): { cols: number; rows: number } => ({
    cols: clampAxis(grid.cols, 80, MIRROR_MIN_COLUMNS, MIRROR_MAX_COLUMNS),
    rows: clampAxis(grid.rows, 24, MIRROR_MIN_ROWS, MIRROR_MAX_ROWS),
});

export const createSessions = (): Sessions => {
    const sessions = new Map<string, Session>();

    const send = (session: Session, message: PtyHostMessage): void => session.client?.send(message);

    /** Drop a pending frame: a respawn or a shutdown owns the next one. */
    const stopPush = (session: Session): void => {
        if (session.pushTimer) clearTimeout(session.pushTimer);
        session.pushTimer = undefined;
    };

    /** Snapshot the mirror for the attached client; a detached one waits. */
    const push = (session: Session, cause: ScreenCause): void => {
        const term = session.term;
        if (!term || !session.client) return;
        // A prompt with shell integration reports its cwd (OSC 7); only a
        // program without it pays the per-frame `/proc` read.
        if (session.proc && !session.cwdReported) {
            try {
                session.cwd = readlinkSync(`/proc/${session.proc.pid}/cwd`);
            } catch {
                // Not every platform exposes a process directory: keep the
                // last cwd instead of clearing it.
            }
        }
        send(session, {
            type: 'screen',
            cause,
            cwd: session.cwd,
            title: session.title,
            ...terminalMirrorSnapshot(term, session.viewTop),
        });
    };

    const schedulePush = (session: Session): void => {
        if (session.pushTimer) return;
        session.pushTimer = setTimeout(() => {
            session.pushTimer = undefined;
            push(session, 'output');
        }, 16);
    };

    const resize = (session: Session, grid: PtyGrid): void => {
        const { cols, rows } = clampSize(grid);
        if (cols === session.cols && rows === session.rows) return;
        session.cols = cols;
        session.rows = rows;
        session.term?.resize(cols, rows);
        session.proc?.resize(cols, rows);
        session.historyRev += 1;
        push(session, 'resize');
    };

    /** End one session: its shell, its mirror and its retained scrollback. */
    const kill = (session: Session): void => {
        sessions.delete(session.id);
        stopPush(session);
        session.client = undefined;
        // Clear the references first: a teardown callback must find neither.
        const term = session.term;
        const proc = session.proc;
        session.term = undefined;
        session.proc = undefined;
        term?.dispose();
        proc?.kill();
    };

    const detach = (session: Session): void => {
        if (!session.client) return;
        session.client = undefined;
        session.detachedAt = Date.now();
        // A zero TTL (the suite's setting) retires the shell on detach.
        if (TTL <= 0) kill(session);
    };

    /** Attach `client`, replaying the retained screen and the dump find reads. */
    const attach = (session: Session, client: SessionClient, grid: PtyGrid): void => {
        const previous = session.client;
        session.client = undefined;
        if (previous && previous !== client) {
            // One client per session: the tab that had it is told, then cut.
            previous.send({ type: 'detached', reason: 'opened in another tab' });
            previous.close();
        }
        session.client = client;
        session.detachedAt = undefined;
        session.viewTop = undefined;
        resize(session, grid);
        client.send({ type: 'attached', sessionId: session.id });
        push(session, 'prime');
        if (session.historyCache)
            send(session, {
                type: 'history',
                rev: session.historyCacheRev,
                lines: session.historyCache,
            });
    };

    /** Open a program + its mirror and register the session, or answer a refusal. */
    const start = (client: SessionClient, spec: SpawnSpec): Session | undefined => {
        const { cols, rows } = clampSize(spec);
        const [file, args] = spec.command ? [spec.command, [...(spec.args ?? [])]] : [SHELL, []];
        let proc: pty.IPty;
        try {
            proc = pty.spawn(file, args, {
                name: 'xterm-256color',
                cols,
                rows,
                cwd: spec.cwd && existsSync(spec.cwd) ? spec.cwd : homedir(),
                env: { ...process.env, TERM: 'xterm-256color' },
            });
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            // A refused spawn ends the connection; no session is registered.
            client.send({ type: 'exit', code: 127, message: `spawn failed: ${detail}` });
            client.close();
            return undefined;
        }
        const term = new TerminalCtor({
            cols,
            rows,
            allowProposedApi: true,
            scrollback: SCROLLBACK,
        });
        const session: Session = {
            id: randomUUID(),
            proc,
            term,
            client,
            cwd: '',
            cwdReported: false,
            title: '',
            historyCacheRev: -1,
            historyRev: 0,
            cols,
            rows,
        };
        sessions.set(session.id, session);
        client.send({ type: 'attached', sessionId: session.id });
        // Mirror replies (capability answers the program queries for) go to
        // the program that owns this mirror, never to a later session.
        term.onData((data) => {
            if (session.term === term && session.proc === proc) proc.write(data);
        });
        term.onTitleChange((title) => {
            if (session.term !== term) return;
            session.title = title;
            push(session, 'title');
        });
        term.parser.registerOscHandler(7, (data) => {
            const path = cwdFromOsc7(data);
            // Not a path this host can open: leave the fallback in charge.
            if (!path) return false;
            session.cwd = path;
            session.cwdReported = true;
            push(session, 'title');
            return true;
        });
        proc.onData((data) => {
            // A killed program can flush its last bytes after a respawn: they
            // belong to the session that ended, not the one that replaced it.
            if (session.proc !== proc) return;
            session.historyRev += 1;
            if (process.env.ZT_DEBUG)
                console.log('[pty]', file, data.length, JSON.stringify(data.slice(0, 60)));
            term.write(data, () => {
                if (session.proc === proc && session.client) schedulePush(session);
            });
        });
        proc.onExit(({ exitCode }) => {
            if (session.proc !== proc) return;
            push(session, 'exit');
            client.send({ type: 'exit', code: exitCode });
            kill(session);
            client.close();
        });
        // Prime the client even if the shell is slow to paint.
        setTimeout(() => {
            if (session.proc === proc) push(session, 'prime');
        }, 60);
        return session;
    };

    const connect = (client: SessionClient): PtyConnection => {
        let session: Session | undefined;
        const owns = (): boolean => session !== undefined && session.client === client;

        return {
            spawn: (spec) => {
                if (session) detach(session);
                session = start(client, spec);
            },
            attach: (sessionId, grid) => {
                const found = sessions.get(sessionId);
                if (!found) {
                    // The session retired: the client relaunches its saved
                    // program and says so instead of keeping a dead window.
                    client.send({ type: 'lost', sessionId });
                    return;
                }
                if (session && session !== found) detach(session);
                attach(found, client, grid);
                session = found;
            },
            input: (data) => {
                if (!owns() || !session) return;
                // Typing returns to the live screen, as in a real terminal.
                session.viewTop = undefined;
                session.proc?.write(data);
            },
            resize: (grid) => {
                if (owns() && session) resize(session, grid);
            },
            scroll: (delta) => {
                if (!owns() || !session) return;
                const buffer = session.term?.buffer.active;
                if (!buffer) return;
                // Positive delta goes back through history; 0 is the live screen.
                const next = Math.min(
                    buffer.baseY,
                    Math.max(0, (session.viewTop ?? buffer.baseY) - Math.trunc(delta)),
                );
                session.viewTop = next >= buffer.baseY ? undefined : next;
                push(session, 'scroll');
            },
            bottom: () => {
                if (!owns() || !session) return;
                session.viewTop = undefined;
                push(session, 'bottom');
            },
            history: () => {
                if (!owns() || !session) return;
                const buffer = session.term?.buffer.active;
                if (!buffer) return;
                // The dump is rebuilt only when the buffer changed since the
                // last one: an unchanged buffer answers with the bare revision.
                if (!session.historyCache || session.historyCacheRev !== session.historyRev) {
                    session.historyCache = Array.from(
                        { length: buffer.baseY + (session.term?.rows ?? 0) },
                        (_, y) => buffer.getLine(y)?.translateToString(true) ?? '',
                    );
                    session.historyCacheRev = session.historyRev;
                    send(session, {
                        type: 'history',
                        rev: session.historyRev,
                        lines: session.historyCache,
                    });
                } else {
                    send(session, { type: 'history', rev: session.historyRev });
                }
            },
            detach: () => {
                if (session && owns()) detach(session);
            },
            kill: () => {
                if (!session) return;
                // Another client owns it now: closing this window must not
                // end the shell that tab is using.
                if (session.client && session.client !== client) {
                    session = undefined;
                    return;
                }
                kill(session);
                session = undefined;
            },
            close: () => {
                if (session && session.client === client) detach(session);
                session = undefined;
            },
        };
    };

    const stats = (): PtyStats => {
        let detached = 0;
        let clients = 0;
        let shells = 0;
        for (const session of sessions.values()) {
            if (session.client) clients += 1;
            else detached += 1;
            if (session.proc) shells += 1;
        }
        return { sessions: sessions.size, detached, clients, shells };
    };

    const sweep = (): void => {
        const waiting = [...sessions.values()].flatMap((session) =>
            session.detachedAt === undefined
                ? []
                : [{ id: session.id, detachedAt: session.detachedAt }],
        );
        for (const id of reapable(waiting, Date.now(), TTL, MAX_DETACHED)) {
            const session = sessions.get(id);
            if (session) kill(session);
        }
    };
    setInterval(sweep, SWEEP_MS).unref();

    return { connect, stats };
};
