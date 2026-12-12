import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import type { TermDef } from './layout';

/**
 * Host seams: the narrow groups each module takes instead of re-declaring
 * its slice of `main.ts`. A module intersects the groups it reads; the host
 * stays the one owner of the live space, focus, chrome and persistence.
 * Groups stay independent — a caller that only reports status does not have
 * to lend the space — and a group lands with its first consumer, not before.
 */

/** Live window definitions, in stacking order, plus key lookup. */
export type DefSeam = {
    defs(): readonly TermDef[];
    defOf(key: string): TermDef | undefined;
};

/** The status line: one report per action, never two. */
export type StatusSeam = { status(text: string): void };

/** The live terminal space: sessions, snapshots and screens. */
export type SpaceSeam = { space(): TerminalTuiSpaceController | undefined };

/** Re-project the model (canvas nodes and edges). */
export type ProjectionSeam = { reproject(): void };
