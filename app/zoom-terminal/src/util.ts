/** Shared pure helpers for the zoom-terminal host modules. */

export const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value));

/** Default grid for a fresh terminal: the satellite Reset look lands here too. */
export const DEFAULT_COLUMNS = 68;
export const DEFAULT_ROWS = 20;

/** A node id's owner key: `build:12` → `build`, `note:3` → `note:3`. */
export const keyOfNode = (id: string): string =>
    id.startsWith('note:') ? id : id.slice(0, Math.max(0, id.lastIndexOf(':')));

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
