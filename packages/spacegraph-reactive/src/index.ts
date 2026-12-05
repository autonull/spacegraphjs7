/**
 * `@spacegraphjs/spacegraph-reactive` — Observable graph model, data binding, and live sync.
 *
 * Provides reactive data binding for graph models with support for multiple data sources,
 * computed values, transactions, and synchronization with conflict resolution.
 */

import { Effect, Ref, Context, Option, Layer } from 'effect';
import type { NodeID, EdgeID, BaseNodeData, BaseEdgeData, SchemaRegistry, GraphFactory } from '@spacegraphjs/spacegraph-model';
import type { RenderNode, RenderEdge, RenderModel } from '@spacegraphjs/renderer';

// ============================================================================
// Observable Types
// ============================================================================

/** A value that can be observed for changes. */
export interface Observable<T> {
    /** Get the current value. */
    get(): T;
    /** Subscribe to changes. */
    subscribe(listener: (value: T) => void): () => void;
    /** Map the observable to a new type. */
    map<U>(fn: (value: T) => U): Observable<U>;
}

/** A map that notifies on changes. */
export interface ObservableMap<K, V> {
    /** Get the current map. */
    get(): ReadonlyMap<K, V>;
    /** Get a value by key. */
    getValue(key: K): V | undefined;
    /** Check if a key exists. */
    has(key: K): boolean;
    /** Get all keys. */
    keys(): IterableIterator<K>;
    /** Get all values. */
    values(): IterableIterator<V>;
    /** Get all entries. */
    entries(): IterableIterator<[K, V]>;
    /** Get the size. */
    readonly size: number;
    /** Subscribe to changes. */
    subscribe(listener: (value: ReadonlyMap<K, V>) => void): () => void;
    /** Map the observable to a new type. */
    map<U>(fn: (value: ReadonlyMap<K, V>) => U): Observable<U>;
    /** Set a value. */
    set(key: K, value: V): void;
    /** Delete a key. */
    delete(key: K): void;
    /** Clear all entries. */
    clear(): void;
}

/** A set that notifies on changes. */
export interface ObservableSet<T> extends Observable<ReadonlySet<T>> {
    /** Check if a value exists. */
    has(value: T): boolean;
    /** Get all values. */
    values(): IterableIterator<T>;
    /** Get the size. */
    readonly size: number;
}

/** Computed value derived from other observables. */
export interface Computed<T> extends Observable<T> {
    /** The dependencies of this computed value. */
    readonly dependencies: ReadonlyArray<Observable<unknown>>;
}

/** Subscription to a data source or observable. */
export interface Subscription {
    /** Unsubscribe from the source. */
    unsubscribe(): void;
    /** Whether the subscription is active. */
    readonly active: boolean;
}

// ============================================================================
// Reactive Graph Model
// ============================================================================

/** Events emitted by the reactive graph model. */
export type GraphModelEvent =
    | { type: 'nodeAdded'; node: BaseNodeData }
    | { type: 'nodeRemoved'; nodeId: string }
    | { type: 'nodeUpdated'; node: BaseNodeData; previous: BaseNodeData }
    | { type: 'edgeAdded'; edge: BaseEdgeData }
    | { type: 'edgeRemoved'; edgeId: string }
    | { type: 'edgeUpdated'; edge: BaseEdgeData; previous: BaseEdgeData }
    | { type: 'batchStart' }
    | { type: 'batchEnd' }
    | { type: 'transactionStart' }
    | { type: 'transactionEnd' }
    | { type: 'reset' };

/** Options for creating a reactive graph model. */
export interface ReactiveGraphModelOptions {
    /** Initial nodes. */
    initialNodes?: BaseNodeData[];
    /** Initial edges. */
    initialEdges?: BaseEdgeData[];
    /** Schema registry for validation. */
    schemaRegistry?: SchemaRegistry;
    /** Graph factory for creating nodes/edges. */
    factory?: GraphFactory;
    /** Whether to validate on changes. */
    validateOnChange?: boolean;
}

/** The reactive graph model interface. */
export interface ReactiveGraphModel {
    /** Observable map of nodes. */
    readonly nodes: ObservableMap<string, BaseNodeData>;
    /** Observable map of edges. */
    readonly edges: ObservableMap<string, BaseEdgeData>;

    /** Add a node. */
    addNode(node: BaseNodeData): Effect.Effect<void>;
    /** Remove a node. */
    removeNode(nodeId: string): Effect.Effect<void>;
    /** Update a node. */
    updateNode(nodeId: string, changes: Partial<BaseNodeData>): Effect.Effect<void>;
    /** Get a node. */
    getNode(nodeId: string): Effect.Effect<Option.Option<BaseNodeData>>;

    /** Add an edge. */
    addEdge(edge: BaseEdgeData): Effect.Effect<void>;
    /** Remove an edge. */
    removeEdge(edgeId: string): Effect.Effect<void>;
    /** Update an edge. */
    updateEdge(edgeId: string, changes: Partial<BaseEdgeData>): Effect.Effect<void>;
    /** Get an edge. */
    getEdge(edgeId: string): Effect.Effect<Option.Option<BaseEdgeData>>;

    /** Create a computed value. */
    computed<T>(key: string, fn: (model: ReactiveGraphModel) => T): Computed<T>;
    /** Create a selector (derived observable). */
    selector<T>(fn: (model: ReactiveGraphModel) => T): Observable<T>;

    /** Batch multiple operations. */
    batch(fn: () => Effect.Effect<void>): Effect.Effect<void>;
    /** Run a transaction. */
    transaction(fn: () => Effect.Effect<void>): Effect.Effect<void>;

    /** Connect a data source. */
    connectSource<T>(source: DataSource<T>, mapping: SyncMapping<T>): Subscription;

    /** Subscribe to graph events. */
    subscribe(listener: (event: GraphModelEvent) => void): () => void;

    /** Get the current render model. */
    toRenderModel(): RenderModel;

    /** Reset the model. */
    reset(): Effect.Effect<void>;
}

// ============================================================================
// Data Sources
// ============================================================================

/** A data source that can provide graph data. */
export interface DataSource<T> {
    /** Subscribe to data updates. */
    subscribe(callback: (data: T[]) => void): Subscription;
    /** Fetch data once. */
    fetch?(): Promise<T[]>;
    /** The source identifier. */
    readonly id: string;
    /** Whether the source is connected. */
    readonly connected: boolean;
}

/** Mapping from source data to graph nodes/edges. */
export interface SyncMapping<T> {
    /** Extract nodes from source data. */
    nodes: (data: T) => BaseNodeData[];
    /** Extract edges from source data. */
    edges: (data: T) => BaseEdgeData[];
    /** Unique key for the source data items. */
    key: (item: T) => string;
    /** Whether to replace or merge. */
    mode?: 'replace' | 'merge';
}

/** WebSocket data source options. */
export interface WebSocketSourceOptions {
    /** WebSocket URL. */
    url: string;
    /** Reconnection schedule. */
    reconnectSchedule?: any;
    /** Message parser. */
    parseMessage?: (event: MessageEvent) => unknown;
    /** Protocol(s). */
    protocols?: string | string[];
}

/** Server-Sent Events source options. */
export interface SSESourceOptions {
    /** SSE URL. */
    url: string;
    /** Reconnection schedule. */
    reconnectSchedule?: any;
    /** Event parser. */
    parseEvent?: (event: MessageEvent) => unknown;
    /** Additional headers. */
    headers?: Record<string, string>;
}

/** Polling source options. */
export interface PollingSourceOptions {
    /** URL to poll. */
    url: string;
    /** Poll interval in milliseconds. */
    intervalMs: number;
    /** Request options. */
    requestOptions?: RequestInit;
    /** Response parser. */
    parseResponse?: (response: Response) => Promise<unknown>;
}

/** MessageChannel source options. */
export interface MessageChannelSourceOptions {
    /** The message port. */
    port: MessagePort;
    /** Message parser. */
    parseMessage?: (event: MessageEvent) => unknown;
}

// ============================================================================
// Sync Engine
// ============================================================================

/** Conflict resolution strategy. */
export type ConflictResolution = 'local' | 'remote' | 'merge';

/** Conflict resolver function. */
export type ConflictResolver<Local, Remote> = (local: Local, remote: Remote) => ConflictResolution;

/** Sync engine options. */
export interface SyncEngineOptions {
    /** Default conflict resolver. */
    defaultResolver?: ConflictResolver<unknown, unknown>;
    /** Maximum retry attempts. */
    maxRetries?: number;
    /** Retry schedule. */
    retrySchedule?: any;
}

/** Sync engine interface. */
export interface SyncEngine {
    /** Connect a data source with sync. */
    connect<T>(source: DataSource<T>, mapping: SyncMapping<T>): Effect.Effect<Subscription>;
    /** Set a custom conflict resolver. */
    setConflictResolver<Local, Remote>(resolver: ConflictResolver<Local, Remote>): void;
    /** Get the sync status for a source. */
    getStatus(sourceId: string): SyncStatus;
    /** Pause sync for a source. */
    pause(sourceId: string): Effect.Effect<void>;
    /** Resume sync for a source. */
    resume(sourceId: string): Effect.Effect<void>;
    /** Disconnect a source. */
    disconnect(sourceId: string): Effect.Effect<void>;
}

/** Sync status. */
export interface SyncStatus {
    /** Source identifier. */
    sourceId: string;
    /** Whether sync is active. */
    active: boolean;
    /** Last sync timestamp. */
    lastSync?: number;
    /** Last error. */
    lastError?: Error;
    /** Pending changes count. */
    pendingChanges: number;
}

// ============================================================================
// Observable Implementation
// ============================================================================

/** Create an observable from a Ref. */
function createObservable<T>(ref: Ref.Ref<T>): Observable<T> {
    const listeners = new Set<(value: T) => void>();

    return {
        get: () => Effect.runSync(ref.get),
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        map: <U>(fn: (value: T) => U): Observable<U> => {
            const mappedRef = Effect.runSync(Ref.make(fn(Effect.runSync(ref.get))));
            const mappedListeners = new Set<(value: U) => void>();
            return {
                get: () => Effect.runSync(mappedRef.get),
                subscribe: (listener) => {
                    mappedListeners.add(listener);
                    return () => mappedListeners.delete(listener);
                },
                map: <V>(f: (u: U) => V) => createObservable(mappedRef).map(f),
            };
        },
    };
}

// ============================================================================
// Observable Map Implementation
// ============================================================================

/** Create an observable map using a simple mutable Map with listeners. */
function createObservableMap<K, V>(initial: Map<K, V> = new Map()): ObservableMap<K, V> {
    let map = new Map(initial);
    const listeners = new Set<(value: ReadonlyMap<K, V>) => void>();

    const notify = () => {
        listeners.forEach((l) => l(map));
    };

    return {
        get: () => new Map(map),
        getValue: (key) => map.get(key),
        has: (key) => map.has(key),
        keys: () => map.keys(),
        values: () => map.values(),
        entries: () => map.entries(),
        get size() { return map.size; },
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        map: <U>(fn: (value: ReadonlyMap<K, V>) => U): Observable<U> => {
            const ref = Effect.runSync(Ref.make(fn(new Map(map))));
            const mappedListeners = new Set<(value: U) => void>();
            return {
                get: () => Effect.runSync(ref.get),
                subscribe: (listener) => {
                    mappedListeners.add(listener);
                    return () => mappedListeners.delete(listener);
                },
                map: <V>(f: (u: U) => V) => createObservable(ref).map(f),
            };
        },
        // Mutation methods
        set: (key: K, value: V) => {
            map = new Map(map);
            map.set(key, value);
            notify();
        },
        delete: (key: K) => {
            map = new Map(map);
            map.delete(key);
            notify();
        },
        clear: () => {
            map = new Map();
            notify();
        },
    };
}

// ============================================================================
// Reactive Graph Model Implementation
// ============================================================================

/** Create a reactive graph model. */
export function createReactiveGraphModel(
    options: ReactiveGraphModelOptions = {},
): ReactiveGraphModel {
    const nodesMap = createObservableMap<string, BaseNodeData>(
        new Map(options.initialNodes?.map((n) => [n.id, n]) ?? []),
    );
    const edgesMap = createObservableMap<string, BaseEdgeData>(
        new Map(options.initialEdges?.map((e) => [e.id, e]) ?? []),
    );
    const eventListeners = new Set<(event: GraphModelEvent) => void>();
    const computedCache = new Map<string, Computed<unknown>>();
    const selectorCache = new Map<string, Observable<unknown>>();
    let batchDepth = 0;
    let transactionDepth = 0;
    const pendingEvents: GraphModelEvent[] = [];

    // Forward declaration for the model proxy
    let model: ReactiveGraphModel;

    const emit = (event: GraphModelEvent) => {
        if (batchDepth === 0 && transactionDepth === 0) {
            eventListeners.forEach((l) => l(event));
        } else {
            pendingEvents.push(event);
        }
    };

    const flushPendingEvents = () => {
        for (const event of pendingEvents) {
            eventListeners.forEach((l) => l(event));
        }
        pendingEvents.length = 0;
    };

    // Internal methods that don't emit events (for use within batch/transaction)
    const internalAddNode = (node: BaseNodeData) => {
        nodesMap.set(node.id, node);
    };
    const internalRemoveNode = (nodeId: string) => {
        nodesMap.delete(nodeId);
    };
    const internalUpdateNode = (nodeId: string, changes: Partial<BaseNodeData>) => {
        const previous = nodesMap.getValue(nodeId);
        if (previous) {
            const updated = { ...previous, ...changes };
            nodesMap.set(nodeId, updated);
        }
    };
    const internalAddEdge = (edge: BaseEdgeData) => {
        edgesMap.set(edge.id, edge);
    };
    const internalRemoveEdge = (edgeId: string) => {
        edgesMap.delete(edgeId);
    };
    const internalUpdateEdge = (edgeId: string, changes: Partial<BaseEdgeData>) => {
        const previous = edgesMap.getValue(edgeId);
        if (previous) {
            const updated = { ...previous, ...changes };
            edgesMap.set(edgeId, updated);
        }
    };

    model = {
        nodes: nodesMap,
        edges: edgesMap,

        addNode: (node: BaseNodeData) => Effect.sync(() => {
            internalAddNode(node);
            emit({ type: 'nodeAdded', node });
        }),

        removeNode: (nodeId: string) => Effect.sync(() => {
            const node = nodesMap.getValue(nodeId);
            if (node) {
                internalRemoveNode(nodeId);
                emit({ type: 'nodeRemoved', nodeId });
            }
        }),

        updateNode: (nodeId: string, changes: Partial<BaseNodeData>) => Effect.sync(() => {
            const previous = nodesMap.getValue(nodeId);
            if (previous) {
                internalUpdateNode(nodeId, changes);
                const updated = nodesMap.getValue(nodeId)!;
                emit({ type: 'nodeUpdated', node: updated, previous });
            }
        }),

        getNode: (nodeId: string) => Effect.sync(() => {
            const node = nodesMap.getValue(nodeId);
            return node ? Option.some(node) : Option.none();
        }),

        addEdge: (edge: BaseEdgeData) => Effect.sync(() => {
            internalAddEdge(edge);
            emit({ type: 'edgeAdded', edge });
        }),

        removeEdge: (edgeId: string) => Effect.sync(() => {
            const edge = edgesMap.getValue(edgeId);
            if (edge) {
                internalRemoveEdge(edgeId);
                emit({ type: 'edgeRemoved', edgeId });
            }
        }),

        updateEdge: (edgeId: string, changes: Partial<BaseEdgeData>) => Effect.sync(() => {
            const previous = edgesMap.getValue(edgeId);
            if (previous) {
                internalUpdateEdge(edgeId, changes);
                const updated = edgesMap.getValue(edgeId)!;
                emit({ type: 'edgeUpdated', edge: updated, previous });
            }
        }),

        getEdge: (edgeId: string) => Effect.sync(() => {
            const edge = edgesMap.getValue(edgeId);
            return edge ? Option.some(edge) : Option.none();
        }),

        computed: <T>(key: string, fn: (model: ReactiveGraphModel) => T): Computed<T> => {
            if (computedCache.has(key)) {
                return computedCache.get(key)! as Computed<T>;
            }
            const valueRef = Effect.runSync(Ref.make(fn(model)));
            const listeners = new Set<(value: T) => void>();

            const computed = {
                get: () => Effect.runSync(valueRef.get),
                subscribe: (listener) => {
                    listeners.add(listener);
                    return () => listeners.delete(listener);
                },
                map: <U>(f: (t: T) => U) => model.computed(key, (m) => f(fn(m))),
                dependencies: [] as Observable<unknown>[],
            } as Computed<T>;
            computedCache.set(key, computed);
            return computed;
        },

        selector: <T>(fn: (model: ReactiveGraphModel) => T): Observable<T> => {
            const key = `selector_${selectorCache.size}`;
            if (selectorCache.has(key)) {
                return selectorCache.get(key)! as Observable<T>;
            }
            const valueRef = Effect.runSync(Ref.make(fn(model)));
            const listeners = new Set<(value: T) => void>();

            const obs = {
                get: () => Effect.runSync(valueRef.get),
                subscribe: (listener) => {
                    listeners.add(listener);
                    return () => listeners.delete(listener);
                },
                map: <U>(f: (t: T) => U) => model.selector((m) => f(fn(m))),
            } as Observable<T>;
            selectorCache.set(key, obs);
            return obs;
        },

        batch: (fn: () => Effect.Effect<void>) => Effect.sync(() => {
            batchDepth++;
            emit({ type: 'batchStart' });
            try {
                Effect.runSync(fn());
            } finally {
                batchDepth--;
                if (batchDepth === 0) {
                    emit({ type: 'batchEnd' });
                    flushPendingEvents();
                }
            }
        }),

        transaction: (fn: () => Effect.Effect<void>) => Effect.sync(() => {
            transactionDepth++;
            emit({ type: 'transactionStart' });
            try {
                Effect.runSync(fn());
            } finally {
                transactionDepth--;
                if (transactionDepth === 0) {
                    emit({ type: 'transactionEnd' });
                    flushPendingEvents();
                }
            }
        }),

        connectSource: <T>(source: DataSource<T>, mapping: SyncMapping<T>): Subscription => {
            return source.subscribe((dataArray: T[]) => {
                const nodes: BaseNodeData[] = [];
                const edges: BaseEdgeData[] = [];

                for (const data of dataArray) {
                    nodes.push(...mapping.nodes(data));
                    edges.push(...mapping.edges(data));
                }

                if (mapping.mode === 'replace') {
                    nodesMap.clear();
                    edgesMap.clear();
                }

                for (const node of nodes) {
                    internalAddNode(node);
                }
                for (const edge of edges) {
                    internalAddEdge(edge);
                }
            });
        },

        subscribe: (listener: (event: GraphModelEvent) => void) => {
            eventListeners.add(listener);
            return () => eventListeners.delete(listener);
        },

        toRenderModel: (): RenderModel => {
            const nodes: RenderNode[] = [];
            const edges: RenderEdge[] = [];

            for (const [, node] of nodesMap.entries()) {
                const position = node.position ? [...node.position] as [number, number, number] : [0, 0, 0] as [number, number, number];
                const size = node.size ? [...node.size] as [number, number, number] : [1, 1, 1] as [number, number, number];
                nodes.push({
                    id: node.id,
                    kind: node.kind,
                    label: node.label,
                    summary: node.summary,
                    position,
                    size,
                    status: node.status,
                    visible: node.visible,
                    interactive: node.interactive,
                    shape: node.shape,
                    parent: node.parent,
                    emphasis: node.emphasis,
                    widgets: node.widgets,
                    widgetSlots: node.widgetSlots,
                    data: node as unknown as Record<string, unknown>,
                });
            }

            for (const [, edge] of edgesMap.entries()) {
                edges.push({
                    id: edge.id,
                    source: edge.source,
                    target: edge.target,
                    kind: edge.kind,
                    label: edge.label,
                    confidence: edge.confidence,
                    visible: edge.visible,
                    directed: edge.directed,
                    style: edge.style,
                    emphasis: edge.emphasis,
                    data: edge as unknown as Record<string, unknown>,
                });
            }

            return { nodes, edges };
        },

        reset: () => Effect.sync(() => {
            nodesMap.clear();
            edgesMap.clear();
            emit({ type: 'reset' });
        }),
    };

    return model;
}

// ============================================================================
// Built-in Data Sources
// ============================================================================

/** Create a WebSocket data source. */
export function createWebSocketSource<T>(
    options: WebSocketSourceOptions,
): DataSource<T> {
    let ws: WebSocket | null = null;
    let reconnecting = false;
    const subscribers = new Set<(data: T[]) => void>();
    let connected = false;

    const connect = () => {
        if (ws?.readyState === WebSocket.OPEN) return;

        ws = new WebSocket(options.url, options.protocols);
        reconnecting = true;

        ws.onopen = () => {
            connected = true;
            reconnecting = false;
        };

        ws.onmessage = (event: MessageEvent) => {
            let data: T[];
            if (options.parseMessage) {
                data = [options.parseMessage(event)] as T[];
            } else {
                try {
                    data = JSON.parse(event.data) as T[];
                } catch {
                    return;
                }
            }
            subscribers.forEach((cb) => cb(data));
        };

        ws.onclose = () => {
            connected = false;
            if (!reconnecting && options.reconnectSchedule) {
                setTimeout(connect, 1000);
            }
        };

        ws.onerror = () => {
            connected = false;
        };
    };

    connect();

    return {
        id: `ws-${options.url}`,
        get connected() { return connected; },
        subscribe: (callback) => {
            subscribers.add(callback);
            return {
                unsubscribe: () => subscribers.delete(callback),
                get active() { return subscribers.has(callback); },
            };
        },
        fetch: async () => [],
    };
}

/** Create an SSE data source. */
export function createSSESource<T>(
    options: SSESourceOptions,
): DataSource<T> {
    // Check if EventSource is available (browser) or use polyfill
    const EventSourceConstructor = typeof EventSource !== 'undefined'
        ? EventSource
        : (globalThis as any).EventSourcePolyfill;

    if (!EventSourceConstructor) {
        // Return a mock source for Node.js environments
        return {
            id: `sse-${options.url}`,
            get connected() { return false; },
            subscribe: (callback) => ({
                unsubscribe: () => {},
                get active() { return false; },
            }),
        };
    }

    let eventSource: InstanceType<typeof EventSourceConstructor> | null = null;
    let reconnecting = false;
    const subscribers = new Set<(data: T[]) => void>();
    let connected = false;

    const connect = () => {
        if (eventSource?.readyState === EventSourceConstructor.OPEN) return;

        eventSource = new EventSourceConstructor(options.url, { withCredentials: true });
        reconnecting = true;

        eventSource.onopen = () => {
            connected = true;
            reconnecting = false;
        };

        eventSource.onmessage = (event: MessageEvent) => {
            let data: T[];
            if (options.parseEvent) {
                data = [options.parseEvent(event)] as unknown as T[];
            } else {
                try {
                    data = JSON.parse(event.data) as T[];
                } catch {
                    return;
                }
            }
            subscribers.forEach((cb) => cb(data));
        };

        eventSource.onerror = () => {
            connected = false;
            if (!reconnecting && options.reconnectSchedule) {
                setTimeout(connect, 1000);
            }
        };
    };

    connect();

    return {
        id: `sse-${options.url}`,
        get connected() { return connected; },
        subscribe: (callback) => {
            subscribers.add(callback);
            return {
                unsubscribe: () => subscribers.delete(callback),
                get active() { return subscribers.has(callback); },
            };
        },
    };
}

/** Create a polling data source. */
export function createPollingSource<T>(
    options: PollingSourceOptions,
): DataSource<T> {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const subscribers = new Set<(data: T[]) => void>();

    const fetchData = async () => {
        try {
            const response = await fetch(options.url, options.requestOptions);
            let data: T[];
            if (options.parseResponse) {
                data = await options.parseResponse(response) as unknown as T[];
            } else {
                data = await response.json() as T[];
            }
            subscribers.forEach((cb) => cb(data));
        } catch {
            // Ignore errors
        }
    };

    intervalId = setInterval(fetchData, options.intervalMs);
    fetchData(); // Initial fetch

    return {
        id: `poll-${options.url}`,
        get connected() { return intervalId !== null; },
        subscribe: (callback) => {
            subscribers.add(callback);
            return {
                unsubscribe: () => subscribers.delete(callback),
                get active() { return subscribers.has(callback); },
            };
        },
        fetch: async () => {
            const response = await fetch(options.url, options.requestOptions);
            if (options.parseResponse) {
                return options.parseResponse(response) as Promise<T[]>;
            }
            return response.json() as Promise<T[]>;
        },
    };
}

/** Create a MessageChannel data source. */
export function createMessageChannelSource<T>(
    options: MessageChannelSourceOptions,
): DataSource<T> {
    const subscribers = new Set<(data: T[]) => void>();
    let connected = true;

    const handler = (event: MessageEvent) => {
        let data: T[];
        if (options.parseMessage) {
            data = [options.parseMessage(event)] as T[];
        } else {
            try {
                data = JSON.parse(event.data) as T[];
            } catch {
                return;
            }
        }
        subscribers.forEach((cb) => cb(data));
    };

    options.port.addEventListener('message', handler);
    options.port.start();

    return {
        id: `msg-${Math.random().toString(36).slice(2)}`,
        get connected() { return connected; },
        subscribe: (callback) => {
            subscribers.add(callback);
            return {
                unsubscribe: () => subscribers.delete(callback),
                get active() { return subscribers.has(callback); },
            };
        },
        fetch: async () => [],
    };
}

// ============================================================================
// Sync Engine Implementation
// ============================================================================

/** Create a sync engine. */
export function createSyncEngine(options: SyncEngineOptions = {}): SyncEngine {
    const sources = new Map<string, { source: DataSource<unknown>; mapping: SyncMapping<unknown>; status: SyncStatus }>();
    let defaultResolver: ConflictResolver<unknown, unknown> = () => 'remote';

    if (options.defaultResolver) {
        defaultResolver = options.defaultResolver;
    }

    return {
        connect: <T>(source: DataSource<T>, mapping: SyncMapping<T>) => Effect.sync(() => {
            const subscription = source.subscribe((data: T[]) => {
                const status = sources.get(source.id);
                if (status) {
                    status.status.lastSync = Date.now();
                    status.status.pendingChanges = data.length;
                }
            });

            sources.set(source.id, {
                source: source as DataSource<unknown>,
                mapping: mapping as SyncMapping<unknown>,
                status: {
                    sourceId: source.id,
                    active: true,
                    pendingChanges: 0,
                },
            });

            return subscription;
        }),

        setConflictResolver: <Local, Remote>(resolver: ConflictResolver<Local, Remote>) => {
            defaultResolver = resolver as ConflictResolver<unknown, unknown>;
        },

        getStatus: (sourceId: string) => {
            return sources.get(sourceId)?.status ?? {
                sourceId,
                active: false,
                pendingChanges: 0,
            };
        },

        pause: (sourceId: string) => Effect.sync(() => {
            const entry = sources.get(sourceId);
            if (entry) {
                entry.status.active = false;
            }
        }),

        resume: (sourceId: string) => Effect.sync(() => {
            const entry = sources.get(sourceId);
            if (entry) {
                entry.status.active = true;
            }
        }),

        disconnect: (sourceId: string) => Effect.sync(() => {
            sources.delete(sourceId);
        }),
    };
}

// ============================================================================
// Utility Functions
// ============================================================================

/** Create a computed value that auto-updates when dependencies change. */
export function computed<T>(deps: Observable<unknown>[], fn: () => T): Computed<T> {
    let value = fn();
    const ref = Effect.runSync(Ref.make(value));
    const listeners = new Set<(value: T) => void>();

    const checkAndUpdate = () => {
        const newValue = fn();
        if (newValue !== value) {
            value = newValue;
            Effect.runSync(Ref.set(ref, value));
            listeners.forEach((l) => l(value));
        }
    };

    const unsubscribers = deps.map((dep) => dep.subscribe(checkAndUpdate));

    return {
        get: () => Effect.runSync(ref.get),
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        map: <U>(f: (t: T) => U) => computed(deps, () => f(fn())),
        dependencies: deps,
    };
}

/** Create a selector that derives a value from the model. */
export function selector<T>(model: ReactiveGraphModel, fn: (model: ReactiveGraphModel) => T): Observable<T> {
    return model.selector(fn);
}

/** Batch multiple model updates. */
export function batch(model: ReactiveGraphModel, fn: () => void): void {
    Effect.runSync(model.batch(() => Effect.sync(() => {
        fn();
    })));
}

/** Run a transaction on the model. */
export function transaction(model: ReactiveGraphModel, fn: () => void): void {
    Effect.runSync(model.transaction(() => Effect.sync(() => {
        fn();
    })));
}

// ============================================================================
// Effect Layer for Dependency Injection
// ============================================================================

/** Effect tag for ReactiveGraphModel. */
export class ReactiveGraphModelTag extends Context.Tag('@spacegraphjs/spacegraph-reactive/ReactiveGraphModel')<
    ReactiveGraphModelTag,
    ReactiveGraphModel
>() {}

/** Effect tag for SyncEngine. */
export class SyncEngineTag extends Context.Tag('@spacegraphjs/spacegraph-reactive/SyncEngine')<
    SyncEngineTag,
    SyncEngine
>() {}

/** Layer providing a default ReactiveGraphModel. */
export const ReactiveGraphModelLive = Layer.effect(
    ReactiveGraphModelTag,
    Effect.sync(() => createReactiveGraphModel()),
);

/** Layer providing a default SyncEngine. */
export const SyncEngineLive = Layer.effect(
    SyncEngineTag,
    Effect.sync(() => createSyncEngine()),
);

/** Combined layer for all reactive services. */
export const ReactiveLayer = Layer.mergeAll(ReactiveGraphModelLive, SyncEngineLive);

// ============================================================================
// Export Types
// ============================================================================

export type {
    BaseNodeData,
    BaseEdgeData,
    NodeID,
    EdgeID,
    SchemaRegistry,
    GraphFactory,
    RenderModel,
    RenderNode,
    RenderEdge,
};