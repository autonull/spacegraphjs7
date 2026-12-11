import {
    ModelRenderer,
    type CardFacing,
    type DepthMode,
    type FitOptions,
    type GraphRenderer,
    type Projection,
    type RendererCapabilities,
    rendererCapabilities,
    type OverlayQuad,
    type RendererViewport,
    type RenderModel,
    type RenderModelPatch,
    type RenderTheme,
    type RenderNode,
    type RenderEdge,
    idOf,
    nodeIdOf,
    pointerIdOf,
    areaIdOf,
    idsOf,
    AFFORDANCES,
    type MetaframeAffordance,
} from '@spacegraphjs/renderer';
import type { AccessibilityLayer } from 'spacegraphjs/a11y';
import type { GraphSpec, NodeSpec, SpaceGraph } from 'spacegraphjs/activity';
import type { SpaceGraphEvents } from 'spacegraphjs/types';
import { Vector3 } from 'three';
import { worldToScreen } from 'spacegraphjs/utils';
import { WIDGET_SLOTS } from 'spacegraphjs/widgets';
import { CAMERA_MOTION_VERBS } from 'spacegraphjs/motion';
import { SCENE_FEATURES } from 'spacegraphjs/world';
import {
    a11yItems,
    edgeSpec,
    FRAME_KIND,
    PLATE_KIND,
    TERMINAL_SCREEN_KIND,
    nodeSpec,
    spaceGraphTheme,
    WIDGET_KINDS,
    type A11yTarget,
} from './mapping';

const CAPABILITIES: RendererCapabilities = rendererCapabilities({
    projections: ['2d', '3d'],
    depths: ['flat', 'layered', 'depth-stack', 'orbit'],
    domNodes: true,
    maxDomNodes: 80,
    clusterNodes: true,
    maxRecommendedNodes: 300,
    zoomRange: { min: 0, max: 1 },
    cardFacing: true,
    fitInsets: true,
    emphasis: ['size', 'opacity', 'edgeThickness'],
    multiPointerHover: true,
    hitAreas: true,
    widgetKinds: [...WIDGET_KINDS, FRAME_KIND, PLATE_KIND, TERMINAL_SCREEN_KIND],
    affordanceFrames: true,
    overlayQuads: true,
    a11yMirror: true,
    widgetSlots: [...WIDGET_SLOTS],
    motionVerbs: [...CAMERA_MOTION_VERBS],
    sceneFeatures: [...SCENE_FEATURES],
});

// Wraps the lean SpaceGraphJS core behind the dependency-free contract. It is the only package that
// imports both the core and the contract; the core never imports the contract.
export class SpaceGraphRenderer extends ModelRenderer implements GraphRenderer {
    readonly capabilities = CAPABILITIES;

    #sg: SpaceGraph | null = null;
    #nodeTypes = new Map<string, string>();
    #band: string | undefined;
    // Phase 1 native affordance outlines: a 2D alpha canvas above the DOM card
    // layer (a same-scene WebGL outline would paint under HtmlNode cards),
    // redrawn from per-pointer hover state. Pixel conversion stays inside the
    // adapter; hosts declare affordances and never measure.
    #overlay: HTMLCanvasElement | null = null;
    #overlayDpr = 1;
    #resizeObserver: ResizeObserver | undefined;
    #hovered = new Map<number, { id: string; areaId?: string }>();
    // Host-pushed world rects (selection/find highlights), redrawn from this
    // list on every camera/drag/resize pass so the host never re-measures.
    #overlayQuads: readonly OverlayQuad[] = [];
    // Opt-in screen-reader mirror (mount option `a11yMirror`): a visually
    // hidden AccessibilityLayer over the model's widgets/button areas.
    // Activating an item re-emits the node's click; core focus syncs roving
    // tabindex into the mirror via bindA11yFocus.
    #a11yLayer: AccessibilityLayer | null = null;
    #a11yHost: HTMLElement | null = null;
    #a11yTargets: ReadonlyMap<string, A11yTarget> = new Map();

    async mount(
        container: HTMLElement,
        options: {
            theme: RenderTheme;
            projection: Projection;
            reducedMotion?: boolean;
            global?: boolean;
            a11yMirror?: boolean;
        },
    ): Promise<void> {
        if (this.#sg) return;
        try {
            const { SpaceGraph } = await import('spacegraphjs/activity');
            this.setThemeInternal(options.theme);
            const ortho = options.projection === '2d';
            const sg = await SpaceGraph.create(
                container,
                { nodes: [], edges: [] },
                {
                    chrome: false,
                    doubleClickFocus: false,
                    ...(options.reducedMotion !== undefined
                        ? { reducedMotion: options.reducedMotion }
                        : {}),
                    ...(options.global !== undefined ? { global: options.global } : {}),
                    render: {
                        projection: ortho ? 'orthographic' : 'perspective',
                        transparent: true,
                        backgroundColor: options.theme.background,
                        preserveDrawingBuffer: true,
                    },
                    theme: spaceGraphTheme(options.theme),
                    cameraControls: { enableRotate: !ortho },
                },
            );
            this.#sg = sg;
            this.#bind();
            this.#mountOverlay(container);
            if (options.a11yMirror) await this.#mountA11y(container);
            this.#applyDepth(options.projection === '2d' ? 'flat' : 'orbit');
            if (this.model) this.setModel(this.model);
            this.emit('ready', undefined);
        } catch (error) {
            this.emit('error', { error });
            throw error;
        }
    }

    protected onThemeChanged(theme: RenderTheme): void {
        if (this.#sg) this.#sg.options.theme = spaceGraphTheme(theme);
    }

    // Override the template methods to use SpaceGraph core
    protected applyModel(model: RenderModel, theme: RenderTheme): void {
        const sg = this.#sg;
        if (!sg) return;

        const nodes = model.nodes.map((node) => nodeSpec(node, theme));

        // Semantic zoom changes a node's representation (a phase is a panel at execution and a counted chip
        // at overview). The core upserts by id and never remodels, so drop any node whose spec type changed
        // first; loadSpec then recreates it with the new type.
        for (const node of nodes) this.upsertNodeType(node.id, node.type);

        const spec: GraphSpec = {
            nodes,
            edges: model.edges.map((edge) => edgeSpec(edge, theme)),
        };
        sg.loadSpec(spec);
        sg.setPositions(Object.fromEntries(model.nodes.map((node) => [node.id, node.position])));
        this.#syncA11y(model);
        // Declarations/bounds may have changed under a live hover (feature
        // gating, node removal): repaint so no stale outline survives.
        this.#drawOverlay();
    }

    applyPatch(patch: RenderModelPatch): void {
        super.applyPatch(patch);
        if (this.model) this.#syncA11y(this.model);
    }

    async #mountA11y(container: HTMLElement): Promise<void> {
        if (typeof document === 'undefined' || this.#a11yLayer || !this.#sg) return;
        const { AccessibilityLayer, bindA11yFocus } = await import('spacegraphjs/a11y');
        const host = document.createElement('div');
        host.dataset.sgA11yMirror = '';
        container.append(host);
        const layer = new AccessibilityLayer(host, {
            label: 'Graph widgets',
            onSelect: (itemId) => {
                const target = this.#a11yTargets.get(itemId);
                if (target) this.emit('nodeClick', target);
            },
        });
        this.#a11yLayer = layer;
        this.#a11yHost = host;
        this.registerListener(bindA11yFocus(this.#sg.events, layer));
    }

    #syncA11y(model: RenderModel): void {
        if (!this.#a11yLayer) return;
        const { items, targets } = a11yItems(model);
        this.#a11yTargets = targets;
        this.#a11yLayer.setItems(items);
    }

    protected applyPositions(positions: Record<string, [number, number, number]>): void {
        this.#sg?.setPositions(positions);
    }

    /** Drop a node whose spec type changed, then remember the type the core now holds. */
    private upsertNodeType(id: string, type: string): void {
        const sg = this.#sg;
        if (!sg) return;
        const previous = this.#nodeTypes.get(id);
        if (previous && previous !== type) sg.removeNode(id);
        this.#nodeTypes.set(id, type);
    }

    private loadNodeSpec(spec: NodeSpec): void {
        if (!this.#sg) return;
        this.upsertNodeType(spec.id, spec.type);
        this.#sg.loadSpec({ nodes: [spec], edges: [] });
    }

    protected addNode(node: RenderNode, theme: RenderTheme): void {
        this.loadNodeSpec(nodeSpec(node, theme));
    }

    protected updateNode(node: RenderNode, theme: RenderTheme): void {
        const spec = nodeSpec(node, theme);
        this.loadNodeSpec(spec);
        this.#sg?.setPositions({ [node.id]: node.position });
    }

    protected removeNode(id: string): void {
        this.#sg?.removeNode(id);
        this.#nodeTypes.delete(id);
    }

    protected addEdge(edge: RenderEdge, theme: RenderTheme): void {
        const sg = this.#sg;
        if (!sg) return;
        const spec = edgeSpec(edge, theme);
        sg.loadSpec({ nodes: [], edges: [spec] });
    }

    protected updateEdge(edge: RenderEdge, theme: RenderTheme): void {
        this.addEdge(edge, theme);
    }

    protected removeEdge(id: string): void {
        this.#sg?.removeEdge(id);
    }

    protected setNodeVisibility(id: string, visible: boolean): void {
        if (visible) this.#sg?.show(id);
        else this.#sg?.hide(id);
    }

    protected render(): void {
        this.#sg?.render();
    }

    protected selectNodes(ids: readonly string[]): void {
        const sg = this.#sg;
        if (!sg) return;
        if (ids.length === 0) sg.clearSelection();
        else sg.select([...ids]);
    }

    protected applyViewport(viewport: RendererViewport): void {
        this.#sg?.setZoom(viewport.zoom);
        if (viewport.center) {
            const [x, y, z] = viewport.center;
            this.#sg?.cameraControls?.setTarget(x, y, z);
        }
    }

    protected applyFlyToViewport(
        viewport: RendererViewport,
        options?: { duration?: number },
    ): void {
        this.#sg?.flyToViewport(viewport, options?.duration ?? 0);
    }

    protected readViewport(): RendererViewport | undefined {
        const sg = this.#sg;
        if (!sg) return undefined;

        const viewport = sg.viewport;
        const zoomBandsPlugin = sg.pluginManager.get('zoom-bands') as
            { bands: { band: string } } | undefined;
        const band = zoomBandsPlugin?.bands.band ?? viewport.band;
        return {
            zoom: viewport.zoom,
            center: viewport.center,
            ...(viewport.extent !== undefined ? { extent: viewport.extent } : {}),
            ...(band !== undefined ? { band } : {}),
        };
    }

    protected readNodeScreenPosition(id: string): { x: number; y: number } | undefined {
        const sg = this.#sg;
        if (!sg) return undefined;

        const node = sg.graph.queryEngine.getNode(id);
        if (!node) return undefined;

        return worldToScreen(node.position, sg.renderer.camera, sg.renderer.renderer.domElement);
    }

    projectWorld(point: readonly [number, number, number]): { x: number; y: number } | undefined {
        const sg = this.#sg;
        if (!sg) return undefined;
        return worldToScreen(
            new Vector3(point[0], point[1], point[2]),
            sg.renderer.camera,
            sg.renderer.renderer.domElement,
        );
    }

    protected applyFit(ids?: readonly string[], options?: FitOptions): void {
        // If zoomRangeFit is provided, anchor the zoom range after the fit completes.
        // We use a microtask to ensure the fit has been applied before setting the range.
        if (options?.zoomRangeFit !== undefined) {
            const value = options.zoomRangeFit;
            queueMicrotask(() => this.applySetZoomRange({ min: value / 3, max: value * 2.5 }));
        }
        this.#sg?.fitView(options?.padding ?? 100, options?.duration ?? 0, ids, {
            ...(options?.minScale !== undefined ? { minScale: options.minScale } : {}),
            ...(options?.insets
                ? {
                      insets: {
                          top: options.insets.top ?? 0,
                          right: options.insets.right ?? 0,
                          bottom: options.insets.bottom ?? 0,
                          left: options.insets.left ?? 0,
                      },
                  }
                : {}),
        });
    }

    protected applySetZoomRange(range: { min: number; max: number }): void {
        const cc = this.#sg?.cameraControls as
            { setOrthoZoomRange?: (min: number, max: number) => void } | undefined;
        cc?.setOrthoZoomRange?.(range.min, range.max);
        this.#sg?.requestFrame();
    }

    protected applyFocus(id: string): void {
        this.#sg?.focusNode(id);
    }

    protected cleanup(): void {
        this.#resizeObserver?.disconnect();
        this.#resizeObserver = undefined;
        this.#overlay?.remove();
        this.#overlay = null;
        this.#hovered.clear();
        this.#overlayQuads = [];
        this.#a11yLayer?.dispose();
        this.#a11yLayer = null;
        this.#a11yHost?.remove();
        this.#a11yHost = null;
        this.#a11yTargets = new Map();
        this.#sg?.dispose();
        this.#sg = null;
        this.#nodeTypes.clear();
    }

    #mountOverlay(container: HTMLElement): void {
        if (typeof document === 'undefined' || this.#overlay) return;
        if (getComputedStyle(container).position === 'static')
            container.style.position = 'relative';
        const canvas = document.createElement('canvas');
        canvas.dataset.sgAffordanceOverlay = '';
        canvas.setAttribute('aria-hidden', 'true');
        Object.assign(canvas.style, {
            position: 'absolute',
            inset: '0',
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: '3',
        });
        container.append(canvas);
        this.#overlay = canvas;
        this.#resizeObserver = new ResizeObserver(() => this.#drawOverlay());
        this.#resizeObserver.observe(container);
        this.#drawOverlay();
    }

    #sizeOverlay(): { width: number; height: number } | undefined {
        const canvas = this.#overlay;
        if (!canvas) return undefined;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return undefined;
        this.#overlayDpr = Math.min(globalThis.devicePixelRatio || 1, 2);
        const pixelWidth = Math.round(width * this.#overlayDpr);
        const pixelHeight = Math.round(height * this.#overlayDpr);
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
            canvas.width = pixelWidth;
            canvas.height = pixelHeight;
        }
        return { width, height };
    }

    #drawOverlay(): void {
        const canvas = this.#overlay;
        const sg = this.#sg;
        const size = this.#sizeOverlay();
        if (!canvas || !sg || !size) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(this.#overlayDpr, 0, 0, this.#overlayDpr, 0, 0);
        ctx.clearRect(0, 0, size.width, size.height);
        if (!this.#hovered.size && !this.#overlayQuads.length) {
            this.#syncCursor(undefined);
            return;
        }
        const glRect = sg.renderer.renderer.domElement.getBoundingClientRect();
        const overlayRect = canvas.getBoundingClientRect();
        const offsetX = glRect.left - overlayRect.left;
        const offsetY = glRect.top - overlayRect.top;
        // Host quads first (content highlights), affordance outlines above.
        for (const quad of this.#overlayQuads) {
            const z = quad.z ?? 0;
            const corners = [
                [quad.x, quad.y],
                [quad.x + quad.width, quad.y],
                [quad.x + quad.width, quad.y + quad.height],
                [quad.x, quad.y + quad.height],
            ]
                .map(([x, y]) => this.projectWorld([x!, y!, z]))
                .map((corner) =>
                    corner ? { x: corner.x + offsetX, y: corner.y + offsetY } : undefined,
                );
            if (corners.some((corner) => !corner)) continue;
            ctx.beginPath();
            corners.forEach((corner, index) =>
                index ? ctx.lineTo(corner!.x, corner!.y) : ctx.moveTo(corner!.x, corner!.y),
            );
            ctx.closePath();
            if (quad.fill) {
                ctx.fillStyle = quad.fill;
                ctx.fill();
            }
            if (quad.stroke) {
                ctx.strokeStyle = quad.stroke;
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        }
        let cursor: string | undefined;
        for (const { id, areaId } of this.#hovered.values()) {
            const node = sg.graph.queryEngine.getNode(id);
            if (!node) continue;
            const nodeData = node.data as {
                affordances?: unknown;
                metaWidget?: unknown;
                hitAreas?: unknown;
            };
            // `metaWidget: false` is the host's existing "I draw my own hover
            // chrome" opt-out (core HoverMetaWidget honours it the same way);
            // hosts on the DOM metaframe fallback keep it and draw no double frame.
            if (nodeData.metaWidget === false) continue;
            const declared = nodeData.affordances;
            const first = Array.isArray(declared) ? declared[0] : undefined;
            if (typeof first !== 'string' || !AFFORDANCES[first as MetaframeAffordance]) continue;
            // A hovered area's own affordance wins (buttons activate, the
            // grip resizes, the head moves); the node declaration is the
            // opt-in, so hosts that declare nothing draw nothing.
            const areas = (
                Array.isArray(nodeData.hitAreas) ? nodeData.hitAreas : []
            ) as readonly {
                id?: unknown;
                affordance?: unknown;
                x?: unknown;
                y?: unknown;
                width?: unknown;
                height?: unknown;
            }[];
            const area = areaId !== undefined ? areas.find((entry) => entry?.id === areaId) : undefined;
            const effective = (
                typeof area?.affordance === 'string' &&
                AFFORDANCES[area.affordance as MetaframeAffordance]
                    ? area.affordance
                    : first
            ) as MetaframeAffordance;
            const info = AFFORDANCES[effective];
            cursor = info.cursor;
            const bounds = node.bounds;
            if (!bounds.width || !bounds.height) continue;
            // Activate areas outline the area itself (the DOM metaframe
            // framed buttons); gestures outline the whole node (move/resize
            // framed the owning element). Areas are centred-local: convert
            // through the node centre (bounds would drift under hover scale).
            const rect =
                effective === 'activate' &&
                area &&
                typeof area.x === 'number' &&
                typeof area.y === 'number' &&
                typeof area.width === 'number' &&
                typeof area.height === 'number'
                    ? {
                          x: node.position.x + area.x,
                          y: node.position.y + area.y,
                          width: area.width,
                          height: area.height,
                      }
                    : bounds;
            const z = node.position.z;
            const corners = [
                [rect.x, rect.y],
                [rect.x + rect.width, rect.y],
                [rect.x + rect.width, rect.y + rect.height],
                [rect.x, rect.y + rect.height],
            ].map(([x, y]) => this.projectWorld([x!, y!, z]));
            if (corners.some((corner) => !corner)) continue;
            const points = corners.map((corner) => ({
                x: corner!.x + offsetX,
                y: corner!.y + offsetY,
            }));
            const minX = Math.min(...points.map((point) => point.x)) - 2;
            const minY = Math.min(...points.map((point) => point.y)) - 2;
            const maxX = Math.max(...points.map((point) => point.x)) + 2;
            const maxY = Math.max(...points.map((point) => point.y)) + 2;
            ctx.save();
            ctx.globalAlpha = 0.85;
            if (effective === 'zoom') {
                ctx.globalAlpha = 0.09;
                ctx.fillStyle = info.color;
                ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
                ctx.globalAlpha = 0.85;
            }
            ctx.strokeStyle = info.color;
            ctx.lineWidth = 2;
            ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
            if (effective === 'resize') {
                ctx.fillStyle = info.color;
                ctx.fillRect(maxX - 7, maxY - 7, 7, 7);
            }
            ctx.restore();
            this.#drawChip(ctx, info, minX, minY);
        }
        this.#syncCursor(cursor);
    }

    // DOM-metaframe label parity: the one-icon chip naming the affordance,
    // above the outline (tucked inside when the outline hugs the top edge).
    #drawChip(
        ctx: CanvasRenderingContext2D,
        info: (typeof AFFORDANCES)[MetaframeAffordance],
        minX: number,
        minY: number,
    ): void {
        ctx.save();
        ctx.font = '600 11px ui-monospace, monospace';
        const width = Math.ceil(ctx.measureText(info.icon).width) + 14;
        const height = 20;
        const y = minY < 26 ? minY + 4 : minY - 23;
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = '#16191d';
        ctx.fillRect(minX, y, width, height);
        ctx.globalAlpha = 0.62;
        ctx.strokeStyle = info.color;
        ctx.lineWidth = 1;
        ctx.strokeRect(minX + 0.5, y + 0.5, width - 1, height - 1);
        ctx.globalAlpha = 1;
        ctx.fillStyle = info.color;
        ctx.textBaseline = 'top';
        ctx.fillText(info.icon, minX + 7, y + 2);
        ctx.restore();
    }

    // The OS cursor is singular: it follows the most recent hovered pointer's
    // affordance, arbitrated through core's CursorManager reason stack so
    // drag/pan/box-select cursors keep winning. (The DOM metaframe set a
    // stage CSS cursor; in the adapter path the GL canvas cursor is
    // core-owned, so a direct style write would fight the manager.)
    #syncCursor(cursor: string | undefined): void {
        const plugin = this.#sg?.pluginManager.get('interaction') as
            | {
                  cursorManager?: {
                      set(mode: string, reason: string): void;
                      clear(reason: string): void;
                  };
              }
            | undefined;
        const manager = plugin?.cursorManager;
        if (!manager) return;
        if (cursor) manager.set(cursor, 'affordance');
        else manager.clear('affordance');
    }

    setOverlayQuads(quads: readonly OverlayQuad[]): void {
        this.#overlayQuads = [...quads];
        this.#drawOverlay();
    }

    // Expose the animation controller for benchmarking and frame metrics.
    getAnimationController(): { animate: (timestamp: number) => void } | undefined {
        return this.#sg?.animationController;
    }

    // Expose the underlying SpaceGraph instance for advanced use cases
    getSpaceGraph(): import('spacegraphjs/activity').SpaceGraph | null | undefined {
        return this.#sg;
    }

    // The core owns the camera and the cards; the adapter only translates the request.
    setCardFacing(facing: CardFacing): void {
        this.#sg?.setCardFacing(facing);
    }

    setProjection(projection: Projection): void {
        this.#applyDepth(projection === '2d' ? 'flat' : 'orbit');
    }

    setDepth(depth: DepthMode): void {
        this.#applyDepth(depth);
    }

    // The core owns camera framing and depth treatment (contract rule 1); the adapter only translates the
    // requested depth into the core call.
    #applyDepth(depth: DepthMode): void {
        this.#sg?.setDepth(depth);
    }

    #bind(): void {
        const sg = this.#sg!;
        const on = <K extends keyof SpaceGraphEvents>(
            type: K,
            handler: (payload: SpaceGraphEvents[K]) => void,
        ) => {
            sg.events.on(type, handler);
            this.registerListener(() => sg.events.off(type, handler));
        };
        on('node:click', (payload) => {
            const areaId = areaIdOf(payload);
            const pointerId = pointerIdOf(payload);
            this.emit('nodeClick', {
                id: idOf(payload) || nodeIdOf(payload),
                ...(areaId !== undefined ? { areaId } : {}),
                ...(pointerId !== undefined ? { pointerId } : {}),
            });
        });
        on('edge:click', (payload) => this.emit('edgeClick', { id: idOf(payload) }));
        on('background:click', () => this.emit('backgroundClick', undefined));
        on('node:dblclick', (payload) => {
            const areaId = areaIdOf(payload);
            this.emit('nodeDoubleClick', {
                id: idOf(payload) || nodeIdOf(payload),
                ...(areaId !== undefined ? { areaId } : {}),
            });
        });
        on('node:pointerenter', (payload) => {
            const pointerId = pointerIdOf(payload);
            const areaId = areaIdOf(payload);
            const id = nodeIdOf(payload);
            if (id) {
                // Re-insert so iteration order stays most-recent-first for
                // the single OS cursor and the last-drawn chip.
                this.#hovered.delete(pointerId ?? 0);
                this.#hovered.set(pointerId ?? 0, {
                    id,
                    ...(areaId !== undefined ? { areaId } : {}),
                });
            }
            this.emit('hoverChange', {
                id,
                kind: 'node',
                ...(pointerId !== undefined ? { pointerId } : {}),
                ...(areaId !== undefined ? { areaId } : {}),
            });
            this.#drawOverlay();
        });
        on('node:pointerleave', (payload) => {
            const pointerId = pointerIdOf(payload);
            this.#hovered.delete(pointerId ?? 0);
            this.emit('hoverChange', {
                ...(pointerId !== undefined ? { pointerId } : {}),
            });
            this.#drawOverlay();
        });
        on('node:pointerdown', (payload) => {
            const areaId = areaIdOf(payload);
            const pointerId = pointerIdOf(payload);
            this.emit('nodePointerDown', {
                id: idOf(payload) || nodeIdOf(payload),
                ...(areaId !== undefined ? { areaId } : {}),
                ...(pointerId !== undefined ? { pointerId } : {}),
            });
        });
        on('node:pointerup', (payload) => {
            const areaId = areaIdOf(payload);
            const pointerId = pointerIdOf(payload);
            this.emit('nodePointerUp', {
                id: idOf(payload) || nodeIdOf(payload),
                ...(areaId !== undefined ? { areaId } : {}),
                ...(pointerId !== undefined ? { pointerId } : {}),
            });
        });
        on('interaction:drag', () => this.#drawOverlay());
        on('interaction:dragend', () => this.#drawOverlay());
        on('interaction:dragend', (payload) => {
            const moved = payload as {
                nodes?: readonly { id: string; position: [number, number, number] }[];
            };
            if (moved.nodes) this.emit('nodeMoved', { nodes: moved.nodes });
        });
        on('node:resizeend', (payload) => {
            const resized = payload as {
                node: { id: string; position: { x: number; y: number; z: number } };
                finalSize: { width: number; height: number };
            };
            this.emit('nodeResized', {
                id: resized.node.id,
                size: [resized.finalSize.width, resized.finalSize.height],
                position: [
                    resized.node.position.x,
                    resized.node.position.y,
                    resized.node.position.z,
                ],
            });
        });
        on('selection:changed', (payload) => {
            if (this.applyingSelection) return;
            this.emit('selectionChange', { ids: idsOf(payload) });
        });
        on('camera:change', (payload) => this.#emitViewport(payload as RendererViewport));
    }

    #emitViewport(viewport: RendererViewport): void {
        const sg = this.#sg;
        const zoomBandsPlugin = sg?.pluginManager.get('zoom-bands') as
            { bands: { band: string } } | undefined;
        const band = viewport.band ?? zoomBandsPlugin?.bands.band;
        this.emit('viewportChange', {
            zoom: viewport.zoom,
            center: viewport.center,
            ...(viewport.extent !== undefined ? { extent: viewport.extent } : {}),
            ...(band !== undefined ? { band } : {}),
        });
        if (band && band !== this.#band) {
            this.#band = band;
            this.emit('bandChange', { band, zoom: viewport.zoom });
        }
        this.#drawOverlay();
    }
}

export type { GraphRenderer } from '@spacegraphjs/renderer';
