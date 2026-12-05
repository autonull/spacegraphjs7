import type { NodeID, EdgeID } from '@spacegraphjs/spacegraph-model';

// ============================================================================
// Types
// ============================================================================

/** Serialization formats. */
export type Format = 'json' | 'binary' | 'graphml' | 'gexf' | 'cytoscape';

/** Graph data structure for serialization. */
export interface GraphData {
    nodes: Array<Record<string, unknown> & { id: string }>;
    edges: Array<Record<string, unknown> & { id: string; source: string; target: string }>;
    metadata?: Record<string, unknown>;
}

/** Validation result. */
export interface ValidationResult {
    valid: boolean;
    errors: Array<{ path: string; message: string }>;
}

/** Patch operation types. */
export type PatchOp =
    | { op: 'addNode'; id: string; data: Record<string, unknown> }
    | { op: 'removeNode'; id: string }
    | { op: 'updateNode'; id: string; changes: Record<string, unknown> }
    | { op: 'addEdge'; id: string; source: string; target: string; data: Record<string, unknown> }
    | { op: 'removeEdge'; id: string }
    | { op: 'updateEdge'; id: string; changes: Record<string, unknown> }
    | { op: 'moveNode'; id: string; position: [number, number, number] }
    | { op: 'setCamera'; state: Record<string, unknown> };

/** Graph patch. */
export interface GraphPatch {
    version: number;
    timestamp: number;
    ops: PatchOp[];
    metadata: Record<string, unknown>;
}

/** Serialization engine interface. */
export interface SerializationEngine {
    serialize(graph: GraphData, fmt: Format): string | ArrayBuffer;
    deserialize(data: string | ArrayBuffer, fmt: Format): GraphData;

    // Streaming
    serializeStream(graph: GraphData, fmt: Format, chunk: number): AsyncIterable<Uint8Array>;
    deserializeStream(stream: AsyncIterable<Uint8Array>, fmt: Format): AsyncGenerator<GraphData>;

    // Incremental patches
    createPatch(old: GraphData, next: GraphData): GraphPatch;
    applyPatch(graph: GraphData, patch: GraphPatch): GraphData;

    // Migration
    migrate(data: unknown, from: string, to: string): unknown;
    validate(data: unknown): ValidationResult;
}

/** Save options. */
export interface SaveOpts {
    compress?: boolean;
    metadata?: Record<string, unknown>;
}

/** Persistence query. */
export interface PersistenceQuery {
    where?: (graph: GraphData) => boolean;
    limit?: number;
    offset?: number;
    sort?: (a: GraphData, b: GraphData) => number;
}

/** Persistence manager interface. */
export interface PersistenceManager {
    // Local storage
    saveLocal(key: string, graph: GraphData, opts?: SaveOpts): Promise<void>;
    loadLocal(key: string): Promise<GraphData | null>;
    listLocal(): string[];
    removeLocal(key: string): Promise<void>;

    // IndexedDB (mockable)
    saveDB(graph: GraphData, opts?: SaveOpts): Promise<string>;
    loadDB(id: string): Promise<GraphData | null>;
    queryDB(q: PersistenceQuery): Promise<GraphData[]>;
    removeDB(id: string): Promise<void>;

    // Remote
    saveRemote(url: string, graph: GraphData): Promise<string>;
    loadRemote(url: string): Promise<GraphData>;

    // Auto-save
    enableAutoSave(interval: number, storage: 'local' | 'db' | 'remote', key?: string): void;
    disableAutoSave(): void;
    readonly autoSaveEnabled: boolean;
}

/** Persistence configuration. */
export interface PersistenceConfig {
    storage?: StorageLike;
    db?: DatabaseLike;
    fetch?: typeof fetch;
    version?: string;
}

/** Storage-like interface for local storage. */
export interface StorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
    key(index: number): string | null;
    readonly length: number;
}

/** Database-like interface for IndexedDB abstraction. */
export interface DatabaseLike {
    put(id: string, data: string): Promise<void>;
    get(id: string): Promise<string | null>;
    getAll(): Promise<Array<{ id: string; data: string }>>;
    delete(id: string): Promise<void>;
}

// ============================================================================
// Serialization Engine
// ============================================================================

/** Create a serialization engine. */
export function createSerializationEngine(): SerializationEngine {
    return {
        serialize(graph: GraphData, fmt: Format): string | ArrayBuffer {
            switch (fmt) {
                case 'json':
                    return JSON.stringify(graph);
                case 'binary': {
                    const json = JSON.stringify(graph);
                    const buffer = new ArrayBuffer(json.length * 2);
                    const view = new Uint16Array(buffer);
                    for (let i = 0; i < json.length; i++) {
                        view[i] = json.charCodeAt(i);
                    }
                    return buffer;
                }
                case 'graphml':
                    return serializeGraphML(graph);
                case 'gexf':
                    return serializeGEXF(graph);
                case 'cytoscape':
                    return serializeCytoscape(graph);
                default:
                    throw new Error(`Unknown format: ${fmt}`);
            }
        },

        deserialize(data: string | ArrayBuffer, fmt: Format): GraphData {
            if (fmt === 'binary') {
                const buffer = typeof data === 'string' ? new ArrayBuffer(0) : data;
                const view = new Uint16Array(buffer);
                let json = '';
                for (let i = 0; i < view.length; i++) {
                    json += String.fromCharCode(view[i]);
                }
                return JSON.parse(json) as GraphData;
            }

            const text = typeof data === 'string' ? data : new TextDecoder().decode(data);

            switch (fmt) {
                case 'json':
                    return JSON.parse(text) as GraphData;
                case 'graphml':
                    return deserializeGraphML(text);
                case 'gexf':
                    return deserializeGEXF(text);
                case 'cytoscape':
                    return deserializeCytoscape(text);
                default:
                    throw new Error(`Unknown format: ${fmt}`);
            }
        },

        async *serializeStream(graph: GraphData, fmt: Format, chunk: number): AsyncIterable<Uint8Array> {
            const serialized = this.serialize(graph, fmt);
            const bytes = typeof serialized === 'string'
                ? new TextEncoder().encode(serialized)
                : new Uint8Array(serialized);

            for (let i = 0; i < bytes.length; i += chunk) {
                yield bytes.slice(i, i + chunk);
            }
        },

        async *deserializeStream(stream: AsyncIterable<Uint8Array>, fmt: Format): AsyncGenerator<GraphData> {
            const chunks: Uint8Array[] = [];
            for await (const chunk of stream) {
                chunks.push(chunk);
            }
            const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
            const combined = new Uint8Array(totalLength);
            let offset = 0;
            for (const chunk of chunks) {
                combined.set(chunk, offset);
                offset += chunk.length;
            }

            yield this.deserialize(combined.buffer, fmt);
        },

        createPatch(old: GraphData, next: GraphData): GraphPatch {
            const ops: PatchOp[] = [];
            const oldNodes = new Map(old.nodes.map(n => [n.id, n]));
            const newNodes = new Map(next.nodes.map(n => [n.id, n]));
            const oldEdges = new Map(old.edges.map(e => [e.id, e]));
            const newEdges = new Map(next.edges.map(e => [e.id, e]));

            // Removed nodes
            for (const [id] of oldNodes) {
                if (!newNodes.has(id)) ops.push({ op: 'removeNode', id });
            }

            // Added/updated nodes
            for (const [id, node] of newNodes) {
                if (!oldNodes.has(id)) {
                    ops.push({ op: 'addNode', id, data: node });
                } else {
                    const oldNode = oldNodes.get(id)!;
                    const changes = diffObject(oldNode, node);
                    if (Object.keys(changes).length > 0) {
                        ops.push({ op: 'updateNode', id, changes });
                    }
                }
            }

            // Removed edges
            for (const [id] of oldEdges) {
                if (!newEdges.has(id)) ops.push({ op: 'removeEdge', id });
            }

            // Added/updated edges
            for (const [id, edge] of newEdges) {
                if (!oldEdges.has(id)) {
                    ops.push({
                        op: 'addEdge',
                        id,
                        source: edge.source,
                        target: edge.target,
                        data: edge,
                    });
                } else {
                    const oldEdge = oldEdges.get(id)!;
                    const changes = diffObject(oldEdge, edge);
                    if (Object.keys(changes).length > 0) {
                        ops.push({ op: 'updateEdge', id, changes });
                    }
                }
            }

            return {
                version: 1,
                timestamp: Date.now(),
                ops,
                metadata: {},
            };
        },

        applyPatch(graph: GraphData, patch: GraphPatch): GraphData {
            const nodes = new Map(graph.nodes.map(n => [n.id, { ...n }]));
            const edges = new Map(graph.edges.map(e => [e.id, { ...e }]));

            for (const op of patch.ops) {
                switch (op.op) {
                    case 'addNode':
                        nodes.set(op.id, { id: op.id, ...op.data });
                        break;
                    case 'removeNode':
                        nodes.delete(op.id);
                        for (const [edgeId, edge] of edges) {
                            if (edge.source === op.id || edge.target === op.id) edges.delete(edgeId);
                        }
                        break;
                    case 'updateNode': {
                        const node = nodes.get(op.id);
                        if (node) Object.assign(node, op.changes);
                        break;
                    }
                    case 'addEdge':
                        edges.set(op.id, { id: op.id, source: op.source, target: op.target, ...op.data });
                        break;
                    case 'removeEdge':
                        edges.delete(op.id);
                        break;
                    case 'updateEdge': {
                        const edge = edges.get(op.id);
                        if (edge) Object.assign(edge, op.changes);
                        break;
                    }
                    case 'moveNode': {
                        const node = nodes.get(op.id);
                        if (node) node.position = op.position;
                        break;
                    }
                    case 'setCamera':
                        break; // Camera state not stored in graph data
                }
            }

            return {
                nodes: Array.from(nodes.values()),
                edges: Array.from(edges.values()),
                metadata: graph.metadata,
            };
        },

        migrate(data: unknown, from: string, to: string): unknown {
            // Simple version-based migration - hosts register custom migrations
            const version = parseVersion(from);
            const target = parseVersion(to);
            if (version === target) return data;
            return data;
        },

        validate(data: unknown): ValidationResult {
            const errors: Array<{ path: string; message: string }> = [];

            if (!data || typeof data !== 'object') {
                return { valid: false, errors: [{ path: '', message: 'Expected an object' }] };
            }

            const graph = data as Record<string, unknown>;
            if (!Array.isArray(graph.nodes)) {
                errors.push({ path: 'nodes', message: 'Expected an array' });
            } else {
                graph.nodes.forEach((node, i) => {
                    if (!node || typeof node !== 'object') {
                        errors.push({ path: `nodes[${i}]`, message: 'Expected an object' });
                    } else if (typeof (node as Record<string, unknown>).id !== 'string') {
                        errors.push({ path: `nodes[${i}].id`, message: 'Expected a string ID' });
                    }
                });
            }

            if (!Array.isArray(graph.edges)) {
                errors.push({ path: 'edges', message: 'Expected an array' });
            } else {
                graph.edges.forEach((edge, i) => {
                    if (!edge || typeof edge !== 'object') {
                        errors.push({ path: `edges[${i}]`, message: 'Expected an object' });
                    }
                });
            }

            return { valid: errors.length === 0, errors };
        },
    };
}

// ============================================================================
// Format Helpers
// ============================================================================

function escapeXml(s: string): string {
    return s.replace(/[<>&"']/g, c => ({
        '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
    })[c] ?? c);
}

function serializeGraphML(graph: GraphData): string {
    const nodes = graph.nodes.map(n =>
        `  <node id="${escapeXml(String(n.id))}"><data key="label">${escapeXml(String(n.label ?? n.id))}</data></node>`
    ).join('\n');
    const edges = graph.edges.map((e, i) =>
        `  <edge id="${escapeXml(String(e.id))}" source="${escapeXml(String(e.source))}" target="${escapeXml(String(e.target))}"/>`
    ).join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <graph edgedefault="directed">
${nodes}
${edges}
  </graph>
</graphml>`;
}

function deserializeGraphML(text: string): GraphData {
    const nodes: GraphData['nodes'] = [];
    const edges: GraphData['edges'] = [];

    const nodeMatches = text.matchAll(/<node\s+id="([^"]+)"/g);
    for (const match of nodeMatches) {
        nodes.push({ id: match[1] });
    }

    const edgeMatches = text.matchAll(/<edge\s+id="([^"]+)"\s+source="([^"]+)"\s+target="([^"]+)"/g);
    for (const match of edgeMatches) {
        edges.push({ id: match[1], source: match[2], target: match[3] });
    }

    return { nodes, edges };
}

function serializeGEXF(graph: GraphData): string {
    const nodes = graph.nodes.map(n =>
        `    <node id="${escapeXml(String(n.id))}" label="${escapeXml(String(n.label ?? n.id))}"/>`
    ).join('\n');
    const edges = graph.edges.map(e =>
        `    <edge id="${escapeXml(String(e.id))}" source="${escapeXml(String(e.source))}" target="${escapeXml(String(e.target))}"/>`
    ).join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<gexf xmlns="http://www.gexf.net/1.2draft" version="1.2">
  <graph mode="static" defaultedgetype="directed">
    <nodes>
${nodes}
    </nodes>
    <edges>
${edges}
    </edges>
  </graph>
</gexf>`;
}

function deserializeGEXF(text: string): GraphData {
    const nodes: GraphData['nodes'] = [];
    const edges: GraphData['edges'] = [];

    const nodeMatches = text.matchAll(/<node\s+id="([^"]+)"(?:\s+label="([^"]*)")?/g);
    for (const match of nodeMatches) {
        nodes.push({ id: match[1], label: match[2] ?? match[1] });
    }

    const edgeMatches = text.matchAll(/<edge\s+id="([^"]+)"\s+source="([^"]+)"\s+target="([^"]+)"/g);
    for (const match of edgeMatches) {
        edges.push({ id: match[1], source: match[2], target: match[3] });
    }

    return { nodes, edges };
}

function serializeCytoscape(graph: GraphData): string {
    const elements = [
        ...graph.nodes.map(n => ({ group: 'nodes', data: { ...n, id: String(n.id) } })),
        ...graph.edges.map(e => ({ group: 'edges', data: { ...e, id: String(e.id), source: String(e.source), target: String(e.target) } })),
    ];
    return JSON.stringify(elements);
}

function deserializeCytoscape(text: string): GraphData {
    const elements = JSON.parse(text) as Array<{ group: string; data: Record<string, unknown> }>;
    const nodes: GraphData['nodes'] = [];
    const edges: GraphData['edges'] = [];

    for (const el of elements) {
        if (el.group === 'nodes') {
            nodes.push(el.data as GraphData['nodes'][number]);
        } else if (el.group === 'edges') {
            edges.push(el.data as GraphData['edges'][number]);
        }
    }

    return { nodes, edges };
}

function diffObject(old: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> {
    const changes: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
        if (JSON.stringify(old[key]) !== JSON.stringify(next[key])) {
            changes[key] = next[key];
        }
    }
    return changes;
}

function parseVersion(version: string): number {
    const match = version.match(/(\d+)/);
    return match ? parseInt(match[1], 10) : 0;
}

// ============================================================================
// Persistence Manager
// ============================================================================

/** In-memory storage implementation. */
export function createMemoryStorage(): StorageLike {
    const data = new Map<string, string>();
    return {
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => { data.set(key, value); },
        removeItem: (key) => { data.delete(key); },
        key: (index) => Array.from(data.keys())[index] ?? null,
        get length() { return data.size; },
    };
}

/** In-memory database implementation. */
export function createMemoryDatabase(): DatabaseLike {
    const data = new Map<string, string>();
    return {
        put: async (id, value) => { data.set(id, value); },
        get: async (id) => data.get(id) ?? null,
        getAll: async () => Array.from(data.entries()).map(([id, value]) => ({ id, data: value })),
        delete: async (id) => { data.delete(id); },
    };
}

/** Create a persistence manager. */
export function createPersistenceManager(config: PersistenceConfig = {}): PersistenceManager {
    const engine = createSerializationEngine();
    const storage = config.storage ?? createMemoryStorage();
    const db = config.db ?? createMemoryDatabase();
    const fetchFn = config.fetch ?? globalThis.fetch;
    const version = config.version ?? '1.0.0';

    let autoSaveTimer: ReturnType<typeof setInterval> | null = null;
    let autoSaveStorage: 'local' | 'db' | 'remote' = 'local';
    let autoSaveKey = 'autosave';
    let lastGraph: GraphData | null = null;

    const save = async (graph: GraphData, target: typeof autoSaveStorage) => {
        switch (target) {
            case 'local':
                await manager.saveLocal(autoSaveKey, graph);
                break;
            case 'db':
                await manager.saveDB(graph);
                break;
            case 'remote':
                // Remote requires URL - use key as URL
                if (autoSaveKey.startsWith('http')) {
                    await manager.saveRemote(autoSaveKey, graph);
                }
                break;
        }
    };

    const manager: PersistenceManager = {
        async saveLocal(key, graph, opts) {
            let data = engine.serialize(graph, 'json') as string;
            if (opts?.compress) {
                // Simple compression marker - real implementation would use gzip
                data = `compressed:${data}`;
            }
            storage.setItem(key, data);
        },

        async loadLocal(key) {
            const data = storage.getItem(key);
            if (data === null) return null;
            const json = data.startsWith('compressed:') ? data.slice(11) : data;
            try {
                return engine.deserialize(json, 'json');
            } catch {
                return null;
            }
        },

        listLocal() {
            const keys: string[] = [];
            for (let i = 0; i < storage.length; i++) {
                const key = storage.key(i);
                if (key) keys.push(key);
            }
            return keys;
        },

        async removeLocal(key) {
            storage.removeItem(key);
        },

        async saveDB(graph, opts) {
            const id = `graph-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const data = engine.serialize(graph, 'json') as string;
            await db.put(id, JSON.stringify({ data, metadata: opts?.metadata, version }));
            return id;
        },

        async loadDB(id) {
            const stored = await db.get(id);
            if (!stored) return null;
            try {
                const parsed = JSON.parse(stored) as { data: string };
                return engine.deserialize(parsed.data, 'json');
            } catch {
                return null;
            }
        },

        async queryDB(q) {
            const all = await db.getAll();
            let results: GraphData[] = [];

            for (const entry of all) {
                try {
                    const parsed = JSON.parse(entry.data) as { data: string };
                    const graph = engine.deserialize(parsed.data, 'json');
                    if (!q.where || q.where(graph)) {
                        results.push(graph);
                    }
                } catch {
                    // Skip invalid entries
                }
            }

            if (q.sort) results.sort(q.sort);
            if (q.offset) results = results.slice(q.offset);
            if (q.limit) results = results.slice(0, q.limit);

            return results;
        },

        async removeDB(id) {
            await db.delete(id);
        },

        async saveRemote(url, graph) {
            if (!fetchFn) throw new Error('fetch is not available');
            const body = engine.serialize(graph, 'json') as string;
            const response = await fetchFn(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body,
            });
            if (!response.ok) throw new Error(`Remote save failed: ${response.status}`);
            return url;
        },

        async loadRemote(url) {
            if (!fetchFn) throw new Error('fetch is not available');
            const response = await fetchFn(url);
            if (!response.ok) throw new Error(`Remote load failed: ${response.status}`);
            const data = await response.text();
            return engine.deserialize(data, 'json');
        },

        enableAutoSave(interval, storageType, key) {
            manager.disableAutoSave();
            autoSaveStorage = storageType;
            autoSaveKey = key ?? 'autosave';
            autoSaveTimer = setInterval(() => {
                if (lastGraph) save(lastGraph, autoSaveStorage);
            }, interval);
        },

        disableAutoSave() {
            if (autoSaveTimer !== null) {
                clearInterval(autoSaveTimer);
                autoSaveTimer = null;
            }
        },

        get autoSaveEnabled() { return autoSaveTimer !== null; },
    };

    // Track last graph for auto-save (exposed via a helper)
    Object.defineProperty(manager, 'lastGraph', {
        get: () => lastGraph,
        set: (graph: GraphData) => { lastGraph = graph; },
        enumerable: false,
    });

    return manager;
}

// ============================================================================
// Utilities
// ============================================================================

/** Merge two graph patches. */
export function mergePatches(...patches: GraphPatch[]): GraphPatch {
    return {
        version: Math.max(...patches.map(p => p.version), 0),
        timestamp: Date.now(),
        ops: patches.flatMap(p => p.ops),
        metadata: Object.assign({}, ...patches.map(p => p.metadata)),
    };
}

/** Create an empty graph. */
export function createEmptyGraph(): GraphData {
    return { nodes: [], edges: [], metadata: {} };
}

// ============================================================================
// Export Types
// ============================================================================

export type {
    NodeID,
    EdgeID,
};