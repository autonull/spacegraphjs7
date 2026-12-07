import {
    DEFAULT_THEME,
    ModelRenderer,
    edgeStyleFor,
    escapeXml,
    isCardShape,
    isRecord,
    statusColor,
    type GraphRenderer,
    type Projection,
    type RendererCapabilities,
    rendererCapabilities,
    type RenderEdge,
    type RenderModel,
    type RenderNode,
    type RenderTheme,
} from '@spacegraphjs/renderer';

// Static SVG export and renderer adapter. Contract-only: no browser backend and no core import.
// `renderToSVG` is pure and runs in Node; `InlineGraph` is the lightweight element helper;
// `SvgRenderer` implements the same `GraphRenderer` contract as the interactive adapters.

export type SvgOptions = {
    theme?: Partial<RenderTheme>;
    width?: number;
    height?: number;
    padding?: number;
    /** Fill the host container with a viewBox-fitted graph instead of a fixed pixel canvas. */
    responsive?: boolean;
};

export const DEFAULT_SVG_THEME: RenderTheme = {
    ...DEFAULT_THEME,
    edgeMuted: '#4b5563',
    fontFamily: 'ui-sans-serif, system-ui, sans-serif',
};

export { statusColor };

// SVG-only visual channel. It stays in `node.data` so the closed RenderNode['shape'] contract and
// the WebGL/Cytoscape mappings remain untouched.
export const VISUAL_SHAPE_IDS = ['diamond', 'hexagon', 'pill', 'triangle', 'star'] as const;
export type VisualShapeId = (typeof VISUAL_SHAPE_IDS)[number];

const VISUAL_SHAPES: ReadonlySet<string> = new Set(VISUAL_SHAPE_IDS);

export function visualShapeOf(node: RenderNode): VisualShapeId | undefined {
    const shape = node.data?.visualShape;
    return typeof shape === 'string' && VISUAL_SHAPES.has(shape)
        ? (shape as VisualShapeId)
        : undefined;
}

export function visualShapePoints(shape: VisualShapeId, width: number, height: number): string {
    const centerX = width / 2;
    const centerY = height / 2;
    const points = (coords: readonly (readonly [number, number])[]) =>
        coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    switch (shape) {
        case 'diamond':
            return points([
                [centerX, 0],
                [width, centerY],
                [centerX, height],
                [0, centerY],
            ]);
        case 'hexagon':
            return points([
                [width * 0.25, 0],
                [width * 0.75, 0],
                [width, centerY],
                [width * 0.75, height],
                [width * 0.25, height],
                [0, centerY],
            ]);
        case 'triangle':
            return points([
                [centerX, 0],
                [width, height],
                [0, height],
            ]);
        case 'star': {
            const outer = Math.min(centerX, centerY);
            const inner = outer * 0.45;
            return points(
                Array.from({ length: 10 }, (_, index) => {
                    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
                    const radius = index % 2 ? inner : outer;
                    return [centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius];
                }),
            );
        }
        case 'pill':
            return '';
    }
}

export function renderToSVG(model: RenderModel, options: SvgOptions = {}): string {
    const theme = { ...DEFAULT_SVG_THEME, ...options.theme };
    const padding = options.padding ?? 24;
    const visible = model.nodes.filter((node) => node.visible !== false);
    const bounds = fitBounds(visible, padding);
    const width = options.width ?? Math.ceil(bounds.width);
    const height = options.height ?? Math.ceil(bounds.height);
    const size = options.responsive ? '' : `width="${width}" height="${height}" `;
    const boxWidth = options.responsive ? bounds.width : width;
    const boxHeight = options.responsive ? bounds.height : height;
    const index = new Map(visible.map((node) => [node.id, node]));
    // Theme colours repeat on every element; escape each field once instead of per node/edge.
    // Status and edge colours read only these roles (see statusColor/edgeStyleFor).
    const escapedTheme: RenderTheme = {
        ...theme,
        surface: escapeXml(theme.surface),
        border: escapeXml(theme.border),
        text: escapeXml(theme.text),
        edge: escapeXml(theme.edge),
        edgeMuted: escapeXml(theme.edgeMuted),
        success: escapeXml(theme.success),
        warning: escapeXml(theme.warning),
        error: escapeXml(theme.error),
        accent: escapeXml(theme.accent),
        surfaceMuted: escapeXml(theme.surfaceMuted),
    };

    const edges = model.edges
        .filter(
            (edge) => edge.visible !== false && index.has(edge.source) && index.has(edge.target),
        )
        .map((edge) =>
            edgeSVG(edge, index.get(edge.source)!, index.get(edge.target)!, escapedTheme, bounds),
        )
        .join('');
    const nodes = visible.map((node) => nodeSVG(node, escapedTheme, bounds)).join('');

    return [
        `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${boxWidth} ${boxHeight}"`,
        ` role="img" aria-label="Activity graph"${theme.direction === 'rtl' ? ' direction="rtl"' : ''}`,
        ` style="${options.responsive ? 'width:100%;height:auto;' : ''}display:block;font-family:${escapeXml(theme.fontFamily)}">`,
        `<defs><marker id="sgs-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">`,
        `<path d="M 0 0 L 10 5 L 0 10 z" fill="${escapeXml(theme.edge)}"/></marker></defs>`,
        `<rect width="${width}" height="${height}" fill="${escapeXml(theme.background)}"/>`,
        edges,
        nodes,
        '</svg>',
    ].join('');
}

/** P8.3: a serializable snapshot of a `RenderModel` for shareable artifacts and static previews. */
export function serializeRenderModel(model: RenderModel): string {
    return JSON.stringify(model);
}

/**
 * P8.3: parses a serialized model, returning `undefined` rather than throwing on malformed input, so a
 * host can fall back instead of crashing on a stored or shared artifact.
 */
export function parseRenderModel(json: string): RenderModel | undefined {
    try {
        const value: unknown = JSON.parse(json);

        return isRenderModel(value) ? value : undefined;
    } catch {
        return undefined;
    }
}

function isRenderModel(value: unknown): value is RenderModel {
    return (
        isRecord(value) &&
        Array.isArray(value.nodes) &&
        value.nodes.every(isRenderNode) &&
        Array.isArray(value.edges) &&
        value.edges.every(isRenderEdge)
    );
}

const isPosition = (value: unknown): value is [number, number, number] =>
    Array.isArray(value) && value.length === 3 && value.every((item) => typeof item === 'number');

const isRenderNode = (value: unknown): value is RenderNode =>
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    isPosition(value.position);

const isRenderEdge = (value: unknown): value is RenderEdge =>
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.source === 'string' &&
    typeof value.target === 'string';

export class InlineGraph {
    #container: HTMLElement;
    #options: SvgOptions;
    #model: RenderModel | null = null;

    constructor(container: HTMLElement, options: SvgOptions = {}) {
        this.#container = container;
        this.#options = options;
    }

    setModel(model: RenderModel): void {
        this.#model = model;
        this.#render();
    }

    resize(): void {
        this.#render();
    }

    dispose(): void {
        this.#model = null;
        this.#container.innerHTML = '';
    }

    #render(): void {
        if (!this.#model) return;
        this.#container.innerHTML = renderToSVG(this.#model, this.#options);
    }
}

const SVG_CAPABILITIES: RendererCapabilities = rendererCapabilities({
    zoomRange: { min: 1, max: 1 },
});

/** The static SVG backend behind the shared renderer contract. Camera and selection calls no-op. */
export class SvgRenderer extends ModelRenderer implements GraphRenderer {
    readonly capabilities = SVG_CAPABILITIES;

    #container: HTMLElement | null = null;

    constructor() {
        super(DEFAULT_SVG_THEME);
    }

    async mount(
        container: HTMLElement,
        options: { theme: RenderTheme; projection: Projection },
    ): Promise<void> {
        this.#container = container;
        this.setThemeInternal(options.theme);
    }

    protected applyModel(model: RenderModel, theme: RenderTheme): void {
        if (this.#container)
            this.#container.innerHTML = renderToSVG(model, { theme, responsive: true });
    }

    protected cleanup(): void {
        if (this.#container) this.#container.innerHTML = '';
        this.#container = null;
    }
}

type Bounds = { width: number; height: number; offsetX: number; offsetY: number };

/** One size authority for drawing and framing, so no card is clipped by its own bounds. */
export function nodeExtent(node: RenderNode): readonly [number, number] {
    if (node.size) return [node.size[0], node.size[1]];
    if (node.data?.visualShape) return [200, 64];
    if (node.shape === 'group') return [320, 220];
    if (node.shape === 'dot') return [16, 16];
    const card = isCardShape(node.shape);
    const badge = node.shape === 'badge';
    return [card ? 200 : badge ? 96 : 120, card ? 64 : badge ? 24 : 32];
}

function fitBounds(nodes: readonly RenderNode[], padding: number): Bounds {
    if (nodes.length === 0) {
        return { width: padding * 2, height: padding * 2, offsetX: padding, offsetY: padding };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
        const [width, height] = nodeExtent(node);
        const x = node.position[0];
        const y = node.position[1];
        minX = Math.min(minX, x - width / 2);
        maxX = Math.max(maxX, x + width / 2);
        minY = Math.min(minY, y - height / 2);
        maxY = Math.max(maxY, y + height / 2);
    }
    return {
        width: maxX - minX + padding * 2,
        height: maxY - minY + padding * 2,
        offsetX: -minX + padding,
        offsetY: -minY + padding,
    };
}

function nodeSVG(node: RenderNode, theme: RenderTheme, bounds: Bounds): string {
    const x = node.position[0] + bounds.offsetX;
    const y = node.position[1] + bounds.offsetY;
    const color = statusColor(node.status, theme);
    const label = escapeXml(truncate(node.label, 40));
    const title = `<title>${escapeXml(node.label)}</title>`;
    const visual = visualShapeOf(node);

    if (visual) {
        const [width, height] = nodeExtent(node);
        const fill = isCardShape(node.shape) ? theme.surface : color;
        const stroke = theme.border;
        const geometry =
            visual === 'pill'
                ? `<rect x="${x - width / 2}" y="${y - height / 2}" width="${width}" height="${height}" rx="${height / 2}" fill="${fill}" stroke="${stroke}"/>`
                : `<polygon points="${visualShapePoints(visual, width, height)}" transform="translate(${x - width / 2} ${y - height / 2})" fill="${fill}" stroke="${stroke}"/>`;
        return [
            `<g data-node-id="${escapeXml(node.id)}" data-visual-shape="${visual}">${title}`,
            geometry,
            `<text x="${x}" y="${y}" fill="${theme.text}" font-size="${theme.fontSize}"`,
            ` text-anchor="middle" dominant-baseline="middle">${label}</text></g>`,
        ].join('');
    }

    if (node.shape === 'group') {
        const [width, height] = nodeExtent(node);
        const left = x - width / 2;
        const top = y - height / 2;
        return [
            `<g data-node-id="${escapeXml(node.id)}">${title}`,
            `<rect x="${left}" y="${top}" width="${width}" height="${height}" rx="14"`,
            ` fill="${color}" fill-opacity="0.12" stroke="${color}"/>`,
            `<text x="${left + 12}" y="${top + 20}" fill="${theme.text}" font-size="11"`,
            ` font-weight="600" text-anchor="start">${label}</text></g>`,
        ].join('');
    }

    if (node.shape === 'dot') {
        const radius = nodeExtent(node)[0] / 2;
        return `<g data-node-id="${escapeXml(node.id)}"><circle cx="${x}" cy="${y}" r="${radius}" fill="${color}" stroke="${theme.border}"/>${title}</g>`;
    }

    const card = isCardShape(node.shape);
    const [width, height] = nodeExtent(node);
    return [
        `<g data-node-id="${escapeXml(node.id)}">${title}`,
        `<rect x="${x - width / 2}" y="${y - height / 2}" width="${width}" height="${height}" rx="${card ? 8 : 4}"`,
        ` fill="${card ? theme.surface : color}" stroke="${theme.border}"/>`,
        `<text x="${x}" y="${y}" fill="${theme.text}" font-size="${theme.fontSize}"`,
        ` text-anchor="middle" dominant-baseline="middle">${label}</text></g>`,
    ].join('');
}

function edgeSVG(
    edge: RenderEdge,
    source: RenderNode,
    target: RenderNode,
    theme: RenderTheme,
    bounds: Bounds,
): string {
    const style = edgeStyleFor(edge, theme);
    const x1 = source.position[0] + bounds.offsetX;
    const y1 = source.position[1] + bounds.offsetY;
    const x2 = target.position[0] + bounds.offsetX;
    const y2 = target.position[1] + bounds.offsetY;
    const marker = edge.directed ? ' marker-end="url(#sgs-arrow)"' : '';
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${style.color}" stroke-width="${style.width}"${style.dashed ? ' stroke-dasharray="5 4"' : ''}${marker}/>`;
}

function truncate(value: string, max: number): string {
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
