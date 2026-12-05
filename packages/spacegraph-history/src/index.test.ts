/**
 * Tests for @spacegraphjs/spacegraph-history
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    createHistoryManager,
    cloneState,
    createStateDiff,
    type HistoryEntry,
    type HistoryTag,
    type HistorySnapshot,
} from './index.js';

// ============================================================================
// History Manager Tests
// ============================================================================

describe('HistoryManager', () => {
    let history: ReturnType<typeof createHistoryManager<{ value: number; label?: string }>>;

    beforeEach(() => {
        history = createHistoryManager();
    });

    it('should have correct initial state', () => {
        expect(history.snapshots).toHaveLength(0);
        expect(history.canUndo).toBe(false);
        expect(history.canRedo).toBe(false);
        expect(history.currentVersion).toBe(-1);
        expect(history.current).toBeNull();
    });

    it('should capture states', () => {
        history.capture({ value: 1 }, 'first');
        history.capture({ value: 2 }, 'second');

        expect(history.snapshots).toHaveLength(2);
        expect(history.currentVersion).toBe(1);
        expect(history.current).toEqual({ value: 2 });
    });

    it('should assign sequential versions', () => {
        const e1 = history.capture({ value: 1 });
        const e2 = history.capture({ value: 2 });
        const e3 = history.capture({ value: 3 });

        expect(e1.version).toBe(0);
        expect(e2.version).toBe(1);
        expect(e3.version).toBe(2);
    });

    it('should store timestamps', () => {
        const entry = history.capture({ value: 1 });

        expect(entry.timestamp).toBeGreaterThan(0);
    });

    it('should undo and redo', () => {
        history.capture({ value: 1 });
        history.capture({ value: 2 });
        history.capture({ value: 3 });

        expect(history.undo()).toEqual({ value: 2 });
        expect(history.undo()).toEqual({ value: 1 });
        expect(history.canUndo).toBe(false);

        expect(history.redo()).toEqual({ value: 2 });
        expect(history.redo()).toEqual({ value: 3 });
        expect(history.canRedo).toBe(false);
    });

    it('should return null on undo at beginning', () => {
        history.capture({ value: 1 });

        expect(history.undo()).toBeNull();
    });

    it('should return null on redo at end', () => {
        history.capture({ value: 1 });

        expect(history.redo()).toBeNull();
    });

    it('should truncate redo history on new capture', () => {
        history.capture({ value: 1 });
        history.capture({ value: 2 });
        history.capture({ value: 3 });
        history.undo();
        history.undo(); // Now at version 0

        history.capture({ value: 99 });

        expect(history.snapshots).toHaveLength(2);
        expect(history.currentVersion).toBe(3); // Version counter keeps incrementing
        expect(history.canRedo).toBe(false);
    });

    it('should checkout by version number', () => {
        history.capture({ value: 1 });
        history.capture({ value: 2 });
        history.capture({ value: 3 });

        const result = history.checkout(1);

        expect(result).toEqual({ value: 2 });
        expect(history.currentVersion).toBe(1);
    });

    it('should checkout by tag name', () => {
        history.capture({ value: 1 });
        history.capture({ value: 2 });
        history.tag(0, 'first');

        const result = history.checkout('first');

        expect(result).toEqual({ value: 1 });
    });

    it('should return null for unknown version', () => {
        history.capture({ value: 1 });

        expect(history.checkout(100)).toBeNull();
        expect(history.checkout('unknown')).toBeNull();
    });

    it('should tag versions', () => {
        history.capture({ value: 1 });
        const tag = history.tag(0, 'v1', 'Initial version');

        expect(tag.name).toBe('v1');
        expect(tag.version).toBe(0);
        expect(tag.message).toBe('Initial version');
        expect(history.tags.get('v1')).toBe(tag);
    });

    it('should get snapshot at version', () => {
        history.capture({ value: 1 });
        history.capture({ value: 2 });

        const snapshot = history.getSnapshotAt(0);

        expect(snapshot?.state).toEqual({ value: 1 });
        expect(history.getSnapshotAt(100)).toBeNull();
    });

    it('should get snapshot at or before version', () => {
        history.capture({ value: 1 });
        history.capture({ value: 2 });
        history.capture({ value: 3 });

        const snapshot = history.getSnapshotAtOrBefore(1.5);

        expect(snapshot?.version).toBe(1);
    });

    it('should create branches', () => {
        history.capture({ value: 1 });
        history.capture({ value: 2 });

        const branch = history.createBranch('feature');

        expect(branch.name).toBe('feature');
        expect(branch.baseVersion).toBe(1);
        expect(branch.entries).toHaveLength(2);
        expect(history.branches.get('feature')).toBe(branch);
    });

    it('should fork history', () => {
        history.capture({ value: 1 });
        history.capture({ value: 2 });
        history.capture({ value: 3 });

        const fork = history.fork(1);

        expect(fork.snapshots).toHaveLength(2);
        expect(fork.current).toEqual({ value: 2 });
        expect(fork.currentVersion).toBe(1);
    });

    it('should fork full history', () => {
        history.capture({ value: 1 });
        history.capture({ value: 2 });

        const fork = history.fork('latest'); // Unknown tag

        expect(fork.snapshots).toHaveLength(0);
    });

    it('should merge branches', () => {
        history.capture({ value: 1, label: 'base' });
        history.createBranch('feature');

        const result = history.mergeBranch('feature', 'union');

        expect(result.success).toBe(true);
        expect(result.conflicts).toHaveLength(0);
    });

    it('should fail merge for unknown branch', () => {
        const result = history.mergeBranch('unknown');

        expect(result.success).toBe(false);
    });

    it('should emit capture events', () => {
        const entries: HistoryEntry<{ value: number }>[] = [];
        const unsub = history.onCapture(e => entries.push(e));

        history.capture({ value: 1 });

        expect(entries).toHaveLength(1);
        expect(entries[0].state.value).toBe(1);

        unsub();
        history.capture({ value: 2 });
        expect(entries).toHaveLength(1);
    });

    it('should emit checkout events', () => {
        const versions: number[] = [];
        const unsub = history.onCheckout(v => versions.push(v));

        history.capture({ value: 1 });
        history.capture({ value: 2 });
        history.undo();

        expect(versions).toContain(0);

        unsub();
        history.redo();
        expect(versions).toHaveLength(1);
    });

    it('should emit tag events', () => {
        const tags: HistoryTag[] = [];
        const unsub = history.onTag(t => tags.push(t));

        history.capture({ value: 1 });
        history.tag(0, 'v1');

        expect(tags).toHaveLength(1);

        unsub();
        history.tag(0, 'v2');
        expect(tags).toHaveLength(1);
    });

    it('should emit branch events', () => {
        const branches: string[] = [];
        history.onBranch(b => branches.push(b.name));

        history.capture({ value: 1 });
        history.createBranch('feature');

        expect(branches).toContain('feature');
    });

    it('should run garbage collection with limits', () => {
        history = createHistoryManager({ maxSnapshots: 3, maxBranches: 1 });

        for (let i = 0; i < 10; i++) {
            history.capture({ value: i });
        }
        history.createBranch('b1');
        history.createBranch('b2');

        const removed = history.gc();

        expect(removed).toBeGreaterThan(0);
        expect(history.snapshots.length).toBeLessThanOrEqual(3);
        expect(history.branches.size).toBeLessThanOrEqual(1);
    });

    it('should allow configuring limits', () => {
        history.maxSnapshots = 5;
        history.maxBranches = 2;

        expect(history.maxSnapshots).toBe(5);
        expect(history.maxBranches).toBe(2);
    });
});

// ============================================================================
// Utilities Tests
// ============================================================================

describe('Utilities', () => {
    describe('cloneState', () => {
        it('should clone objects', () => {
            const original = { a: 1, b: { c: 2 } };
            const cloned = cloneState(original);

            expect(cloned).toEqual(original);
            expect(cloned).not.toBe(original);
        });

        it('should deep clone', () => {
            const original = { a: { b: 1 } };
            const cloned = cloneState(original);

            cloned.a.b = 99;
            expect(original.a.b).toBe(1);
        });

        it('should clone arrays', () => {
            const original = [1, 2, 3];
            const cloned = cloneState(original);

            expect(cloned).toEqual(original);
            expect(cloned).not.toBe(original);
        });
    });

    describe('createStateDiff', () => {
        it('should detect added keys', () => {
            const diff = createStateDiff(
                { a: 1 },
                { a: 1, b: 2 },
            );

            expect(diff.added).toEqual(['b']);
            expect(diff.removed).toEqual([]);
            expect(diff.changed).toEqual([]);
        });

        it('should detect removed keys', () => {
            const diff = createStateDiff(
                { a: 1, b: 2 },
                { a: 1 },
            );

            expect(diff.removed).toEqual(['b']);
        });

        it('should detect changed values', () => {
            const diff = createStateDiff(
                { a: 1, b: 2 },
                { a: 1, b: 3 },
            );

            expect(diff.changed).toEqual(['b']);
        });

        it('should detect nested changes', () => {
            const diff = createStateDiff(
                { a: { x: 1 } },
                { a: { x: 2 } },
            );

            expect(diff.changed).toEqual(['a']);
        });
    });
});