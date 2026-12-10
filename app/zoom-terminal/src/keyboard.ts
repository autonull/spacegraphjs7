import type { RenderModel } from '@spacegraphjs/renderer';
import { FONT_FAMILY } from '../../pi-repl/src/tui-render';
import { escapeHtml } from './text';
import { clamp, keyOfNode, SURFACE } from './util';

/**
 * On-screen keyboard satellites: one optional graph node per terminal,
 * docked beneath it in the same space. Clicking a key sends that keypress
 * to the terminal (and focuses it), so a mouse or touch can type where no
 * hardware keyboard reaches. Shift/Ctrl/Alt are sticky one-shot modifiers:
 * tap ⌃ then C for Ctrl+C. Dragging the head parks the keyboard where it
 * was left, like the control satellite.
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

export type KeyboardHost = {
    readonly stage: HTMLElement;
    defOf(key: string): KeyboardDef | undefined;
    /** The terminal's world size, for docking the keyboard beneath it. */
    termSize(def: KeyboardDef): { readonly width: number; readonly height: number };
    /** Send text to a terminal as typed input (focus follows). */
    input(key: string, text: string): void;
    /** Screen pixels per world unit, for head-drag deltas. */
    pxPerUnit(): { readonly sx: number; readonly sy: number } | undefined;
    /** Frame terminal + keyboard together. */
    fit(key: string): void;
    status(text: string): void;
    /** Re-project and save after any change. */
    settled(): void;
};

export type Keyboards = {
    nodes(defs: readonly KeyboardDef[]): RenderModel['nodes'];
    edges(defs: readonly KeyboardDef[]): RenderModel['edges'];
    toggle(key: string): void;
    setOpen(key: string, open: boolean): void;
    openKeys(defs: readonly KeyboardDef[]): string[];
};

const KEYBOARD_GAP = 12;
/** Keyboard size as a fraction of its terminal, capped both ways — an
 * attendant like the control satellite, never a rival surface. At
 * overview zoom it packs tiny with everything else; dive to it (opening
 * already frames it) and the keys grow hand-sized with the camera. */
const KEYBOARD_WIDTH_FRACTION = 0.55;
const KEYBOARD_MIN_WIDTH = 240;
const KEYBOARD_MAX_WIDTH = 520;
const KEYBOARD_MIN_HEIGHT = 165;
const KEYBOARD_MAX_HEIGHT = 240;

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

    const nodeOf = (def: KeyboardDef): RenderModel['nodes'][number] => {
        const term = host.termSize(def);
        const kbWidth = clamp(term.width * KEYBOARD_WIDTH_FRACTION, KEYBOARD_MIN_WIDTH, KEYBOARD_MAX_WIDTH);
        const kbHeight = clamp(kbWidth * 0.5, KEYBOARD_MIN_HEIGHT, KEYBOARD_MAX_HEIGHT);
        const [left, top] = def.offset;
        const [offX = 0, offY = 0] = def.keyboardOffset ?? [0, 0];
        return {
            id: `${def.key}:keyboard`,
            kind: 'keyboard',
            label: `${def.title} keyboard`,
            // Docked beneath the terminal (top-left offsets, y grows up),
            // centred on its width, plus any free-parking offset.
            position: [
                left + term.width / 2 + offX,
                top - term.height - KEYBOARD_GAP - kbHeight / 2 + offY,
                0,
            ],
            size: [kbWidth, kbHeight, 1],
            interactive: true,
            shape: 'card',
            affordances: ['activate'],
            html: buildKeyboardHtml(def),
            data: {
                useRawHtml: true,
                showControls: false,
                metaWidget: false,
                // Parked by projection, never core-dragged (like the satellite).
                draggable: false,
                className: 'zt-keyboard-node',
                minWidth: kbWidth,
                minHeight: kbHeight,
                style: {
                    background: SURFACE.panel,
                    border: `1px solid ${SURFACE.line}`,
                    borderRadius: '6px',
                    overflow: 'hidden',
                    color: SURFACE.text,
                    fontFamily: FONT_FAMILY,
                },
            },
        };
    };

    const setOpen = (key: string, open: boolean): void => {
        const def = host.defOf(key);
        if (!def || def.keyboardOpen === open) return;
        def.keyboardOpen = open;
        if (!open) mods.delete(key);
        host.settled();
        host.status(`${def.title} keyboard ${open ? 'open' : 'closed'}`);
        if (open) host.fit(key);
    };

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

    // Delegated acts, mirroring the satellite: pointerdown lands before the
    // re-projection it triggers; keyboard-generated clicks (detail 0) land
    // on click so a focused key button stays operable from the hardware keys.
    const targetFor = (event: Event): { key: string; token?: string; close?: boolean } | undefined => {
        const target = event.target as HTMLElement | null;
        const holder = target?.closest<HTMLElement>('[data-node-id]');
        if (!holder?.dataset['nodeId']?.endsWith(':keyboard')) return undefined;
        const key = keyOfNode(holder.dataset['nodeId']);
        if (target?.closest('[data-zt-kbd-act="close"]')) return { key, close: true };
        const token = target?.closest<HTMLElement>('[data-zt-kbd-key]')?.dataset['ztKbdKey'];
        return token ? { key, token } : undefined;
    };
    // Free parking: drag the head (not a button) to store a world offset
    // from the docked spot, exactly like the control satellite.
    let parkDrag: { key: string; x: number; y: number } | undefined;
    host.stage.addEventListener(
        'pointerdown',
        (event) => {
            const target = event.target as HTMLElement | null;
            const holder = target?.closest<HTMLElement>('[data-node-id]');
            const inHead = target?.closest('.zt-keyboard-head');
            if (
                !target?.closest('button') &&
                inHead &&
                holder?.dataset['nodeId']?.endsWith(':keyboard')
            ) {
                parkDrag = { key: keyOfNode(holder.dataset['nodeId']), x: event.clientX, y: event.clientY };
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            const hit = targetFor(event);
            if (!hit) return;
            event.preventDefault();
            event.stopPropagation();
            if (hit.close) setOpen(hit.key, false);
            else if (hit.token) press(hit.key, hit.token);
        },
        true,
    );
    window.addEventListener('pointermove', (event) => {
        if (!parkDrag) return;
        const def = host.defOf(parkDrag.key);
        const px = host.pxPerUnit();
        if (!def || !px) return;
        const dx = (event.clientX - parkDrag.x) / px.sx;
        const dy = (event.clientY - parkDrag.y) / px.sy;
        if (!dx && !dy) return;
        const [offX = 0, offY = 0] = def.keyboardOffset ?? [0, 0];
        def.keyboardOffset = [offX + dx, offY + dy];
        parkDrag.x = event.clientX;
        parkDrag.y = event.clientY;
        host.settled();
    });
    window.addEventListener('pointerup', () => {
        parkDrag = undefined;
    });
    host.stage.addEventListener('click', (event) => {
        if (event.detail > 0) return;
        const hit = targetFor(event);
        if (!hit) return;
        if (hit.close) setOpen(hit.key, false);
        else if (hit.token) press(hit.key, hit.token);
    });

    return {
        nodes: (defs) => defs.filter((def) => def.keyboardOpen).map(nodeOf),
        edges: (defs) =>
            defs
                .filter((def) => def.keyboardOpen)
                .map((def) => ({
                    id: `${def.key}:keyboard-link`,
                    source: `${def.key}:screen`,
                    target: `${def.key}:keyboard`,
                    kind: 'keyboard',
                })),
        toggle: (key) => {
            const def = host.defOf(key);
            if (def) setOpen(key, !def.keyboardOpen);
        },
        setOpen,
        openKeys: (defs) => defs.filter((def) => def.keyboardOpen).map((def) => def.key),
    };
};
