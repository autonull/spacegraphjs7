/** Shared helpers for the zoom-terminal host modules. */

import { clamp, copyToClipboard } from '@spacegraphjs/renderer';

/** An axis-aligned box in model space: a min corner plus a size. */
export type Rect = {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};

/** An axis-aligned box in the stage's own screen space (the DOM boundary). */
export type ScreenRect = {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
};

/** Interactive grid bounds: every resize surface (corner, steppers) agrees. */
export const MIN_COLUMNS = 24;
export const MAX_COLUMNS = 180;
export const MIN_ROWS = 8;
export const MAX_ROWS = 60;

/** Font-scale bounds, shared by the satellite steppers and the Shift-corner. */
export const MIN_SCALE = 0.55;
export const MAX_SCALE = 1.9;

/** Smallest a note card (world node or pinned widget) can be. */
export const NOTE_MIN_WIDTH = 160;
export const NOTE_MIN_HEIGHT = 80;

/** Default grid for a fresh terminal: the satellite Reset look lands here too. */
export const DEFAULT_COLUMNS = 68;
export const DEFAULT_ROWS = 20;

/** PTY mirror bounds: the server clamp and saved-layout sanitize agree. */
export const MIRROR_MIN_COLUMNS = 10;
export const MIRROR_MAX_COLUMNS = 400;
export const MIRROR_MIN_ROWS = 4;
export const MIRROR_MAX_ROWS = 200;

/** A parked offset, or `[0, 0]` when the satellite sits at its docked spot. */
export const offsetOrZero = (
    offset: readonly [number, number] | undefined,
): readonly [number, number] => offset ?? [0, 0];

/** A node id's owner key: `build:12` → `build`, `note:3` → `note:3`. */
export const keyOfNode = (id: string): string =>
    id.startsWith('note:') ? id : id.slice(0, Math.max(0, id.lastIndexOf(':')));

/** The key in front of a node-id suffix (`build:frame` → `build`), when it matches. */
export const keyOfSuffixed = (id: string | undefined, suffix: string): string | undefined =>
    id?.endsWith(suffix) ? id.slice(0, -suffix.length) : undefined;

/** Wheel pixels → history lines: one notch is three lines, a flick moves more. */
export const wheelLines = (deltaY: number, rows: number, page: boolean): number => {
    const pageLines = Math.max(1, rows - 2);
    return page
        ? pageLines
        : Math.min(pageLines, Math.max(1, Math.round((Math.abs(deltaY) / 100) * 3)));
};

/** An event's target as an element (every routing guard starts here). */
export const targetOf = (event: Event): HTMLElement | null => event.target as HTMLElement | null;

/** True when the event started inside `selector` (the chrome guards). */
export const insideEvent = (event: Event, selector: string): boolean =>
    !!targetOf(event)?.closest?.(selector);

/** The graph-node holder element an event started in, when any. */
export const holderOf = (event: Event): HTMLElement | undefined =>
    targetOf(event)?.closest<HTMLElement>('[data-node-id]') ?? undefined;

/** The graph node id an event started in (`key:screen`, `note:3`), when any. */
export const nodeIdOf = (event: Event): string | undefined => holderOf(event)?.dataset['nodeId'];

/** The owner key of the graph node an event started in, when any. */
export const ownerKeyOf = (event: Event): string | undefined => {
    const id = nodeIdOf(event);
    return id ? keyOfNode(id) : undefined;
};

/** The `data-act` value of the actionable ancestor an event started in. */
export const actOf = (event: Event): string | undefined =>
    targetOf(event)?.closest<HTMLElement>('[data-act]')?.dataset['act'];

/** Show a transient bar carrying an input value, selected for editing. */
export const openBar = (bar: HTMLElement, input: HTMLInputElement, value = ''): void => {
    bar.hidden = false;
    input.value = value;
    input.focus();
    input.select();
};

/** Hide a transient bar and clear its input. */
export const closeBar = (bar: HTMLElement, input: HTMLInputElement): void => {
    bar.hidden = true;
    input.value = '';
};

/** Enter submits and Escape closes in a transient bar's input. */
export const barKeys = (
    input: HTMLInputElement,
    submit: (event: KeyboardEvent) => void,
    close: () => void,
): void => {
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            submit(event);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            close();
        }
    });
};

/** Set an aria-pressed toggle to `pressed`. */
export const setPressed = (el: HTMLElement, pressed: boolean): void =>
    el.setAttribute('aria-pressed', String(pressed));

/** Copy text, announcing `done` (or the block) through `status`. */
export const announceCopy = (status: (text: string) => void, text: string, done: string): void => {
    void copyToClipboard(text).then((ok) => status(ok ? done : 'clipboard blocked'));
};

/** One candid act button: `attr` names the act, `glyph` is its face; the aria label is the title minus any trailing shortcut hint. */
export const actButton = (
    act: string,
    glyph: string,
    title: string,
    attr = 'data-act',
    ariaLabel = title.replace(/ \([^)]*\)$/, ''),
): string =>
    `<button type="button" ${attr}="${act}" title="${title}"${
        ariaLabel ? ` aria-label="${ariaLabel}"` : ''
    }>${glyph}</button>`;

/** Forget recorded press points as their pointers end (stage capture). */
export const forgetPresses = (
    stage: HTMLElement,
    presses: { delete(pointerId: number): void },
): void => {
    const drop = (event: PointerEvent): void => {
        presses.delete(event.pointerId);
    };
    stage.addEventListener('pointerup', drop, true);
    stage.addEventListener('pointercancel', drop, true);
};

/** A docked satellite's extent: a clamped fraction of its terminal's. */
export const fractionSize = (value: number, fraction: number, min: number, max: number): number =>
    clamp(value * fraction, min, max);

/** Point in a world rect (x/y origin, y up), edges included. */
export const insideRect = (
    x: number,
    y: number,
    rect: {
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
    },
): boolean => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
