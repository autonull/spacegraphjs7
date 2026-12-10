/** Shared pure helpers for the zoom-terminal host modules. */

/** True under a light system scheme (guarded for non-DOM runtimes). */
export const LIGHT_SCHEME =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-color-scheme: light)').matches;

/** Graph-node surface colours, keyed to the active scheme (see index.html vars). */
export const SURFACE = LIGHT_SCHEME
    ? { card: '#ffffff', panel: '#ffffff', note: '#ffffff', line: '#d9dee6', text: '#20262e' }
    : { card: '#16191d', panel: '#1b1f24', note: '#1a1e24', line: '#30353c', text: '#c7cdd5' };

export const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value));

/** A saved JSON value from localStorage, answering `undefined` when absent, unreadable or corrupt. */
export const storedJson = (key: string): unknown => {
    try {
        return parseJson(localStorage.getItem(key));
    } catch {
        return undefined;
    }
};

/** Parse JSON text, answering `undefined` for anything unparseable. */
export const parseJson = (value: string | null | undefined): unknown => {
    try {
        return JSON.parse(value ?? 'null');
    } catch {
        return undefined;
    }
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

/** Write text to the clipboard, answering whether it landed. */
export const copyToClipboard = (text: string): Promise<boolean> =>
    navigator.clipboard?.writeText(text).then(
        () => true,
        () => false,
    ) ?? Promise.resolve(false);

/** A parked offset, or `[0, 0]` when the satellite sits at its docked spot. */
export const offsetOrZero = (
    offset: readonly [number, number] | undefined,
): readonly [number, number] => offset ?? [0, 0];

/** A node id's owner key: `build:12` → `build`, `note:3` → `note:3`. */
export const keyOfNode = (id: string): string =>
    id.startsWith('note:') ? id : id.slice(0, Math.max(0, id.lastIndexOf(':')));

/** Wheel pixels → history lines: one notch is three lines, a flick moves more. */
export const wheelLines = (deltaY: number, rows: number, page: boolean): number =>
    page
        ? Math.max(1, rows - 2)
        : Math.min(
              Math.max(1, rows - 2),
              Math.max(1, Math.round((Math.abs(deltaY) / 100) * 3)),
          );

/** An event's target as an element (every routing guard starts here). */
export const targetOf = (event: Event): HTMLElement | null => event.target as HTMLElement | null;

/** True when the event started inside `selector` (the chrome guards). */
export const insideEvent = (event: Event, selector: string): boolean =>
    !!targetOf(event)?.closest?.(selector);

/** The graph-node holder element an event started in, when any. */
export const holderOf = (event: Event): HTMLElement | undefined =>
    targetOf(event)?.closest<HTMLElement>('[data-node-id]') ?? undefined;

/** The `data-act` value of the actionable ancestor an event started in. */
export const actOf = (event: Event): string | undefined =>
    targetOf(event)?.closest<HTMLElement>('[data-act]')?.dataset['act'];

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
