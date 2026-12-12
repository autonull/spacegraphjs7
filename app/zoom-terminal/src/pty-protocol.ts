import type { TerminalMirrorSnapshot } from 'spacegraphjs/terminal';

/** Why a pushed screen frame was sent: real output, or a reply to a view request. */
export type ScreenCause = 'output' | 'scroll' | 'bottom' | 'resize' | 'prime' | 'exit' | 'title';

/** One client grid in cells, as either side may omit it. */
export type PtyGrid = { cols?: number; rows?: number };

/**
 * One PTY client message: open a session or reattach an existing one, then
 * drive it (input, resize, view) or release it (`detach` = keep the shell,
 * `kill` = end it).
 */
export type PtyClientMessage =
    | ({
          type: 'spawn';
          cwd?: string;
          command?: string;
          args?: readonly string[];
      } & PtyGrid)
    | ({ type: 'attach'; sessionId: string } & PtyGrid)
    | { type: 'input'; data?: string }
    | ({ type: 'resize' } & PtyGrid)
    | { type: 'scroll'; delta?: number }
    | { type: 'bottom' }
    | { type: 'history' }
    | { type: 'detach' }
    | { type: 'kill' };

/** One mirrored screen frame (see `src/terminal/mirror.ts` for the snapshot). */
export type PtyScreenMessage = TerminalMirrorSnapshot & {
    readonly type: 'screen';
    readonly cause: ScreenCause;
    /** The program's working directory, as the host reads it. */
    readonly cwd?: string;
    /** Window title set by the program (OSC 0/2), as the host tracks it. */
    readonly title?: string;
};

/**
 * One PTY host message: the session id the spawn/attach got, mirrored screen
 * frames and history dumps, the program's exit, and the two ways a window
 * loses its shell without the program ending — another client took the
 * session, or the host no longer knows it.
 */
export type PtyHostMessage =
    | { type: 'attached'; sessionId: string }
    | PtyScreenMessage
    | { type: 'history'; rev: number; lines?: string[] }
    | { type: 'exit'; code?: number; message?: string }
    | { type: 'detached'; reason: string }
    | { type: 'lost'; sessionId: string };

/** What `/pty-stats` reports: sessions kept, idle, live clients and shells. */
export type PtyStats = {
    readonly sessions: number;
    /** Sessions waiting for a reattach (no client, shell still running). */
    readonly detached: number;
    /** Sessions with a client attached right now. */
    readonly clients: number;
    /** Sessions whose shell process is still running. */
    readonly shells: number;
};
