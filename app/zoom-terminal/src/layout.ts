import type { TermSession } from './session';
import { sanitizeSavedTerms, wall, type Profile, type SavedTerm, type TermBase } from './workspace';

/**
 * Terminal definitions + layout persistence: what a window is, what
 * the seed windows look like, and how the layout round-trips through
 * localStorage. Session creation and lifecycle stay with the host.
 */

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

/**
 * Saved windows — grid, offset, font, panel side/parking, cwd — boot back
 * across reloads from the current workspace, sanitized by
 * `sanitizeSavedTerms`. Sim scrollback rides along; a PTY window keeps its
 * host session id and reattaches, so only sim lines are written and read
 * back (a PTY's `restore()` is a no-op).
 */
export const loadSaved = (): SavedTerm[] | undefined => sanitizeSavedTerms(wall.doc().terms);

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
    wall.setTerms(defs.map(savedTermOf));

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

/** A window's launch settings, without its key/title/session/placement. */
export const profileOf = (def: TermDef): Profile => ({
    title: def.title,
    columns: def.columns,
    rows: def.rows,
    scale: def.scale,
    command: def.command,
    args: def.args,
    cwd: def.shell.cwd?.(),
    panelSide: def.panelSide,
});

/**
 * The one duplicate projection: a profile's launch settings plus a fresh
 * key/title and the boot banner. Placement, session, panel and worker state
 * are not carried; the caller staggers the copy from its source.
 */
export const duplicateSettingsOf = (
    source: TermDef,
    key: string,
    title: string,
): Omit<MakeDef, 'offset'> => ({
    ...profileOf(source),
    key,
    title,
    titleCustom: true,
    boot: bootBanner(title),
});
