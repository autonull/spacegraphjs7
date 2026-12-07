/** Live data sources and reconciliation — kernel is snapshot-based, not streaming. */

export interface Subscription {
    unsubscribe(): void;
    readonly active: boolean;
}

export interface DataSource<T> {
    readonly id: string;
    subscribe(cb: (data: T[]) => void): Subscription;
    fetch?(): Promise<T[]>;
}

export interface SyncMapping<T> {
    nodes(item: T): Array<Record<string, unknown> & { id: string }>;
    edges(item: T): Array<Record<string, unknown> & { id: string; source: string; target: string }>;
    key(item: T): string;
}

/** Minimal writable surface a source reconciles into. */
export interface SyncTarget {
    addNode(node: Record<string, unknown> & { id: string }): void;
    addEdge(edge: Record<string, unknown> & { id: string; source: string; target: string }): void;
    removeNode(id: string): void;
    removeEdge(id: string): void;
    hasNode(id: string): boolean;
    hasEdge(id: string): boolean;
    getNode?(id: string): unknown;
    getEdge?(id: string): unknown;
}

export interface SyncStatus {
    sourceId: string;
    active: boolean;
    pendingChanges: number;
}

export type ConflictResolver = (
    kind: 'node' | 'edge',
    id: string,
    local: unknown,
    remote: unknown,
) => 'local' | 'remote' | 'merge';

export interface SyncEngine {
    connect<T>(source: DataSource<T>, mapping: SyncMapping<T>, target: SyncTarget): Subscription;
    setConflictResolver(resolver: ConflictResolver): void;
    getStatus(sourceId: string): SyncStatus;
    pause(sourceId: string): void;
    resume(sourceId: string): void;
    disconnect(sourceId: string): void;
}

interface SourceEntry {
    status: SyncStatus;
    unsubscribe: () => void;
}

const createSubscription = (onUnsubscribe: () => void): Subscription => {
    let active = true;
    return {
        get active() {
            return active;
        },
        unsubscribe() {
            if (!active) return;
            active = false;
            onUnsubscribe();
        },
    };
};

export function createSyncEngine(): SyncEngine {
    const sources = new Map<string, SourceEntry>();
    let resolver: ConflictResolver = () => 'remote';

    return {
        connect(source, mapping, target) {
            const entry: SourceEntry = {
                status: { sourceId: source.id, active: true, pendingChanges: 0 },
                unsubscribe: () => {},
            };
            sources.set(source.id, entry);

            const applyRecords = <R extends { id: string }>(
                kind: 'node' | 'edge',
                records: R[],
                has: (id: string) => boolean,
                add: (record: R) => void,
                get: (id: string) => unknown,
            ): number => {
                let applied = 0;
                for (const record of records) {
                    if (
                        !has(record.id) ||
                        resolver(kind, record.id, get(record.id), record) !== 'local'
                    ) {
                        add(record);
                        applied++;
                    }
                }
                return applied;
            };

            const sub = source.subscribe((items) => {
                if (!entry.status.active) return;
                const seen = new Set<string>();
                let applied = 0;

                for (const item of items) {
                    const key = mapping.key(item);
                    if (seen.has(key)) continue;
                    seen.add(key);

                    applied += applyRecords(
                        'node',
                        mapping.nodes(item),
                        (id) => target.hasNode(id),
                        (node) => target.addNode(node),
                        (id) => target.getNode?.(id),
                    );
                    applied += applyRecords(
                        'edge',
                        mapping.edges(item),
                        (id) => target.hasEdge(id),
                        (edge) => target.addEdge(edge),
                        (id) => target.getEdge?.(id),
                    );
                }

                entry.status.pendingChanges = applied;
            });

            entry.unsubscribe = () => sub.unsubscribe();
            return createSubscription(() => {
                sub.unsubscribe();
                sources.delete(source.id);
            });
        },
        setConflictResolver(fn) {
            resolver = fn;
        },
        getStatus(sourceId) {
            return sources.get(sourceId)?.status ?? { sourceId, active: false, pendingChanges: 0 };
        },
        pause(sourceId) {
            const entry = sources.get(sourceId);
            if (entry) entry.status.active = false;
        },
        resume(sourceId) {
            const entry = sources.get(sourceId);
            if (entry) entry.status.active = true;
        },
        disconnect(sourceId) {
            sources.get(sourceId)?.unsubscribe();
            sources.delete(sourceId);
        },
    };
}

/** Polling source — works in Node and the browser. */
export function createPollingSource<T>(
    url: string,
    intervalMs: number,
    parse: (response: Response) => Promise<T[]> = (response) => response.json() as Promise<T[]>,
): DataSource<T> {
    const load = async (): Promise<T[]> => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
        return parse(response);
    };

    return {
        id: `poll:${url}`,
        fetch: load,
        subscribe(cb) {
            const timer = setInterval(() => {
                void load()
                    .then(cb)
                    .catch(() => {});
            }, intervalMs);
            return createSubscription(() => clearInterval(timer));
        },
    };
}

/** MessageChannel source — isolates work in a worker. */
export function createMessageChannelSource<T>(port: {
    onmessage: ((event: { data: T[] }) => void) | null;
}): DataSource<T> {
    return {
        id: 'channel',
        subscribe(cb) {
            const handler = (event: { data: T[] }) => cb(event.data);
            port.onmessage = handler;
            return createSubscription(() => {
                port.onmessage = null;
            });
        },
    };
}

/** WebSocket source — real-time streaming with auto-reconnect. */
export function createWebSocketSource<T>(
    url: string,
    options: {
        protocols?: string | string[];
        reconnect?: boolean;
        reconnectInterval?: number;
        parse?: (data: string) => T[];
    } = {},
): DataSource<T> {
    const {
        protocols,
        reconnect = true,
        reconnectInterval = 3000,
        parse = (data) => JSON.parse(data) as T[],
    } = options;

    let ws: WebSocket | null = null;
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const subscribers = new Set<(data: T[]) => void>();

    const connect = () => {
        if (closed) return;
        ws = new WebSocket(url, protocols);
        ws.onmessage = (event) => {
            try {
                const data = parse(event.data);
                for (const cb of subscribers) cb(data);
            } catch {}
        };
        ws.onclose = () => {
            if (reconnect && !closed) {
                reconnectTimer = setTimeout(connect, reconnectInterval);
            }
        };
        ws.onerror = () => {
            /* onclose handles reconnection */
        };
    };

    connect();

    return {
        id: `ws:${url}`,
        subscribe(cb) {
            subscribers.add(cb);
            return createSubscription(() => {
                subscribers.delete(cb);
                if (subscribers.size === 0 && ws) {
                    ws.close();
                    ws = null;
                    if (reconnectTimer) clearTimeout(reconnectTimer);
                }
            });
        },
    };
}

/** SSE (Server-Sent Events) source — unidirectional streaming from server. */
export function createSSESource<T>(
    url: string,
    options: {
        withCredentials?: boolean;
        reconnect?: boolean;
        reconnectInterval?: number;
        parse?: (data: string) => T[];
    } = {},
): DataSource<T> {
    const {
        withCredentials = false,
        reconnect = true,
        reconnectInterval = 3000,
        parse = (data) => JSON.parse(data) as T[],
    } = options;

    let es: EventSource | null = null;
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const subscribers = new Set<(data: T[]) => void>();

    const connect = () => {
        if (closed) return;
        try {
            es = new EventSource(url, { withCredentials });
            es.onmessage = (event) => {
                try {
                    const data = parse(event.data);
                    for (const cb of subscribers) cb(data);
                } catch {}
            };
            es.onerror = () => {
                if (reconnect && !closed) {
                    es?.close();
                    reconnectTimer = setTimeout(connect, reconnectInterval);
                }
            };
        } catch {}
    };

    connect();

    return {
        id: `sse:${url}`,
        subscribe(cb) {
            subscribers.add(cb);
            return createSubscription(() => {
                subscribers.delete(cb);
                if (subscribers.size === 0 && es) {
                    es.close();
                    es = null;
                    if (reconnectTimer) clearTimeout(reconnectTimer);
                }
            });
        },
    };
}
