/**
 * Terminal key sequences, one table for every surface that turns a key
 * name into bytes: the on-screen keyboard's tokens (`Escape`, `ArrowUp`),
 * the terminal bridge's lowercase shortcut names (`escape`, `up`), and
 * application-cursor rewriting for programs that negotiated DECCKM.
 */

/** Named keys by lowercase name; anything else sends itself. */
const SEQUENCES: Readonly<Record<string, string>> = {
    escape: '\x1b',
    backspace: '\x7f',
    enter: '\r',
    tab: '\t',
    space: ' ',
    arrowleft: '\x1b[D',
    arrowright: '\x1b[C',
    arrowup: '\x1b[A',
    arrowdown: '\x1b[B',
    home: '\x1b[H',
    end: '\x1b[F',
    pageup: '\x1b[5~',
    pagedown: '\x1b[6~',
    delete: '\x1b[3~',
};

/** Bridge shortcut names for the arrow keys. */
const SHORTCUT_ALIASES: Readonly<Record<string, string>> = {
    left: 'arrowleft',
    right: 'arrowright',
    up: 'arrowup',
    down: 'arrowdown',
};

/** The byte sequence for an on-screen keyboard token (itself when unlisted). */
export const sequenceForToken = (token: string): string =>
    SEQUENCES[token.toLowerCase()] ?? token;

/** The byte sequence for a bridge shortcut, when the shortcut names a key. */
export const shortcutSequence = (shortcut: string): string | undefined => {
    const name = shortcut.toLowerCase();
    return SEQUENCES[name] ?? SEQUENCES[SHORTCUT_ALIASES[name] ?? ''];
};

/** Ctrl+letter as its control code (`c` → ETX). */
export const controlCharacter = (char: string): string =>
    String.fromCharCode(char.toUpperCase().charCodeAt(0) - 64);

/** DECCKM: application-cursor mode expects SS3 arrows/seek keys, not CSI. */
const APPLICATION_CURSOR: Readonly<Record<string, string>> = {
    '\x1b[A': '\x1bOA',
    '\x1b[B': '\x1bOB',
    '\x1b[C': '\x1bOC',
    '\x1b[D': '\x1bOD',
    '\x1b[H': '\x1bOH',
    '\x1b[F': '\x1bOF',
};

/** Rewrite a bare CSI cursor sequence for application-cursor mode. */
export const applicationCursorSequence = (data: string): string =>
    APPLICATION_CURSOR[data] ?? data;
