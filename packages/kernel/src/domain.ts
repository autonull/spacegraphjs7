import { Kernel, type JsonValue } from './kernel';
import type { KernelOp } from './session';
import type { GraphViewData } from './sub-layout';

/** Adds a node with host-supplied data. Domains emit the same shape regardless of vocabulary. */
export const addNode = (
    id: string,
    kind: string,
    label: string,
    data: Record<string, JsonValue>,
): KernelOp => ({ op: 'add-node', node: { id, kind, label, data } });

/** Adds an edge keyed by its kind and endpoints. */
export const addEdge = (kind: string, source: string, target: string): KernelOp => ({
    op: 'add-edge',
    edge: { id: `${kind}:${source}:${target}`, kind, source, target },
});

/** Bound id and ordinal functions from a `DomainEventMapper`, for vocabulary-free op builders. */
export type EventMapperIds = {
    readonly id: (...parts: (string | undefined)[]) => string;
    readonly next: () => string;
};

export type RunStepVocabulary = {
    readonly rootKey: string;
    readonly rootKind: string;
    readonly rootLabel: string;
    readonly rootLane: string;
    readonly stepLane: string;
    readonly runLane: string;
};

/** The run/step/retry op shape shared by domains whose events use a root → step → run hierarchy. */
export const createRunStepOps = (ids: EventMapperIds, v: RunStepVocabulary) => {
    const rootData = (rootID: string): Record<string, JsonValue> => ({ [v.rootKey]: rootID });
    return {
        start: (rootID: string, name: string | undefined, at: number | undefined): KernelOp[] => [
            addNode(ids.id(rootID, v.rootKind), v.rootKind, name ?? v.rootLabel, {
                ...rootData(rootID),
                status: 'active',
                lane: v.rootLane,
                at: at ?? null,
            }),
        ],
        end: (rootID: string, status: string | undefined): KernelOp[] => [
            addNode(ids.id(rootID, v.rootKind), v.rootKind, v.rootLabel, {
                ...rootData(rootID),
                status: status ?? 'complete',
                lane: v.rootLane,
            }),
        ],
        stepStart: (
            rootID: string,
            stepID: string,
            parent: string,
            extra: Record<string, JsonValue>,
        ): KernelOp[] => [
            addNode(ids.id(rootID, stepID), 'step', stepID, {
                ...rootData(rootID),
                stepId: stepID,
                ...extra,
                status: 'active',
                lane: v.stepLane,
            }),
            addEdge('contains', parent, ids.id(rootID, stepID)),
        ],
        stepEnd: (rootID: string, stepID: string, status: string | undefined): KernelOp[] => [
            addNode(ids.id(rootID, stepID), 'step', stepID, {
                ...rootData(rootID),
                stepId: stepID,
                status: status ?? 'complete',
                lane: v.stepLane,
            }),
        ],
        runStart: (
            rootID: string,
            stepID: string,
            runID: string,
            at: number | undefined,
        ): KernelOp[] => [
            addNode(ids.id(rootID, runID), 'run', runID, {
                ...rootData(rootID),
                stepId: stepID,
                runId: runID,
                status: 'active',
                lane: v.runLane,
                at: at ?? null,
            }),
            addEdge('contains', ids.id(rootID, stepID), ids.id(rootID, runID)),
        ],
        runEnd: (
            rootID: string,
            stepID: string,
            runID: string,
            status: string | undefined,
        ): KernelOp[] => [
            addNode(ids.id(rootID, runID), 'run', runID, {
                ...rootData(rootID),
                stepId: stepID,
                runId: runID,
                status: status ?? 'complete',
                lane: v.runLane,
            }),
        ],
        retry: (
            rootID: string,
            stepID: string,
            runID: string,
            id: string | undefined,
            reason: string | undefined,
        ): KernelOp[] => {
            const retryID = ids.id(rootID, stepID, 'retry', id ?? ids.next());
            return [
                addNode(retryID, 'retry', 'Retry', {
                    ...rootData(rootID),
                    stepId: stepID,
                    reason: reason ?? null,
                    role: 'retry',
                    status: 'pending',
                    lane: v.stepLane,
                }),
                addEdge('contains', ids.id(rootID, stepID), retryID),
                addEdge('retries', retryID, ids.id(rootID, runID)),
            ];
        },
    };
};

/** Parent selector: the first qualified candidate, or the domain root. */
export const ownerOf =
    (
        id: EventMapperIds['id'],
        rootID: string,
        rootKind: string,
    ): ((...candidates: (string | undefined)[]) => string) =>
    (...candidates) =>
        id(rootID, candidates.find(Boolean) ?? rootKind);

/** One ordinary binary relation between qualified endpoints. */
export const relationOp = (
    id: EventMapperIds['id'],
    kind: string,
    rootID: string,
    sourceID: string,
    targetID: string,
): KernelOp => addEdge(kind, id(rootID, sourceID), id(rootID, targetID));

export type ArtifactVocabulary = {
    readonly rootKey: string;
    readonly rootID: string;
    readonly ownerID: string;
    readonly data?: Record<string, JsonValue>;
    readonly producerID?: string;
    readonly producerKind?: string;
};

/** One artifact node under its owner, with an optional producer edge. */
export const createArtifactOps = (
    ids: EventMapperIds,
    artifactID: string | undefined,
    path: string,
    v: ArtifactVocabulary,
): KernelOp[] => {
    const target = ids.id(v.rootID, artifactID ?? ids.next());
    const ops: KernelOp[] = [
        addNode(target, 'artifact', path, {
            [v.rootKey]: v.rootID,
            ...v.data,
            path,
            role: 'artifact',
            status: 'complete',
        }),
        addEdge('contains', v.ownerID, target),
    ];
    if (v.producerID) ops.push(addEdge(v.producerKind ?? 'produces', v.producerID, target));
    return ops;
};

/** Shared id and ordinal conventions for event-to-op mappers across domains. */
export abstract class DomainEventMapper {
    #ordinal = 0;

    protected constructor(protected readonly prefix: string) {}

    /** Qualified id, ignoring empty parts. Bound once so call sites can destructure it. */
    protected readonly id = (...parts: (string | undefined)[]): string =>
        [this.prefix, ...parts.filter((part): part is string => Boolean(part))].join(':');

    /** Monotonic id suffix, shared across every map of this mapper. */
    protected readonly next = (): string => String(++this.#ordinal);
}

/** Minimal shape a domain contributes to the capability manifest. Structurally matches ManifestEntry. */
export interface DomainManifestEntry {
    readonly id: string;
    readonly values: readonly string[];
    readonly source: string;
    readonly capability?: string;
}

/** Optional semantic capabilities a domain may expose. No field is required. */
export interface DomainVocabulary {
    readonly lanes?: readonly string[];
    readonly levels?: readonly string[];
    readonly laneOf?: (node: {
        readonly kind: string;
        readonly data?: Readonly<Record<string, unknown>>;
    }) => string | undefined;
    readonly scopeIdOf?: (node: {
        readonly kind: string;
        readonly data?: Readonly<Record<string, unknown>>;
    }) => string | undefined;
    readonly shapeOf?: (node: {
        readonly kind: string;
        readonly data?: Readonly<Record<string, unknown>>;
    }) => string | undefined;
    readonly statusOf?: (node: {
        readonly kind: string;
        readonly data?: Readonly<Record<string, unknown>>;
        readonly status?: string;
    }) => string | undefined;
    readonly edgesVisibleAt?: (
        edge: { readonly kind: string; readonly data?: Readonly<Record<string, unknown>> },
        level: string,
    ) => boolean;
}

/** A semantic layer over a Kernel. Core owns the Kernel; a domain owns only its meaning. */
export interface DomainModule<M = GraphViewData> {
    readonly id: string;
    readonly manifest: () => readonly DomainManifestEntry[];
    build(kernel: Kernel): M;
    readonly vocabulary: DomainVocabulary;
}

/** Identity helper for type inference. Not a framework. */
export const defineDomain = <M>(module: DomainModule<M>): DomainModule<M> => module;

/** Folds ops into a Kernel, preserving existing entries and advancing the version once per op. */
export const foldKernelOps = (ops: Iterable<KernelOp>, into = new Kernel()): Kernel => {
    const nodes = new Map(into.nodes.map((node) => [node.id, node]));
    const edges = new Map(into.edges.map((edge) => [edge.id, edge]));
    const hyperedges = new Map(into.hyperedges.map((hyperedge) => [hyperedge.id, hyperedge]));
    let version = into.version;

    for (const op of ops) {
        version++;
        switch (op.op) {
            case 'add-node':
                nodes.set(op.node.id, op.node);
                break;
            case 'remove-node':
                nodes.delete(op.id);
                break;
            case 'add-edge':
                edges.set(op.edge.id, op.edge);
                break;
            case 'remove-edge':
                edges.delete(op.id);
                break;
            case 'add-hyperedge':
                hyperedges.set(op.hyperedge.id, op.hyperedge);
                break;
            case 'remove-hyperedge':
                hyperedges.delete(op.id);
                break;
        }
    }

    return new Kernel({
        nodes: [...nodes.values()],
        edges: [...edges.values()],
        hyperedges: [...hyperedges.values()],
        version,
    });
};
