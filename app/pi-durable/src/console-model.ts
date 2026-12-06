import {
    escapeHtml,
    type RenderEdge,
    type RenderModel,
    type RenderNode,
} from '@spacegraphjs/renderer';
import { applyModelEmphasis, mappingFor } from 'spacegraphjs/salience';
import {
    terminalChapterTargets,
    terminalChapters,
    terminalColumns,
    terminalLineHTML,
    terminalMatchFlags,
    terminalGaps,
    terminalOrder,
    terminalPlace,
    terminalOverlays,
    terminalOverlayGaps,
    terminalPromptHTML,
    terminalRangeIDs,
    terminalEdges,
    terminalFocusWeights,
    terminalGroup,
    terminalSlots,
    terminalTokens,
    terminalWrapRows,
    type TerminalGlyphs,
    type TerminalGrid,
    type TerminalLine,
    type TerminalLineChrome,
    type TerminalLensTarget,
    type TerminalPresentation,
    type TerminalProjectionContext,
    type TerminalRange,
} from 'spacegraphjs/terminal';
const DIM_MAPPING = mappingFor(['opacity', 'glow'], { opacity: [0.35, 1] });

export type ConsoleModelState = {
    readonly grid: TerminalGrid;
    readonly glyphs: TerminalGlyphs;
    readonly lines: readonly TerminalLine[];
    readonly selection?: TerminalRange;
    /** Controller cache; falls back to rebuilding the order for standalone callers. */
    readonly index?: ReadonlyMap<string, number>;
    readonly direction?: 'ltr' | 'rtl';
    /** Distinct prompt node id when multiple consoles share one scene. */
    readonly promptID?: string;
    readonly detailMode: 'inline' | 'popup' | 'rail';
    readonly presentation?: TerminalPresentation;
    readonly dimNonMatches?: boolean;
    /** Zoom-derived ladder band; used only when `presentation.zoomLOD` is set. */
    readonly lod?: string;
    /** Followed line, used as the focus centre for dimming. */
    readonly focusID?: string;
    /** Lens target to frame as a structural group when graph projection is enabled. */
    readonly graphTarget?: TerminalLensTarget;
    readonly edges?: boolean;
    readonly chapterFrames?: boolean;
    /** Set of line IDs that are folded (have hidden subgraph content). */
    readonly foldedLines?: ReadonlySet<string>;
    /** Set of line IDs that have attachable subgraph content. */
    readonly expandableLines?: ReadonlySet<string>;
};

const lineStatus = (status: string): RenderNode['status'] =>
    status === 'failed' || status === 'error'
        ? 'error'
        : ['pending', 'sleeping', 'waiting', 'running'].includes(status)
          ? 'warning'
          : status === 'complete'
            ? 'success'
            : 'neutral';

/** Project a terminal window into the renderer model without touching host kernel state. */
export const consoleModel = (
    {
        visible,
        order,
        overlays,
        band,
        lines: committed,
        matches,
        presentation,
        selection,
    }: TerminalProjectionContext,
    state: ConsoleModelState,
): RenderModel => {
    const { grid, glyphs, lines } = state;
    const flags = presentation ?? state.presentation;
    const projected = selection?.lines ?? visible;
    const rangesByLine = terminalMatchFlags(committed, matches ?? []);
    const index = state.index ?? terminalOrder(lines);
    const selected = state.selection
        ? new Set(terminalRangeIDs(state.selection, index))
        : new Set<string>();
    const revealedBand = state.lod ?? band;
    const revealed = terminalOverlays(overlays, {
        band: revealedBand,
        selected,
    });
    type Carrier = {
        readonly kind: 'detail' | 'grow';
        readonly html: string;
        readonly height: number;
        readonly count: number;
    };
    const expansions = new Map<string, Carrier[]>();
    for (const entry of revealed) {
        const html = entry.node?.data?.['html'];
        const kind = entry.id.startsWith('detail-')
            ? 'detail'
            : entry.id.startsWith('grow-')
              ? 'grow'
              : undefined;
        if (!kind || !html) continue;
        const height = Number(entry.node?.data?.['height']);
        const fieldCount = Number(entry.node?.data?.['fieldCount']);
        const carriers = expansions.get(entry.lineID) ?? [];
        carriers.push({
            kind,
            html: String(html),
            height: Number.isFinite(height) ? height : grid.lineHeight * 2,
            count: Number.isFinite(fieldCount) ? fieldCount : 0,
        });
        expansions.set(entry.lineID, carriers);
    }
    const nearDetail = !flags?.zoomLOD || !state.lod || !['dot', 'glyph'].includes(state.lod);
    const carrierExtra = (carrier: Carrier): number => {
        const cap = carrier.kind === 'grow' ? 8 : 6;
        const full = Math.min(
            Math.max(Math.round(carrier.height), grid.lineHeight * 2),
            grid.lineHeight * cap,
        );
        return nearDetail ? full : grid.lineHeight * 2;
    };
    const extraFor = (id: string): number =>
        (expansions.get(id) ?? []).reduce((sum, carrier) => sum + carrierExtra(carrier), 0);
    const gapUnits = new Map<string, number>();
    for (const gap of terminalOverlayGaps(revealed, 3))
        gapUnits.set(gap.after, (gapUnits.get(gap.after) ?? 0) + gap.lines);
    for (const id of expansions.keys())
        gapUnits.set(id, (gapUnits.get(id) ?? 0) + extraFor(id) / grid.lineHeight);
    const offsets = terminalGaps(
        order,
        [...gapUnits].map(([after, lines]) => ({ after, lines })),
        grid.lineHeight,
    );
    const lineWidth = grid.maxWidth;
    const layout = terminalPlace(visible, grid, {
        width: lineWidth,
        rowGap: 4,
        trimGutter: true,
    });
    const lineNodes: RenderNode[] = projected.map((entry) => {
        const placement = layout.placements.get(entry.id)!;
        const [width, height] = placement.size;
        const extra = extraFor(entry.id);
        const ranges = flags?.highlightMatches ? (rangesByLine.get(entry.id) ?? []) : [];
        const number = (index.get(entry.id) ?? 0) + 1;
        const source = entry.at === undefined ? undefined : new Date(entry.at).toISOString();
        const tokens = flags?.inlineTokens ? terminalTokens(entry.text) : [];
        const chrome: TerminalLineChrome = {
            ...(flags?.lineNumbers ? { lineNumber: number } : {}),
            ...(flags?.sourceStamp && source ? { source } : {}),
            ...(flags?.wrap
                ? { rows: terminalWrapRows(entry.text, terminalColumns(grid, placement.octave)) }
                : {}),
        };
        const carriers = expansions.get(entry.id) ?? [];
        const carrierAttrs = [
            carriers.some((carrier) => carrier.kind === 'detail') ? 'data-expanded="true"' : '',
            carriers.some((carrier) => carrier.kind === 'grow') ? 'data-grown="true"' : '',
        ]
            .filter(Boolean)
            .join(' ');
        const isFolded = state.foldedLines?.has(entry.id) ?? false;
        const isExpandable = state.expandableLines?.has(entry.id) ?? false;
        const foldAttrs = [
            isExpandable ? `data-foldable="true"` : '',
            isFolded ? `data-folded="true"` : '',
            isExpandable && !isFolded ? `data-expanded="true"` : '',
        ]
            .filter(Boolean)
            .join(' ');
        const attrs = `data-selected="${selected.has(entry.id)}" data-kind="${escapeHtml(
            entry.kind,
        )}" data-status="${escapeHtml(entry.status)}" data-role="${escapeHtml(entry.role ?? '')}"${
            flags?.zoomLOD && state.lod ? ` data-lod="${escapeHtml(state.lod)}"` : ''
        }${flags?.lineNumbers ? ` data-line-no="${number}"` : ''}${
            chrome.source ? ` data-source="${escapeHtml(chrome.source)}"` : ''
        }${carrierAttrs ? ` ${carrierAttrs}` : ''}${foldAttrs ? ` ${foldAttrs}` : ''}`;
        const className = `sg-terminal-line${flags?.wrap ? ' sg-terminal-wrap' : ''}${
            flags?.reflow ? ' sg-terminal-reflow' : ''
        }`;
        const strips = carriers
            .map((carrier) => {
                const unit = carrierExtra(carrier);
                const label = carrier.kind === 'detail' ? `${carrier.count} facts` : 'links';
                const name = carrier.kind === 'grow' ? 'grown' : carrier.kind;
                return `<div class="tg-node-${name}" style="height:${unit}px"><span class="tg-node-count">${label}</span>${carrier.html}</div>`;
            })
            .join('');
        const expansionHTML = strips
            ? `<div class="tg-node-expansions" style="height:${extra}px">${strips}</div>`
            : '';
        const lineHTML = terminalLineHTML(entry, glyphs, {
            direction: state.direction,
            matches: ranges,
            band: flags?.zoomLOD ? state.lod : undefined,
            chrome,
            tokens,
        });
        // Inject fold button and drag handle into the gutter for foldable lines
        let finalLineHTML = lineHTML;
        if (isExpandable) {
            const foldButton = `<button class="tg-fold-btn" data-fold-target="${escapeHtml(entry.id)}" aria-label="${isFolded ? 'Expand' : 'Collapse'} subgraph" tabindex="-1">${isFolded ? '▸' : '▾'}</button>`;
            const dragHandle = `<span class="tg-drag-handle" draggable="true" data-drag-line="${escapeHtml(entry.id)}" title="Drag to pull the subgraph into the canvas" aria-hidden="true">⠿</span>`;
            finalLineHTML = lineHTML.replace(
                '<span class="tg-gutter">',
                `<span class="tg-gutter">${foldButton}${dragHandle}`,
            );
        }
        return {
            id: entry.id,
            kind: entry.kind,
            label: entry.label,
            html: `<div class="${className}" ${attrs}>${finalLineHTML}${expansionHTML}</div>`,
            position: [
                placement.position[0],
                placement.position[1] + (offsets.get(entry.id) ?? 0) - extra / 2,
                placement.position[2],
            ],
            size: [width, height + extra, 1],
            status: lineStatus(entry.status),
            interactive: true,
            data: { terminal: true, useRawHtml: true },
        };
    });
    const nodes: RenderNode[] = [...lineNodes];
    const byID = new Map(lineNodes.map((node) => [node.id, node] as const));
    const group = state.graphTarget ? terminalGroup(state.graphTarget, lineNodes) : undefined;
    if (group) {
        const members = new Set(group.members);
        nodes.push({
            id: group.id,
            kind: 'terminal-group',
            label: 'Console scope',
            shape: 'group',
            position: [...group.position],
            size: [group.size[0], group.size[1], 1],
            status: 'neutral',
            data: { members: group.members },
        });
        lineNodes.forEach((node) => {
            if (members.has(node.id)) node.parent = group.id;
        });
    }
    if (state.chapterFrames) {
        const chapters = terminalChapters(lines);
        terminalChapterTargets(chapters).forEach((target, index) => {
            const frame = terminalGroup(target, lineNodes);
            if (!frame) return;
            const id = `chapter-group-${index + 1}`;
            nodes.push({
                id,
                kind: 'terminal-chapter',
                label: chapters[index]!.label,
                shape: 'group',
                position: [...frame.position],
                size: [frame.size[0], frame.size[1], 1],
                status: 'neutral',
                data: {
                    members: frame.members,
                    chapter: chapters[index]!.id,
                    lens: `window:${chapters[index]!.startID}~${chapters[index]!.endID}`,
                },
            });
            frame.members.forEach((member) => {
                const node = byID.get(member);
                if (node && !node.parent) node.parent = id;
            });
        });
    }

    terminalSlots(revealed, 'gutter').forEach((entries, lineID) => {
        const line = byID.get(lineID);
        if (!line) return;
        entries.forEach((entry, index) =>
            nodes.push({
                id: entry.id,
                kind: 'terminal-gutter',
                label: 'attention',
                html: '<span class="sg-terminal-gutter">!</span>',
                position: [
                    line.position[0] - (line.size?.[0] ?? lineWidth) / 2 - 14,
                    line.position[1] + index * 10,
                    0,
                ],
                size: [12, 12, 1],
                status: 'warning',
                interactive: false,
                data: { terminalGutter: true, useRawHtml: true },
            }),
        );
    });

    revealed
        .filter(
            (entry) =>
                entry.node &&
                !['detail-', 'hover-', 'grow-'].some((prefix) => entry.id.startsWith(prefix)),
        )
        .forEach((entry) => {
            const anchor = byID.get(entry.lineID);
            const spec = entry.node!;
            const html = spec.data?.['html'];
            if (!anchor || !html) return;
            const width = (spec.data?.['width'] as number) ?? 320;
            const height = (spec.data?.['height'] as number) ?? 60;
            const right = anchor.position[0] + (anchor.size?.[0] ?? lineWidth) / 2;
            const x =
                entry.mode === 'inline'
                    ? anchor.position[0]
                    : right + (entry.mode === 'rail' ? 48 : 24) + width / 2;
            const y =
                entry.mode === 'inline'
                    ? anchor.position[1] - (anchor.size?.[1] ?? 18) / 2 - height / 2 - 6
                    : anchor.position[1] - (entry.mode === 'rail' ? 40 : 0);
            nodes.push({
                id: spec.id,
                kind: 'terminal-detail',
                label: 'detail',
                html: String(html),
                position: [x, y, 0],
                size: [width, height, 1],
                status: 'neutral',
                interactive: true,
                data: {
                    terminalDetail: true,
                    useRawHtml: true,
                    className: `terminal-detail-${entry.mode ?? 'inline'}`,
                },
            });
        });

    const last = lineNodes.at(-1);
    if (last)
        nodes.push({
            id: state.promptID ?? 'terminal-prompt',
            kind: 'prompt',
            label: 'Prompt',
            html: terminalPromptHTML('Send a message'),
            position: [last.position[0], last.position[1] - 24, 0],
            size: [lineWidth, 22, 1],
            status: 'neutral',
            interactive: true,
            data: { terminal: true },
        });
    const edges: RenderEdge[] = state.edges
        ? terminalEdges(lines, projected, layout, revealed).map((edge) => ({
              id: `console:${edge.id}`,
              source: edge.source,
              target: edge.target,
              kind: edge.type ?? 'edge',
              style: edge.type === 'DottedEdge' ? 'dotted' : 'solid',
              directed: true,
              data: { terminal: true },
          }))
        : [];
    const model: RenderModel = { nodes, edges };
    if (flags?.focusDimming) {
        const weights = terminalFocusWeights(
            lines,
            state.focusID,
            selected,
            new Set(rangesByLine.keys()),
        );
        return applyModelEmphasis(model, weights, DIM_MAPPING);
    }
    if (!state.dimNonMatches || !rangesByLine.size) return model;
    const lineIDs = new Set(lineNodes.map((node) => node.id));
    const emphasis = new Map(
        nodes.map((node) => [node.id, lineIDs.has(node.id) && !rangesByLine.has(node.id) ? 0 : 1]),
    );
    return applyModelEmphasis(model, emphasis, DIM_MAPPING);
};
