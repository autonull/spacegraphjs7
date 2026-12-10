import { createDocked, type Docked, type DockedHost } from './docked';
import { escapeHtml } from './text';
import { clamp, keyOfNode } from './util';

/**
 * On-screen keyboard satellites: one optional graph node per terminal,
 * docked beneath it in the same space (see docked.ts for the shared
 * wiring). Clicking a key sends that keypress to the terminal (and focuses
 * it), so a mouse or touch can type where no hardware keyboard reaches.
 * Shift/Ctrl/Alt are sticky one-shot modifiers: tap ⌃ then C for Ctrl+C.
 */

export type KeyboardDef = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    keyboardOpen: boolean;
    /** World offset from the docked spot, set by dragging the head. */
    keyboardOffset?: [number, number];
};

export type KeyboardHost = DockedHost<KeyboardDef> & {
    /** Send text to a terminal as typed input (focus follows). */
    input(key: string, text: string): void;
};

export type Keyboards = Docked<KeyboardDef>;

const KEYBOARD_GAP = 12;
/** Keyboard size as a fraction of its terminal, capped both ways — an
 * attendant like the control satellite, never a rival surface. At
 * overview zoom it packs tiny with everything else; dive to it (opening
 * already frames it) and the keys grow hand-sized with the camera. */
const KEYBOARD_WIDTH_FRACTION = 0.55;
const KEYBOARD_MIN_WIDTH = 240;
const KEYBOARD_MAX_WIDTH = 520;
const KEYBOARD_MIN_HEIGHT = 185;
const KEYBOARD_MAX_HEIGHT = 265;

type Mod = 'shift' | 'ctrl' | 'alt';

type KbdKey = {
    readonly token: string;
    readonly label: string;
    readonly wide?: boolean;
    readonly space?: boolean;
    readonly mod?: Mod;
};

const letter = (ch: string): KbdKey => ({ token: ch, label: ch });
const row = (chars: string): KbdKey[] => chars.split('').map(letter);

const ROWS: readonly (readonly KbdKey[])[] = [
    [
        { token: 'Escape', label: 'esc', wide: true },
        ...row('1234567890-='),
        { token: 'Backspace', label: '⌫', wide: true },
    ],
    [{ token: 'Tab', label: 'tab', wide: true }, ...row('qwertyuiop')],
    [
        { token: 'shift', label: '⇧', wide: true, mod: 'shift' },
        ...row('asdfghjkl'),
        { token: 'Enter', label: '⏎', wide: true },
    ],
    [...row('zxcvbnm'), ...row(',./')],
    [
        { token: 'Home', label: 'Home', wide: true },
        { token: 'PageUp', label: 'PgUp', wide: true },
        { token: 'PageDown', label: 'PgDn', wide: true },
        { token: 'End', label: 'End', wide: true },
        { token: 'Delete', label: 'Del', wide: true },
    ],
    [
        { token: 'ctrl', label: '⌃', wide: true, mod: 'ctrl' },
        { token: 'alt', label: '⌥', wide: true, mod: 'alt' },
        { token: 'Space', label: '␣', space: true },
        { token: 'ArrowLeft', label: '←' },
        { token: 'ArrowUp', label: '↑' },
        { token: 'ArrowDown', label: '↓' },
        { token: 'ArrowRight', label: '→' },
    ],
];

/** Key tokens whose send text is not the token itself. */
const SPECIAL: Readonly<Record<string, string>> = {
    Escape: '\x1b',
    Backspace: '\x7f',
    Enter: '\r',
    Tab: '\t',
    Space: ' ',
    ArrowLeft: '\x1b[D',
    ArrowRight: '\x1b[C',
    ArrowUp: '\x1b[A',
    ArrowDown: '\x1b[B',
    Home: '\x1b[H',
    End: '\x1b[F',
    PageUp: '\x1b[5~',
    PageDown: '\x1b[6~',
    Delete: '\x1b[3~',
};

/** Shifted faces for the symbol keys this layout has. */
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
};

export const createKeyboards = (host: KeyboardHost): Keyboards => {
    /** Sticky one-shot modifiers per terminal; survive re-projection by key. */
    const mods = new Map<string, Record<Mod, boolean>>();
    const stateFor = (key: string): Record<Mod, boolean> => {
        let state = mods.get(key);
        if (!state) {
            state = { shift: false, ctrl: false, alt: false };
            mods.set(key, state);
        }
        return state;
    };

    const keyHtml = (defKey: string, keyDef: KbdKey): string =>
        `<button type="button" class="zt-kbd-key${keyDef.wide ? ' zt-kbd-wide' : ''}${
            keyDef.space ? ' zt-kbd-space' : ''
        }" data-zt-kbd-key="${escapeHtml(keyDef.token)}" aria-label="${escapeHtml(keyDef.label)}"${
            keyDef.mod ? ` aria-pressed="${stateFor(defKey)[keyDef.mod]}"` : ''
        }>${escapeHtml(keyDef.label)}</button>`;

    const buildKeyboardHtml = (def: KeyboardDef): string =>
        `<div class="zt-keyboard" data-zt-keyboard="${def.key}">` +
        // No title label: docked directly beneath its terminal, the owner
        // is obvious. The head bar is the parking grip; × hides it.
        `<div class="zt-keyboard-head">` +
        `<button type="button" data-zt-kbd-act="close" title="Hide keyboard (Ctrl+Shift+K)" aria-label="Hide keyboard">×</button></div>` +
        `<div class="zt-keyboard-body">${ROWS.map(
            (keys) =>
                `<div class="zt-kbd-row">${keys.map((keyDef) => keyHtml(def.key, keyDef)).join('')}</div>`,
        ).join('')}</div></div>`;

    /** One keypress: modifiers toggle, others send (consuming sticky mods). */
    const press = (key: string, token: string): void => {
        const state = stateFor(key);
        if (token === 'shift' || token === 'ctrl' || token === 'alt') {
            state[token] = !state[token];
            host.settled();
            return;
        }
        let text = SPECIAL[token] ?? token;
        if (text.length === 1) {
            if (state.ctrl && /[a-z]/i.test(text))
                text = String.fromCharCode(text.toUpperCase().charCodeAt(0) - 64);
            else if (state.ctrl && text === ' ') text = '\x00';
            else if (state.shift) text = SHIFTED[text] ?? text.toUpperCase();
            if (state.alt) text = `\x1b${text}`;
        }
        host.input(key, text);
        if (state.shift || state.ctrl || state.alt) {
            state.shift = state.ctrl = state.alt = false;
            host.settled();
        }
    };

    /** Hold-to-repeat: a held key re-presses after a pause, like a real board. */
    let repeatDelay: ReturnType<typeof setTimeout> | undefined;
    let repeatTimer: ReturnType<typeof setInterval> | undefined;
    const stopRepeat = (): void => {
        clearTimeout(repeatDelay);
        clearInterval(repeatTimer);
        repeatDelay = undefined;
        repeatTimer = undefined;
    };
    const startRepeat = (key: string, token: string): void => {
        stopRepeat();
        repeatDelay = setTimeout(() => {
            repeatTimer = setInterval(() => press(key, token), 60);
        }, 380);
    };
    window.addEventListener('pointerup', stopRepeat);
    window.addEventListener('pointercancel', stopRepeat);

    type Hit = { key: string; token?: string; close?: boolean };
    const targetFor = (event: Event): Hit | undefined => {
        const target = event.target as HTMLElement | null;
        const holder = target?.closest<HTMLElement>('[data-node-id]');
        if (!holder?.dataset['nodeId']?.endsWith(':keyboard')) return undefined;
        const key = keyOfNode(holder.dataset['nodeId']);
        if (target?.closest('[data-zt-kbd-act="close"]')) return { key, close: true };
        const token = target?.closest<HTMLElement>('[data-zt-kbd-key]')?.dataset['ztKbdKey'];
        return token ? { key, token } : undefined;
    };

    return createDocked<KeyboardDef, Hit>({
        ...host,
        suffix: ':keyboard',
        kind: 'keyboard',
        edgeId: (key) => `${key}:keyboard-link`,
        edgeKind: 'keyboard',
        noun: 'keyboard',
        labelOf: (def) => `${def.title} keyboard`,
        className: 'zt-keyboard-node',
        isOpen: (def) => def.keyboardOpen,
        setOpenValue: (def, open) => {
            def.keyboardOpen = open;
        },
        onClose: (key) => {
            mods.delete(key);
            stopRepeat();
        },
        offsetOf: (def) => def.keyboardOffset,
        setOffset: (def, offset) => {
            def.keyboardOffset = offset;
        },
        headSelector: '.zt-keyboard-head',
        geometry: (def, term) => {
            const width = clamp(
                term.width * KEYBOARD_WIDTH_FRACTION,
                KEYBOARD_MIN_WIDTH,
                KEYBOARD_MAX_WIDTH,
            );
            const height = clamp(width * 0.56, KEYBOARD_MIN_HEIGHT, KEYBOARD_MAX_HEIGHT);
            const [left, top] = def.offset;
            const [offX = 0, offY = 0] = def.keyboardOffset ?? [0, 0];
            // Docked beneath the terminal (top-left offsets, y grows up),
            // centred on its width, plus any free-parking offset.
            return {
                width,
                height,
                position: [
                    left + term.width / 2 + offX,
                    top - term.height - KEYBOARD_GAP - height / 2 + offY,
                    0,
                ],
            };
        },
        html: buildKeyboardHtml,
        hit: targetFor,
        act: (hit, api) => {
            if (hit.close) api.setOpen(hit.key, false);
            else if (hit.token) {
                press(hit.key, hit.token);
                // Modifiers toggle instead of repeating; every other key
                // (arrows and navigation included) repeats while held.
                if (hit.token !== 'shift' && hit.token !== 'ctrl' && hit.token !== 'alt')
                    startRepeat(hit.key, hit.token);
            }
        },
    });
};
