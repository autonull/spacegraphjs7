import { MinimapPlugin, type InteractionPlugin } from '../plugins';
import { HUDPlugin } from '../plugins/HUDPlugin';
import { SpaceGraph } from '../SpaceGraph';
import type { Edge, EdgeSpec, GraphImportData, GraphSpec, Node, NodeSpec } from '../types';
import {
    addGrid,
    renderButtons,
    renderToolbarActions,
    syncModeToggle,
    updateStatsHUD,
} from './SpaceGraphAppHUD';
import { setupHotkeys, setupInteractionHandlers } from './SpaceGraphAppInteraction';
import { refreshChrome, setTheme } from './SpaceGraphAppTheme';

export interface SpaceGraphAppOptions {
    spec?: GraphSpec;
    title?: string;
    description?: string;
    enableMinimap?: boolean;
    enableInteraction?: boolean;
    selectionHighlightClass?: string;
    selectionHighlightColor?: number;
    selectionHighlightEdgeColor?: number;
    theme?: {
        primaryColor?: string;
        secondaryColor?: string;
        backgroundColor?: string;
    };
    onNodeSelect?: (nodes: Node[]) => void;
    onNodeDblClick?: (node: Node) => void;
    nodeContextMenu?: (node: Node) => Array<{ label: string; action: () => void }>;
    onEdgeSelect?: (edges: Edge[]) => void;
    onEdgeDblClick?: (edge: Edge) => void;
    edgeContextMenu?: (edge: Edge) => Array<{ label: string; action: () => void }>;
    onEdgeCreate?: (source: Node, target: Node) => void;
    edgeTooltip?: (edge: Edge) => string | HTMLElement;
    graphContextMenu?: () => Array<{ label: string; action: () => void }>;
    nodeTooltip?: (node: Node) => string | HTMLElement;
    enableGrid?: boolean;
    enableSearch?: boolean;
    hotkeys?: Record<string, () => void>;
    toolbarActions?: AppButtonConfig[];
    actions?: AppButtonConfig[];
}

export interface AppButtonConfig {
    id: string;
    label: string;
    icon?: string;
    onClick: () => void;
}

export class SpaceGraphApp {
    public readonly sg: SpaceGraph;
    public readonly options: SpaceGraphAppOptions;
    public hud!: HUDPlugin;
    public currentSelected = new Set<Node>();
    public currentSelectedEdges = new Set<Edge>();
    public buttons: AppButtonConfig[] = [];
    public toolbarActions: AppButtonConfig[] = [];
    public _zoomSliderHandler: (() => void) | undefined = undefined;
    readonly #disposers: (() => void)[] = [];
    private originalColors = new Map<Node | Edge, number>();

    private constructor(sg: SpaceGraph, options: SpaceGraphAppOptions) {
        this.sg = sg;
        this.options = options;
    }

    static async create(
        container: HTMLElement | string,
        options: SpaceGraphAppOptions = {},
    ): Promise<SpaceGraphApp> {
        const resolvedOptions: SpaceGraphAppOptions = {
            enableMinimap: true,
            enableInteraction: true,
            selectionHighlightClass: 'sg-node-selected',
            selectionHighlightColor: 0xffffff,
            ...options,
        };

        const theme = {
            primaryColor: '#3b82f6',
            secondaryColor: '#8b5cf6',
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            ...resolvedOptions.theme,
        };
        resolvedOptions.theme = theme;

        const sg = await SpaceGraph.create(
            container,
            resolvedOptions.spec ?? { nodes: [], edges: [] },
        );
        const app = new SpaceGraphApp(sg, resolvedOptions);

        if (resolvedOptions.actions) app.buttons.push(...resolvedOptions.actions);
        if (resolvedOptions.toolbarActions)
            app.toolbarActions.push(...resolvedOptions.toolbarActions);

        app.#disposers.push(setupHotkeys(app));

        app.hud = new HUDPlugin();
        app.sg.pluginManager.register('HUDPlugin', app.hud);

        if (resolvedOptions.enableMinimap) {
            app.sg.pluginManager.register('MinimapPlugin', new MinimapPlugin());
        }

        await app.sg.pluginManager.initAll();

        if (resolvedOptions.enableInteraction) {
            app.#disposers.push(setupInteractionHandlers(app));
        }
        app.#disposers.push(addGrid(app));
        refreshChrome(app, theme);

        return app;
    }

    public setTheme(theme: Partial<SpaceGraphAppOptions['theme']>) {
        setTheme(this, theme ?? {});
    }

    public setMode(mode: 'default' | 'select' | 'connect') {
        const interaction = this.sg.pluginManager.get<InteractionPlugin>('interaction');
        if (interaction) interaction.mode = mode;
        syncModeToggle(this, this.options.theme);
    }

    public clearSelectionStyles() {
        for (const node of this.currentSelected) this._clearStyle(node);
        for (const edge of this.currentSelectedEdges) this._clearStyle(edge);
        this.originalColors.clear();
    }

    public applySelectionStyles() {
        for (const node of this.currentSelected)
            this._applyStyle(node, this.options.selectionHighlightColor);
        for (const edge of this.currentSelectedEdges)
            this._applyStyle(edge, this.options.selectionHighlightEdgeColor);
    }

    public addToolbarAction(config: AppButtonConfig) {
        this.toolbarActions.push(config);
        renderToolbarActions(this);
    }

    public addButton(config: AppButtonConfig) {
        this.buttons.push(config);
        renderButtons(this, this.options.theme);
    }

    public updateStatsHUD() {
        updateStatsHUD(this);
    }

    public showAlert(message: string) {
        this.hud.showAlert(message);
    }

    public showModal(options: {
        title: string;
        html: string;
        width?: string;
        onClose?: () => void;
    }) {
        this.hud.showModal(options.title, options.html, {
            ...(options.width !== undefined ? { width: options.width } : {}),
            ...(options.onClose !== undefined ? { onClose: options.onClose } : {}),
        });
    }

    public hideModal() {
        this.hud.hideModal();
    }

    public showLoading(message?: string) {
        this.hud.showLoading(message ?? '');
    }

    public hideLoading() {
        this.hud.hideLoading();
    }

    public exportData() {
        return this.sg.export();
    }

    public importData(data: GraphImportData) {
        this.sg.import(data);
        this.updateStatsHUD();
    }

    public focusOnNodes(nodeIds: string[], padding = 100, duration = 1.5) {
        this.sg.fitView(padding, duration, nodeIds);
    }

    public addNode(nodeSpec: NodeSpec | Node) {
        this.sg.graph.addNode(nodeSpec);
        this.updateStatsHUD();
    }

    public updateNode(nodeId: string, nodeSpec: Partial<NodeSpec>) {
        this.sg.graph.updateNode(nodeId, nodeSpec);
    }

    public removeNode(nodeId: string) {
        const node = this.sg.graph.queryEngine.getNode(nodeId);
        if (node) {
            this.sg.selection.deselect(nodeId);
            this.sg.graph.removeNode(nodeId);
            this.updateStatsHUD();
        }
    }

    public addEdge(edgeSpec: EdgeSpec | Edge) {
        this.sg.graph.addEdge(edgeSpec);
        this.updateStatsHUD();
    }

    public updateEdge(edgeId: string, edgeSpec: Partial<EdgeSpec>) {
        this.sg.graph.updateEdge(edgeId, edgeSpec);
    }

    public removeEdge(edgeId: string) {
        const edge = this.sg.graph.queryEngine.getEdge(edgeId);
        if (edge) {
            this.sg.selection.deselect(edgeId);
            this.sg.graph.removeEdge(edgeId);
            this.updateStatsHUD();
        }
    }

    public clearSelection() {
        this.sg.clearSelection();
    }

    public getSelectedNodes(): Node[] {
        return [...this.currentSelected];
    }

    public getSelectedEdges(): Edge[] {
        return [...this.currentSelectedEdges];
    }

    public dispose() {
        if (this._zoomSliderHandler) {
            this.sg.events.off('zoom:change', this._zoomSliderHandler);
            this._zoomSliderHandler = undefined;
        }
        for (const dispose of this.#disposers.reverse()) dispose();
        this.#disposers.length = 0;
        this.hud.dispose();
        this.sg.dispose();
    }

    /** The element and class a highlight paints, when the surface is an HTML node and a class is set. */
    private _highlightTarget(
        surface: Node | Edge,
    ): { element: HTMLElement; className: string } | undefined {
        const candidate = surface as { isHtmlNode?: boolean; domElement?: HTMLElement };
        const className = this.options.selectionHighlightClass;
        return className && candidate.isHtmlNode && candidate.domElement
            ? { element: candidate.domElement, className }
            : undefined;
    }

    private _clearStyle(surface: Node | Edge): void {
        const target = this._highlightTarget(surface);
        if (target) {
            target.element.classList.remove(target.className);
            return;
        }
        this._restoreColor(surface);
    }

    private _applyStyle(surface: Node | Edge, color: number | undefined): void {
        const target = this._highlightTarget(surface);
        if (target) {
            target.element.classList.add(target.className);
            return;
        }
        this._highlightColor(surface, color);
    }

    /** Remember a surface's own colour, then paint it with the highlight colour. */
    private _highlightColor(surface: Node | Edge, color: number | undefined): void {
        if (!color || surface.data?.color === undefined) return;
        this.originalColors.set(surface, surface.data.color as number);
        surface.updateSpec({ data: { color } });
    }

    /** Put a surface's own colour back. */
    private _restoreColor(surface: Node | Edge): void {
        if (!this.originalColors.has(surface)) return;
        const color = this.originalColors.get(surface);
        surface.updateSpec({ data: color !== undefined ? { color } : {} });
    }
}
