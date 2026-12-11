import { clamp, isRecord, storeJson, storedJson } from '@spacegraphjs/renderer';
import type { TermSession } from './session';
import { MIRROR_MAX_COLUMNS, MIRROR_MAX_ROWS, MIRROR_MIN_COLUMNS, MIRROR_MIN_ROWS } from './util';

/**
 * Terminal definitions + layout persistence: what a window is, what
 * the seed windows look like, and how the layout round-trips through
 * localStorage. Session creation and lifecycle stay with the host.
 */

export type TermBase = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    /** Parked satellite offset from its default spot, when head-dragged. */
    panelOffset?: [number, number];
    /** Custom program for a PTY window (absent = the user's shell). */
    command?: string;
    args?: readonly string[];
    /** The user renamed this window; a program-set title must not override. */
    titleCustom?: boolean;
    keyboardOpen?: boolean;
    /** Parked keyboard offset from its docked spot, when head-dragged. */
    keyboardOffset?: [number, number];
    panelOpen?: boolean;
    panelSide?: 'left' | 'right';
};

export type SavedTerm = TermBase & {
    cwd?: string;
    lines?: readonly string[];
};

export const finiteNumber = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** The string entries of an unknown array value, or undefined when it is not one. */
const stringsOf = (value: unknown): string[] | undefined =>
    Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === 'string')
        : undefined;

const pairOf = (value: unknown): [number, number] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const first = finiteNumber(value[0]);
    const second = finiteNumber(value[1]);
    return first !== undefined && second !== undefined ? [first, second] : undefined;
};

export type TermDef = TermBase & {
    shell: TermSession;
    kind: 'sim' | 'pty';
    /** User-renamed: a program-set title must not override this. */
    titleCustom: boolean;
    /** Output arrived since this window was last focused. */
    unread: boolean;
    lastOutputAt: number;
    /** Satellite control node: a graph node beside this terminal. */
    panelOpen: boolean;
    panelSide: 'left' | 'right';
    /** On-screen keyboard satellite docked beneath this terminal. */
    keyboardOpen: boolean;
    /** Raise-on-focus stacking: higher projects and hit-tests above. */
    z: number;
};

// v2: `offset` used to be the first row's centre; it is now the matrix's
// top-left. Old saved offsets would lift every window by half its height.
const LAYOUT_KEY = 'zoom-terminal:layout-v2';

/**
 * Saved windows — grid, offset, font, panel side/parking, cwd — boot back
 * across reloads, sanitized by `sanitizeSavedTerms`. Sim scrollback rides
 * along; PTY sessions relaunch fresh in their saved cwd (a PTY's
 * `restore()` is a no-op), so only sim lines are written and read back.
 */
// Legacy/corrupt shapes are sanitized, never trusted (see text.ts): entries
// without a usable grid/offset are dropped, dead fields go.
export const loadSaved = (): SavedTerm[] | undefined => sanitizeSavedTerms(storedJson(LAYOUT_KEY));

export const seedDefs = (): readonly MakeDef[] => [
    {
        key: 'build',
        title: 'build',
        columns: 72,
        rows: 20,
        scale: 1,
        offset: [-660, 190],
        boot: ['zoom-shell — build host', 'type `build` to stream a build, `help` for commands'],
        panelSide: 'left',
    },
    {
        key: 'shell',
        title: 'shell',
        columns: 64,
        rows: 18,
        scale: 1,
        offset: [170, 260],
        boot: ['zoom-shell — main shell', 'try: ls · cd src · cat ../README.md'],
        panelSide: 'left',
    },
    {
        key: 'logs',
        title: 'logs',
        columns: 84,
        rows: 16,
        scale: 1,
        offset: [-600, -300],
        worker: true,
        boot: ['zoom-shell — log tail', 'worker heartbeat streams here even when you zoom away'],
        panelSide: 'right',
    },
    {
        key: 'notes',
        title: 'notes',
        columns: 52,
        rows: 22,
        scale: 0.9,
        offset: [280, -170],
        boot: ['zoom-shell — scratch', 'cat README.md · mkdir drafts · the frame head moves me'],
        panelSide: 'right',
    },
];

/** A window to create: the shared base plus its first words. */
export type MakeDef = TermBase & {
    readonly boot: readonly string[];
    readonly worker?: boolean;
    readonly cwd?: string;
};

export const persistLayout = (defs: readonly TermDef[]): void =>
    storeJson(LAYOUT_KEY, defs.map(savedTermOf));

/**
 * One def as its saved shape: the layout round-trip and the undo-close
 * capture are the same mapping. Scrollback lines ride along only for sim
 * sessions — PTY restore is a no-op, so its lines are never read back.
 */
export const savedTermOf = (def: TermDef): SavedTerm => ({
    key: def.key,
    title: def.title,
    columns: def.columns,
    rows: def.rows,
    scale: def.scale,
    offset: def.offset,
    panelOpen: def.panelOpen,
    panelSide: def.panelSide,
    ...(def.panelOffset ? { panelOffset: def.panelOffset } : {}),
    ...(def.command ? { command: def.command } : {}),
    ...(def.args?.length ? { args: def.args } : {}),
    ...(def.titleCustom ? { titleCustom: true } : {}),
    ...(def.keyboardOpen ? { keyboardOpen: true } : {}),
    ...(def.keyboardOffset ? { keyboardOffset: def.keyboardOffset } : {}),
    ...(def.kind === 'sim' ? def.shell.snapshotState() : { cwd: def.shell.cwd?.() }),
});

/**
 * Validate a parsed saved layout (the `layout-v2` value, or any older shape
 * a previous build wrote): entries with a usable key/title/grid/offset
 * survive with dead fields stripped, the rest are dropped. Booting on a
 * legacy or corrupt value must always yield sane definitions or `undefined`.
 */
export const sanitizeSavedTerms = (value: unknown): SavedTerm[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const terms: SavedTerm[] = [];
    const seen = new Set<string>();
    for (const entry of value) {
        if (!isRecord(entry)) continue;
        const raw = entry;
        const offset = pairOf(raw['offset']);
        const panelOffset = pairOf(raw['panelOffset']);
        const keyboardOffset = pairOf(raw['keyboardOffset']);
        const columns = finiteNumber(raw['columns']);
        const rows = finiteNumber(raw['rows']);
        const scale = finiteNumber(raw['scale']);
        if (
            typeof raw['key'] !== 'string' ||
            !raw['key'] ||
            // ':' is the node-id separator (`key:screen`); such a key breaks lookup.
            raw['key'].includes(':') ||
            seen.has(raw['key']) ||
            typeof raw['title'] !== 'string' ||
            !raw['title'] ||
            columns === undefined ||
            rows === undefined ||
            scale === undefined ||
            !offset ||
            columns < 1 ||
            rows < 1 ||
            scale <= 0
        )
            continue;
        seen.add(raw['key']);
        const lines = stringsOf(raw['lines']);
        const args = stringsOf(raw['args']);
        terms.push({
            key: raw['key'],
            title: raw['title'],
            // Clamp to the mirror's own bounds: a corrupt huge grid must not
            // allocate a giant matrix (the server clamps its side likewise).
            columns: clamp(Math.round(columns), MIRROR_MIN_COLUMNS, MIRROR_MAX_COLUMNS),
            rows: clamp(Math.round(rows), MIRROR_MIN_ROWS, MIRROR_MAX_ROWS),
            scale: clamp(scale, 0.4, 2.5),
            offset,
            ...(panelOffset ? { panelOffset } : {}),
            ...(raw['keyboardOpen'] === true ? { keyboardOpen: true } : {}),
            ...(keyboardOffset ? { keyboardOffset } : {}),
            ...(typeof raw['cwd'] === 'string' ? { cwd: raw['cwd'] } : {}),
            ...(lines?.length ? { lines } : {}),
            ...(raw['panelOpen'] === true ? { panelOpen: true } : {}),
            ...(raw['panelSide'] === 'left' || raw['panelSide'] === 'right'
                ? { panelSide: raw['panelSide'] }
                : {}),
            ...(typeof raw['command'] === 'string' && raw['command']
                ? { command: raw['command'] }
                : {}),
            ...(args?.length ? { args } : {}),
            ...(raw['titleCustom'] === true ? { titleCustom: true } : {}),
        });
    }
    return terms.length ? terms : undefined;
};
