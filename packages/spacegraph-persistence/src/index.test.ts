/**
 * Tests for @spacegraphjs/spacegraph-persistence
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    createSerializationEngine,
    createPersistenceManager,
    createMemoryStorage,
    createMemoryDatabase,
    mergePatches,
    createEmptyGraph,
    type GraphData,
    type GraphPatch,
    type Format,
    type StorageLike,
} from './index.js';

// ============================================================================
// Test Helpers
// ============================================================================

function createTestGraph(): GraphData {
    return {
        nodes: [
            { id: 'n1', label: 'Node 1', kind: 'process', value: 10 },
            { id: 'n2', label: 'Node 2', kind: 'artifact', value: 20 },
            { id: 'n3', label: 'Node 3', kind: 'agent', value: 30 },
        ],
        edges: [
            { id: 'e1', source: 'n1', target: 'n2', kind: 'data-flow' },
            { id: 'e2', source: 'n2', target: 'n3', kind: 'dependency' },
        ],
        metadata: { name: 'Test Graph', version: 1 },
    };
}

// ============================================================================
// Serialization Engine Tests
// ============================================================================

describe('SerializationEngine', () => {
    let engine: ReturnType<typeof createSerializationEngine>;
    let graph: GraphData;

    beforeEach(() => {
        engine = createSerializationEngine();
        graph = createTestGraph();
    });

    it('should serialize and deserialize JSON', () => {
        const serialized = engine.serialize(graph, 'json') as string;
        expect(typeof serialized).toBe('string');

        const deserialized = engine.deserialize(serialized, 'json');
        expect(deserialized).toEqual(graph);
    });

    it('should serialize and deserialize binary', () => {
        const serialized = engine.serialize(graph, 'binary') as ArrayBuffer;
        expect(serialized).toBeInstanceOf(ArrayBuffer);

        const deserialized = engine.deserialize(serialized, 'binary');
        expect(deserialized).toEqual(graph);
    });

    it('should serialize and deserialize GraphML', () => {
        const serialized = engine.serialize(graph, 'graphml') as string;
        expect(serialized).toContain('<graphml');
        expect(serialized).toContain('n1');

        const deserialized = engine.deserialize(serialized, 'graphml');
        expect(deserialized.nodes).toHaveLength(3);
        expect(deserialized.edges).toHaveLength(2);
        expect(deserialized.edges[0].source).toBe('n1');
    });

    it('should serialize and deserialize GEXF', () => {
        const serialized = engine.serialize(graph, 'gexf') as string;
        expect(serialized).toContain('<gexf');

        const deserialized = engine.deserialize(serialized, 'gexf');
        expect(deserialized.nodes).toHaveLength(3);
        expect(deserialized.edges).toHaveLength(2);
    });

    it('should serialize and deserialize Cytoscape', () => {
        const serialized = engine.serialize(graph, 'cytoscape') as string;
        expect(serialized).toContain('"group":"nodes"');

        const deserialized = engine.deserialize(serialized, 'cytoscape');
        expect(deserialized.nodes).toHaveLength(3);
        expect(deserialized.edges).toHaveLength(2);
    });

    it('should throw for unknown format on serialize', () => {
        expect(() => engine.serialize(graph, 'unknown' as Format)).toThrow();
    });

    it('should stream serialize', async () => {
        const chunks: Uint8Array[] = [];
        for await (const chunk of engine.serializeStream(graph, 'json', 10)) {
            chunks.push(chunk);
        }

        expect(chunks.length).toBeGreaterThan(1);
        const combined = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
        let offset = 0;
        for (const chunk of chunks) {
            combined.set(chunk, offset);
            offset += chunk.length;
        }
        const text = new TextDecoder().decode(combined);
        expect(JSON.parse(text)).toEqual(graph);
    });

    it('should stream deserialize', async () => {
        const serialized = engine.serialize(graph, 'json') as string;
        const bytes = new TextEncoder().encode(serialized);

        async function* stream() {
            for (let i = 0; i < bytes.length; i += 10) {
                yield bytes.slice(i, i + 10);
            }
        }

        const results: GraphData[] = [];
        for await (const result of engine.deserializeStream(stream(), 'json')) {
            results.push(result);
        }

        expect(results).toHaveLength(1);
        expect(results[0]).toEqual(graph);
    });

    it('should create patch for added nodes', () => {
        const next = createTestGraph();
        next.nodes.push({ id: 'n4', label: 'Node 4' });

        const patch = engine.createPatch(graph, next);

        expect(patch.ops).toContainEqual({
            op: 'addNode',
            id: 'n4',
            data: { id: 'n4', label: 'Node 4' },
        });
    });

    it('should create patch for removed nodes', () => {
        const next = createTestGraph();
        next.nodes = next.nodes.filter(n => n.id !== 'n2');
        next.edges = next.edges.filter(e => e.source !== 'n2' && e.target !== 'n2');

        const patch = engine.createPatch(graph, next);

        expect(patch.ops).toContainEqual({ op: 'removeNode', id: 'n2' });
    });

    it('should create patch for updated nodes', () => {
        const next = createTestGraph();
        next.nodes[0].value = 99;

        const patch = engine.createPatch(graph, next);

        expect(patch.ops).toContainEqual({
            op: 'updateNode',
            id: 'n1',
            changes: { value: 99 },
        });
    });

    it('should create patch for added and removed edges', () => {
        const next = createTestGraph();
        next.edges = next.edges.filter(e => e.id !== 'e2');
        next.edges.push({ id: 'e3', source: 'n3', target: 'n1', kind: 'contains' });

        const patch = engine.createPatch(graph, next);

        expect(patch.ops.some(op => op.op === 'addEdge' && op.id === 'e3')).toBe(true);
        expect(patch.ops.some(op => op.op === 'removeEdge' && op.id === 'e2')).toBe(true);
    });

    it('should apply patch', () => {
        const next = createTestGraph();
        next.nodes.push({ id: 'n4', label: 'Node 4' });
        next.nodes[0].value = 99;
        next.edges = next.edges.filter(e => e.id !== 'e1');

        const patch = engine.createPatch(graph, next);
        const result = engine.applyPatch(graph, patch);

        expect(result.nodes).toHaveLength(4);
        expect(result.nodes.find(n => n.id === 'n1')?.value).toBe(99);
        expect(result.edges).toHaveLength(1);
    });

    it('should apply all patch operation types', () => {
        const patch: GraphPatch = {
            version: 1,
            timestamp: Date.now(),
            metadata: {},
            ops: [
                { op: 'addNode', id: 'n4', data: { label: 'Node 4' } },
                { op: 'updateNode', id: 'n1', changes: { value: 42 } },
                { op: 'removeNode', id: 'n3' },
                { op: 'addEdge', id: 'e3', source: 'n1', target: 'n4', data: { kind: 'test' } },
                { op: 'updateEdge', id: 'e2', changes: { label: 'updated' } },
                { op: 'removeEdge', id: 'e1' },
                { op: 'moveNode', id: 'n2', position: [1, 2, 3] },
                { op: 'setCamera', state: { position: [0, 0, 10] } },
            ],
        };

        const result = engine.applyPatch(graph, patch);

        expect(result.nodes).toHaveLength(3);
        expect(result.nodes.find(n => n.id === 'n1')?.value).toBe(42);
        expect(result.nodes.find(n => n.id === 'n2')?.position).toEqual([1, 2, 3]);
        expect(result.edges).toHaveLength(1); // e1 removed, e2 removed with node n3, e3 added
        expect(result.edges.find(e => e.id === 'e3')).toBeDefined();
    });

    it('should migrate data', () => {
        const data = { value: 1 };
        expect(engine.migrate(data, '1.0.0', '1.0.0')).toBe(data);
        expect(engine.migrate(data, '1.0.0', '2.0.0')).toBe(data);
    });

    it('should validate correct graph', () => {
        const result = engine.validate(graph);
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
    });

    it('should validate invalid graph', () => {
        expect(engine.validate(null).valid).toBe(false);
        expect(engine.validate({}).valid).toBe(false);
        expect(engine.validate({ nodes: [null], edges: [] }).valid).toBe(false);
        expect(engine.validate({ nodes: [{ id: 1 }], edges: [] }).valid).toBe(false);
        expect(engine.validate({ nodes: [], edges: null }).valid).toBe(false);
    });
});

// ============================================================================
// Persistence Manager Tests
// ============================================================================

describe('PersistenceManager', () => {
    let manager: ReturnType<typeof createPersistenceManager>;
    let graph: GraphData;

    beforeEach(() => {
        manager = createPersistenceManager();
        graph = createTestGraph();
    });

    it('should save and load local', async () => {
        await manager.saveLocal('test-key', graph);
        const loaded = await manager.loadLocal('test-key');

        expect(loaded).toEqual(graph);
    });

    it('should return null for missing local key', async () => {
        expect(await manager.loadLocal('missing')).toBeNull();
    });

    it('should list local keys', async () => {
        await manager.saveLocal('key1', graph);
        await manager.saveLocal('key2', graph);

        const keys = manager.listLocal();
        expect(keys).toContain('key1');
        expect(keys).toContain('key2');
    });

    it('should remove local key', async () => {
        await manager.saveLocal('key1', graph);
        await manager.removeLocal('key1');

        expect(await manager.loadLocal('key1')).toBeNull();
    });

    it('should save with compression marker', async () => {
        await manager.saveLocal('compressed', graph, { compress: true });
        const loaded = await manager.loadLocal('compressed');

        expect(loaded).toEqual(graph);
    });

    it('should save and load DB', async () => {
        const id = await manager.saveDB(graph);
        expect(id).toContain('graph-');

        const loaded = await manager.loadDB(id);
        expect(loaded).toEqual(graph);
    });

    it('should query DB', async () => {
        await manager.saveDB(graph);
        await manager.saveDB({ nodes: [], edges: [] });

        const all = await manager.queryDB({});
        expect(all).toHaveLength(2);

        const filtered = await manager.queryDB({
            where: (g) => g.nodes.length > 0,
        });
        expect(filtered).toHaveLength(1);
    });

    it('should query DB with limit and offset', async () => {
        await manager.saveDB(graph);
        await manager.saveDB(graph);
        await manager.saveDB(graph);

        const limited = await manager.queryDB({ limit: 2 });
        expect(limited).toHaveLength(2);

        const offset = await manager.queryDB({ offset: 1 });
        expect(offset).toHaveLength(2);
    });

    it('should query DB with sort', async () => {
        await manager.saveDB({ nodes: [createTestGraph().nodes[0]], edges: [] });
        await manager.saveDB(graph);

        const sorted = await manager.queryDB({
            sort: (a, b) => b.nodes.length - a.nodes.length,
        });
        expect(sorted[0].nodes.length).toBe(3);
    });

    it('should remove DB entry', async () => {
        const id = await manager.saveDB(graph);
        await manager.removeDB(id);

        expect(await manager.loadDB(id)).toBeNull();
    });

    it('should save and load remote', async () => {
        const mockFetch = vi.fn()
            .mockResolvedValueOnce({ ok: true, status: 200 })
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                text: async () => JSON.stringify(graph),
            });

        const remoteManager = createPersistenceManager({ fetch: mockFetch as any });

        const url = await remoteManager.saveRemote('https://example.com/graph', graph);
        expect(url).toBe('https://example.com/graph');

        const loaded = await remoteManager.loadRemote('https://example.com/graph');
        expect(loaded).toEqual(graph);
    });

    it('should throw on remote errors', async () => {
        const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });
        const remoteManager = createPersistenceManager({ fetch: mockFetch as any });

        await expect(remoteManager.saveRemote('https://example.com', graph)).rejects.toThrow();
        await expect(remoteManager.loadRemote('https://example.com')).rejects.toThrow();
    });

    it('should enable and disable auto-save', () => {
        expect(manager.autoSaveEnabled).toBe(false);

        (manager as any).lastGraph = graph;
        manager.enableAutoSave(1000, 'local', 'autosave-key');
        expect(manager.autoSaveEnabled).toBe(true);

        manager.disableAutoSave();
        expect(manager.autoSaveEnabled).toBe(false);
    });
});

// ============================================================================
// Storage/Database Tests
// ============================================================================

describe('MemoryStorage', () => {
    it('should store and retrieve values', () => {
        const storage = createMemoryStorage();

        storage.setItem('key', 'value');
        expect(storage.getItem('key')).toBe('value');
        expect(storage.length).toBe(1);
        expect(storage.key(0)).toBe('key');
    });

    it('should remove values', () => {
        const storage = createMemoryStorage();
        storage.setItem('key', 'value');
        storage.removeItem('key');

        expect(storage.getItem('key')).toBeNull();
        expect(storage.length).toBe(0);
    });
});

describe('MemoryDatabase', () => {
    it('should store and retrieve values', async () => {
        const db = createMemoryDatabase();

        await db.put('id1', 'data1');
        expect(await db.get('id1')).toBe('data1');
        expect(await db.getAll()).toEqual([{ id: 'id1', data: 'data1' }]);
    });

    it('should delete values', async () => {
        const db = createMemoryDatabase();
        await db.put('id1', 'data1');
        await db.delete('id1');

        expect(await db.get('id1')).toBeNull();
    });
});

// ============================================================================
// Utilities Tests
// ============================================================================

describe('Utilities', () => {
    it('should create empty graph', () => {
        const graph = createEmptyGraph();
        expect(graph.nodes).toEqual([]);
        expect(graph.edges).toEqual([]);
        expect(graph.metadata).toEqual({});
    });

    it('should merge patches', () => {
        const patch1: GraphPatch = {
            version: 1,
            timestamp: 1,
            ops: [{ op: 'addNode', id: 'n1', data: {} }],
            metadata: { a: 1 },
        };
        const patch2: GraphPatch = {
            version: 2,
            timestamp: 2,
            ops: [{ op: 'addNode', id: 'n2', data: {} }],
            metadata: { b: 2 },
        };

        const merged = mergePatches(patch1, patch2);

        expect(merged.version).toBe(2);
        expect(merged.ops).toHaveLength(2);
        expect(merged.metadata).toEqual({ a: 1, b: 2 });
    });
});