/** Branching and tagging over snapshot history — GraphHistory has snapshots but no branches or tags. */

export interface Snapshot<T> {
    version: number;
    timestamp: number;
    state: T;
    label?: string;
}

export interface Tag {
    name: string;
    version: number;
    message?: string;
}

export interface Branch<T> {
    name: string;
    baseVersion: number;
    entries: Snapshot<T>[];
}

export type MergeStrategy = 'ours' | 'theirs' | 'union';

export interface BranchingHistory<T> {
    readonly snapshots: readonly Snapshot<T>[];
    readonly current: T | null;
    readonly currentVersion: number;
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly tags: ReadonlyMap<string, Tag>;
    readonly branches: ReadonlyMap<string, Branch<T>>;
    capture(state: T, label?: string): Snapshot<T>;
    checkout(version: number | string): T | null;
    undo(): T | null;
    redo(): T | null;
    tag(version: number, name: string, message?: string): Tag;
    createBranch(name: string, fromVersion?: number): Branch<T>;
    mergeBranch(name: string, strategy?: MergeStrategy): T | null;
    onChange(fn: (version: number) => void): () => void;
}

export interface HistoryConfig<T> {
    limit?: number;
    merge?: (ours: T, theirs: T) => T;
    initial?: T;
}

export function createBranchingHistory<T>(config: HistoryConfig<T> = {}): BranchingHistory<T> {
    const limit = config.limit ?? 100;
    const snapshots: Snapshot<T>[] = [];
    const tags = new Map<string, Tag>();
    const branches = new Map<string, Branch<T>>();
    const listeners = new Set<(version: number) => void>();
    let index = -1;
    let nextVersion = 0;

    const notify = (): void => {
        if (index >= 0) for (const listener of listeners) listener(snapshots[index].version);
    };

    const resolve = (version: number | string): number | null =>
        typeof version === 'number' ? version : (tags.get(version)?.version ?? null);

    return {
        get snapshots() {
            return [...snapshots];
        },
        get current() {
            return index >= 0 ? snapshots[index].state : null;
        },
        get currentVersion() {
            return index >= 0 ? snapshots[index].version : -1;
        },
        get canUndo() {
            return index > 0;
        },
        get canRedo() {
            return index < snapshots.length - 1;
        },
        get tags() {
            return tags;
        },
        get branches() {
            return branches;
        },

        capture(state, label) {
            if (index < snapshots.length - 1) snapshots.length = index + 1;
            const snapshot: Snapshot<T> = {
                version: nextVersion++,
                timestamp: Date.now(),
                state,
                ...(label !== undefined ? { label } : {}),
            };
            snapshots.push(snapshot);
            index = snapshots.length - 1;
            if (snapshots.length > limit) {
                snapshots.shift();
                index--;
            }
            notify();
            return snapshot;
        },

        checkout(version) {
            const resolved = resolve(version);
            if (resolved === null) return null;
            const found = snapshots.findIndex((snapshot) => snapshot.version === resolved);
            if (found < 0) return null;
            index = found;
            notify();
            return snapshots[index].state;
        },

        undo() {
            if (!this.canUndo) return null;
            index--;
            notify();
            return snapshots[index].state;
        },

        redo() {
            if (!this.canRedo) return null;
            index++;
            notify();
            return snapshots[index].state;
        },

        tag(version, name, message) {
            const tag: Tag = { name, version, ...(message !== undefined ? { message } : {}) };
            tags.set(name, tag);
            return tag;
        },

        createBranch(name, fromVersion) {
            const from = fromVersion ?? this.currentVersion;
            const branch: Branch<T> = {
                name,
                baseVersion: from,
                entries: snapshots
                    .filter((snapshot) => snapshot.version <= from)
                    .map((snapshot) => ({ ...snapshot })),
            };
            branches.set(name, branch);
            return branch;
        },

        mergeBranch(name, strategy = 'union') {
            const branch = branches.get(name);
            if (!branch) return null;
            const theirs = branch.entries[branch.entries.length - 1]?.state;
            if (theirs === undefined) return this.current;

            let state: T;
            if (strategy === 'theirs') state = theirs;
            else if (strategy === 'ours' || !config.merge) state = this.current as T;
            else state = config.merge(this.current as T, theirs);

            this.capture(state, `merge:${name}`);
            return state;
        },

        onChange(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        },
    };
}
