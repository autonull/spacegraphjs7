import type { TermSession } from './session';
import { sanitizeSavedTerms, type SavedTerm } from './text';
import { parseJson } from './util';

/**
 * Terminal definitions + layout persistence: what a window is, what
 * the seed windows look like, and how the layout round-trips through
 * localStorage. Session creation and lifecycle stay with the host.
 */

export type TermDef = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    shell: TermSession;
    kind: 'sim' | 'pty';
    command?: string;
    args?: string[];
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
    keyboardOffset?: [number, number];
    /** World offset of the satellite from its parked spot (head-dragged). */
    panelOffset?: [number, number];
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
export const loadSaved = (): SavedTerm[] | undefined => {
    try {
        // Legacy/corrupt shapes are sanitized, never trusted (see text.ts):
        // entries without a usable grid/offset are dropped, dead fields go.
        return sanitizeSavedTerms(parseJson(localStorage.getItem(LAYOUT_KEY)));
    } catch {
        return undefined;
    }
};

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

export type MakeDef = {
    readonly key: string;
    readonly title: string;
    readonly columns: number;
    readonly rows: number;
    readonly scale: number;
    readonly offset: [number, number];
    readonly boot: readonly string[];
    readonly worker?: boolean;
    readonly command?: string;
    readonly args?: readonly string[];
    readonly titleCustom?: boolean;
    readonly keyboardOpen?: boolean;
    readonly keyboardOffset?: [number, number];
    readonly cwd?: string;
    readonly panelOpen?: boolean;
    readonly panelSide?: 'left' | 'right';
    readonly panelOffset?: [number, number];
};

export const persistLayout = (defs: readonly TermDef[]): void => {
    try {
        localStorage.setItem(
            LAYOUT_KEY,
            JSON.stringify(
                defs.map((def) => ({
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
                    // Scrollback lines are written only for sim sessions:
                    // PTY restore is a no-op, so its lines are never read back.
                    ...(def.kind === 'sim'
                        ? def.shell.snapshotState()
                        : { cwd: def.shell.cwd?.() }),
                })),
            ),
        );
    } catch {
        // Persistence is a convenience; the space still works in-session.
    }
};
