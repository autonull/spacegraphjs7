import { foldKernelOps, type Kernel, type KernelOp } from '@spacegraphjs/kernel';
import {
    classifyTrace,
    type TraceConfig,
    type TraceEdge,
    type TraceModel,
    type TraceNode,
    type TraceOverlay,
    type TraceTraversal,
} from '@spacegraphjs/trace';
import {
    buildWorkflowView,
    downstream,
    ledHere,
    roleOf,
    upstream,
    why,
    type WorkflowTrace,
    type WorkflowView,
} from '@spacegraphjs/workflow';
import { terminalDiff, type TerminalLine, type TerminalLineDiff } from 'spacegraphjs/terminal';

/** Recorded relations only. `waits.on` and `sleeps-on` are reversed so prerequisite/signal -> waiter. */
const EDGE_ROLES: Readonly<Record<string, { readonly kind: string; readonly reverse?: true }>> = {
    owns: { kind: 'contains' },
    delegates: { kind: 'delegates' },
    'waiting.on': { kind: 'orders', reverse: true },
    'sleeps-on': { kind: 'contains', reverse: true },
    retry: { kind: 'retries' },
    writes: { kind: 'writes' },
};

const DOWNSTREAM = new Set(['orders', 'writes', 'delegates', 'retries']);
const PROVENANCE = new Set(['writes', 'delegates', 'contains']);

const numberAt = (data: Record<string, unknown>, key: string): number | undefined =>
    typeof data[key] === 'number' ? (data[key] as number) : undefined;

const roleFor = (node: Kernel['nodes'][number]): string | undefined => {
    const data = node.data ?? {};
    if (typeof data['role'] === 'string') return undefined;
    if (node.kind !== 'task') {
        if (node.kind === 'pending' && data['signal']) return 'trigger';
        if (node.kind === 'action' || node.kind === 'state') return 'run';
        if (node.kind === 'artifact') return 'artifact';
        return undefined;
    }
    if (data['retryOf'] !== undefined) return 'retry';
    const kind = String(data['kind'] ?? '');
    if (kind.endsWith('.orchestrator')) return 'workflow';
    if (kind.endsWith('.gate')) return 'trigger';
    if (data['status'] === 'running' || (numberAt(data, 'attempt') ?? 0) > 1) return 'run';
    return 'step';
};

/** Project one folded kernel into workflow vocabulary without changing any id. */
export const planOps = (kernel: Pick<Kernel, 'nodes' | 'edges'>): readonly KernelOp[] => [
    ...kernel.nodes.map((node) => {
        const data = { ...(node.data ?? {}) };
        const role = roleFor(node);
        if (role) data['role'] = role;
        if (node.kind === 'task') {
            const taskID = String(data['taskId'] ?? node.id);
            data['stepId'] ??= taskID;
            const deadline = numberAt(data, 'until');
            if (deadline !== undefined) data['deadline'] = deadline;
        }
        return { op: 'add-node' as const, node: { ...node, data } };
    }),
    ...kernel.edges.map((edge) => {
        const mapped = EDGE_ROLES[edge.kind];
        if (!mapped) return { op: 'add-edge' as const, edge };
        return {
            op: 'add-edge' as const,
            edge: {
                ...edge,
                kind: mapped.kind,
                ...(mapped.reverse ? { source: edge.target, target: edge.source } : {}),
            },
        };
    }),
];

/** One derived WorkflowView over the folded kernel; the kernel itself remains the only store. */
export const planView = (kernel: Pick<Kernel, 'nodes' | 'edges'>): WorkflowView =>
    buildWorkflowView(foldKernelOps(planOps(kernel)));

const indexOf = <T extends { readonly id: string }>(nodes: readonly T[]): ReadonlyMap<string, T> =>
    new Map(nodes.map((node) => [node.id, node]));

const containsParents = (edges: readonly TraceEdge[]): ReadonlyMap<string, string> => {
    const parents = new Map<string, string>();
    for (const edge of edges)
        if (edge.kind === 'contains' && !parents.has(edge.target))
            parents.set(edge.target, edge.source);
    return parents;
};

const chain = (
    start: string,
    next: ReadonlyMap<string, string>,
    nodes: ReadonlyMap<string, TraceNode>,
): readonly TraceNode[] => {
    const result: TraceNode[] = [];
    const seen = new Set([start]);
    let current = next.get(start);
    while (current && !seen.has(current)) {
        seen.add(current);
        const node = nodes.get(current);
        if (!node) break;
        result.push(node);
        current = next.get(current);
    }
    return result;
};

/** classifyTrace needs host traversal; all of it walks the same recorded edges as the selectors. */
export const planTraceConfig = (view: WorkflowView): TraceConfig => {
    const model: TraceModel = {
        ...view,
        turns: view.turns ?? [],
        turnByMessageID: new Map<string, string>(),
        nodes: view.nodes as readonly TraceNode[],
        edges: view.edges as readonly TraceEdge[],
    };
    // Indexes built once per config: classifyTrace calls ancestors/incoming once per answer id,
    // and rebuilding these maps per call made a single classification O(answers x (nodes + edges)).
    const nodesByID = indexOf(model.nodes);
    const parents = containsParents(model.edges);
    const incomingAdj = new Map<string, TraceEdge[]>();
    const outgoingAdj = new Map<string, TraceEdge[]>();
    const downstreamAdj = new Map<string, TraceEdge[]>();
    const ordersNext = new Map<string, string>();
    const ordersPrevious = new Map<string, string>();
    for (const edge of model.edges) {
        const incoming = incomingAdj.get(edge.target) ?? [];
        incoming.push(edge);
        incomingAdj.set(edge.target, incoming);
        const outgoing = outgoingAdj.get(edge.source) ?? [];
        outgoing.push(edge);
        outgoingAdj.set(edge.source, outgoing);
        if (DOWNSTREAM.has(edge.kind)) {
            const down = downstreamAdj.get(edge.source) ?? [];
            down.push(edge);
            downstreamAdj.set(edge.source, down);
        }
        if (edge.kind === 'orders') {
            if (!ordersNext.has(edge.source)) ordersNext.set(edge.source, edge.target);
            if (!ordersPrevious.has(edge.target)) ordersPrevious.set(edge.target, edge.source);
        }
    }
    const childrenIndex = new Map<string, readonly string[]>();
    for (const [child, parent] of parents) {
        const siblings = (childrenIndex.get(parent) as string[] | undefined) ?? [];
        siblings.push(child);
        childrenIndex.set(parent, siblings);
    }
    const traversal: TraceTraversal = {
        incoming: (_source, id) => incomingAdj.get(id) ?? [],
        outgoing: (_source, id) => outgoingAdj.get(id) ?? [],
        ancestors: (_source, id) => chain(id, parents, nodesByID),
        forwardChain: (_source, id) => chain(id, ordersNext, nodesByID),
        downstreamChain: (_source, id) => {
            const result: { node: TraceNode; edge: TraceEdge; confidence: string }[] = [];
            const seen = new Set([id]);
            const walk = (from: string): void => {
                for (const edge of downstreamAdj.get(from) ?? []) {
                    if (seen.has(edge.target)) continue;
                    const node = nodesByID.get(edge.target);
                    if (!node) continue;
                    seen.add(edge.target);
                    result.push({
                        node,
                        edge,
                        confidence:
                            edge.data?.['confidence'] === 'structural' ? 'structural' : 'explicit',
                    });
                    walk(edge.target);
                }
            };
            walk(id);
            return result;
        },
        nodeIndex: () => nodesByID,
        parentIndex: () => parents,
        childIndex: () => childrenIndex,
        sequenceIndex: () => ({ next: ordersNext, previous: ordersPrevious }),
    };
    return {
        model,
        traversal,
        vocabulary: {
            provenanceEdgeKinds: PROVENANCE,
            readEdgeKinds: new Set(['contains']),
            downstreamEdgeKinds: DOWNSTREAM,
        },
    };
};

export type PlanExplanation = {
    readonly why: WorkflowTrace;
    readonly ledHere: WorkflowTrace;
    readonly upstream: WorkflowTrace;
    readonly downstream: WorkflowTrace;
    readonly overlay: TraceOverlay;
};

/** One explanation path for every directional question; no prose parsing, no inferred edges. */
export const planExplanation = (view: WorkflowView, id: string): PlanExplanation => ({
    why: why(view, id),
    ledHere: ledHere(view, id),
    upstream: upstream(view, id),
    downstream: downstream(view, id),
    overlay: classifyTrace(planTraceConfig(view), 'why', id),
});

const planLines = (view: WorkflowView): readonly TerminalLine[] =>
    view.nodes
        .filter((node) => roleOf(node) === 'step' || roleOf(node) === 'retry')
        .map((node) => ({
            id: node.id,
            kind: node.kind,
            status: String((node.data as Record<string, unknown>)['status'] ?? 'complete'),
            label: node.label,
            text: `${node.label} · ${String((node.data as Record<string, unknown>)['status'] ?? 'complete')}`,
            turn: (view.turns?.indexOf(node.id) ?? -1) + 1 || undefined,
        }));

/** Reuse the console differ for two committed plan prefixes. */
export const planDiff = (left: WorkflowView, right: WorkflowView): TerminalLineDiff =>
    terminalDiff(planLines(left), planLines(right));
