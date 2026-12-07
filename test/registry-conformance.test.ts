// Registry contract conformance: every default edge type must construct through
// TypeRegistry.createEdge(sg, spec, source, target) — the signature Graph.addEdge uses for
// spec-loaded edges. Wire violated it (port-style constructor), which broke every
// `type: 'Wire'` spec at render time with an opaque error.
import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { Graph, validateSpec } from '../src/core/Graph';
import { TypeRegistry } from '../src/core/TypeRegistry';
import { DEFAULT_EDGE_TYPES, DEFAULT_NODE_TYPES, nodeTypeName } from '../src/core/defaults';
import { EventEmitter } from '../src/core/EventEmitter';
import { Edge } from '../src/edges/Edge';
import { Node } from '../src/nodes/Node';
import type { SpaceGraph } from '../src/SpaceGraph';
import { wrapError } from '../src/utils/error';

class StubNode extends Node {
    get object() {
        return new THREE.Object3D();
    }
}
const registry = TypeRegistry.getInstance();
registry.registerNode('StubNode', StubNode);
for (const cls of DEFAULT_EDGE_TYPES) registry.registerEdge(nodeTypeName(cls), cls as never);

function mockSg(): SpaceGraph {
    return {
        graph: new Graph(),
        renderer: { scene: new THREE.Scene() },
        events: new EventEmitter(),
    } as unknown as SpaceGraph;
}
const nodeAt = (id: string, x: number) =>
    new StubNode({ id, type: 'StubNode', position: [x, 0, 0] });

describe('edge registry conformance', () => {
    for (const cls of DEFAULT_EDGE_TYPES) {
        const name = nodeTypeName(cls);
        test(`${name} constructs via createEdge(sg, spec, source, target)`, () => {
            const a = nodeAt('a', 0);
            const b = nodeAt('b', 10);
            const edge = registry.createEdge(
                mockSg(),
                { id: 'e', source: 'a', target: 'b', type: name },
                a,
                b,
            );
            expect(edge).toBeInstanceOf(Edge);
            expect(edge.source).toBe(a);
            expect(edge.target).toBe(b);
        });
    }
    test('nodes added through Graph resolve registry type aliases', () => {
        const graph = new Graph(mockSg());
        registry.registerNode('ShapeNode', StubNode);
        const node = graph.addNode({ id: 's', type: 'shape', position: [0, 0, 0] });
        expect(node?.id).toBe('s');
        expect(graph.nodes.has('s')).toBe(true);
    });
});

describe('node registry conformance', () => {
    for (const cls of DEFAULT_NODE_TYPES) registry.registerNode(nodeTypeName(cls), cls as never);
    for (const cls of DEFAULT_NODE_TYPES) {
        const name = nodeTypeName(cls);
        test(`${name} constructs via createNode(sg, spec)`, () => {
            const node = registry.createNode(mockSg(), {
                id: 'n',
                type: name,
                position: [0, 0, 0],
            });
            expect(node.id).toBe('n');
            expect(node.type).toBe(name);
        });
    }
});

describe('validateSpec', () => {
    const valid = {
        nodes: [
            { id: 'a', type: 'StubNode' },
            { id: 'b', type: 'StubNode' },
        ],
        edges: [{ id: 'e', source: 'a', target: 'b', type: 'Edge' }],
    };
    test('accepts a valid spec', () => {
        expect(validateSpec(valid)).toEqual([]);
    });
    test('reports unknown types, duplicates and dangling edges together', () => {
        const issues = validateSpec({
            nodes: [
                { id: 'a', type: 'StubNode' },
                { id: 'a', type: 'StubNode' },
                { id: 'c', type: 'NoSuchNode' },
            ],
            edges: [
                { id: 'e1', source: 'a', target: 'ghost', type: 'Edge' },
                { id: 'e2', source: 'a', target: 'c', type: 'NoSuchEdge' },
            ],
        });
        expect(issues.join('\n')).toContain('duplicate node id "a"');
        expect(issues.join('\n')).toContain('node "c" has unknown type "NoSuchNode"');
        expect(issues.join('\n')).toContain('edge "e1" references missing node "ghost"');
        expect(issues.join('\n')).toContain('edge "e2" has unknown type "NoSuchEdge"');
    });
    test('accepts endpoints already in the graph', () => {
        expect(
            validateSpec(
                { edges: [{ id: 'e', source: 'a', target: 'b', type: 'Edge' }] },
                new Set(['a', 'b']),
            ),
        ).toEqual([]);
    });
});

describe('wrapError', () => {
    test('keeps the cause message visible in the wrapped message', () => {
        const cause = new Error('unknown type "Wire"');
        const wrapped = wrapError(cause, {
            namespace: 'SpaceGraph',
            operation: 'Initialization',
            reason: 'Initialization failed during SpaceGraph.create()',
        });
        expect(wrapped.message).toContain('Initialization failed during SpaceGraph.create()');
        expect(wrapped.message).toContain('unknown type "Wire"');
        expect(wrapped.cause).toBe(cause);
    });
});
