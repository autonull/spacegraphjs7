import type { RendererViewport } from '@spacegraphjs/renderer';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import { createShellApp } from './shell-app';
import { createPtySession } from './pty-app';
import { ptyAuth, ptyEndpoint } from './pty-endpoint';
import type { TermSession } from './session';
import { bootBanner, duplicateSettingsOf, savedTermOf, type MakeDef, type TermDef } from './layout';
import { wall, type Profile, type SavedTerm } from './workspace';
import { cellHeight, cellWidth } from './render';
import { DEFAULT_COLUMNS, DEFAULT_ROWS } from './util';

/**
 * Terminal lifecycle: the live window definitions, their sessions, and
 * every creation/close path (add, duplicate, reopen, tile, removal).
 * The host owns the space itself (sink, projection, focus, chrome) and
 * lends it back through these callbacks; screen wiring stays host-side
 * because it paints overlays and find state the lifecycle never sees.
 */

export type TermsHost = {
    space(): TerminalTuiSpaceController | undefined;
    wireScreen(def: TermDef): void;
    setFocused(key: string): void;
    syncChrome(): void;
    saveLayout(): void;
    status(text: string): void;
    fitTerminal(key: string): void;
    relayout(): void;
    viewport(): RendererViewport | undefined;
    /** Selection, focus and rect cleanup for a window just removed. */
    onRemoved(key: string): void;
};

export type Terms = {
    readonly defs: TermDef[];
    defOf(key: string): TermDef | undefined;
    mode(): 'sim' | 'pty';
    /** The shell the PTY host reported at probe time (`$SHELL`), when probed. */
    ptyShell(): string | undefined;
    /** Ask the host health endpoint for the system shell; true when it answered. */
    probePty(): Promise<boolean>;
    /** Choose the session kind new windows get (the URL or the mode chip sets it). */
    useMode(mode: 'sim' | 'pty'): void;
    makeDef(opts: MakeDef): TermDef;
    adoptInitial(initial: readonly TermDef[]): void;
    /** Raise-on-focus stacking: stamp `def` with the next z order. */
    raise(def: TermDef): void;
    addTerminal(
        afterKey?: string,
        size?: { readonly columns?: number; rows?: number },
    ): TermDef | undefined;
    duplicateTerminal(key: string): TermDef | undefined;
    /** Launch a fresh window from a saved profile. */
    createFromProfile(profile: Profile): TermDef | undefined;
    /** Restart the window in place, keeping its key and placement. */
    restartTerminal(key: string): void;
    reopenClosed(): void;
    removeTerminal(key: string): void;
    tileAll(): void;
    closedCount(): number;
    /** The live layout as saved shapes, for a history snapshot. */
    layoutOf(): readonly SavedTerm[];
    /** Restore saved placements and windows (history undo/redo). */
    restoreLayout(saved: readonly SavedTerm[]): void;
};

export const toSpaceTerminal = (def: TermDef) => ({
    key: def.key,
    app: def.shell.app,
    // Rows are markup only: the host owns every position and size.
    snapshot: { idPrefix: def.key },
});

export const createTerms = (host: TermsHost): Terms => {
    const defs: TermDef[] = [];
    let zCounter = 0;
    let sessionMode: 'sim' | 'pty' = 'sim';
    let ptyShell: string | undefined;

    const makeDef = (opts: MakeDef): TermDef => {
        const { boot, worker, cwd, ...base } = opts;
        const isPty = sessionMode === 'pty';
        const shell: TermSession = isPty
            ? createPtySession(base.columns, base.rows, {
                  command: base.command,
                  args: base.args,
                  cwd,
                  sessionId: base.sessionId,
                  onSession: (id) => {
                      def.sessionId = id;
                      // The id lives in the workspace document: a reload
                      // reattaches this shell instead of opening another one.
                      wall.rememberSession(base.key, id);
                  },
                  onLost: () => {
                      wall.forgetSession(base.key);
                      host.status(`${def.title} session lost — relaunched`);
                  },
              })
            : createShellApp(base.key, base.columns, base.rows, {
                  boot,
                  worker: worker ?? false,
                  cwd,
                  onExit: () => removeTerminal(base.key),
              });
        const def: TermDef = {
            ...base,
            shell,
            kind: isPty ? 'pty' : 'sim',
            worker: worker ?? false,
            titleCustom: base.titleCustom ?? false,
            keyboardOpen: base.keyboardOpen ?? false,
            panelOpen: base.panelOpen ?? false,
            panelSide: base.panelSide ?? 'right',
            unread: false,
            lastOutputAt: Date.now(),
            z: ++zCounter,
        };
        return def;
    };

    /** A fresh window key: one past the highest `term-N` in play. */
    const freshTerm = (): { key: string; n: number } => {
        const highest = defs.reduce((max, def) => {
            const suffix = Number(/^term-(\d+)$/.exec(def.key)?.[1] ?? 0);
            return Math.max(max, suffix);
        }, defs.length);
        return { key: `term-${highest + 1}`, n: highest + 1 };
    };

    const defOf = (key: string): TermDef | undefined => defs.find((def) => def.key === key);

    /** Mount a fresh def in the space: register, wire its screen, focus it.
     * Returns false (and unregisters) when the space refuses the terminal. */
    const launch = (def: TermDef): boolean => {
        const space = host.space();
        if (!space) {
            def.shell.dispose();
            return false;
        }
        defs.push(def);
        if (!space.addTerminal(toSpaceTerminal(def))) {
            defs.splice(defs.indexOf(def), 1);
            def.shell.dispose();
            return false;
        }
        host.wireScreen(def);
        host.setFocused(def.key);
        host.syncChrome();
        host.saveLayout();
        return true;
    };

    /** A staggered new window from `base`, past `anchor` (or the last one). */
    const spawn = (
        base: Omit<MakeDef, 'offset'>,
        anchor: TermDef | undefined,
        noted: (def: TermDef) => string,
    ): TermDef | undefined => {
        const def = makeDef({
            ...base,
            offset: anchor ? [anchor.offset[0] + 90, anchor.offset[1] + 120] : [0, 0],
        });
        if (!launch(def)) return undefined;
        host.status(noted(def));
        return def;
    };

    const addTerminal = (
        afterKey?: string,
        size?: { readonly columns?: number; readonly rows?: number },
    ): TermDef | undefined => {
        const anchor = afterKey ? defOf(afterKey) : defs.at(-1);
        const { key, n } = freshTerm();
        return spawn(
            {
                key,
                title: `term ${n}`,
                columns: size?.columns ?? DEFAULT_COLUMNS,
                rows: size?.rows ?? DEFAULT_ROWS,
                scale: 1,
                boot: bootBanner(`terminal ${n}`),
                cwd: anchor?.shell.cwd?.(),
            },
            anchor,
            (def) => `added ${def.key} — typing there now, Esc releases`,
        );
    };

    /** Clone a terminal: its profile settings, staggered, focused, panel shut. */
    const duplicateTerminal = (key: string): TermDef | undefined => {
        const source = defOf(key);
        if (!source) return undefined;
        return spawn(
            duplicateSettingsOf(source, freshTerm().key, `${source.title} copy`),
            source,
            (def) => `duplicated ${source.title} — ${def.key} focused, typing there`,
        );
    };

    /** A fresh window from a saved profile: staggered, focused, panel shut. */
    const createFromProfile = (profile: Profile): TermDef | undefined => {
        const def = spawn(
            {
                ...profile,
                key: freshTerm().key,
                boot: bootBanner(profile.title),
            },
            defs.at(-1),
            (created) => `new ${created.key} from ${profile.title} — typing there now`,
        );
        if (def) host.fitTerminal(def.key);
        return def;
    };

    /** Closed windows, capturable for reopen (the saved-layout shape). */
    const closedStack: SavedTerm[] = [];

    /** Relaunch one saved window: the reopen and history's restore share it. */
    const reopenSaved = (closed: SavedTerm): TermDef | undefined => {
        const key = defOf(closed.key) ? freshTerm().key : closed.key;
        const def = makeDef({ ...closed, key, boot: bootBanner(closed.title) });
        if (!launch(def)) return undefined;
        // Restore after mounting: the app settles its restored lines into the
        // mounted frame (pre-mount settles are overwritten by the mount render).
        // Sim only; PTY reopen relaunches fresh in the captured cwd.
        if (def.kind === 'sim') def.shell.restore({ cwd: closed.cwd, lines: closed.lines });
        return def;
    };
    const reopenClosed = (): void => {
        if (!host.space()) return;
        const closed = closedStack.pop();
        if (!closed) {
            host.status('nothing to reopen');
            return;
        }
        const def = reopenSaved(closed);
        if (!def) {
            host.status(`could not reopen ${closed.title}`);
            return;
        }
        host.fitTerminal(def.key);
        host.status(
            `reopened ${def.title}${def.kind === 'pty' ? ' — scrollback starts fresh' : ''} — Ctrl+Shift+W closes again`,
        );
    };
    /** Apply a saved placement to a live window: geometry, grid and parking. */
    const applySaved = (def: TermDef, saved: SavedTerm): void => {
        const grid = def.columns !== saved.columns || def.rows !== saved.rows;
        def.offset = [saved.offset[0], saved.offset[1]];
        def.scale = saved.scale;
        def.columns = saved.columns;
        def.rows = saved.rows;
        def.panelOpen = saved.panelOpen ?? false;
        def.keyboardOpen = saved.keyboardOpen ?? false;
        if (saved.panelSide) def.panelSide = saved.panelSide;
        if (saved.panelOffset) def.panelOffset = [saved.panelOffset[0], saved.panelOffset[1]];
        else delete def.panelOffset;
        if (saved.keyboardOffset)
            def.keyboardOffset = [saved.keyboardOffset[0], saved.keyboardOffset[1]];
        else delete def.keyboardOffset;
        if (grid) host.space()?.resize(def.key, def.columns, def.rows);
    };
    const restoreLayout = (saved: readonly SavedTerm[]): void => {
        if (!host.space()) return;
        const keep = new Set(saved.map((entry) => entry.key));
        for (const def of [...defs]) if (!keep.has(def.key)) removeTerminal(def.key, false);
        for (const entry of saved) {
            const def = defOf(entry.key);
            if (def) applySaved(def, entry);
            else reopenSaved(entry);
        }
        host.syncChrome();
        host.saveLayout();
    };
    const removeTerminal = (key: string, capture = true): void => {
        const index = defs.findIndex((def) => def.key === key);
        const space = host.space();
        if (index < 0 || !space) return;
        const def = defs[index]!;
        const exited = def.shell.exited();
        // An accidental close is recoverable until the stack rolls over; a
        // program that exited on its own is gone for good.
        if (capture && !exited) {
            closedStack.push(savedTermOf(def));
            if (closedStack.length > 10) closedStack.shift();
        }
        // The captured reopen relaunches fresh: the killed session's id
        // would only buy a failed attach.
        wall.forgetSession(key);
        defs.splice(index, 1);
        def.shell.dispose();
        space.removeTerminal(key);
        host.onRemoved(key);
        if (capture) {
            if (exited) host.status(`${def.title} exited — window closed`);
            else if (def.shell.disconnected?.())
                host.status(`${def.title} disconnected — Ctrl+Shift+Z reopens it`);
            else if (def.shell.detached?.())
                host.status(`${def.title} detached — Ctrl+Shift+Z reopens it`);
        }
        host.syncChrome();
        host.saveLayout();
    };

    /** Restart in place: same key, title, grid and placement, a fresh session. */
    const restartTerminal = (key: string): void => {
        const def = defOf(key);
        if (!def) {
            host.status('nothing focused to restart');
            return;
        }
        const title = def.title;
        removeTerminal(key, false);
        const next = makeDef({
            ...duplicateSettingsOf(def, key, title),
            titleCustom: def.titleCustom,
            offset: def.offset,
        });
        if (!launch(next)) {
            host.status(`could not restart ${title}`);
            return;
        }
        host.fitTerminal(key);
        host.status(`restarted ${title} — fresh ${next.kind === 'pty' ? 'shell' : 'session'}`);
    };

    // ---------------------------------------------------------------------------
    // Tile arrangement

    /**
     * Arrange every window in a grid that fits the visible world region, so one
     * `tile` never needs a camera flight to be readable. All arithmetic is in
     * model units (cell metrics and node sizes); nothing is measured on screen.
     */
    const tileAll = (): void => {
        if (!defs.length) return host.status('no windows to tile');
        const view = host.viewport();
        if (!view?.extent) return;
        const pad = 12;
        const usableW = Math.max(1, view.extent.width - pad * 2);
        const usableH = Math.max(1, view.extent.height - pad * 2);
        const gap = 14;
        const columns = Math.max(1, Math.ceil(Math.sqrt(defs.length)));
        const rows = Math.max(1, Math.ceil(defs.length / columns));

        const cellW = usableW / columns;
        const cellH = usableH / rows;

        const left = view.center[0] - usableW / 2;
        const top = view.center[1] + usableH / 2;
        // One size for every window: a grid, not a mosaic. Cell scale stays per
        // terminal; the grid pitch is computed from the largest scale in play, so
        // every window fits its tile.
        const scale = Math.max(...defs.map((def) => def.scale));
        const uniformColumns = Math.max(12, Math.floor((cellW - gap * 2) / cellWidth(scale)));
        const uniformRows = Math.max(4, Math.floor((cellH - gap * 2) / cellHeight(scale)));
        defs.forEach((def, index) => {
            const column = index % columns;
            const row = Math.floor(index / columns);
            def.columns = uniformColumns;
            def.rows = uniformRows;
            const width = def.columns * cellWidth(def.scale);
            const height = def.rows * cellHeight(def.scale);
            const cellLeft = left + column * cellW + (cellW - width) / 2;
            const cellTop = top - row * cellH - (cellH - height) / 2;
            // World Y grows upward: the offset is the block's top-left corner.
            def.offset = [cellLeft, cellTop];
            host.space()?.resize(def.key, def.columns, def.rows);
        });
        host.relayout();
        host.saveLayout();
        host.status(`tiled ${defs.length} terminals`);
    };

    /** The host's shell name, when its health endpoint answers. */
    const probePty = async (): Promise<boolean> => {
        const endpoint = ptyEndpoint(location.search, location.origin);
        // A cold `pnpm run dev` starts the PTY host (tsx + node-pty) beside
        // Vite; the first probe can easily beat it. Retry briefly.
        for (let attempt = 0; attempt < 5; attempt += 1) {
            try {
                const res = await fetch(`${endpoint.http}/pty-health`, {
                    headers: ptyAuth(endpoint.token),
                    signal: AbortSignal.timeout(1200),
                });
                if (res.ok) {
                    const body = (await res.json().catch(() => undefined)) as
                        { shell?: unknown } | undefined;
                    ptyShell = typeof body?.shell === 'string' ? body.shell : undefined;
                    return true;
                }
            } catch {
                // Not up yet: retry below.
            }
            if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 350));
        }
        // A failed probe makes no claim about the shell: a stale answer would
        // keep naming a shell the host no longer confirms.
        ptyShell = undefined;
        return false;
    };

    return {
        defs,
        defOf,
        mode: () => sessionMode,
        ptyShell: () => ptyShell,
        probePty,
        useMode: (mode) => {
            sessionMode = mode;
        },
        makeDef,
        adoptInitial: (initial) => defs.push(...initial),
        raise: (def) => {
            def.z = ++zCounter;
        },
        addTerminal,
        duplicateTerminal,
        createFromProfile,
        restartTerminal,
        reopenClosed,
        removeTerminal,
        tileAll,
        closedCount: () => closedStack.length,
        layoutOf: () => defs.map(savedTermOf),
        restoreLayout,
    };
};
