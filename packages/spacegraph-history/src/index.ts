// ============================================================================
// Types
// ============================================================================

/** Merge strategies for branch merging. */
export type MergeStrategy = 'ours' | 'theirs' | 'union' | 'custom';

/** Merge result. */
export interface MergeResult {
    success: boolean;
    version: number;
    conflicts: string[];
    data?: unknown;
}

/** Single history entry. */
export interface HistoryEntry<T> {
    version: number;
    timestamp: number;
    label?: string;
    state: T;
}

/** History tag. */
export interface HistoryTag {
    name: string;
    version: number;
    message?: string;
    timestamp: number;
}

/** Branch definition. */
export interface HistoryBranch<T> {
    name: string;
    baseVersion: number;
    entries: Array<HistoryEntry<T>>;
    createdAt: number;
}

/** History snapshot. */
export interface HistorySnapshot<T> {
    version: number;
    timestamp: number;
    state: T;
    label?: string;
}

/** History manager interface. */
export interface HistoryManager<T> {
    capture(state: T, label?: string): HistoryEntry<T>;
    checkout(version: number | string): T | null;
    fork(fromVersion: number | string): HistoryManager<T>;
    mergeBranch(branch: string, strategy?: MergeStrategy): MergeResult;

    // Tagging
    tag(version: number, name: string, msg?: string): HistoryTag;
    readonly tags: Map<string, HistoryTag>;

    // Navigation
    undo(): T | null;
    redo(): T | null;
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly currentVersion: number;
    readonly current: T | null;

    // Snapshots
    getSnapshotAt(version: number): HistorySnapshot<T> | null;
    getSnapshotAtOrBefore(version: number): HistorySnapshot<T> | null;
    readonly snapshots: HistorySnapshot<T>[];

    // Branches
    readonly branches: Map<string, HistoryBranch<T>>;
    createBranch(name: string, fromVersion?: number): HistoryBranch<T>;

    // Limits
    maxSnapshots: number;
    maxBranches: number;
    gc(): number;

    // Events
    onCapture: (callback: (e: HistoryEntry<T>) => void) => () => void;
    onCheckout: (callback: (v: number) => void) => () => void;
    onBranch: (callback: (b: HistoryBranch<T>) => void) => () => void;
    onTag: (callback: (t: HistoryTag) => void) => () => void;
}

/** History configuration. */
export interface HistoryConfig {
    maxSnapshots?: number;
    maxBranches?: number;
    initialState?: unknown;
}

// ============================================================================
// History Manager Implementation
// ============================================================================

/** Create a history manager. */
export function createHistoryManager<T>(config: HistoryConfig = {}): HistoryManager<T> {
    let snapshots: HistorySnapshot<T>[] = [];
    let tags = new Map<string, HistoryTag>();
    let branches = new Map<string, HistoryBranch<T>>();
    let currentIndex = -1;
    let versionCounter = 0;
    let maxSnapshots = config.maxSnapshots ?? 100;
    let maxBranches = config.maxBranches ?? 20;

    const captureListeners = new Set<(e: HistoryEntry<T>) => void>();
    const checkoutListeners = new Set<(v: number) => void>();
    const branchListeners = new Set<(b: HistoryBranch<T>) => void>();
    const tagListeners = new Set<(t: HistoryTag) => void>();

    const emitCapture = (e: HistoryEntry<T>) => {
        for (const listener of captureListeners) {
            try { listener(e); } catch { /* ignore */ }
        }
    };

    const emitCheckout = (v: number) => {
        for (const listener of checkoutListeners) {
            try { listener(v); } catch { /* ignore */ }
        }
    };

    const resolveVersion = (version: number | string): number | null => {
        if (typeof version === 'number') return version;
        const tag = tags.get(version);
        return tag ? tag.version : null;
    };

    const manager: HistoryManager<T> = {
        capture(state: T, label?: string) {
            // Truncate redo history
            if (currentIndex < snapshots.length - 1) {
                snapshots = snapshots.slice(0, currentIndex + 1);
            }

            const version = versionCounter++;
            const snapshot: HistorySnapshot<T> = {
                version,
                timestamp: Date.now(),
                state,
                label,
            };
            snapshots.push(snapshot);
            currentIndex = snapshots.length - 1;

            const entry: HistoryEntry<T> = {
                version,
                timestamp: snapshot.timestamp,
                label,
                state,
            };
            emitCapture(entry);
            return entry;
        },

        checkout(version: number | string) {
            const resolved = resolveVersion(version);
            if (resolved === null) return null;

            const index = snapshots.findIndex(s => s.version === resolved);
            if (index === -1) return null;

            currentIndex = index;
            emitCheckout(resolved);
            return snapshots[index].state;
        },

        fork(fromVersion: number | string) {
            const forked = createHistoryManager<T>({
                maxSnapshots,
                maxBranches,
            });

            const resolved = resolveVersion(fromVersion);
            if (resolved !== null) {
                const upTo = snapshots.filter(s => s.version <= resolved);
                for (const snapshot of upTo) {
                    forked.capture(snapshot.state, snapshot.label);
                }
            }

            return forked;
        },

        mergeBranch(branchName: string, strategy: MergeStrategy = 'union') {
            const branch = branches.get(branchName);
            if (!branch) {
                return { success: false, version: manager.currentVersion, conflicts: [] };
            }

            const currentState = manager.current;
            let data: unknown;

            if (strategy === 'theirs') {
                const last = branch.entries[branch.entries.length - 1];
                data = last?.state;
            } else if (strategy === 'ours') {
                data = currentState;
            } else if (strategy === 'union') {
                data = { ...(currentState as object), ...(branch.entries[branch.entries.length - 1]?.state as object) };
            } else {
                data = currentState;
            }

            if (data !== undefined) {
                manager.capture(data as T, `merge:${branchName}`);
            }

            return {
                success: true,
                version: manager.currentVersion,
                conflicts: [],
                data,
            };
        },

        tag(version: number, name: string, msg?: string) {
            const tag: HistoryTag = {
                name,
                version,
                message: msg,
                timestamp: Date.now(),
            };
            tags.set(name, tag);
            for (const listener of tagListeners) {
                try { listener(tag); } catch { /* ignore */ }
            }
            return tag;
        },

        get tags() { return tags; },

        undo() {
            if (!manager.canUndo) return null;
            currentIndex--;
            emitCheckout(snapshots[currentIndex].version);
            return snapshots[currentIndex].state;
        },

        redo() {
            if (!manager.canRedo) return null;
            currentIndex++;
            emitCheckout(snapshots[currentIndex].version);
            return snapshots[currentIndex].state;
        },

        get canUndo() { return currentIndex > 0; },
        get canRedo() { return currentIndex < snapshots.length - 1; },
        get currentVersion() { return currentIndex >= 0 ? snapshots[currentIndex].version : -1; },
        get current() { return currentIndex >= 0 ? snapshots[currentIndex].state : null; },

        getSnapshotAt(version: number) {
            return snapshots.find(s => s.version === version) ?? null;
        },

        getSnapshotAtOrBefore(version: number) {
            let result: HistorySnapshot<T> | null = null;
            for (const snapshot of snapshots) {
                if (snapshot.version <= version) result = snapshot;
                else break;
            }
            return result;
        },

        get snapshots() { return [...snapshots]; },

        get branches() { return branches; },

        createBranch(name: string, fromVersion?: number) {
            const from = fromVersion ?? manager.currentVersion;
            const branch: HistoryBranch<T> = {
                name,
                baseVersion: from,
                entries: snapshots
                    .filter(s => s.version <= from)
                    .map(s => ({ version: s.version, timestamp: s.timestamp, label: s.label, state: s.state })),
                createdAt: Date.now(),
            };
            branches.set(name, branch);
            for (const listener of branchListeners) {
                try { listener(branch); } catch { /* ignore */ }
            }
            return branch;
        },

        get maxSnapshots() { return maxSnapshots; },
        set maxSnapshots(value: number) { maxSnapshots = Math.max(1, value); },
        get maxBranches() { return maxBranches; },
        set maxBranches(value: number) { maxBranches = Math.max(1, value); },

        gc() {
            let removed = 0;

            // Trim snapshots beyond limit (keep current)
            while (snapshots.length > maxSnapshots) {
                const removeIndex = snapshots.length - 1 === currentIndex ? 0 : snapshots.length - 1;
                snapshots.splice(removeIndex, 1);
                if (removeIndex < currentIndex) currentIndex--;
                removed++;
            }

            // Trim branches beyond limit
            while (branches.size > maxBranches) {
                const firstKey = branches.keys().next().value;
                if (firstKey === undefined) break;
                branches.delete(firstKey);
                removed++;
            }

            return removed;
        },

        onCapture(callback: (e: HistoryEntry<T>) => void) {
            captureListeners.add(callback);
            return () => captureListeners.delete(callback);
        },
        onCheckout(callback: (v: number) => void) {
            checkoutListeners.add(callback);
            return () => checkoutListeners.delete(callback);
        },
        onBranch(callback: (b: HistoryBranch<T>) => void) {
            branchListeners.add(callback);
            return () => branchListeners.delete(callback);
        },
        onTag(callback: (t: HistoryTag) => void) {
            tagListeners.add(callback);
            return () => tagListeners.delete(callback);
        },
    };

    return manager;
}

// ============================================================================
// Utilities
// ============================================================================

/** Clone state using structuredClone or JSON fallback. */
export function cloneState<T>(state: T): T {
    if (typeof structuredClone === 'function') {
        return structuredClone(state);
    }
    return JSON.parse(JSON.stringify(state)) as T;
}

/** Create a diff between two states (shallow). */
export function createStateDiff<T extends Record<string, unknown>>(
    before: T,
    after: T,
): { added: string[]; removed: string[]; changed: string[] } {
    const beforeKeys = new Set(Object.keys(before));
    const afterKeys = new Set(Object.keys(after));

    const added = Array.from(afterKeys).filter(k => !beforeKeys.has(k));
    const removed = Array.from(beforeKeys).filter(k => !afterKeys.has(k));
    const changed = Array.from(afterKeys).filter(k =>
        beforeKeys.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k])
    );

    return { added, removed, changed };
}

// Types are exported via their declarations above.