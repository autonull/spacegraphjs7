/**
 * Tests for @spacegraphjs/spacegraph-reactive
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Effect, Option } from 'effect';
import {
    createReactiveGraphModel,
    createWebSocketSource,
    createSSESource,
    createPollingSource,
    createMessageChannelSource,
    createSyncEngine,
    batch,
    transaction,
    ReactiveGraphModel,
    DataSource,
    SyncMapping,
    SyncEngine,
    Subscription,
    ObservableMap,
    Observable,
    Computed,
    GraphModelEvent,
} from './index.js';

describe('ReactiveGraphModel', () => {
    let model: ReactiveGraphModel;

    beforeEach(() => {
        model = createReactiveGraphModel();
    });

    it('should add and get nodes', () => {
        const node = {
            id: 'node-1',
            label: 'Node 1',
            kind: 'process',
        };

        Effect.runSync(model.addNode(node));
        const retrieved = Effect.runSync(model.getNode('node-1'));

        expect(Option.isSome(retrieved)).toBe(true);
        if (Option.isSome(retrieved)) {
            expect(retrieved.value.label).toBe('Node 1');
        }
    });

    it('should update nodes', () => {
        const node = {
            id: 'node-1',
            label: 'Node 1',
            kind: 'process',
        };

        Effect.runSync(model.addNode(node));
        Effect.runSync(model.updateNode('node-1', { label: 'Updated' }));

        const retrieved = Effect.runSync(model.getNode('node-1'));
        expect(Option.isSome(retrieved)).toBe(true);
        if (Option.isSome(retrieved)) {
            expect(retrieved.value.label).toBe('Updated');
        }
    });

    it('should remove nodes', () => {
        const node = {
            id: 'node-1',
            label: 'Node 1',
            kind: 'process',
        };

        Effect.runSync(model.addNode(node));
        Effect.runSync(model.removeNode('node-1'));

        const retrieved = Effect.runSync(model.getNode('node-1'));
        expect(Option.isNone(retrieved)).toBe(true);
    });

    it('should add and get edges', () => {
        const edge = {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            kind: 'data-flow',
        };

        Effect.runSync(model.addEdge(edge));
        const retrieved = Effect.runSync(model.getEdge('edge-1'));

        expect(Option.isSome(retrieved)).toBe(true);
        if (Option.isSome(retrieved)) {
            expect(retrieved.value.kind).toBe('data-flow');
        }
    });

    it('should update edges', () => {
        const edge = {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            kind: 'data-flow',
        };

        Effect.runSync(model.addEdge(edge));
        Effect.runSync(model.updateEdge('edge-1', { label: 'Updated' }));

        const retrieved = Effect.runSync(model.getEdge('edge-1'));
        expect(Option.isSome(retrieved)).toBe(true);
        if (Option.isSome(retrieved)) {
            expect(retrieved.value.label).toBe('Updated');
        }
    });

    it('should remove edges', () => {
        const edge = {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            kind: 'data-flow',
        };

        Effect.runSync(model.addEdge(edge));
        Effect.runSync(model.removeEdge('edge-1'));

        const retrieved = Effect.runSync(model.getEdge('edge-1'));
        expect(Option.isNone(retrieved)).toBe(true);
    });

    it('should emit events on node changes', () => {
        const events: GraphModelEvent[] = [];
        const unsub = model.subscribe((event) => events.push(event));

        const node = {
            id: 'node-1',
            label: 'Node 1',
            kind: 'process',
        };

        Effect.runSync(model.addNode(node));
        Effect.runSync(model.updateNode('node-1', { label: 'Updated' }));
        Effect.runSync(model.removeNode('node-1'));

        unsub();

        expect(events).toHaveLength(3);
        expect(events[0].type).toBe('nodeAdded');
        expect(events[1].type).toBe('nodeUpdated');
        expect(events[2].type).toBe('nodeRemoved');
    });

    it('should emit events on edge changes', () => {
        const events: GraphModelEvent[] = [];
        const unsub = model.subscribe((event) => events.push(event));

        const edge = {
            id: 'edge-1',
            source: 'node-1',
            target: 'node-2',
            kind: 'data-flow',
        };

        Effect.runSync(model.addEdge(edge));
        Effect.runSync(model.updateEdge('edge-1', { label: 'Updated' }));
        Effect.runSync(model.removeEdge('edge-1'));

        unsub();

        expect(events).toHaveLength(3);
        expect(events[0].type).toBe('edgeAdded');
        expect(events[1].type).toBe('edgeUpdated');
        expect(events[2].type).toBe('edgeRemoved');
    });

    it('should batch operations', () => {
        const events: GraphModelEvent[] = [];
        const unsub = model.subscribe((event) => events.push(event));

        Effect.runSync(model.batch(() => Effect.sync(() => {
            Effect.runSync(model.addNode({ id: 'n1', label: 'N1', kind: 'process' }));
            Effect.runSync(model.addNode({ id: 'n2', label: 'N2', kind: 'process' }));
            Effect.runSync(model.addNode({ id: 'n3', label: 'N3', kind: 'process' }));
        })));

        unsub();

        // Should have batchStart, 3 nodeAdded, batchEnd
        expect(events.filter(e => e.type === 'batchStart')).toHaveLength(1);
        expect(events.filter(e => e.type === 'nodeAdded')).toHaveLength(3);
        expect(events.filter(e => e.type === 'batchEnd')).toHaveLength(1);
    });

    it('should run transactions', () => {
        const events: GraphModelEvent[] = [];
        const unsub = model.subscribe((event) => events.push(event));

        Effect.runSync(model.transaction(() => Effect.sync(() => {
            Effect.runSync(model.addNode({ id: 'n1', label: 'N1', kind: 'process' }));
            Effect.runSync(model.addNode({ id: 'n2', label: 'N2', kind: 'process' }));
        })));

        unsub();

        expect(events.filter(e => e.type === 'transactionStart')).toHaveLength(1);
        expect(events.filter(e => e.type === 'nodeAdded')).toHaveLength(2);
        expect(events.filter(e => e.type === 'transactionEnd')).toHaveLength(1);
    });

    it('should convert to render model', () => {
        Effect.runSync(model.addNode({ id: 'n1', label: 'N1', kind: 'process' }));
        Effect.runSync(model.addEdge({ id: 'e1', source: 'n1', target: 'n2', kind: 'data-flow' }));

        const renderModel = model.toRenderModel();

        expect(renderModel.nodes).toHaveLength(1);
        expect(renderModel.edges).toHaveLength(1);
        expect(renderModel.nodes[0].id).toBe('n1');
        expect(renderModel.edges[0].id).toBe('e1');
    });

    it('should reset the model', () => {
        Effect.runSync(model.addNode({ id: 'n1', label: 'N1', kind: 'process' }));
        Effect.runSync(model.addEdge({ id: 'e1', source: 'n1', target: 'n2', kind: 'data-flow' }));

        Effect.runSync(model.reset());

        const renderModel = model.toRenderModel();
        expect(renderModel.nodes).toHaveLength(0);
        expect(renderModel.edges).toHaveLength(0);
    });

    it('should create computed values', () => {
        const computed = model.computed('nodeCount', (m) => m.nodes.size);
        expect(computed.get()).toBe(0);
    });

    it('should create selectors', () => {
        const selector = model.selector((m) => m.nodes.size);
        expect(selector.get()).toBe(0);
    });

    it('should connect a data source', () => {
        const mockSource: DataSource<{ id: string; label: string }> = {
            id: 'test-source',
            get connected() { return true; },
            subscribe: (callback) => {
                callback([{ id: '1', label: 'Item 1' }]);
                return { unsubscribe: () => {}, get active() { return true; } };
            },
        };

        const mapping: SyncMapping<{ id: string; label: string }> = {
            nodes: (data) => [{ id: data.id, label: data.label, kind: 'process' }],
            edges: () => [],
            key: (d) => d.id,
        };

        const subscription = model.connectSource(mockSource, mapping);

        expect(subscription.active).toBe(true);

        // Give time for subscription to process
        const renderModel = model.toRenderModel();
        expect(renderModel.nodes).toHaveLength(1);
    });
});

describe('Data Sources', () => {
    it('should create a WebSocket source', () => {
        const source = createWebSocketSource<{ id: string }>({
            url: 'ws://localhost:8080',
        });

        expect(source.id).toBe('ws-ws://localhost:8080');
        expect(typeof source.subscribe).toBe('function');
    });

    it('should create an SSE source (mock in Node.js)', () => {
        const source = createSSESource<{ id: string }>({
            url: 'http://localhost:8080/events',
        });

        expect(source.id).toBe('sse-http://localhost:8080/events');
        expect(typeof source.subscribe).toBe('function');
    });

    it('should create a polling source', () => {
        const source = createPollingSource<{ id: string }>({
            url: 'http://localhost:8080/api/data',
            intervalMs: 1000,
        });

        expect(source.id).toBe('poll-http://localhost:8080/api/data');
        expect(typeof source.subscribe).toBe('function');
        expect(typeof source.fetch).toBe('function');
    });

    it('should create a MessageChannel source', () => {
        const channel = new MessageChannel();
        const source = createMessageChannelSource<{ id: string }>({
            port: channel.port1,
        });

        expect(source.id).toMatch(/^msg-/);
        expect(typeof source.subscribe).toBe('function');
    });
});

describe('Sync Engine', () => {
    let engine: SyncEngine;

    beforeEach(() => {
        engine = createSyncEngine();
    });

    it('should connect a source', () => {
        const mockSource: DataSource<{ id: string }> = {
            id: 'test-source',
            get connected() { return true; },
            subscribe: (callback) => ({
                unsubscribe: () => {},
                get active() { return true; },
            }),
        };

        const mapping: SyncMapping<{ id: string }> = {
            nodes: (data) => data.map(d => ({ id: d.id, label: d.id, kind: 'process' })),
            edges: () => [],
            key: (d) => d.id,
        };

        const subscription = Effect.runSync(engine.connect(mockSource, mapping));

        expect(subscription.active).toBe(true);
    });

    it('should set conflict resolver', () => {
        engine.setConflictResolver((local, remote) => 'merge');

        // No error thrown
        expect(true).toBe(true);
    });

    it('should get sync status', () => {
        const status = engine.getStatus('non-existent');
        expect(status.sourceId).toBe('non-existent');
        expect(status.active).toBe(false);
        expect(status.pendingChanges).toBe(0);
    });

    it('should pause and resume sync', () => {
        const mockSource: DataSource<{ id: string }> = {
            id: 'test-source',
            get connected() { return true; },
            subscribe: (callback) => ({
                unsubscribe: () => {},
                get active() { return true; },
            }),
        };

        const mapping: SyncMapping<{ id: string }> = {
            nodes: (data) => data.map(d => ({ id: d.id, label: d.id, kind: 'process' })),
            edges: () => [],
            key: (d) => d.id,
        };

        Effect.runSync(engine.connect(mockSource, mapping));

        let status = engine.getStatus('test-source');
        expect(status.active).toBe(true);

        Effect.runSync(engine.pause('test-source'));
        status = engine.getStatus('test-source');
        expect(status.active).toBe(false);

        Effect.runSync(engine.resume('test-source'));
        status = engine.getStatus('test-source');
        expect(status.active).toBe(true);
    });

    it('should disconnect a source', () => {
        const mockSource: DataSource<{ id: string }> = {
            id: 'test-source',
            get connected() { return true; },
            subscribe: (callback) => ({
                unsubscribe: () => {},
                get active() { return true; },
            }),
        };

        const mapping: SyncMapping<{ id: string }> = {
            nodes: (data) => data.map(d => ({ id: d.id, label: d.id, kind: 'process' })),
            edges: () => [],
            key: (d) => d.id,
        };

        Effect.runSync(engine.connect(mockSource, mapping));

        let status = engine.getStatus('test-source');
        expect(status.active).toBe(true);

        Effect.runSync(engine.disconnect('test-source'));
        status = engine.getStatus('test-source');
        expect(status.active).toBe(false);
    });
});

describe('ObservableMap', () => {
    it('should track size', () => {
        const model = createReactiveGraphModel();
        expect(model.nodes.size).toBe(0);

        Effect.runSync(model.addNode({ id: 'n1', label: 'N1', kind: 'process' }));
        expect(model.nodes.size).toBe(1);

        Effect.runSync(model.addNode({ id: 'n2', label: 'N2', kind: 'process' }));
        expect(model.nodes.size).toBe(2);

        Effect.runSync(model.removeNode('n1'));
        expect(model.nodes.size).toBe(1);
    });

    it('should support iteration', () => {
        const model = createReactiveGraphModel();
        Effect.runSync(model.addNode({ id: 'n1', label: 'N1', kind: 'process' }));
        Effect.runSync(model.addNode({ id: 'n2', label: 'N2', kind: 'process' }));

        const keys = Array.from(model.nodes.keys());
        expect(keys).toContain('n1');
        expect(keys).toContain('n2');

        const values = Array.from(model.nodes.values());
        expect(values).toHaveLength(2);
    });
});

describe('Subscriptions', () => {
    it('should unsubscribe correctly', () => {
        const model = createReactiveGraphModel();
        let eventCount = 0;

        const unsub = model.subscribe(() => { eventCount++; });

        Effect.runSync(model.addNode({ id: 'n1', label: 'N1', kind: 'process' }));
        expect(eventCount).toBe(1);

        unsub();
        Effect.runSync(model.addNode({ id: 'n2', label: 'N2', kind: 'process' }));
        expect(eventCount).toBe(1); // Should not increase after unsubscribe
    });
});

describe('Utility Functions', () => {
    it('should batch updates', () => {
        const model = createReactiveGraphModel();
        const events: GraphModelEvent[] = [];
        model.subscribe((e) => events.push(e));

        batch(model, () => {
            Effect.runSync(model.addNode({ id: 'n1', label: 'N1', kind: 'process' }));
            Effect.runSync(model.addNode({ id: 'n2', label: 'N2', kind: 'process' }));
        });

        expect(events.filter(e => e.type === 'batchStart')).toHaveLength(1);
        expect(events.filter(e => e.type === 'nodeAdded')).toHaveLength(2);
        expect(events.filter(e => e.type === 'batchEnd')).toHaveLength(1);
    });

    it('should run transactions', () => {
        const model = createReactiveGraphModel();
        const events: GraphModelEvent[] = [];
        model.subscribe((e) => events.push(e));

        transaction(model, () => {
            Effect.runSync(model.addNode({ id: 'n1', label: 'N1', kind: 'process' }));
            Effect.runSync(model.addNode({ id: 'n2', label: 'N2', kind: 'process' }));
        });

        expect(events.filter(e => e.type === 'transactionStart')).toHaveLength(1);
        expect(events.filter(e => e.type === 'nodeAdded')).toHaveLength(2);
        expect(events.filter(e => e.type === 'transactionEnd')).toHaveLength(1);
    });
});