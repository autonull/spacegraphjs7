/**
 * Tests for @spacegraphjs/spacegraph-interaction
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    createSelectionManager,
    createActionRegistry,
    createBuiltinActions,
    createDefaultActionRegistry,
    createScopeManager,
    type SelectionChange,
    type SelectionManagerConfig,
    type ActionContext,
    type Keybinding,
    type NodeID,
} from './index.js';

// ============================================================================
// Test Helpers
// ============================================================================

function asNodeID(id: string): NodeID {
    return id as NodeID;
}

function createTestNodes(count: number) {
    return Array.from({ length: count }, (_, i) => ({
        id: `node-${i}` as any,
        label: `Node ${i}`,
        kind: 'process' as any,
        data: {},
        position: [i * 100, 0, 0] as [number, number, number],
        size: [50, 50, 50] as [number, number, number],
        visible: true,
        interactive: true,
        shape: 'dot' as const,
        emphasis: 0,
        widgets: [] as unknown as string[],
        widgetSlots: [] as unknown as string[],
        status: 'neutral' as const,
    }));
}

function createTestEdges(nodes: ReturnType<typeof createTestNodes>, connections: [number, number][]) {
    return connections.map(([source, target], i) => ({
        id: `edge-${i}` as any,
        source: nodes[source].id,
        target: nodes[target].id,
        kind: 'data-flow' as any,
        data: {},
        visible: true,
        directed: true,
        style: 'solid' as const,
        emphasis: 0,
        label: '',
        confidence: 'explicit' as const,
    }));
}

// ============================================================================
// Selection Manager Tests
// ============================================================================

describe('SelectionManager', () => {
    let nodes: ReturnType<typeof createTestNodes>;
    let edges: ReturnType<typeof createTestEdges>;
    let manager: ReturnType<typeof createSelectionManager>;

    beforeEach(() => {
        nodes = createTestNodes(10);
        edges = createTestEdges(nodes, [
            [0, 1], [1, 2], [2, 3], [3, 4],
            [5, 6], [6, 7], [7, 8], [8, 9],
            [0, 5],
        ]);
        manager = createSelectionManager({
            nodes: () => nodes,
            edges: () => edges,
        });
    });

    it('should initially have empty selection', () => {
        expect(manager.selected.size).toBe(0);
        expect(manager.primary).toBeNull();
        expect(manager.hovered).toBeNull();
    });

    it('should select nodes with replace mode', () => {
        manager.select([asNodeID('node-1'), asNodeID('node-2')]);

        expect(manager.selected.size).toBe(2);
        expect(manager.selected.has(asNodeID('node-1'))).toBe(true);
        expect(manager.selected.has(asNodeID('node-2'))).toBe(true);
        expect(manager.primary).toBe(asNodeID('node-1'));
    });

    it('should select a single node', () => {
        manager.select(asNodeID('node-3'));

        expect(manager.selected.size).toBe(1);
        expect(manager.selected.has(asNodeID('node-3'))).toBe(true);
    });

    it('should add to selection', () => {
        manager.select(asNodeID('node-1'));
        manager.select(asNodeID('node-2'), 'add');

        expect(manager.selected.size).toBe(2);
        expect(manager.selected.has(asNodeID('node-1'))).toBe(true);
        expect(manager.selected.has(asNodeID('node-2'))).toBe(true);
    });

    it('should remove from selection', () => {
        manager.select([asNodeID('node-1'), asNodeID('node-2')]);
        manager.select(asNodeID('node-1'), 'remove');

        expect(manager.selected.size).toBe(1);
        expect(manager.selected.has(asNodeID('node-1'))).toBe(false);
        expect(manager.selected.has(asNodeID('node-2'))).toBe(true);
    });

    it('should toggle selection', () => {
        manager.select(asNodeID('node-1'));
        manager.select(asNodeID('node-1'), 'toggle');
        expect(manager.selected.has(asNodeID('node-1'))).toBe(false);

        manager.select(asNodeID('node-1'), 'toggle');
        expect(manager.selected.has(asNodeID('node-1'))).toBe(true);
    });

    it('should select all nodes', () => {
        manager.selectAll();

        expect(manager.selected.size).toBe(10);
    });

    it('should clear selection', () => {
        manager.select([asNodeID('node-1'), asNodeID('node-2')]);
        manager.clear();

        expect(manager.selected.size).toBe(0);
        expect(manager.primary).toBeNull();
    });

    it('should invert selection', () => {
        manager.select([asNodeID('node-1'), asNodeID('node-2')]);
        manager.invert();

        expect(manager.selected.size).toBe(8);
        expect(manager.selected.has(asNodeID('node-1'))).toBe(false);
        expect(manager.selected.has(asNodeID('node-3'))).toBe(true);
    });

    it('should select connected nodes', () => {
        manager.selectConnected(asNodeID('node-0'), 1);

        // node-0 connects to node-1 and node-5
        expect(manager.selected.has(asNodeID('node-0'))).toBe(true);
        expect(manager.selected.has(asNodeID('node-1'))).toBe(true);
        expect(manager.selected.has(asNodeID('node-5'))).toBe(true);
        expect(manager.selected.size).toBe(3);
    });

    it('should select connected nodes with depth 2', () => {
        manager.selectConnected(asNodeID('node-0'), 2);

        expect(manager.selected.has(asNodeID('node-0'))).toBe(true);
        expect(manager.selected.has(asNodeID('node-1'))).toBe(true);
        expect(manager.selected.has(asNodeID('node-2'))).toBe(true);
        expect(manager.selected.has(asNodeID('node-5'))).toBe(true);
        expect(manager.selected.has(asNodeID('node-6'))).toBe(true);
    });

    it('should select subgraph', () => {
        manager.selectSubgraph(asNodeID('node-0'));

        // node-0 -> node-1 -> node-2 -> node-3 -> node-4
        // node-0 -> node-5 -> node-6 -> node-7 -> node-8 -> node-9
        expect(manager.selected.size).toBe(10);
    });

    it('should select by predicate', () => {
        manager.selectByPredicate((node) => node.label === 'Node 1' || node.label === 'Node 2');

        expect(manager.selected.size).toBe(2);
        expect(manager.selected.has(asNodeID('node-1'))).toBe(true);
        expect(manager.selected.has(asNodeID('node-2'))).toBe(true);
    });

    it('should set hovered node', () => {
        manager.setHovered(asNodeID('node-1'));
        expect(manager.hovered).toBe(asNodeID('node-1'));
    });

    it('should set primary node', () => {
        manager.setPrimary(asNodeID('node-1'));
        expect(manager.primary).toBe(asNodeID('node-1'));
        expect(manager.selected.has(asNodeID('node-1'))).toBe(true);
    });

    it('should emit change events', () => {
        const changes: SelectionChange[] = [];
        const unsub = manager.onChange((change) => changes.push(change));

        manager.select(asNodeID('node-1'));
        expect(changes).toHaveLength(1);
        expect(changes[0].type).toBe('select');

        unsub();
        manager.select(asNodeID('node-2'));
        expect(changes).toHaveLength(1); // No more events after unsubscribe
    });

    it('should support box selection', () => {
        manager.startBoxSelect();
        const rect = { x: 0, y: 0, width: 100, height: 100 } as DOMRect;
        manager.updateBoxSelect(rect);
        const result = manager.endBoxSelect(rect);
        expect(result).toEqual([]); // Hosts provide their own hit testing
    });
});

// ============================================================================
// Action Registry Tests
// ============================================================================

describe('ActionRegistry', () => {
    let registry: ReturnType<typeof createActionRegistry>;

    beforeEach(() => {
        registry = createActionRegistry();
    });

    it('should register and retrieve actions', () => {
        const action = {
            id: 'test.action',
            name: 'Test Action',
            description: 'A test action',
            category: 'test',
            execute: () => ({ success: true }),
        };

        registry.register(action);

        expect(registry.get('test.action')).toBe(action);
        expect(registry.list()).toContain(action);
    });

    it('should unregister actions', () => {
        const action = {
            id: 'test.action',
            name: 'Test Action',
            description: 'A test action',
            category: 'test',
            execute: () => ({ success: true }),
        };

        registry.register(action);
        registry.unregister('test.action');

        expect(registry.get('test.action')).toBeUndefined();
    });

    it('should execute actions', async () => {
        const action = {
            id: 'test.action',
            name: 'Test Action',
            description: 'A test action',
            category: 'test',
            execute: vi.fn(() => ({ success: true, data: 'test' })),
        };

        registry.register(action);
        const result = await registry.execute('test.action', {});

        expect(result.success).toBe(true);
        expect(result.data).toBe('test');
        expect(action.execute).toHaveBeenCalled();
    });

    it('should return failure for unknown action', async () => {
        const result = await registry.execute('unknown', {});
        expect(result.success).toBe(false);
    });

    it('should check canExecute', () => {
        const action = {
            id: 'test.action',
            name: 'Test Action',
            description: 'A test action',
            category: 'test',
            when: (ctx: ActionContext) => !!ctx.allowed,
            execute: () => ({ success: true }),
        };

        registry.register(action);

        expect(registry.canExecute('test.action', {})).toBe(false);
        expect(registry.canExecute('test.action', { allowed: true })).toBe(true);
        expect(registry.canExecute('unknown', {})).toBe(false);
    });

    it('should respect when guard during execute', async () => {
        const action = {
            id: 'test.action',
            name: 'Test Action',
            description: 'A test action',
            category: 'test',
            when: (ctx: ActionContext) => !!ctx.allowed,
            execute: () => ({ success: true }),
        };

        registry.register(action);

        const result1 = await registry.execute('test.action', {});
        expect(result1.success).toBe(false);

        const result2 = await registry.execute('test.action', { allowed: true });
        expect(result2.success).toBe(true);
    });

    it('should list actions by category', () => {
        registry.register({
            id: 'a1', name: 'A1', description: '', category: 'cat1',
            execute: () => ({ success: true }),
        });
        registry.register({
            id: 'a2', name: 'A2', description: '', category: 'cat2',
            execute: () => ({ success: true }),
        });
        registry.register({
            id: 'a3', name: 'A3', description: '', category: 'cat1',
            execute: () => ({ success: true }),
        });

        expect(registry.listByCategory('cat1')).toHaveLength(2);
        expect(registry.listByCategory('cat2')).toHaveLength(1);
    });

    it('should manage keybindings', () => {
        registry.register({
            id: 'test.action', name: 'Test', description: '', category: 'test',
            execute: () => ({ success: true }),
        });

        const kb: Keybinding = { key: 'a', ctrl: true };
        registry.setKeybinding('test.action', kb);

        expect(registry.getKeybinding('test.action')).toEqual(kb);
        expect(registry.findByKeybinding({ key: 'A', ctrl: true })?.id).toBe('test.action');
        expect(registry.findByKeybinding({ key: 'b', ctrl: true })).toBeUndefined();
    });

    it('should support undo', async () => {
        const undo = vi.fn();
        registry.register({
            id: 'test.action', name: 'Test', description: '', category: 'test',
            execute: () => ({ success: true, undoable: true }),
            undo,
        });

        const result = await registry.execute('test.action', {});
        await registry.undo('test.action', result, {});

        expect(undo).toHaveBeenCalled();
    });

    it('should handle missing undo gracefully', async () => {
        registry.register({
            id: 'test.action', name: 'Test', description: '', category: 'test',
            execute: () => ({ success: true }),
        });

        const result = await registry.execute('test.action', {});
        await expect(registry.undo('test.action', result, {})).resolves.toBeUndefined();
    });
});

// ============================================================================
// Built-in Actions Tests
// ============================================================================

describe('BuiltinActions', () => {
    it('should provide 18 built-in actions', () => {
        const actions = createBuiltinActions();
        expect(actions).toHaveLength(18);
    });

    it('should have actions in all categories', () => {
        const actions = createBuiltinActions();
        const categories = new Set(actions.map(a => a.category));

        expect(categories.has('camera')).toBe(true);
        expect(categories.has('selection')).toBe(true);
        expect(categories.has('view')).toBe(true);
        expect(categories.has('animation')).toBe(true);
        expect(categories.has('layout')).toBe(true);
    });

    it('should have unique action IDs', () => {
        const actions = createBuiltinActions();
        const ids = actions.map(a => a.id);

        expect(new Set(ids).size).toBe(ids.length);
    });

    it('should create default registry with all built-ins', () => {
        const registry = createDefaultActionRegistry();
        expect(registry.list()).toHaveLength(18);
    });

    it('should execute selection actions with context', async () => {
        const nodes = createTestNodes(3);
        const edges = createTestEdges(nodes, []);
        const selection = createSelectionManager({ nodes: () => nodes, edges: () => edges });
        const registry = createDefaultActionRegistry();

        const result = await registry.execute('select.all', { selection });

        expect(result.success).toBe(true);
        expect(selection.selected.size).toBe(3);
    });

    it('should execute select.none action', async () => {
        const nodes = createTestNodes(3);
        const edges = createTestEdges(nodes, []);
        const selection = createSelectionManager({ nodes: () => nodes, edges: () => edges });
        selection.selectAll();

        const registry = createDefaultActionRegistry();
        await registry.execute('select.none', { selection });

        expect(selection.selected.size).toBe(0);
    });
});

// ============================================================================
// Scope Manager Tests
// ============================================================================

describe('ScopeManager', () => {
    let manager: ReturnType<typeof createScopeManager>;

    beforeEach(() => {
        manager = createScopeManager();
    });

    it('should initially have no scope', () => {
        expect(manager.currentScope).toBeNull();
        expect(manager.scopeStack).toHaveLength(0);
    });

    it('should create a scope', () => {
        const scope = manager.createScope(asNodeID('node-1'), { name: 'Test Scope' });

        expect(scope.id).toBeDefined();
        expect(scope.rootId).toBe(asNodeID('node-1'));
        expect(scope.name).toBe('Test Scope');
        expect(scope.nodeIds.has(asNodeID('node-1'))).toBe(true);
    });

    it('should enter and exit scopes', () => {
        const scope1 = manager.createScope(asNodeID('node-1'), { name: 'Scope 1' });
        const scope2 = manager.createScope(asNodeID('node-2'), { name: 'Scope 2' });

        manager.enterScope(scope1.id);
        expect(manager.currentScope?.id).toBe(scope1.id);
        expect(manager.scopeStack).toHaveLength(1);

        manager.enterScope(scope2.id);
        expect(manager.currentScope?.id).toBe(scope2.id);
        expect(manager.scopeStack).toHaveLength(2);

        const exited = manager.exitScope();
        expect(exited?.id).toBe(scope2.id);
        expect(manager.currentScope?.id).toBe(scope1.id);
    });

    it('should ignore unknown scope IDs', () => {
        manager.enterScope('unknown');
        expect(manager.currentScope).toBeNull();
    });

    it('should return null when exiting empty stack', () => {
        expect(manager.exitScope()).toBeNull();
    });

    it('should get scope by ID', () => {
        const scope = manager.createScope(asNodeID('node-1'));
        expect(manager.getScope(scope.id)).toBe(scope);
        expect(manager.getScope('unknown')).toBeUndefined();
    });

    it('should list scopes', () => {
        manager.createScope(asNodeID('node-1'));
        manager.createScope(asNodeID('node-2'));

        expect(manager.listScopes()).toHaveLength(2);
    });

    it('should clear all scopes', () => {
        manager.createScope(asNodeID('node-1'));
        manager.enterScope(manager.listScopes()[0].id);
        manager.clear();

        expect(manager.listScopes()).toHaveLength(0);
        expect(manager.currentScope).toBeNull();
        expect(manager.scopeStack).toHaveLength(0);
    });
});