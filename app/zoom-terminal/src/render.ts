import type { RenderModel, RenderNode } from '@spacegraphjs/renderer';
import {
    TERMINAL_FONT_FAMILY,
    TERMINAL_LEADING,
    terminalAdvanceEm,
    terminalEm,
    terminalTuiMatrixHTML,
    type TerminalTuiSnapshot,
} from 'spacegraphjs/terminal';
import type { TermDef } from './layout';
import { SURFACE } from './theme';

/**
 * Projection: the host's terminal definitions + snapshots become the graph
 * model — one matrix node per terminal (see matrixNode) plus whatever extra
 * nodes/edges the host contributes (satellites, keyboards, notes). The host
 * owns offsets and the live def list; this module owns the markup and the
 * stacking order, and fills `worldRects` with each matrix's model bounds.
 */

export type WorldRect = { x: number; y: number; width: number; height: number };

export type ProjectionHost = {
    defs(): readonly TermDef[];
    snapshotOf(key: string): TerminalTuiSnapshot | undefined;
    extraNodes(defs: readonly TermDef[]): RenderModel['nodes'];
    extraEdges(defs: readonly TermDef[]): RenderModel['edges'];
    /** Model-space bounds per terminal, filled by each projection. */
    worldRects: Map<string, WorldRect>;
};

export const cellWidth = (scale: number): number => scale * terminalAdvanceEm() * terminalEm();
export const cellHeight = (scale: number): number => scale * TERMINAL_LEADING * terminalEm();

/**
 * One node per terminal: the library matrix (one text flow, cell backgrounds
 * as exact row-height rects) in this host's wrapper, which carries the grid
 * dimensions the host measures by.
 */
const matrixNode = (
    def: TermDef,
    snapshot: TerminalTuiSnapshot,
    worldRects: Map<string, WorldRect>,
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
        // The glyph layer is one pre text flow inside one node: no row box can
        // seam, alias or drift at fractional zoom.
        html:
            `<div class="zt-matrix" data-columns="${columns}" data-rows="${rows}">` +
            terminalTuiMatrixHTML(snapshot, {
                cellWidth: charW,
                cellHeight: lineH,
                linkBareUrls: true,
            }) +
            `</div>`,
        position: [left + width / 2, top - height / 2, 0],
        size: [width, height, 1],
        interactive: true,
        shape: 'card',
        data: {
            useRawHtml: true,
            showControls: false,
            // The frame/metaframe chrome is this host's hover language;
            // the core hover overlay would duplicate it (with buttons).
            metaWidget: false,
            className: 'zt-matrix-node',
            // Opt out of HtmlNode's card minimums: the matrix is exactly its
            // own grid, and a clamped box would distort every cell.
            minWidth: 1,
            minHeight: 1,
            style: {
                borderRadius: '0',
                overflow: 'hidden',
                background: SURFACE.card,
                // Monospace compounds with the grid maths: cellWidth() measures
                // this stack, so the node must render in exactly it.
                fontFamily: TERMINAL_FONT_FAMILY,
                // Font size is the terminal's own em, independent of its grid.
                fontSize: `${def.scale}em`,
                lineHeight: `${TERMINAL_LEADING}`,
            },
        },
    };
};

export const mountProjection = (host: ProjectionHost) => ({
    project: (): RenderModel => {
        host.worldRects.clear();
        const nodes: RenderNode[] = [];
        // Matrix nodes bottom-to-top, so the raised window paints (and
        // hit-tests in the renderer's own order) above neighbours.
        for (const def of [...host.defs()].sort((a, b) => a.z - b.z)) {
            const snapshot = host.snapshotOf(def.key);
            if (snapshot?.rows.length) nodes.push(matrixNode(def, snapshot, host.worldRects));
        }
        nodes.push(...host.extraNodes(host.defs()));
        return { nodes, edges: host.extraEdges(host.defs()) };
    },
});
