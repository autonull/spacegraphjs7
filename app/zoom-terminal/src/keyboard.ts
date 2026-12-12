import { createDocked, DOCK_GAP, type Docked, type DockedHost } from './docked';
import { KEYBOARD_SUFFIX } from './node-ids';
import { sequenceForToken } from './keys';
import type { TermDef } from './layout';
import { fractionSize, offsetOrZero } from './util';

/**
 * On-screen keyboard satellites: one optional graph node per terminal,
 * docked beneath it in the same space (see docked.ts for the shared
 * wiring). Clicking a key sends that keypress to the terminal (and focuses
 * it), so a mouse or touch can type where no hardware keyboard reaches.
 * Shift/Ctrl/Alt are sticky one-shot modifiers: tap ⌃ then C for Ctrl+C.
 */

export type KeyboardHost = DockedHost & {
    /** Send text to a terminal as typed input (focus follows). */
    input(key: string, text: string): void;
};

export type Keyboards = Docked;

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

const isMod = (token: string): token is Mod =>
    token === 'shift' || token === 'ctrl' || token === 'alt';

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
    // Punctuation the letter rows cannot reach: Shift turns these into
    // braces, a pipe, a colon, a quote and a tilde (see keys.ts SHIFTED).
    [
        { token: '[', label: '[' },
        { token: ']', label: ']' },
        { token: '\\', label: '\\' },
        { token: ';', label: ';' },
        { token: "'", label: "'" },
        { token: '`', label: '`' },
    ],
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

export const createKeyboards = (host: KeyboardHost): Keyboards => {
    // Sticky one-shot modifiers per terminal: keyed by the definition object,
    // so a closed window's state dies with it and a reopened window (a new def,
    // reusing the key) can never inherit a pressed Ctrl.
    const mods = new WeakMap<TermDef, Record<Mod, boolean>>();
    const stateFor = (def: TermDef): Record<Mod, boolean> => {
        let state = mods.get(def);
        if (!state) {
            state = { shift: false, ctrl: false, alt: false };
            mods.set(def, state);
        }
        return state;
    };

    // No title label: docked directly beneath its terminal, the owner is
    // obvious. The head bar is the parking grip; × hides it. Keys flex with
    // the plate: wide keys 1.5, space 5, the rest 1.
    const plateOf = (def: TermDef) => ({
        headItems: [{ act: 'close', label: '×', ariaLabel: 'Hide keyboard' }],
        rows: ROWS.map((keys) => ({
            flex: 1,
            items: keys.map((keyDef) => ({
                type: 'button' as const,
                act: keyDef.token,
                label: keyDef.label,
                ariaLabel: keyDef.label,
                flex: keyDef.space ? 5 : keyDef.wide ? 1.5 : 1,
                ...(keyDef.mod ? { pressed: stateFor(def)[keyDef.mod] } : {}),
            })),
        })),
        gap: 2,
        itemGap: 2,
    });

    /** One keypress: modifiers toggle, others send (consuming sticky mods). */
    const sendToken = (def: TermDef, token: string): void => {
        const state = stateFor(def);
        if (isMod(token)) {
            state[token] = !state[token];
            host.settled();
            return;
        }
        host.input(def.key, sequenceForToken(token, state));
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
    const startRepeat = (def: TermDef, token: string): void => {
        stopRepeat();
        repeatDelay = setTimeout(() => {
            repeatTimer = setInterval(() => sendToken(def, token), 60);
        }, 380);
    };
    window.addEventListener('pointerup', stopRepeat);
    window.addEventListener('pointercancel', stopRepeat);

    return createDocked({
        ...host,
        suffix: KEYBOARD_SUFFIX,
        edgeId: (key) => `${key}:keyboard-link`,
        edgeKind: 'keyboard',
        noun: 'keyboard',
        labelOf: (def) => `${def.title} keyboard`,
        openField: 'keyboardOpen',
        parkField: 'keyboardOffset',
        onClose: (_key, def) => {
            mods.delete(def);
            stopRepeat();
        },
        geometry: (def, term) => {
            const width = fractionSize(
                term.width,
                KEYBOARD_WIDTH_FRACTION,
                KEYBOARD_MIN_WIDTH,
                KEYBOARD_MAX_WIDTH,
            );
            const height = fractionSize(width, 0.56, KEYBOARD_MIN_HEIGHT, KEYBOARD_MAX_HEIGHT);
            const [left, top] = def.offset;
            const [offX, offY] = offsetOrZero(def.keyboardOffset);
            // Docked beneath the terminal (top-left offsets, y grows up),
            // centred on its width, plus any free-parking offset.
            return {
                width,
                height,
                position: [
                    left + term.width / 2 + offX,
                    top - term.height - DOCK_GAP - height / 2 + offY,
                    0,
                ],
            };
        },
        plateOf,
        press: (key, areaId, viaPress, api) => {
            if (areaId === 'close') {
                api.setOpen(key, false);
                return;
            }
            const def = host.defOf(key);
            if (!def) return;
            sendToken(def, areaId);
            // Modifiers toggle instead of repeating; every other key
            // (arrows and navigation included) repeats while held. Mirror
            // activation sends once — there is no held pointer to repeat from.
            if (viaPress && !isMod(areaId)) startRepeat(def, areaId);
        },
    });
};
