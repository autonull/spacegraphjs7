import { clamp, isRecord, storeJson, storedJson } from '@spacegraphjs/renderer';
import type { TermSession } from './session';
import { MIRROR_MAX_COLUMNS, MIRROR_MAX_ROWS, MIRROR_MIN_COLUMNS, MIRROR_MIN_ROWS } from './util';

/**
 * Terminal definitions + layout persistence: what a window is, what
 * the seed windows look like, and how the layout round-trips through
 * localStorage. Session creation and lifecycle stay with the host.
 */

type TermBase = {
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
    /** Simulated window with a background job that keeps printing. */
    worker?: boolean;
    /** The host's PTY session, in memory only: a reload reattaches it. */
    sessionId?: string;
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

/** Windows in raise order: the projection draws bottom-to-top. */
export const zAsc = (defs: readonly TermDef[]): TermDef[] => [...defs].sort((a, b) => a.z - b.z);

/** Windows topmost-first: hit tests resolve in this order. */
export const zDesc = (defs: readonly TermDef[]): TermDef[] => zAsc(defs).reverse();

// v2: `offset` used to be the first row's centre; it is now the matrix's
// top-left. Old saved offsets would lift every window by half its height.
const LAYOUT_KEY = 'zoom-terminal:layout-v2';

/**
 * Saved windows — grid, offset, font, panel side/parking, cwd — boot back
 * across reloads, sanitized by `sanitizeSavedTerms`. Sim scrollback rides
 * along; a PTY window keeps its host session id and reattaches, so only sim
 * lines are written and read back (a PTY's `restore()` is a no-op).
 */
// Legacy/corrupt shapes are sanitized, never trusted: entries without a
// usable grid/offset are dropped, dead fields go.
export const loadSaved = (): SavedTerm[] | undefined => sanitizeSavedTerms(storedJson(LAYOUT_KEY));

// The host session behind each window, beside the layout. A session id is
// machine-local: it names nothing on another host, so it never joins the
// saved layout and never leaves in an export.
const SESSION_KEY = 'zoom-terminal:sessions';

/** A host session id: the UUID the registry hands out. */
const sessionIdOf = (value: unknown): string | undefined =>
    typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value) ? value : undefined;

/** The host session recorded for a window, when one is and still looks sane. */
export const sessionOf = (key: string): string | undefined => {
    const ids = storedJson(SESSION_KEY);
    return isRecord(ids) ? sessionIdOf(ids[key]) : undefined;
};

/** Record the host session a window attached, so a reload reattaches it. */
export const rememberSession = (key: string, id: string): void => {
    const ids = storedJson(SESSION_KEY);
    const next = isRecord(ids) ? { ...ids } : {};
    if (next[key] === id) return;
    next[key] = id;
    storeJson(SESSION_KEY, next);
};

/** Drop a window's host session: a close or a lost attach ends the claim. */
export const forgetSession = (key: string): void => {
    const ids = storedJson(SESSION_KEY);
    if (!isRecord(ids) || !(key in ids)) return;
    const next = { ...ids };
    delete next[key];
    storeJson(SESSION_KEY, next);
};

/** A simulated shell's first two lines: the title banner and the command hint. */
export const bootBanner = (title: string): readonly string[] => [
    `zoom-shell — ${title}`,
    'type `help` for commands',
];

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
    panelOffset: def.panelOffset,
    command: def.command,
    args: def.args,
    titleCustom: def.titleCustom,
    keyboardOpen: def.keyboardOpen,
    keyboardOffset: def.keyboardOffset,
    worker: def.worker,
    // Undefined fields drop out of the stored JSON: absent means default.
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
    const seen = new Set<string>();
    const terms = value.flatMap((entry) => {
        const term = sanitizeSavedTerm(entry, seen);
        return term ? [term] : [];
    });
    return terms.length ? terms : undefined;
};

/**
 * One saved entry, sanitized against a shared key set. A corrupt key, title,
 * grid or offset drops the entry; valid ones keep only live fields.
 */
const sanitizeSavedTerm = (value: unknown, seen: Set<string>): SavedTerm | undefined => {
    if (!isRecord(value)) return undefined;
    const key = value['key'];
    const title = value['title'];
    const offset = pairOf(value['offset']);
    const grid = gridOf(value);
    if (!usableKey(key, seen) || !usableTitle(title) || !offset || !grid) return undefined;
    seen.add(key);
    const panelOffset = pairOf(value['panelOffset']);
    const keyboardOffset = pairOf(value['keyboardOffset']);
    const lines = stringsOf(value['lines']);
    const args = stringsOf(value['args']);
    const command = value['command'];
    return {
        key,
        title,
        // Clamp to the mirror's own bounds: a corrupt huge grid must not
        // allocate a giant matrix (the server clamps its side likewise).
        columns: clamp(Math.round(grid.columns), MIRROR_MIN_COLUMNS, MIRROR_MAX_COLUMNS),
        rows: clamp(Math.round(grid.rows), MIRROR_MIN_ROWS, MIRROR_MAX_ROWS),
        scale: clamp(grid.scale, 0.4, 2.5),
        offset,
        // Undefined entries are not stored, and read back as the default.
        panelOffset,
        keyboardOffset,
        lines: lines?.length ? lines : undefined,
        args: args?.length ? args : undefined,
        cwd: typeof value['cwd'] === 'string' ? value['cwd'] : undefined,
        panelSide: sideOf(value['panelSide']),
        command: typeof command === 'string' && command ? command : undefined,
        panelOpen: flagOf(value['panelOpen']),
        keyboardOpen: flagOf(value['keyboardOpen']),
        titleCustom: flagOf(value['titleCustom']),
        worker: flagOf(value['worker']),
    };
};

/** An optional saved boolean: only `true` is kept, anything else means default. */
const flagOf = (value: unknown): true | undefined => (value === true ? true : undefined);

/** A docked side, when the stored value names one; anything else is the default. */
const sideOf = (value: unknown): 'left' | 'right' | undefined =>
    value === 'left' || value === 'right' ? value : undefined;

/** A usable, unique key: ':' is the node-id separator (`key:screen`). */
const usableKey = (key: unknown, seen: Set<string>): key is string =>
    typeof key === 'string' && !!key && !key.includes(':') && !seen.has(key);

const usableTitle = (title: unknown): title is string =>
    typeof title === 'string' && title.length > 0;

/** A positive grid, or undefined when any component is missing or invalid. */
const gridOf = (raw: Record<string, unknown>) => {
    const columns = finiteNumber(raw['columns']);
    const rows = finiteNumber(raw['rows']);
    const scale = finiteNumber(raw['scale']);
    return columns !== undefined &&
        rows !== undefined &&
        scale !== undefined &&
        columns >= 1 &&
        rows >= 1 &&
        scale > 0
        ? { columns, rows, scale }
        : undefined;
};
