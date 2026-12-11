import type { TerminalTuiApp } from 'spacegraphjs/terminal';

/** Why a pushed screen frame was sent: real output, or a reply to a view request. */
export type ScreenCause = 'output' | 'scroll' | 'bottom' | 'resize' | 'prime' | 'exit' | 'title';

/** The listener set behind `TermSession.onScreen`: one registry per session. */
export type ScreenEmitter = {
    onScreen(listener: (cause: ScreenCause) => void): void;
    notify(cause: ScreenCause): void;
    clear(): void;
};

export const createScreenEmitter = (): ScreenEmitter => {
    const listeners = new Set<(cause: ScreenCause) => void>();
    return {
        onScreen: (listener) => {
            listeners.add(listener);
        },
        notify: (cause) => {
            for (const listener of listeners) listener(cause);
        },
        clear: () => listeners.clear(),
    };
};

/** One styled run of a PTY screen row, as the mirror sends it. */
export type PtyRun = {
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

/** One mirrored PTY screen frame (see server/pty-host.ts `snapshot`). */
export type PtyScreen = {
    readonly type: 'screen';
    readonly cols: number;
    readonly rows: number;
    readonly cursor: { readonly x: number; readonly y: number } | null;
    readonly lines: readonly { readonly text: string; readonly runs: readonly PtyRun[] }[];
    /** Why the host sent this frame: real output, or a reply to a view request. */
    readonly cause: ScreenCause;
    /** Absolute buffer line at the top of this window. */
    readonly top: number;
    /** Lines above the window: how far back the view can still go. */
    readonly history: number;
    readonly altScreen: boolean;
    readonly mouse: boolean;
    /** The program negotiated bracketed paste, so pasted text is framed. */
    readonly bracketedPaste: boolean;
    readonly appCursor: boolean;
    /** The program's working directory, as the host reads it. */
    readonly cwd?: string;
    /** Window title set by the program (OSC 0/2), as the host tracks it. */
    readonly title?: string;
};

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
