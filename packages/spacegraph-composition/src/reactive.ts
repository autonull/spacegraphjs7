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
