import type {
    AdapterAxisLabel,
    AdapterEdge,
    AdapterLaneLabel,
    AdapterModel,
    AdapterNode,
    BuildOptions,
    ModelAdapter,
} from '@spacegraphjs/adapter';
import type { RenderModel } from '@spacegraphjs/renderer';
import { GraphController, type ControlModel, type ControlRenderer } from 'spacegraphjs/control';
import type { GraphLayout } from 'spacegraphjs/layout';

/**
 * The generic graph-host core: a domain model, its adapter and its controller, wired into
 * the layout → render-model pipeline every host repeats. Hosts keep only what is domain:
 * the model itself, `layoutOf` (view semantics), lane/axis captions, scoping, and any
 * capability context built on top. `DemoHost` is the first consumer; a pi host surface is
 * the intended second.
 */
export interface GraphHostOptions<
    Domain extends AdapterModel<Node, Edge>,
    Node extends AdapterNode = AdapterNode,
    Edge extends AdapterEdge = AdapterEdge,
    Level extends string = string,
    View extends string = string,
> {
    /** The host's domain model; the same object the adapter builds from. */
    readonly model: Domain;
    /** Builds render models from the domain model. */
    readonly adapter: ModelAdapter<Node, Edge, Level, Domain>;
    /** Selection/bands/trail state machine; created with defaults when omitted. */
    readonly controller?: GraphController;
    /** Derives the controller's model; defaults to the adapter-node fields. */
    readonly controlModel?: (model: Domain) => ControlModel;
    /** The layout of any view, over the model. Domain-owned semantics. */
    readonly layoutOf: (view: View) => GraphLayout;
    /** The view currently shown. */
    readonly view: () => View;
    /** The semantic level currently drawn. */
    readonly level: () => Level;
    /**
     * Whether band chrome draws for a view. Return undefined (or omit) to leave the
     * adapter's default band behavior untouched.
     */
    readonly bandsForView?: (view: View) => boolean | undefined;
    /** Lane-gutter captions for a layout; omitted means no lane labels. */
    readonly laneLabels?: (layout: GraphLayout) => readonly AdapterLaneLabel[] | undefined;
    /**
     * Runs after `mountRenderer` mounts the renderer and before the controller binds.
     * Host-owned setup that must happen in that window (vision strategy, depth clamp).
     */
    readonly betweenMountAndBind?: () => Promise<void> | void;
    /**
     * Whether `mountRenderer` binds the controller to the renderer (default true).
     * Hosts whose selection lives outside the controller pass false and mount only.
     */
    readonly bindOnMount?: boolean;
    /** Row/column captions for a layout; omitted means no axis labels. */
    readonly axisLabels?: (layout: GraphLayout) => readonly AdapterAxisLabel[] | undefined;
}

export interface GraphHost<
    Domain extends AdapterModel<Node, Edge>,
    Node extends AdapterNode = AdapterNode,
    Edge extends AdapterEdge = AdapterEdge,
    Level extends string = string,
    View extends string = string,
> {
    /** The model currently installed; replaced by `setModel`. */
    readonly model: Domain;
    readonly adapter: ModelAdapter<Node, Edge, Level, Domain>;
    readonly controller: GraphController;
    /** Install a new model: stores it and re-derives the controller model from it. */
    setModel(model: Domain): void;
    /** The layout of the current view. */
    layout(): GraphLayout;
    /** The layout of any view, over the same model. */
    layoutOf(view: View): GraphLayout;
    /**
     * The render model at the current level. An explicit `model` builds ephemeral
     * (leaves the stored model and controller untouched); `overrides` patch individual
     * build options (positions, renderCard, bands, focus, labels) for this build.
     */
    renderModel(model?: Domain, overrides?: Partial<BuildOptions<Node, Level>>): RenderModel;
    /** Replace the controller selection. */
    select(ids: readonly string[]): void;
    /**
     * Mount a renderer into `container`, run the `betweenMountAndBind` hook, then bind
     * the controller (unless `bindOnMount` is false). Resolves to an unbind function;
     * the host still owns the renderer's lifecycle (dispose stays app-owned).
     */
    mountRenderer<Options>(
        renderer: MountableRenderer<Options>,
        container: HTMLElement,
        options: Options,
    ): Promise<() => void>;
}

/** A renderer the host core can mount: the controller surface plus a mount step. */
export interface MountableRenderer<Options> extends ControlRenderer {
    mount(container: HTMLElement, options: Options): Promise<void> | void;
}

/** The controller model derivable from any adapter model: id/label/kind/summary/status per node. */
function defaultControlModel<
    Domain extends AdapterModel<Node, Edge>,
    Node extends AdapterNode,
    Edge extends AdapterEdge,
>(model: Domain): ControlModel {
    return {
        nodes: model.nodes.map((node) => ({
            id: node.id,
            label: node.label,
            kind: node.kind,
            status: node.status,
            ...(node.summary !== undefined ? { summary: node.summary } : {}),
        })),
        edges: model.edges.map((edge) => ({
            id: edge.id,
            source: edge.source,
            target: edge.target,
            kind: edge.kind,
            ...(edge.label !== undefined ? { label: edge.label } : {}),
            ...(edge.confidence !== undefined ? { confidence: edge.confidence } : {}),
        })),
    };
}

export function createGraphHost<
    Domain extends AdapterModel<Node, Edge>,
    Node extends AdapterNode = AdapterNode,
    Edge extends AdapterEdge = AdapterEdge,
    Level extends string = string,
    View extends string = string,
>(
    options: GraphHostOptions<Domain, Node, Edge, Level, View>,
): GraphHost<Domain, Node, Edge, Level, View> {
    const controller = options.controller ?? new GraphController();
    const derive = options.controlModel ?? defaultControlModel;
    let current = options.model;
    controller.setModel(derive(current));

    const layoutOf = (view: View): GraphLayout => options.layoutOf(view);

    return {
        get model() {
            return current;
        },
        adapter: options.adapter,
        controller,
        setModel: (model) => {
            current = model;
            controller.setModel(derive(model));
        },
        layout: () => layoutOf(options.view()),
        layoutOf,
        renderModel: (model, overrides) => {
            const layout = layoutOf(options.view());
            const bands = overrides?.bands ?? options.bandsForView?.(options.view());
            const focus = overrides?.focus ?? controller.selection[0];
            const laneLabels = overrides?.laneLabels ?? options.laneLabels?.(layout);
            const axisLabels = overrides?.axisLabels ?? options.axisLabels?.(layout);
            return options.adapter.build(model ?? current, {
                level: overrides?.level ?? options.level(),
                positions: overrides?.positions ?? layout.positions,
                edges: overrides?.edges ?? true,
                ...(focus !== undefined ? { focus } : {}),
                ...(bands !== undefined ? { bands } : {}),
                ...(overrides?.cardBudget !== undefined
                    ? { cardBudget: overrides.cardBudget }
                    : {}),
                ...(overrides?.bundle !== undefined ? { bundle: overrides.bundle } : {}),
                ...(overrides?.neighborhoodOpacity !== undefined
                    ? { neighborhoodOpacity: overrides.neighborhoodOpacity }
                    : {}),
                ...(overrides?.renderCard !== undefined
                    ? { renderCard: overrides.renderCard }
                    : {}),
                ...(overrides?.renderBand !== undefined
                    ? { renderBand: overrides.renderBand }
                    : {}),
                ...(laneLabels !== undefined ? { laneLabels } : {}),
                ...(axisLabels !== undefined ? { axisLabels } : {}),
            });
        },
        select: (ids) => controller.select(ids),
        mountRenderer: async (renderer, container, mountOptions) => {
            await renderer.mount(container, mountOptions);
            if (options.betweenMountAndBind) await options.betweenMountAndBind();
            if (options.bindOnMount === false) return () => {};
            controller.bind(renderer);
            return () => controller.unbind();
        },
    };
}
