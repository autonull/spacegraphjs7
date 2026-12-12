import type { RendererViewport } from '@spacegraphjs/renderer';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import { createShellApp } from './shell-app';
import { createPtySession } from './pty-app';
import type { TermSession } from './session';
import { savedTermOf, bootBanner, type MakeDef, type SavedTerm, type TermDef } from './layout';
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
    /** PTY-first probe of the host health endpoint; true when it answered. */
    probePty(enabled: boolean): Promise<boolean>;
    makeDef(opts: MakeDef): TermDef;
    adoptInitial(initial: readonly TermDef[]): void;
    /** Pre-space wait for initial PTY sessions; failures swap to sim. */
    awaitInitialReady(): Promise<void>;
    /** Raise-on-focus stacking: stamp `def` with the next z order. */
    raise(def: TermDef): void;
    addTerminal(
        afterKey?: string,
        size?: { readonly columns?: number; rows?: number },
    ): TermDef | undefined;
    duplicateTerminal(key: string): TermDef | undefined;
    reopenClosed(): void;
    removeTerminal(key: string): void;
    tileAll(): void;
    closedCount(): number;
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
    const pendingReady = new Map<string, Promise<boolean>>();

    const makeSimSession = (
        key: string,
        columns: number,
        rows: number,
        boot: readonly string[],
        worker = false,
    ): TermSession =>
        createShellApp(key, columns, rows, {
            boot,
            worker,
            onExit: () => removeTerminal(key),
        });

    const makeDef = (opts: MakeDef): TermDef => {
        const { boot, worker, cwd, ...base } = opts;
        const isPty = sessionMode === 'pty';
        let shell: TermSession;
        if (isPty) {
            const pty = createPtySession(base.columns, base.rows, {
                command: base.command,
                args: base.args,
                cwd,
            });
            pendingReady.set(base.key, pty.ready);
            shell = pty;
        } else {
            shell = makeSimSession(base.key, base.columns, base.rows, boot, worker ?? false);
        }
        return {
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
    };

    /** Swap a failed PTY session for the simulated shell (pre-space at boot, live after). */
    const swapToSim = (def: TermDef): void => {
        def.shell.dispose();
        def.kind = 'sim';
        def.shell = makeSimSession(def.key, def.columns, def.rows, bootBanner(def.title));
    };

    /** The highest `term-N` in play, so a new window never reuses a live key. */
    const nextTermNumber = (): number =>
        defs.reduce((max, def) => {
            const suffix = /^term-(\d+)$/.exec(def.key)?.[1];
            return suffix ? Math.max(max, Number(suffix)) : max;
        }, defs.length);

    /** A fresh window number and key: one past the highest `term-N` in play. */
    const freshTerm = (): { key: string; n: number } => {
        const n = nextTermNumber() + 1;
        return { key: `term-${n}`, n };
    };

    const defOf = (key: string): TermDef | undefined => defs.find((def) => def.key === key);

    /** A pending ready promise, consumed once; undefined when there is none. */
    const takeReady = (key: string): Promise<boolean> | undefined => {
        const ready = pendingReady.get(key);
        pendingReady.delete(key);
        return ready;
    };

    /** A readiness answer, or false when the PTY host has not answered in time. */
    const withinReady = (ready: Promise<boolean>): Promise<boolean> =>
        Promise.race([
            ready,
            new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000)),
        ]);

    /** A PTY session that never came up swaps to the simulated shell. */
    const adoptReady = (def: TermDef): void => {
        const ready = takeReady(def.key);
        if (!ready) return;
        void ready.then((ok) => {
            const live = defOf(def.key);
            const space = host.space();
            if (!ok && live && space) {
                swapToSim(live);
                space.removeTerminal(def.key);
                space.addTerminal(toSpaceTerminal(live));
                // The replacement session needs its own screen wiring: the PTY
                // session's listeners died with its transport.
                host.wireScreen(live);
                host.status(`${def.key}: pty host unreachable — simulated shell instead`);
            }
        });
    };

    /** Mount a fresh def in the space: register, wire its screen, focus it.
     * Returns false (and unregisters) when the space refuses the terminal. */
    const launch = (def: TermDef): boolean => {
        const space = host.space();
        if (!space) return false;
        defs.push(def);
        if (!space.addTerminal(toSpaceTerminal(def))) {
            defs.splice(defs.indexOf(def), 1);
            return false;
        }
        host.wireScreen(def);
        adoptReady(def);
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

    /** Clone a terminal: same cwd/grid/font/side, staggered, focused, panel shut. */
    const duplicateTerminal = (key: string): TermDef | undefined => {
        const source = defOf(key);
        if (!source) return undefined;
        return spawn(
            {
                key: freshTerm().key,
                title: `${source.title} copy`,
                columns: source.columns,
                rows: source.rows,
                scale: source.scale,
                boot: bootBanner(`${source.title} copy`),
                command: source.command,
                args: source.args,
                titleCustom: true,
                cwd: source.shell.cwd?.(),
                panelSide: source.panelSide,
            },
            source,
            (def) => `duplicated ${source.title} — ${def.key} focused, typing there`,
        );
    };

    /** Closed windows, capturable for reopen (the saved-layout shape). */
    const closedStack: SavedTerm[] = [];

    const reopenClosed = (): void => {
        if (!host.space()) return;
        const closed = closedStack.pop();
        if (!closed) {
            host.status('nothing to reopen');
            return;
        }
        const key = defOf(closed.key) ? freshTerm().key : closed.key;
        const def = makeDef({ ...closed, key, boot: bootBanner(closed.title) });
        if (!launch(def)) {
            host.status(`could not reopen ${closed.title}`);
            return;
        }
        // Restore after mounting: the app settles its restored lines into the
        // mounted frame (pre-mount settles are overwritten by the mount render).
        // Sim only; PTY reopen relaunches fresh in the captured cwd.
        if (def.kind === 'sim') def.shell.restore({ cwd: closed.cwd, lines: closed.lines });
        host.fitTerminal(key);
        host.status(
            `reopened ${def.title}${def.kind === 'pty' ? ' — scrollback starts fresh' : ''} — Ctrl+Shift+W closes again`,
        );
    };
    const removeTerminal = (key: string): void => {
        const index = defs.findIndex((def) => def.key === key);
        const space = host.space();
        if (index < 0 || !space) return;
        const def = defs[index]!;
        const exited = def.shell.exited();
        // An accidental close is recoverable until the stack rolls over; a
        // program that exited on its own is gone for good.
        if (!exited) {
            closedStack.push(savedTermOf(def));
            if (closedStack.length > 10) closedStack.shift();
        }
        defs.splice(index, 1);
        def.shell.dispose();
        space.removeTerminal(key);
        host.onRemoved(key);
        if (exited) host.status(`${def.title} exited — window closed`);
        else if (def.shell.disconnected?.())
            host.status(`${def.title} disconnected — Ctrl+Shift+Z reopens it`);
        host.syncChrome();
        host.saveLayout();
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

    const probePty = async (enabled: boolean): Promise<boolean> => {
        if (!enabled) return false;
        sessionMode = 'pty';
        // A cold `pnpm run dev` starts the PTY host (tsx + node-pty) beside
        // Vite; the first probe can easily beat it. Retry briefly instead of
        // silently falling back to simulated shells.
        for (let attempt = 0; attempt < 5; attempt += 1) {
            try {
                const res = await fetch('/pty-health', { signal: AbortSignal.timeout(1200) });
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
        sessionMode = 'sim';
        return false;
    };

    const awaitInitialReady = async (): Promise<void> => {
        if (sessionMode !== 'pty') return;
        await Promise.all(
            defs.map(async (def) => {
                const ready = takeReady(def.key);
                if (!ready) return;
                if (!(await withinReady(ready))) swapToSim(def);
            }),
        );
    };

    return {
        defs,
        defOf,
        mode: () => sessionMode,
        ptyShell: () => ptyShell,
        probePty,
        makeDef,
        adoptInitial: (initial) => defs.push(...initial),
        awaitInitialReady,
        raise: (def) => {
            def.z = ++zCounter;
        },
        addTerminal,
        duplicateTerminal,
        reopenClosed,
        removeTerminal,
        tileAll,
        closedCount: () => closedStack.length,
    };
};
