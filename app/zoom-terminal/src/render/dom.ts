import type { RenderModel } from '@spacegraphjs/renderer';
import { terminalTuiColor, type TerminalTuiSnapshot } from 'spacegraphjs/terminal';
import { FONT_FAMILY, LEADING } from '../../../pi-repl/src/tui-render';
import type { Surface } from '../surfaces';

/**
 * The DOM content strategy: one matrix node per terminal surface, cached by its
 * snapshot and geometry. Glyphs are one text flow and cell backgrounds are
 * exact row-height rects under them, so nothing can seam at fractional zoom.
 * Geometry is read from the surface; the renderer never writes a rect.
 */
export type TerminalRenderSource = {
    snapshot(key: string): TerminalTuiSnapshot | undefined;
};

export type TerminalRender = {
    /** World matrix nodes for the visible terminal surfaces. */
    nodes(surfaces: readonly Surface[]): RenderModel['nodes'];
    /** The content changed: rebuild this surface on the next `nodes`. */
    invalidate(key: string): void;
    dispose(): void;
};

type Entry = {
    readonly snapshot: TerminalTuiSnapshot;
    readonly geometry: string;
    readonly node: RenderModel['nodes'][number];
};

const escapeHtml = (text: string): string =>
    text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

const geometryOf = (surface: Surface): string =>
    `${surface.columns}x${surface.rows}@${surface.cellW},${surface.cellH}` +
    `|${surface.opacity ?? ''}|${surface.contrast ?? ''}|${surface.tint ?? ''}`;

const placed = (
    node: RenderModel['nodes'][number],
    surface: Surface,
): RenderModel['nodes'][number] => {
    const { x, y, width, height } = surface.world;
    return {
        ...node,
        position: [x + width / 2, y + height / 2, 0],
        size: [width, height, 1],
    };
};

const matrixNode = (
    surface: Surface,
    snapshot: TerminalTuiSnapshot,
): RenderModel['nodes'][number] => {
    const columns = snapshot.columns;
    const rows = Math.max(1, snapshot.rows.length);
    const charW = surface.cellW;
    const lineH = surface.cellH;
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
            // Bleed right and down by half a world pixel: a later run or row
            // paints over it, so a fractional zoom cannot open a seam.
            if (bg)
                cells.push(
                    `<i style="left:${runLeft}px;top:${row.y * lineH}px;width:${runWidth + 0.5}px;height:${lineH + 0.5}px;background:${bg}"></i>`,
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
            runs.push(`<span${style ? ` style="${style}"` : ''}>${escapeHtml(run.text)}</span>`);
        }
        lines.push(runs.join(''));
    }
    return {
        id: `${surface.key}:screen`,
        kind: 'tui-screen',
        label: surface.label ?? surface.key,
        // The glyph layer is one pre text flow inside one node: no row box can
        // seam, alias or drift at fractional zoom.
        html:
            `<div class="zt-matrix" data-columns="${columns}" data-rows="${rows}">` +
            `<div class="zt-cells">${cells.join('')}</div>` +
            `<pre class="zt-text">${lines.join('\n')}</pre>` +
            `</div>`,
        position: [0, 0, 0],
        size: [1, 1, 1],
        interactive: true,
        shape: 'card',
        data: {
            useRawHtml: true,
            showControls: false,
            className: 'zt-matrix-node',
            // Opt out of HtmlNode's card minimums: the matrix is exactly its
            // own grid, and a clamped box would distort every cell.
            minWidth: 1,
            minHeight: 1,
            style: {
                // The node's own font family wins over the inherited one, so
                // the glyphs use the same advance the cell metrics measured.
                fontFamily: FONT_FAMILY,
                borderRadius: '0',
                overflow: 'hidden',
                background: surface.tint ?? '#16191d',
                fontSize: `${surface.scale}em`,
                lineHeight: `${LEADING * (surface.leading ?? 1)}`,
                ...(surface.opacity !== undefined ? { opacity: String(surface.opacity) } : {}),
                ...(surface.contrast !== undefined
                    ? { filter: `contrast(${surface.contrast})` }
                    : {}),
            },
        },
    };
};

export const mountDomRender = (source: TerminalRenderSource): TerminalRender => {
    const entries = new Map<string, Entry>();

    return {
        nodes: (surfaces) => {
            const live = new Set(surfaces.map((surface) => surface.key));
            for (const key of entries.keys()) if (!live.has(key)) entries.delete(key);
            return surfaces.flatMap((surface) => {
                if (surface.kind !== 'terminal' || surface.home !== 'world') return [];
                const snapshot = source.snapshot(surface.key);
                if (!snapshot?.rows.length) return [];
                const geometry = geometryOf(surface);
                const cached = entries.get(surface.key);
                const node =
                    cached && cached.snapshot === snapshot && cached.geometry === geometry
                        ? cached.node
                        : matrixNode(surface, snapshot);
                entries.set(surface.key, { snapshot, geometry, node });
                return [placed(node, surface)];
            });
        },
        invalidate: (key) => {
            entries.delete(key);
        },
        dispose: () => entries.clear(),
    };
};
