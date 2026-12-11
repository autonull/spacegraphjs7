import {
    bootBanner,
    loadSaved,
    seedDefs,
    type MakeDef,
    type SavedTerm,
    type TermDef,
} from './layout';

/** The URL program override for the first window (`?program` / `?args`). */
export type InitialProgram = {
    readonly program?: string;
    readonly args?: readonly string[];
};

export type InitialDefsHost = InitialProgram & {
    makeDef(opts: MakeDef): TermDef;
    /** Saved layout override (mainly tests); defaults to the stored v2 value. */
    saved?: SavedTerm[];
};

/**
 * Boot definitions: the saved layout when it has entries, else the seed
 * windows. The first window can run a custom program from the URL. A saved
 * sim window restores its scrollback; a PTY relaunches fresh in its cwd
 * (`restore()` is a no-op there).
 */
export const initialDefs = ({
    makeDef,
    saved = loadSaved(),
    program,
    args,
}: InitialDefsHost): TermDef[] =>
    (saved?.length ? saved : seedDefs()).map((entry, index) => {
        const def = makeDef({
            ...entry,
            boot: 'boot' in entry ? entry.boot : bootBanner(entry.title),
            command: entry.command ?? (index === 0 ? program : undefined),
            args: entry.args ?? (index === 0 ? args : undefined),
        });
        if (saved?.length && def.kind === 'sim')
            def.shell.restore({
                cwd: entry.cwd,
                lines: 'lines' in entry ? entry.lines : undefined,
            });
        return def;
    });
