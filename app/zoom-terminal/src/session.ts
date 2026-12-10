import type { TerminalTuiApp } from 'spacegraphjs/terminal';

/** Why a pushed screen frame was sent: real output, or a reply to a view request. */
export type ScreenCause = 'output' | 'scroll' | 'bottom' | 'resize' | 'prime' | 'exit' | 'title';

/**
 * One terminal window's backing session: either a simulated shell TUI app or
 * a real PTY program mirrored over WebSocket. The host drives both through
 * this surface only.
 */
export type TermSession = {
    readonly app: TerminalTuiApp;
    /** Advance simulated jobs against the host clock; true when it printed. */
    tick(now: number): boolean;
    /** True when the view must be re-projected for a reason other than output. */
    redrawn?(): boolean;
    /** True while the session is producing output (frame busy dot). */
    busy(): boolean;
    /** True when the underlying process/app has exited. */
    exited(): boolean;
    /**
     * True when the transport died under a still-live program (PTY socket
     * lost). Distinct from `exited()`: the window closes, but the close is
     * capturable by undo-close because the program did not end on its own.
     */
    disconnected?(): boolean;
    /** Cut the transport without a kill (PTY): the disconnect seam for tests. */
    sever?(): void;
    /**
     * Every kept history line, oldest first, when the session can expose it
     * (sim: all output lines; PTY: the last dumped mirror). Absolute indices
     * into this array are what find matches address.
     */
    historyLines?(): readonly string[] | undefined;
    /** Ask the session to refresh its history dump (PTY round-trip). */
    requestHistory?(): void;
    /** Absolute history index of the first visible line. */
    viewTop?(): number | undefined;
    /** Release resources (PTY kill, socket close). */
    dispose(): void;
    /** Register for server-pushed screen updates (PTY); simulated sessions tick instead. */
    onScreen(listener: (cause: ScreenCause) => void): void;
    /**
     * Wheel over the surface. Returns true when the session consumed it (history),
     * false when the host should forward it to the app instead.
     */
    wheel?(x: number, y: number, direction: 'up' | 'down', lines: number): boolean;
    /** Move the view through kept history; positive goes back. */
    scroll?(delta: number): void;
    /** Where the view sits in kept history, when the session keeps any. */
    history?(): { offset: number; total: number } | undefined;
    /** Jump back to the newest output. */
    follow?(): void;
    /** The program's working directory, when it can be read. */
    cwd?(): string | undefined;
    /** Window title set by the program (OSC 0/2), when it sets one. */
    title?(): string | undefined;
    /** True when the program asked for mouse reports; the host then keeps its pointer. */
    tracksMouse(): boolean;
    /**
     * Terminal input for pasted text: bracketed only when the program asked for
     * bracketed paste, so a plain shell prompt never sees the framing bytes.
     */
    paste(text: string): string;
    snapshotState(): { cwd?: string; lines: readonly string[] };
    restore(state: { cwd?: string; lines?: readonly string[] }): void;
};
