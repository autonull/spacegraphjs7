import { terminalTuiKeyEscape } from 'spacegraphjs/terminal';

/**
 * Terminal key sequences, one table for every surface that turns a key
 * name into bytes: the on-screen keyboard's tokens (`Escape`, `ArrowUp`),
 * the terminal bridge's lowercase shortcut names (`escape`, `up`). The
 * byte sequences themselves are the library's (`terminalTuiKeyEscape`);
 * this module only maps names onto the library's DOM key names.
 */

/** Lowercase key name (either surface) → the library's DOM key name. */
const KEY_NAMES: Readonly<Record<string, string>> = {
    escape: 'Escape',
    backspace: 'Backspace',
    enter: 'Enter',
    tab: 'Tab',
    space: ' ',
    arrowleft: 'ArrowLeft',
    arrowright: 'ArrowRight',
    arrowup: 'ArrowUp',
    arrowdown: 'ArrowDown',
    home: 'Home',
    end: 'End',
    pageup: 'PageUp',
    pagedown: 'PageDown',
    delete: 'Delete',
    insert: 'Insert',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    up: 'ArrowUp',
    down: 'ArrowDown',
};

/** The byte sequence for an on-screen keyboard token (itself when unlisted). */
export const sequenceForToken = (token: string): string =>
    terminalTuiKeyEscape({ key: KEY_NAMES[token.toLowerCase()] ?? token }) ?? token;

/** The byte sequence for a bridge shortcut, when the shortcut names a key. */
export const shortcutSequence = (shortcut: string): string | undefined => {
    const key = KEY_NAMES[shortcut.toLowerCase()];
    return key ? terminalTuiKeyEscape({ key }) : undefined;
};

/** Ctrl+letter as its control code (`c` → ETX). */
export const controlCharacter = (char: string): string =>
    String.fromCharCode(char.toUpperCase().charCodeAt(0) - 64);
