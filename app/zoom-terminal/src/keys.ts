import { terminalTuiKeyEscape } from 'spacegraphjs/terminal';

/**
 * Terminal key sequences, one table for every surface that turns a key
 * name into bytes: the on-screen keyboard's tokens (`Escape`, `ArrowUp`),
 * the terminal bridge's lowercase shortcut names (`escape`, `up`,
 * `ctrl+c`). Byte composition (named escapes, Ctrl codes, Alt prefix) is
 * the library's (`terminalTuiKeyEscape`); this module maps names onto the
 * library's DOM key names, applies the shifted face of a character key,
 * and parses `mod+key` shortcut strings.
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

/** Shifted faces for the symbol keys the on-screen layout has. */
const SHIFTED: Readonly<Record<string, string>> = {
    '1': '!',
    '2': '@',
    '3': '#',
    '4': '$',
    '5': '%',
    '6': '^',
    '7': '&',
    '8': '*',
    '9': '(',
    '0': ')',
    '-': '_',
    '=': '+',
    ',': '<',
    '.': '>',
    '/': '?',
    '[': '{',
    ']': '}',
    '\\': '|',
    ';': ':',
    "'": '"',
    '`': '~',
};

export type KeySequenceMods = {
    readonly shift?: boolean;
    readonly ctrl?: boolean;
    readonly alt?: boolean;
};

/**
 * The byte sequence for one key token under `mods`. Shift takes the
 * key's shifted face (letters upper-case); Ctrl/Alt compose through the
 * library, Alt+Ctrl keeping its ESC prefix on control characters.
 */
export const sequenceForToken = (token: string, mods: KeySequenceMods = {}): string => {
    const domKey = KEY_NAMES[token.toLowerCase()] ?? token;
    const key =
        mods.shift && !mods.ctrl && domKey.length === 1
            ? (SHIFTED[domKey] ?? domKey.toUpperCase())
            : domKey;
    const sequence = terminalTuiKeyEscape({
        key,
        ctrlKey: mods.ctrl,
        altKey: mods.alt,
        shiftKey: mods.shift,
    });
    if (sequence === undefined) return key;
    return mods.alt && mods.ctrl && domKey.length === 1 ? `\x1b${sequence}` : sequence;
};

/** The byte sequence for a bridge shortcut (`'enter'`, `'ctrl+k'`, `'alt+up'`). */
export const sequenceForShortcut = (shortcut: string): string => {
    const parts = shortcut.split('+');
    const last = parts.at(-1) ?? '';
    const key = last === '' && parts.length > 1 ? '+' : last;
    const names = parts.slice(0, -1).map((part) => part.toLowerCase());
    return sequenceForToken(key, {
        ctrl: names.includes('ctrl') || names.includes('control'),
        alt: names.includes('alt'),
        shift: names.includes('shift'),
    });
};
