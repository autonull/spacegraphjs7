/** Shared helpers for the zoom-terminal host modules. */

import { clamp, copyToClipboard } from '@spacegraphjs/renderer';
import type { TermDef } from './layout';
import { keyOfNode, NOTE_PREFIX } from './node-ids';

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

/** Default box of a fresh note, in world units. */
export const NOTE_WIDTH = 300;
export const NOTE_HEIGHT = 160;

/** A finite number, or undefined: a saved or URL value is never trusted. */
export const finiteNumber = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;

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

/** An event's target as an element (every routing guard starts here). */
export const targetOf = (event: Event): HTMLElement | null => event.target as HTMLElement | null;

/** DOM chrome that is not terminal content (note cards, minimap, header). */
export const CHROME_SELECTOR = '.meta-widget, .sg-minimap, header';

/** An editable note body: it owns its keys and paste, not the shell. */
export const EDITABLE_SELECTOR = '[data-meta-body], [contenteditable="true"]';

/** Transient bars (find, rename) own their keys. */
export const BAR_SELECTOR = '#findbar, #renamebar';

/** The minimap corner owns its gestures and keys. */
export const MINIMAP_SELECTOR = '.sg-minimap';

/** The one command palette overlay: it owns its own keys. */
export const PALETTE_SELECTOR = '#palette';

/** The a11y mirror (and the minimap) own their keys. */
export const MIRROR_SELECTOR = '[data-sg-a11y-mirror], .sg-minimap';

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

/** A press on host DOM chrome or a note card: never the space's own surface. */
export const onDomChrome = (event: Event): boolean =>
    insideEvent(event, CHROME_SELECTOR) || !!nodeIdOf(event)?.startsWith(NOTE_PREFIX);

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

/** A font scale as its chrome label: two decimals and the × glyph. */
export const scaleLabel = (scale: number): string => `${scale.toFixed(2)}×`;

/** Set an aria-pressed toggle to `pressed`; menu checkboxes mirror aria-checked. */
export const setPressed = (el: HTMLElement, pressed: boolean): void => {
    el.setAttribute('aria-pressed', String(pressed));
    if (el.getAttribute('role') === 'menuitemcheckbox')
        el.setAttribute('aria-checked', String(pressed));
};

/** Say why an action did nothing: it needs a focused window first. */
export const needFocus = (status: (text: string) => void, action: string): void =>
    status(`focus a terminal first — then ${action}`);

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

/** A stage press point by pointerId (renderer presses carry no client coords). */
type PressPoint = {
    readonly x: number;
    readonly y: number;
    readonly shift: boolean;
};

/**
 * Record stage press points, because renderer press/click events only carry
 * the pointer id. Answers a pointer's last press point, until that pointer
 * ends.
 */
export const trackPresses = (
    stage: HTMLElement,
): ((pointerId: number | undefined) => PressPoint | undefined) => {
    const presses = new Map<number, PressPoint>();
    stage.addEventListener(
        'pointerdown',
        (event) => {
            presses.set(event.pointerId, {
                x: event.clientX,
                y: event.clientY,
                shift: event.shiftKey,
            });
        },
        true,
    );
    const drop = (event: PointerEvent): void => {
        presses.delete(event.pointerId);
    };
    stage.addEventListener('pointerup', drop, true);
    stage.addEventListener('pointercancel', drop, true);
    return (pointerId) => (pointerId === undefined ? undefined : presses.get(pointerId));
};

/** A docked satellite's extent: a clamped fraction of its terminal's. */
export const fractionSize = (value: number, fraction: number, min: number, max: number): number =>
    clamp(value * fraction, min, max);

/** Point in a world rect (x/y origin, y up), edges included. */
export const insideRect = (x: number, y: number, rect: Rect): boolean =>
    x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;

/** Point in any of these world rects (no array copy on the pointer path). */
export const insideAnyRect = (x: number, y: number, rects: Iterable<Rect>): boolean => {
    for (const rect of rects) if (insideRect(x, y, rect)) return true;
    return false;
};

/** The head strip above a window's rect: the frame's move and click area. */
export const headRectOf = (rect: Rect, headHeight: number): Rect => ({
    x: rect.x,
    y: rect.y + rect.height,
    width: rect.width,
    height: headHeight,
});

/** A sim app's prompt part takes the keys; a PTY reads raw input itself. */
export const focusPart = (def: TermDef): void => {
    if (def.kind === 'sim') def.shell.app.focus?.(`${def.key}-input`);
};
