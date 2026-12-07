import type {
    AdapterAxisLabel,
    AdapterEdge,
    AdapterLaneLabel,
    AdapterModel,
    AdapterNode,
    ModelAdapter,
} from '@spacegraphjs/adapter';
import type { RenderModel } from '@spacegraphjs/renderer';
import { GraphController, type ControlModel } from 'spacegraphjs/control';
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
    /** Whether band chrome draws for a view; defaults to drawn for every view. */
    readonly bandsForView?: (view: View) => boolean;
    /** Lane-gutter captions for a layout; omitted means no lane labels. */
    readonly laneLabels?: (layout: GraphLayout) => readonly AdapterLaneLabel[] | undefined;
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
    readonly model: Domain;
    readonly adapter: ModelAdapter<Node, Edge, Level, Domain>;
    readonly controller: GraphController;
    /** The layout of the current view. */
    layout(): GraphLayout;
    /** The layout of any view, over the same model. */
    layoutOf(view: View): GraphLayout;
    /** The render model of the current view at the current level. */
    renderModel(): RenderModel;
    /** Replace the controller selection. */
    select(ids: readonly string[]): void;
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
            summary: node.summary,
            status: node.status,
        })),
        edges: model.edges.map((edge) => ({
            id: edge.id,
            source: edge.source,
            target: edge.target,
            kind: edge.kind,
            label: edge.label,
            confidence: edge.confidence,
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
    controller.setModel((options.controlModel ?? defaultControlModel)(options.model));

    const layoutOf = (view: View): GraphLayout => options.layoutOf(view);

    return {
        model: options.model,
        adapter: options.adapter,
        controller,
        layout: () => layoutOf(options.view()),
        layoutOf,
        renderModel: () => {
            const layout = layoutOf(options.view());
            return options.adapter.build(options.model, {
                level: options.level(),
                positions: layout.positions,
                focus: controller.selection[0],
                bands: options.bandsForView?.(options.view()) ?? true,
                edges: true,
                laneLabels: options.laneLabels?.(layout),
                axisLabels: options.axisLabels?.(layout),
            });
        },
        select: (ids) => controller.select(ids),
    };
}
