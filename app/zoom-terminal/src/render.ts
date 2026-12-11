import type { RenderModel, RenderNode } from '@spacegraphjs/renderer';
import {
    TERMINAL_FONT_FAMILY,
    TERMINAL_LEADING,
    terminalAdvanceEm,
    terminalEm,
    terminalTuiMatrixRuns,
    type TerminalLinkRange,
    type TerminalTuiSnapshot,
} from 'spacegraphjs/terminal';
import type { TermDef } from './layout';
import { SURFACE } from './theme';

/**
 * Projection: the host's terminal definitions + snapshots become the graph
 * model — one matrix node per terminal (see matrixNode) plus whatever extra
 * nodes/edges the host contributes (satellites, keyboards, notes). The host
 * owns offsets and the live def list; this module owns the glyph runs and the
 * stacking order, and fills `worldRects` with each matrix's model bounds.
 */

export type WorldRect = { x: number; y: number; width: number; height: number };

export type ProjectionHost = {
    defs(): readonly TermDef[];
    snapshotOf(key: string): TerminalTuiSnapshot | undefined;
    extraNodes(defs: readonly TermDef[]): RenderModel['nodes'];
    extraEdges(defs: readonly TermDef[]): RenderModel['edges'];
    /** The focused window's key (its screen draws the accent hairline). */
    focusedKey(): string | undefined;
    /** The bare-URL range under the pointer in this window, if any. */
    hoverLinkOf(key: string): TerminalLinkRange | null;
    /** Model-space bounds per terminal, filled by each projection. */
    worldRects: Map<string, WorldRect>;
};

export const cellWidth = (scale: number): number => scale * terminalAdvanceEm() * terminalEm();
export const cellHeight = (scale: number): number => scale * TERMINAL_LEADING * terminalEm();

/**
 * One node per terminal: the library glyph runs (coalesced by style, bare
 * URLs split into link segments) drawn by the native terminal screen node
 * as one canvas texture over exact cell rects — no row boxes, so nothing
 * can seam at fractional zoom. Metrics are the grid's own: cell w/h and the
 * font em, all world units; the wrapper dimensions the host measures by
 * live in `worldRects`.
 */
const matrixNode = (
    def: TermDef,
    snapshot: TerminalTuiSnapshot,
    worldRects: Map<string, WorldRect>,
    host: Pick<ProjectionHost, 'focusedKey' | 'hoverLinkOf'>,
    // Stack rank (0 = bottom): each window owns a 1-unit z band — frame at
    // rank, screen plane at rank + 0.5 (+0.2 local), satellites at +0.9 — so
    // raise-on-focus restacks the whole window, head included.
    rank: number,
): RenderModel['nodes'][number] => {
    const columns = snapshot.columns;
    const rows = Math.max(1, snapshot.rows.length);
    const charW = cellWidth(def.scale);
    const lineH = cellHeight(def.scale);
    const width = columns * charW;
    const height = rows * lineH;
    const [left, top] = def.offset;
    worldRects.set(def.key, { x: left, y: top - height, width, height });
    return {
        id: `${def.key}:screen`,
        kind: 'tui-screen',
        label: def.title,
        position: [left + width / 2, top - height / 2, rank + 0.5],
        size: [width, height, 1],
        interactive: true,
        shape: 'card',
        affordances: ['select'],
        data: {
            cellWidth: charW,
            cellHeight: lineH,
            // Font size is the terminal's own em, independent of its grid.
            fontSize: def.scale * terminalEm(),
            fontFamily: TERMINAL_FONT_FAMILY,
            background: SURFACE.card,
            foreground: SURFACE.text,
            colors: { accent: SURFACE.accent, line: SURFACE.line },
            focused: host.focusedKey() === def.key,
            fingerprint: snapshot.fingerprint,
            hoverLink: host.hoverLinkOf(def.key),
            rows: terminalTuiMatrixRuns(snapshot, { linkBareUrls: true }),
        },
    };
};

export const mountProjection = (host: ProjectionHost) => ({
    project: (): RenderModel => {
        host.worldRects.clear();
        const nodes: RenderNode[] = [];
        // Matrix nodes bottom-to-top, each in its rank band (see matrixNode).
        [...host.defs()]
            .sort((a, b) => a.z - b.z)
            .forEach((def, rank) => {
                const snapshot = host.snapshotOf(def.key);
                if (snapshot?.rows.length)
                    nodes.push(matrixNode(def, snapshot, host.worldRects, host, rank));
            });
        nodes.push(...host.extraNodes(host.defs()));
        return { nodes, edges: host.extraEdges(host.defs()) };
    },
});
