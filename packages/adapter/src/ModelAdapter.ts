import type {
    NodeStatus,
    RenderEdge,
    RenderModel,
    RenderModelPatch,
    RenderNode,
} from '@spacegraphjs/renderer';
import { diffRenderModels } from './diff';
import { escapeHtml, formatOpacity } from './html';
import type {
    AdapterAxisLabel,
    AdapterBounds,
    AdapterConfig,
    AdapterEdge,
    AdapterGeometry,
    AdapterLaneLabel,
    AdapterModel,
    AdapterNode,
    AdapterPadding,
    AdapterPosition,
    BandTemplate,
    BuildOptions,
    CardContext,
} from './types';

const ZERO: AdapterPosition = { x: 0, y: 0, z: 0 };

function paddingOf(padding: AdapterPadding): Required<Exclude<AdapterPadding, number>> {
    if (typeof padding === 'number')
        return { top: padding, right: padding, bottom: padding, left: padding };
    return {
        top: padding.top ?? 0,
        right: padding.right ?? 0,
        bottom: padding.bottom ?? 0,
        left: padding.left ?? 0,
    };
}

const DEFAULT_GEOMETRY: AdapterGeometry = {
    chipSize: [132, 44, 0],
    panelSize: [132, 44, 0],
    dimOpacity: 0.3,
    bandPadding: 24,
    laneLabelSize: [132, 28, 0],
    laneGutter: 20,
    axisLabelSize: [132, 24, 0],
};

/**
 * The host-agnostic pipeline from a domain model to the renderer contract's `RenderModel`: level
 * filter, node map, bands, lane gutter, axes, edges. The base owns the order and the budget; the
 * host owns the vocabulary through the abstract methods and the configuration.
 */
export abstract class ModelAdapter<
    Node extends AdapterNode = AdapterNode,
    Edge extends AdapterEdge = AdapterEdge,
    Level extends string = string,
    Domain extends AdapterModel<Node, Edge> = AdapterModel<Node, Edge>,
> {
    protected readonly config: AdapterConfig<Node, Edge, Level, Domain>;
    protected readonly geometry: AdapterGeometry;
    /** The nodes of a model by id, built once per model: a band per turn must not re-index the model. */
    readonly #indexes = new WeakMap<object, ReadonlyMap<string, Node>>();

    constructor(config: AdapterConfig<Node, Edge, Level, Domain> = {}) {
        this.config = config;
        this.geometry = { ...DEFAULT_GEOMETRY, ...config.geometry };
    }

    /** The renderer shape of a node. */
    abstract nodeShape(node: Node): RenderNode['shape'];

    /** The renderer status of a node. */
    abstract nodeStatus(node: Node): NodeStatus;

    /** Whether a kind is chrome rather than activity. */
    abstract isStructuralKind(kind: Node['kind']): boolean;

    /** The renderer affordance data of a node. */
    abstract nodeData(node: Node, level: Level, dimmed: boolean): Record<string, unknown>;

    /** The renderer edge of a domain edge. */
    abstract toRenderEdge(edge: Edge, level: Level): RenderEdge;

    /** The bands drawn behind the content. Optional: a host without bands overrides nothing. */
    buildBands(
        _model: Domain,
        _level: Level,
        _positions: ReadonlyMap<string, AdapterPosition>,
        _renderBand: BandTemplate<Node>,
        _visible: ReadonlySet<string>,
    ): RenderNode[] {
        return [];
    }

    /** Provenance bundling. Optional: the default keeps every edge. */
    bundleEdges(_model: Domain, edges: readonly Edge[]): Edge[] {
        return [...edges];
    }

    /** The markup of an activity card. Optional: the default carries only model-derived content. */
    protected defaultCardTemplate(node: Node, _level: Level, context: CardContext): string {
        const badge = context.count ? ` <span style="opacity:.6">${context.count}</span>` : '';
        const summary = node.summary
            ? `<span style="opacity:.7">${escapeHtml(node.summary)}</span>`
            : '';

        return `<div data-kind="${node.kind}" data-status="${node.status}" title="${escapeHtml(node.label)}" style="display:flex;flex-direction:column;gap:2px;padding:8px 10px;color:inherit;font-family:inherit"><span style="font-weight:600">${escapeHtml(node.label)}${badge}</span>${summary}</div>`;
    }

    /** The markup of a band. Optional: the default is a translucent rounded box with a header. */
    protected defaultBandTemplate(node: Node, count: number, bounds: AdapterBounds): string {
        const header = escapeHtml(node.label);
        const width = Math.round(bounds.max.x - bounds.min.x);
        const height = Math.round(bounds.max.y - bounds.min.y);

        return `<div data-band="${node.kind}" style="width:${width}px;height:${height}px;box-sizing:border-box;border:1px dashed currentColor;border-radius:12px;opacity:.28;pointer-events:none;position:relative;font-family:inherit"><span style="position:absolute;bottom:2px;left:8px;font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase">${header} · ${count}</span></div>`;
    }

    /** Builds the renderer model of a domain model at one level. */
    build(model: Domain, options: BuildOptions<Node, Level>): RenderModel {
        const level = options.level;
        const budget = options.cardBudget ?? this.resolveBudget(level);
        const renderCard =
            options.renderCard ?? this.config.renderCardTemplate ?? this.defaultCardTemplate;
        const renderBand =
            options.renderBand ?? this.config.renderBandTemplate ?? this.defaultBandTemplate;

        const visibleNodes = this.config.nodeFilter
            ? this.config.nodeFilter(model, level)
            : model.nodes;
        const visible = new Set(visibleNodes.map((node) => node.id));
        const candidates = model.edges.filter(
            (edge) => visible.has(edge.source) && visible.has(edge.target),
        );
        const rawEdges =
            (options.edges ?? true)
                ? this.config.edgeFilter
                    ? this.config.edgeFilter(model, level, options.focus, candidates, visible)
                    : candidates
                : [];

        const lit = options.focus
            ? new Set([options.focus, ...(this.config.neighbors?.(model, options.focus) ?? [])])
            : undefined;

        let cards = 0;

        const content = visibleNodes.map((node): RenderNode => {
            const position = options.positions.get(node.id) ?? ZERO;
            const shape = this.nodeShape(node);
            const chip = this.isClusterChip(node, level);
            const structural = this.isStructuralKind(node.kind);
            const asCard =
                (shape === 'card' || chip || structural) && (structural || cards < budget);
            const dimmed = lit ? !lit.has(node.id) : false;

            if (asCard && !structural) cards += 1;

            // Neighborhood opacity from focus overlay (P1.2): applies to canvas/WebGL nodes.
            // Precedence: diff.removed → trace.dim → neighborhood → diff.changed/added → selected/active → depth fade
            const neighborhoodOpacity = options.neighborhoodOpacity?.get(node.id);
            const effectiveOpacity =
                neighborhoodOpacity !== undefined
                    ? neighborhoodOpacity
                    : !asCard && dimmed
                      ? this.geometry.dimOpacity
                      : 1;

            const data: Record<string, unknown> = {
                ...this.nodeData(node, level, dimmed),
                dimmed,
                ...(effectiveOpacity !== 1 ? { opacity: effectiveOpacity } : {}),
            };

            const nodeShape = asCard ? 'card' : shape === 'card' ? 'dot' : shape;
            const html = asCard
                ? this.wrapDim(
                      renderCard(node, level, {
                          count: chip ? (node.clusterOf?.length ?? 0) : 0,
                          dimmed,
                      }),
                      dimmed,
                  )
                : undefined;
            const size = chip
                ? this.geometry.chipSize
                : structural
                  ? this.geometry.panelSize
                  : undefined;
            return {
                id: node.id,
                kind: node.kind,
                label: node.label,
                status: this.nodeStatus(node),
                position: [position.x, position.y, position.z],
                data,
                ...(node.summary !== undefined ? { summary: node.summary } : {}),
                ...(nodeShape !== undefined ? { shape: nodeShape } : {}),
                ...(html !== undefined ? { html } : {}),
                ...(size !== undefined ? { size } : {}),
            };
        });

        const bands =
            (options.bands ?? this.config.bands ?? false)
                ? this.buildBands(model, level, options.positions, renderBand, visible)
                : [];
        const lanes = this.buildLaneLabels(
            options.laneLabels ?? this.config.laneLabels,
            visibleNodes,
            options.positions,
        );
        const axes = (options.axisLabels ?? this.config.axisLabels ?? []).map((label) =>
            this.buildAxisLabel(label),
        );
        const edges =
            (options.bundle ?? this.config.bundleEdges ?? false)
                ? this.bundleEdges(model, rawEdges)
                : rawEdges;

        // A group names its members; each member points at the smallest group that holds it, so a phase
        // inside a turn is draggable with the phase and with the turn.
        const groupsByMember = new Map<string, RenderNode>();
        const areaOf = (group: RenderNode) => (group.size?.[0] ?? 0) * (group.size?.[1] ?? 0);
        for (const group of bands) {
            if (group.shape !== 'group') continue;
            const members = group.data?.members;
            if (!Array.isArray(members)) continue;
            for (const id of members) {
                if (typeof id !== 'string' || id === group.id) continue;
                const current = groupsByMember.get(id);
                if (!current || areaOf(group) < areaOf(current)) groupsByMember.set(id, group);
            }
        }
        const withParent = (node: RenderNode): RenderNode => {
            const key =
                node.kind === 'band'
                    ? ((node.data?.cluster as string | undefined) ?? node.id)
                    : node.id;
            const parent = groupsByMember.get(key);
            return parent && parent.id !== node.id ? { ...node, parent: parent.id } : node;
        };

        return {
            nodes: [...bands.map(withParent), ...lanes, ...axes, ...content.map(withParent)],
            edges: edges.map((edge) => this.toRenderEdge(edge, level)),
        };
    }

    /**
     * Builds an incremental patch between the previous render model and a new one.
     * This enables streaming sessions where nodes/edges are appended without a full rebuild.
     */
    buildPatch(
        previous: RenderModel,
        model: Domain,
        options: BuildOptions<Node, Level>,
    ): RenderModelPatch {
        const next = this.build(model, options);
        return diffRenderModels(previous, next);
    }

    /** The DOM card budget of a level. Zero without a budget: the budget is a host policy. */
    protected resolveBudget(level: Level): number {
        const budget = this.config.cardBudget;

        if (typeof budget === 'function') return budget(level);

        return budget ?? 0;
    }

    /**
     * The box a band draws: the boxes of its members unioned and padded. A band sized around the
     * member centres instead would be smaller than the cards it groups, and its header would land on
     * the first card (T1.17). The padding is the header's strip: the header clears the members.
     */
    protected bandBox(
        model: Domain,
        ids: readonly string[],
        positions: ReadonlyMap<string, AdapterPosition>,
        visible: ReadonlySet<string>,
    ): AdapterBounds | undefined {
        const byID = this.nodeIndex(model);
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const id of ids) {
            if (!visible.has(id)) continue;
            const position = positions.get(id);
            if (!position) continue;
            const node = byID.get(id);
            const size = node ? this.config.nodeSizeFn?.(node) : undefined;
            const halfWidth = (size?.[0] ?? 0) / 2;
            const halfHeight = (size?.[1] ?? 0) / 2;
            minX = Math.min(minX, position.x - halfWidth);
            maxX = Math.max(maxX, position.x + halfWidth);
            minY = Math.min(minY, position.y - halfHeight);
            maxY = Math.max(maxY, position.y + halfHeight);
        }
        if (minX === Infinity) return undefined;

        const padding = paddingOf(this.geometry.bandPadding);
        return {
            min: { x: minX - padding.left, y: minY - padding.bottom, z: 0 },
            max: { x: maxX + padding.right, y: maxY + padding.top, z: 0 },
        };
    }

    /** The model's nodes by id, built once per model. */
    protected nodeIndex(model: Domain): ReadonlyMap<string, Node> {
        const cached = this.#indexes.get(model);

        if (cached) return cached;

        const index = new Map(model.nodes.map((node) => [node.id, node]));

        this.#indexes.set(model, index);

        return index;
    }

    /** A derived cluster that is collapsed at this level draws as a counted chip. */
    protected isClusterChip(node: Node, level: Level): boolean {
        if (node.derived !== true) return false;
        if ((node.clusterOf?.length ?? 0) === 0) return false;

        return !(this.config.isClusterExpanded?.(level) ?? true);
    }

    /**
     * The lane gutter: one non-interactive label chip per lane, left-aligned to the drawn content, so
     * the spatial grammar is visible without a screen-space overlay. The gutter clears the left edge
     * of the content's boxes, not their centres, so a caption never lands on the first card (T1.17).
     */
    protected buildLaneLabels(
        labels: readonly AdapterLaneLabel[] | undefined,
        nodes: readonly Node[],
        positions: ReadonlyMap<string, AdapterPosition>,
    ): RenderNode[] {
        if (!labels || labels.length === 0 || nodes.length === 0) return [];

        const byID = new Map(nodes.map((node) => [node.id, node]));

        const leftOf = (node: Node) => {
            const position = positions.get(node.id);
            const width = this.config.nodeSizeFn?.(node)?.[0] ?? 0;

            return (position?.x ?? 0) - width / 2;
        };

        const left = Math.min(...nodes.map(leftOf));

        return labels.map((lane) => {
            // A label may name the node it belongs beside: a map that draws a window of a longer session
            // keeps its gutter with that window instead of with the session root far to the left.
            const anchor = lane.anchorNodeId ? byID.get(lane.anchorNodeId) : undefined;

            return {
                id: `lane:${lane.id}`,
                kind: 'lane',
                label: lane.label,
                shape: 'panel' as const,
                interactive: false,
                html: `<div data-lane="${escapeHtml(lane.id)}" style="display:flex;align-items:center;height:100%;box-sizing:border-box;padding:0 10px;font-family:inherit;font-size:11px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:currentColor;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(lane.label)}</div>`,
                size: this.geometry.laneLabelSize,
                position: [
                    (anchor ? leftOf(anchor) : left) -
                        this.geometry.laneGutter -
                        this.geometry.laneLabelSize[0] / 2,
                    lane.y,
                    ZERO.z - 1,
                ],
                // A lane label is a caption, not a card: it inherits the host's muted text token and
                // draws no box of its own, so the gutter reads as an axis instead of a column of chips.
                data: {
                    lane: lane.id,
                    colorToken: 'textMuted',
                    style: {
                        border: 'none',
                        backgroundColor: 'transparent',
                        boxShadow: 'none',
                        backdropFilter: 'none',
                        padding: '0',
                    },
                },
            };
        });
    }

    /** A non-interactive row or column caption for a summary representation. */
    protected buildAxisLabel(label: AdapterAxisLabel): RenderNode {
        const safeLabel = label.label ?? label.id ?? '';
        return {
            id: `axis:${label.id}`,
            kind: 'lane',
            label: safeLabel,
            shape: 'panel',
            interactive: false,
            html: `<div data-axis="${label.role}" style="display:flex;align-items:center;height:100%;box-sizing:border-box;padding:0 8px;font-family:inherit;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(safeLabel)}</div>`,
            size: this.geometry.axisLabelSize,
            position: [label.x, label.y, ZERO.z - 1],
            data: { axis: label.role },
        };
    }

    /** Card markup is host-owned; out-neighbourhood cards fade without touching their content. */
    protected wrapDim(html: string, dimmed: boolean): string {
        return dimmed
            ? `<div style="width:100%;height:100%;opacity:${formatOpacity(this.geometry.dimOpacity)}">${html}</div>`
            : html;
    }
}
