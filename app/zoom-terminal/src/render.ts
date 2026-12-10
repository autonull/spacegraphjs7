import type { RenderModel, RenderNode } from '@spacegraphjs/renderer';
import { terminalTuiColor, type TerminalTuiSnapshot } from 'spacegraphjs/terminal';
import { advanceEm, EM, FONT_FAMILY, LEADING } from '../../pi-repl/src/tui-render';
import { escapeHtml, urlRuns } from './text';
import { SURFACE } from './util';

/**
 * Projection: the host's terminal definitions + snapshots become the graph
 * model — one matrix node per terminal (see matrixNode) plus whatever extra
 * nodes/edges the host contributes (satellites, keyboards, notes). The host
 * owns offsets and the live def list; this module owns the markup and the
 * stacking order, and fills `worldRects` with each matrix's model bounds.
 */

export type ProjectionDef = {
    readonly key: string;
    readonly title: string;
    readonly scale: number;
    readonly offset: readonly [number, number];
    /** Raise-on-focus stacking: higher projects and hit-tests above. */
    readonly z: number;
};

export type WorldRect = { x: number; y: number; width: number; height: number };

export type ProjectionHost<Def extends ProjectionDef> = {
    defs(): readonly Def[];
    snapshotOf(key: string): TerminalTuiSnapshot | undefined;
    extraNodes(defs: readonly Def[]): RenderModel['nodes'];
    extraEdges(defs: readonly Def[]): RenderModel['edges'];
    /** Model-space bounds per terminal, filled by each projection. */
    worldRects: Map<string, WorldRect>;
};

export const cellWidth = (scale: number): number => scale * advanceEm() * EM;
export const cellHeight = (scale: number): number => scale * LEADING * EM;

/** One run's markup: styled spans, with `http(s)://…` runs as real links. */
const linkedRunHtml = (text: string, style: string): string => {
    const span = (part: string): string =>
        `<span${style ? ` style="${style}"` : ''}>${escapeHtml(part)}</span>`;
    const urls = urlRuns(text);
    if (!urls.length) return span(text);
    let html = '';
    let at = 0;
    for (const url of urls) {
        html += span(text.slice(at, url.start));
        html +=
            `<span${style ? ` style="${style}"` : ''}>` +
            `<a href="${escapeHtml(url.text)}" target="_blank" rel="noopener">${escapeHtml(url.text)}</a></span>`;
        at = url.end;
    }
    return html + span(text.slice(at));
};

/**
 * One node per terminal: glyphs in one text flow, cell backgrounds as exact
 * row-height rects under them. An inline background stops at the font box and
 * leaves a gap between rows; these rects are the line pitch exactly.
 */
const matrixNode = (
    def: ProjectionDef,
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
    const cells: string[] = [];
    const lines: string[] = [];
    for (const row of snapshot.rows) {
        const runs: string[] = [];
        for (const run of row.runs) {
            const inverse = run.cell.inverse;
            const bg =
                terminalTuiColor(inverse ? run.cell.fg : run.cell.bg) ??
                (inverse ? 'var(--tg-fg)' : undefined);
            const runLeft = run.start * charW;
            const runWidth = (run.end - run.start) * charW;
            if (bg)
                cells.push(
                    `<i style="left:${runLeft}px;top:${row.y * lineH}px;width:${runWidth}px;height:${lineH}px;background:${bg}"></i>`,
                );
            if (run.cursor)
                cells.push(
                    `<i class="zt-cell-cursor" style="left:${runLeft}px;top:${row.y * lineH}px;width:${charW}px;height:${lineH}px"></i>`,
                );
            if (run.graphic) {
                runs.push(' '.repeat(run.end - run.start));
                continue;
            }
            const fg =
                terminalTuiColor(inverse ? run.cell.bg : run.cell.fg) ??
                (inverse ? 'var(--tg-bg)' : undefined);
            const style = [
                fg ? `color:${fg}` : undefined,
                run.cell.bold ? 'font-weight:700' : undefined,
                run.cell.dim ? 'opacity:.7' : undefined,
                run.cell.italic ? 'font-style:italic' : undefined,
                run.cell.underline ? 'text-decoration:underline' : undefined,
                run.cell.strikethrough ? 'text-decoration:line-through' : undefined,
            ]
                .filter(Boolean)
                .join(';');
            runs.push(linkedRunHtml(run.text, style));
        }
        lines.push(runs.join(''));
    }
    return {
        id: `${def.key}:screen`,
        kind: 'tui-screen',
        label: def.title,
        // The glyph layer is one pre text flow inside one node: no row box can
        // seam, alias or drift at fractional zoom.
        html:
            `<div class="zt-matrix" data-columns="${columns}" data-rows="${rows}">` +
            `<div class="zt-cells">${cells.join('')}</div>` +
            `<pre class="zt-text">${lines.join('\n')}</pre>` +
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
                fontFamily: FONT_FAMILY,
                // Font size is the terminal's own em, independent of its grid.
                fontSize: `${def.scale}em`,
                lineHeight: `${LEADING}`,
            },
        },
    };
};

export const mountProjection = <Def extends ProjectionDef>(host: ProjectionHost<Def>) => ({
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
