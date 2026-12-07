import { diffCollectionById } from '@spacegraphjs/kernel';
import type { RenderModel, RenderNode, RenderEdge, RenderModelPatch } from '@spacegraphjs/renderer';

/** Structural equality for serializable host data (render models are JSON-shaped by contract). */
function deepEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
        return (
            Array.isArray(a) &&
            Array.isArray(b) &&
            a.length === b.length &&
            a.every((value, index) => deepEqual(value, b[index]))
        );
    }
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b as object);
    return (
        aKeys.length === bKeys.length &&
        aKeys.every((key) =>
            deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
        )
    );
}

/** Every field a renderer redraws, including host data and emphasis. */
function nodeEqual(a: RenderNode, b: RenderNode): boolean {
    return (
        a.kind === b.kind &&
        a.label === b.label &&
        a.summary === b.summary &&
        a.html === b.html &&
        a.status === b.status &&
        a.visible === b.visible &&
        a.interactive === b.interactive &&
        a.shape === b.shape &&
        a.parent === b.parent &&
        a.emphasis === b.emphasis &&
        deepEqual(a.position, b.position) &&
        deepEqual(a.size, b.size) &&
        deepEqual(a.widgets, b.widgets) &&
        deepEqual(a.widgetSlots, b.widgetSlots) &&
        deepEqual(a.data, b.data)
    );
}

/** Every field a renderer redraws. */
function edgeEqual(a: RenderEdge, b: RenderEdge): boolean {
    return (
        a.source === b.source &&
        a.target === b.target &&
        a.kind === b.kind &&
        a.label === b.label &&
        a.confidence === b.confidence &&
        a.visible === b.visible &&
        a.directed === b.directed &&
        a.style === b.style &&
        a.emphasis === b.emphasis &&
        deepEqual(a.data, b.data)
    );
}

/**
 * The difference between two render models as a patch with full node/edge data.
 * A host that streams rebuilds the model and hands the patch to the renderer for
 * incremental updates. Structural equality (not serialized fingerprints) keeps the
 * unchanged majority cheap when the host rebuilds every node object per model.
 */
export function diffRenderModels(previous: RenderModel, next: RenderModel): RenderModelPatch {
    const nodes = diffCollectionById(previous.nodes, next.nodes, undefined, nodeEqual);
    const edges = diffCollectionById(previous.edges, next.edges, undefined, edgeEqual);
    return {
        nodes: {
            added: nodes.added,
            removed: nodes.removed.map((node) => node.id),
            changed: nodes.changed.map((change) => change.after),
        },
        edges: {
            added: edges.added,
            removed: edges.removed.map((edge) => edge.id),
            changed: edges.changed.map((change) => change.after),
        },
    };
}
