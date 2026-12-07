import {
    ModelRenderer,
    type FitOptions,
    type GraphRenderer,
    type Projection,
    type RendererCapabilities,
    type RendererViewport,
    type RenderModel,
    type RenderTheme,
    type RenderNode,
    type RenderEdge,
    rendererCapabilities,
} from '@spacegraphjs/renderer';
import type { Core } from 'cytoscape';
import { frameInRegion } from './fit';
import { cytoscapeStyle, edgeElement, nodeElement, normalizeTheme } from './mapping';

const CAPABILITIES: RendererCapabilities = rendererCapabilities({
    domNodes: true,
    maxDomNodes: 20,
    clusterNodes: true,
    zoomRange: { min: 0.1, max: 10 },
    fitInsets: true,
});

const FIT_MARGIN = 30;

type AppliedNode = {
    readonly data: Record<string, unknown>;
    readonly classes: string;
    readonly display: string;
    readonly x: number;
    readonly y: number;
};

type AppliedEdge = {
    readonly data: Record<string, unknown>;
    readonly classes: string;
};

const sameData = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
};

const classString = (classes: unknown): string =>
    Array.isArray(classes) ? classes.join(' ') : typeof classes === 'string' ? classes : '';

// Wraps Cytoscape.js behind the dependency-free contract. It imports `@spacegraphjs/renderer` and
// `cytoscape` only; it never imports SpaceGraphJS core.
export class CytoscapeRenderer extends ModelRenderer implements GraphRenderer {
    readonly capabilities = CAPABILITIES;

    #cy: Core | null = null;
    #canvas: HTMLDivElement | null = null;
    #overlay: HTMLDivElement | null = null;
    #cards = new Map<string, HTMLDivElement>();
    // Last spec applied per element id, so repainting an unchanged model skips the
    // data/classes/style mutations (positions still apply whenever they move).
    #appliedNodes = new Map<string, AppliedNode>();
    #appliedEdges = new Map<string, AppliedEdge>();

    async mount(
        container: HTMLElement,
        options: { theme: RenderTheme; projection: Projection },
    ): Promise<void> {
        if (this.#cy) return;
        try {
            const { default: cytoscape } = await import('cytoscape');
            this.setThemeInternal(options.theme);
            const doc = container.ownerDocument;
            const view = doc.defaultView;
            if (view?.getComputedStyle(container).position === 'static')
                container.style.position = 'relative';

            const canvas = doc.createElement('div');
            canvas.style.cssText = 'position:absolute;inset:0;';
            const overlay = doc.createElement('div');
            overlay.dataset.slot = 'cytoscape-cards';
            overlay.style.cssText =
                'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
            container.append(canvas, overlay);
            this.#canvas = canvas;
            this.#overlay = overlay;

            const cy = cytoscape({
                container: canvas,
                elements: [],
                style: cytoscapeStyle(this.getTheme()!),
                layout: { name: 'preset', fit: false },
                wheelSensitivity: 0.2,
                minZoom: 0.1,
                maxZoom: 10,
            });
            this.#cy = cy;
            this.#bind();
            if (this.model) this.setModel(this.model);
            this.emit('ready', undefined);
        } catch (error) {
            this.emit('error', { error });
            throw error;
        }
    }

    protected override setThemeInternal(theme: RenderTheme): void {
        super.setThemeInternal(normalizeTheme(theme));
    }

    protected onThemeChanged(theme: RenderTheme): void {
        this.#cy?.style(cytoscapeStyle(theme));
    }

    #applyNode(
        element: ReturnType<Core['getElementById']>,
        node: RenderNode,
        theme: RenderTheme,
    ): void {
        const spec = nodeElement(node, theme);
        const data = spec.data as Record<string, unknown>;
        const classes = classString(spec.classes);
        const display = node.visible === false ? 'none' : 'element';
        const x = node.position[0];
        const y = node.position[1];
        const prev = this.#appliedNodes.get(node.id);
        if (!prev || !sameData(prev.data, data)) element.data(data);
        if (!prev || prev.classes !== classes) element.classes(spec.classes ?? []);
        if (!prev || prev.display !== display) element.style('display', display);
        if (!prev || prev.x !== x || prev.y !== y) element.position({ x, y });
        this.#appliedNodes.set(node.id, { data, classes, display, x, y });
    }

    #applyEdge(
        element: ReturnType<Core['getElementById']>,
        edge: RenderEdge,
        theme: RenderTheme,
    ): void {
        const spec = edgeElement(edge, theme);
        const data = spec.data as Record<string, unknown>;
        const classes = classString(spec.classes);
        const prev = this.#appliedEdges.get(edge.id);
        if (!prev || !sameData(prev.data, data)) element.data(data);
        if (!prev || prev.classes !== classes) element.classes(spec.classes ?? []);
        this.#appliedEdges.set(edge.id, { data, classes });
    }

    // Override template methods to use Cytoscape
    protected applyModel(model: RenderModel, theme: RenderTheme): void {
        const cy = this.#cy;
        if (!cy) return;

        cy.batch(() => {
            for (const node of model.nodes) {
                const element = cy.getElementById(node.id);
                if (element.empty()) {
                    const spec = nodeElement(node, theme);
                    cy.add(spec);
                    const display = node.visible === false ? 'none' : 'element';
                    if (display === 'none') cy.getElementById(node.id).style('display', display);
                    this.#appliedNodes.set(node.id, {
                        data: spec.data as Record<string, unknown>,
                        classes: classString(spec.classes),
                        display,
                        x: node.position[0],
                        y: node.position[1],
                    });
                } else this.#applyNode(element, node, theme);
            }

            for (const edge of model.edges) {
                const element = cy.getElementById(edge.id);
                if (element.empty()) {
                    const spec = edgeElement(edge, theme);
                    cy.add(spec);
                    this.#appliedEdges.set(edge.id, {
                        data: spec.data as Record<string, unknown>,
                        classes: classString(spec.classes),
                    });
                } else this.#applyEdge(element, edge, theme);
            }
        });

        if (this.#appliedNodes.size > model.nodes.length) {
            const live = new Set(model.nodes.map((node) => node.id));
            for (const id of this.#appliedNodes.keys())
                if (!live.has(id)) this.#appliedNodes.delete(id);
        }
        if (this.#appliedEdges.size > model.edges.length) {
            const live = new Set(model.edges.map((edge) => edge.id));
            for (const id of this.#appliedEdges.keys())
                if (!live.has(id)) this.#appliedEdges.delete(id);
        }

        this.#syncCards(model);
        this.#renderOverlay();
    }

    protected addNode(node: RenderNode, theme: RenderTheme): void {
        const cy = this.#cy;
        if (!cy) return;
        const spec = nodeElement(node, theme);
        cy.add(spec);
        const display = node.visible === false ? 'none' : 'element';
        if (display === 'none') cy.getElementById(node.id).style('display', display);
        this.#appliedNodes.set(node.id, {
            data: spec.data as Record<string, unknown>,
            classes: classString(spec.classes),
            display,
            x: node.position[0],
            y: node.position[1],
        });
        this.#syncCards();
        this.#renderOverlay();
    }

    protected updateNode(node: RenderNode, theme: RenderTheme): void {
        const cy = this.#cy;
        if (!cy) return;
        const element = cy.getElementById(node.id);
        if (!element.empty()) this.#applyNode(element, node, theme);
        this.#syncCards();
        this.#renderOverlay();
    }

    protected removeNode(id: string): void {
        const cy = this.#cy;
        if (!cy) return;
        cy.remove(cy.getElementById(id));
        this.#cards.get(id)?.remove();
        this.#cards.delete(id);
        this.#appliedNodes.delete(id);
    }

    protected addEdge(edge: RenderEdge, theme: RenderTheme): void {
        const cy = this.#cy;
        if (!cy) return;
        const spec = edgeElement(edge, theme);
        cy.add(spec);
        this.#appliedEdges.set(edge.id, {
            data: spec.data as Record<string, unknown>,
            classes: classString(spec.classes),
        });
    }

    protected updateEdge(edge: RenderEdge, theme: RenderTheme): void {
        const cy = this.#cy;
        if (!cy) return;
        const element = cy.getElementById(edge.id);
        if (!element.empty()) this.#applyEdge(element, edge, theme);
    }

    protected removeEdge(id: string): void {
        const cy = this.#cy;
        if (!cy) return;
        cy.remove(cy.getElementById(id));
        this.#appliedEdges.delete(id);
    }

    protected setNodeVisibility(id: string, visible: boolean): void {
        const cy = this.#cy;
        if (!cy) return;
        const element = cy.getElementById(id);
        if (!element.empty()) {
            element.style('display', visible ? 'element' : 'none');
            const prev = this.#appliedNodes.get(id);
            if (prev)
                this.#appliedNodes.set(id, { ...prev, display: visible ? 'element' : 'none' });
        }
        this.#syncCards();
        this.#renderOverlay();
    }

    protected selectNodes(ids: readonly string[]): void {
        const cy = this.#cy;
        if (!cy) return;
        cy.elements().unselect();
        for (const id of ids) cy.getElementById(id).select();
    }

    protected applyViewport(viewport: RendererViewport): void {
        const cy = this.#cy;
        if (!cy) return;
        if (viewport.zoom) cy.zoom(viewport.zoom);
        if (viewport.center) {
            const el = cy.container();
            const zoom = cy.zoom();
            const width = el?.clientWidth ?? 0;
            const height = el?.clientHeight ?? 0;
            cy.pan({
                x: width / 2 - viewport.center[0] * zoom,
                y: -(height / 2 - viewport.center[1] * zoom),
            });
        }
        this.#renderOverlay();
    }

    protected readViewport(): RendererViewport | undefined {
        const cy = this.#cy;
        if (!cy) return undefined;

        const zoom = cy.zoom() || 1;
        const pan = cy.pan();
        const el = cy.container();
        const width = el?.clientWidth ?? 0;
        const height = el?.clientHeight ?? 0;

        const centerX = (width / 2 - pan.x) / zoom;
        const centerY = (height / 2 + pan.y) / zoom;

        return {
            zoom,
            center: [centerX, centerY, 0],
            extent: { width: width / zoom, height: height / zoom },
        };
    }

    protected readNodeScreenPosition(id: string): { x: number; y: number } | undefined {
        const cy = this.#cy;
        if (!cy) return undefined;

        const node = cy.getElementById(id);
        if (node.empty()) return undefined;

        const point = node.renderedPosition();
        return { x: point.x, y: point.y };
    }

    protected applyFit(ids?: readonly string[], options?: FitOptions): void {
        const cy = this.#cy;
        if (!cy) return;
        cy.resize();
        const elements = cy.collection();
        for (const id of ids ?? []) elements.merge(cy.getElementById(id));
        if (elements.length === 0) cy.fit();
        else cy.fit(elements);

        const framed = elements.length > 0 ? elements : cy.elements();
        const box = framed.boundingBox();
        if (!box) return;

        const minScale = options?.minScale;
        if (minScale !== undefined && cy.zoom() < minScale) {
            cy.zoom(minScale);
            cy.pan({ x: -box.x1 * minScale, y: -box.y1 * minScale });
        }

        const insets = options?.insets;
        const padding = options?.padding;
        if (padding === undefined && !insets) return;

        const surface = cy.container();
        const frame = frameInRegion({
            content: { x: box.x1, y: box.y1, width: box.w, height: box.h },
            surface: { width: surface?.clientWidth ?? 0, height: surface?.clientHeight ?? 0 },
            margin: FIT_MARGIN,
            ...(insets !== undefined ? { insets } : {}),
            ...(padding !== undefined ? { padding } : {}),
            ...(options?.minScale !== undefined ? { minScale: options.minScale } : {}),
        });
        if (!frame) return;

        cy.zoom(frame.zoom);
        cy.pan(frame.pan);
    }

    protected applyFocus(id: string): void {
        const cy = this.#cy;
        if (!cy) return;
        const element = cy.getElementById(id);
        if (element.empty()) return;
        cy.center(element);
    }

    protected cleanup(): void {
        this.#cy?.destroy();
        this.#cy = null;
        this.#canvas?.remove();
        this.#overlay?.remove();
        this.#canvas = null;
        this.#overlay = null;
        this.#cards.clear();
        this.#appliedNodes.clear();
        this.#appliedEdges.clear();
    }

    #bind(): void {
        const cy = this.#cy!;
        cy.on('tap', 'node', (event) => this.emit('nodeClick', { id: event.target.id() }));
        cy.on('tap', 'edge', (event) => this.emit('edgeClick', { id: event.target.id() }));
        cy.on('tap', (event) => {
            if (event.target === cy) this.emit('backgroundClick', undefined);
        });
        cy.on('dbltap', 'node', (event) => this.emit('nodeDoubleClick', { id: event.target.id() }));
        cy.on('select unselect', () => {
            if (this.applyingSelection) return;
            this.emit('selectionChange', { ids: cy.$(':selected').map((element) => element.id()) });
        });
        const pointerIdOf = (event: { originalEvent?: unknown }): number | undefined => {
            const original = event.originalEvent as PointerEvent | undefined;
            return original?.pointerId;
        };
        cy.on('mouseover', 'node, edge', (event) => {
            const pointerId = pointerIdOf(event);
            this.emit('hoverChange', {
                id: event.target.id(),
                kind: event.target.isNode() ? 'node' : 'edge',
                ...(pointerId !== undefined ? { pointerId } : {}),
            });
        });
        cy.on('mouseout', 'node, edge', (event) => {
            const pointerId = pointerIdOf(event);
            this.emit('hoverChange', {
                ...(pointerId !== undefined ? { pointerId } : {}),
            });
        });
        cy.on('zoom pan resize', () => {
            this.#renderOverlay();
            const viewport = this.readViewport();
            if (viewport) this.emit('viewportChange', viewport);
        });
    }

    #syncCards(model?: RenderModel): void {
        const overlay = this.#overlay;
        const mdl = model ?? this.model;
        if (!overlay || !mdl) return;
        const cards = mdl.nodes
            .filter((node) => node.html && node.visible !== false)
            .slice(0, this.capabilities.maxDomNodes);
        const wanted = new Set(cards.map((node) => node.id));
        const direction = this.getTheme()?.direction ?? '';

        for (const node of cards) {
            const existing = this.#cards.get(node.id);
            if (existing) {
                if (existing.innerHTML !== node.html) existing.innerHTML = node.html!;
                if (existing.dir !== direction) existing.dir = direction;
                continue;
            }
            const element = (overlay.ownerDocument ?? document).createElement('div');
            element.dataset.slot = 'cytoscape-card';
            element.dataset.node = node.id;
            if (direction) element.dir = direction;
            element.style.cssText =
                'position:absolute;top:0;left:0;transform-origin:center;pointer-events:auto;will-change:transform;';
            element.innerHTML = node.html!;
            overlay.append(element);
            this.#cards.set(node.id, element);
        }

        for (const [id, element] of this.#cards) {
            if (!wanted.has(id)) {
                element.remove();
                this.#cards.delete(id);
            }
        }
    }

    #renderOverlay(): void {
        const cy = this.#cy;
        if (!cy) return;
        for (const [id, element] of this.#cards) {
            const node = cy.getElementById(id);
            if (node.empty()) continue;
            const point = node.renderedPosition();
            element.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) scale(${cy.zoom()})`;
        }
    }
}

export { cytoscapeStyle, edgeElement, nodeElement, normalizeTheme } from './mapping';
export { CYTOSCAPE_THEME, CYTOSCAPE_TOKENS, CytoscapeThemeBridge } from './theme';
export type { GraphRenderer } from '@spacegraphjs/renderer';
