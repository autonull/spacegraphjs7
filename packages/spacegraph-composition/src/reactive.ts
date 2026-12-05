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
        get active() { return active; },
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

            const sub = source.subscribe((items) => {
                if (!entry.status.active) return;
                const seen = new Set<string>();
                let applied = 0;

                for (const item of items) {
                    const key = mapping.key(item);
                    if (seen.has(key)) continue;
                    seen.add(key);

                    for (const node of mapping.nodes(item)) {
                        if (!target.hasNode(node.id)) {
                            target.addNode(node);
                            applied++;
                        } else if (resolver('node', node.id, target.getNode?.(node.id), node) !== 'local') {
                            target.addNode(node);
                            applied++;
                        }
                    }

                    for (const edge of mapping.edges(item)) {
                        if (!target.hasEdge(edge.id)) {
                            target.addEdge(edge);
                            applied++;
                        } else if (resolver('edge', edge.id, target.getEdge?.(edge.id), edge) !== 'local') {
                            target.addEdge(edge);
                            applied++;
                        }
                    }
                }

                entry.status.pendingChanges = applied;
            });

            entry.unsubscribe = () => sub.unsubscribe();
            return createSubscription(() => {
                sub.unsubscribe();
                sources.delete(source.id);
            });
        },
        setConflictResolver(fn) { resolver = fn; },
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
                void load().then(cb).catch(() => {});
            }, intervalMs);
            return createSubscription(() => clearInterval(timer));
        },
    };
}

/** MessageChannel source — isolates work in a worker. */
export function createMessageChannelSource<T>(
    port: { onmessage: ((event: { data: T[] }) => void) | null },
): DataSource<T> {
    return {
        id: 'channel',
        subscribe(cb) {
            const handler = (event: { data: T[] }) => cb(event.data);
            port.onmessage = handler;
            return createSubscription(() => { port.onmessage = null; });
        },
    };
}
