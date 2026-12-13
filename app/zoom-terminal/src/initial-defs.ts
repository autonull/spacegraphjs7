import { bootBanner, loadSaved, seedDefs, type MakeDef, type TermDef } from './layout';
import { wall, type SavedTerm } from './workspace';

type InitialDefsHost = {
    makeDef(opts: MakeDef): TermDef;
    /** URL program override for the first window (`?program` / `?args`). */
    readonly program?: string;
    readonly args?: readonly string[];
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
        const command = entry.command ?? (index === 0 ? program : undefined);
        const def = makeDef({
            ...entry,
            boot: 'boot' in entry ? entry.boot : bootBanner(entry.title),
            command,
            args: entry.args ?? (index === 0 ? args : undefined),
            // A reload reattaches the host session recorded beside the
            // layout; a URL program asks for a new shell instead.
            sessionId: command === entry.command ? wall.sessionOf(entry.key) : undefined,
        });
        if (saved?.length && def.kind === 'sim')
            def.shell.restore({
                cwd: entry.cwd,
                lines: 'lines' in entry ? entry.lines : undefined,
            });
        return def;
    });
