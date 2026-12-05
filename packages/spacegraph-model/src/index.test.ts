/**
 * Tests for @spacegraphjs/spacegraph-model
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Schema } from '@effect/schema';
import {
    SchemaRegistry,
    GraphFactory,
    createDefaultRegistry,
    createDefaultFactory,
    registerBuiltinNodeSchemas,
    registerBuiltinEdgeSchemas,
    validateNode,
    validateEdge,
    validateGraph,
    defineNodeSchema,
    defineEdgeSchema,
    inferNodeSchema,
    migrateNodeData,
    NodeID,
    EdgeID,
    type NodeSchema,
    type EdgeSchema,
    type BaseNodeData,
    type BaseEdgeData,
} from './index.js';

describe('SchemaRegistry', () => {
    let registry: SchemaRegistry;

    beforeEach(() => {
        registry = new SchemaRegistry();
    });

    it('should register and retrieve node schemas', () => {
        const schema: NodeSchema = {
            type: 'test-node',
            displayName: 'Test Node',
            category: 'test',
            schema: Schema.Struct({
                id: Schema.String,
                label: Schema.String,
                kind: Schema.Literal('test-node'),
            }),
            defaults: {},
            visual: {
                shape: 'card',
                size: [100, 100, 1],
                colorRole: 'surface',
                interactive: true,
                widgets: [],
                widgetSlots: [],
            },
            behavior: {
                selectable: true,
                draggable: true,
                droppable: false,
                groupable: false,
                connectable: true,
                layoutParticipant: true,
                collapsible: false,
                landmark: false,
            },
            version: 1,
        };

        registry.registerNode(schema);
        expect(registry.hasNode('test-node')).toBe(true);
        expect(registry.getNode('test-node')).toBe(schema);
    });

    it('should throw on duplicate node schema registration', () => {
        const schema: NodeSchema = {
            type: 'duplicate',
            displayName: 'Duplicate',
            category: 'test',
            schema: Schema.Struct({ id: Schema.String, label: Schema.String, kind: Schema.Literal('duplicate') }),
            defaults: {},
            visual: { shape: 'card', size: [100, 100, 1], colorRole: 'surface', interactive: true, widgets: [], widgetSlots: [] },
            behavior: { selectable: true, draggable: true, droppable: false, groupable: false, connectable: true, layoutParticipant: true, collapsible: false, landmark: false },
            version: 1,
        };

        registry.registerNode(schema);
        expect(() => registry.registerNode(schema)).toThrow('already registered');
    });

    it('should register and retrieve edge schemas', () => {
        const schema: EdgeSchema = {
            type: 'test-edge',
            displayName: 'Test Edge',
            category: 'test',
            schema: Schema.Struct({
                id: Schema.String,
                source: Schema.String,
                target: Schema.String,
                kind: Schema.Literal('test-edge'),
            }),
            defaults: {},
            visual: { style: 'solid', colorRole: 'edge', thickness: 1, showArrow: true, showLabel: false },
            behavior: { selectable: true, reconnectable: true, layoutParticipant: true, bundlable: true },
            version: 1,
        };

        registry.registerEdge(schema);
        expect(registry.hasEdge('test-edge')).toBe(true);
        expect(registry.getEdge('test-edge')).toBe(schema);
    });

    it('should get schemas by category', () => {
        const nodeSchema: NodeSchema = {
            type: 'cat-node',
            displayName: 'Category Node',
            category: 'compute',
            schema: Schema.Struct({ id: Schema.String, label: Schema.String, kind: Schema.Literal('cat-node') }),
            defaults: {},
            visual: { shape: 'card', size: [100, 100, 1], colorRole: 'surface', interactive: true, widgets: [], widgetSlots: [] },
            behavior: { selectable: true, draggable: true, droppable: false, groupable: false, connectable: true, layoutParticipant: true, collapsible: false, landmark: false },
            version: 1,
        };

        const edgeSchema: EdgeSchema = {
            type: 'cat-edge',
            displayName: 'Category Edge',
            category: 'compute',
            schema: Schema.Struct({ id: Schema.String, source: Schema.String, target: Schema.String, kind: Schema.Literal('cat-edge') }),
            defaults: {},
            visual: { style: 'solid', colorRole: 'edge', thickness: 1, showArrow: true, showLabel: false },
            behavior: { selectable: true, reconnectable: true, layoutParticipant: true, bundlable: true },
            version: 1,
        };

        registry.registerNode(nodeSchema);
        registry.registerEdge(edgeSchema);

        expect(registry.getNodesByCategory('compute')).toHaveLength(1);
        expect(registry.getEdgesByCategory('compute')).toHaveLength(1);
        expect(registry.getCategories()).toContain('compute');
    });

    it('should unregister schemas', () => {
        const schema: NodeSchema = {
            type: 'to-remove',
            displayName: 'To Remove',
            category: 'test',
            schema: Schema.Struct({ id: Schema.String, label: Schema.String, kind: Schema.Literal('to-remove') }),
            defaults: {},
            visual: { shape: 'card', size: [100, 100, 1], colorRole: 'surface', interactive: true, widgets: [], widgetSlots: [] },
            behavior: { selectable: true, draggable: true, droppable: false, groupable: false, connectable: true, layoutParticipant: true, collapsible: false, landmark: false },
            version: 1,
        };

        registry.registerNode(schema);
        expect(registry.unregisterNode('to-remove')).toBe(true);
        expect(registry.hasNode('to-remove')).toBe(false);
        expect(registry.unregisterNode('to-remove')).toBe(false);
    });
});

describe('GraphFactory', () => {
    let factory: GraphFactory;

    beforeEach(() => {
        const registry = new SchemaRegistry();
        registerBuiltinNodeSchemas(registry);
        registerBuiltinEdgeSchemas(registry);
        factory = new GraphFactory(registry);
    });

    it('should create a process node with defaults', () => {
        const node = factory.createNode('process', {
            id: NodeID('proc-1'),
            label: 'My Process',
        });

        expect(node.id).toBe('proc-1');
        expect(node.label).toBe('My Process');
        expect(node.kind).toBe('process');
        expect(node.status).toBe('neutral');
        expect(node.shape).toBe('card');
        expect(node.visible).toBe(true);
    });

    it('should create an artifact node with defaults', () => {
        const node = factory.createNode('artifact', {
            id: NodeID('art-1'),
            label: 'output.txt',
            mimeType: 'text/plain',
        });

        expect(node.id).toBe('art-1');
        expect(node.label).toBe('output.txt');
        expect(node.kind).toBe('artifact');
        expect(node.shape).toBe('panel');
        expect(node.mimeType).toBe('text/plain');
    });

    it('should create an agent node with defaults', () => {
        const node = factory.createNode('agent', {
            id: NodeID('agent-1'),
            label: 'Code Assistant',
            model: 'gpt-4',
        });

        expect(node.id).toBe('agent-1');
        expect(node.label).toBe('Code Assistant');
        expect(node.kind).toBe('agent');
        expect(node.model).toBe('gpt-4');
    });

    it('should create a quantum-gate node', () => {
        const node = factory.createNode('quantum-gate', {
            id: NodeID('qg-1'),
            label: 'H Gate',
            gateType: 'H',
            qubits: [0],
        });

        expect(node.id).toBe('qg-1');
        expect(node.gateType).toBe('H');
        expect(node.qubits).toEqual([0]);
        expect(node.shape).toBe('dot');
    });

    it('should create a neuron node', () => {
        const node = factory.createNode('neuron', {
            id: NodeID('neuron-1'),
            label: 'Neuron 1',
            layer: 0,
            activation: 0.5,
        });

        expect(node.id).toBe('neuron-1');
        expect(node.layer).toBe(0);
        expect(node.activation).toBe(0.5);
    });

    it('should create a particle node', () => {
        const node = factory.createNode('particle', {
            id: NodeID('particle-1'),
            label: 'Particle 1',
            velocity: [1, 0, 0],
            mass: 1.0,
        });

        expect(node.id).toBe('particle-1');
        expect(node.velocity).toEqual([1, 0, 0]);
        expect(node.mass).toBe(1.0);
        expect(node.interactive).toBe(false);
    });

    it('should create a group node', () => {
        const node = factory.createNode('group', {
            id: NodeID('group-1'),
            label: 'My Group',
            children: ['child-1', 'child-2'],
        });

        expect(node.id).toBe('group-1');
        expect(node.children).toEqual(['child-1', 'child-2']);
        expect(node.shape).toBe('group');
    });

    it('should create a data-flow edge', () => {
        const edge = factory.createEdge('data-flow', {
            id: EdgeID('edge-1'),
            source: NodeID('proc-1'),
            target: NodeID('art-1'),
        });

        expect(edge.id).toBe('edge-1');
        expect(edge.source).toBe('proc-1');
        expect(edge.target).toBe('art-1');
        expect(edge.kind).toBe('data-flow');
        expect(edge.style).toBe('solid');
        expect(edge.directed).toBe(true);
    });

    it('should create a control-flow edge', () => {
        const edge = factory.createEdge('control-flow', {
            id: EdgeID('edge-2'),
            source: NodeID('proc-1'),
            target: NodeID('proc-2'),
            condition: 'success',
        });

        expect(edge.kind).toBe('control-flow');
        expect(edge.style).toBe('dashed');
        expect(edge.condition).toBe('success');
    });

    it('should create an entanglement edge', () => {
        const edge = factory.createEdge('entanglement', {
            id: EdgeID('edge-3'),
            source: NodeID('qg-1'),
            target: NodeID('qg-2'),
            strength: 0.9,
        });

        expect(edge.kind).toBe('entanglement');
        expect(edge.strength).toBe(0.9);
        expect(edge.directed).toBe(false);
    });

    it('should create a synapse edge', () => {
        const edge = factory.createEdge('synapse', {
            id: EdgeID('edge-4'),
            source: NodeID('neuron-1'),
            target: NodeID('neuron-2'),
            weight: 0.5,
        });

        expect(edge.kind).toBe('synapse');
        expect(edge.weight).toBe(0.5);
    });

    it('should throw for unknown node type', () => {
        expect(() => factory.createNode('unknown', { id: NodeID('x'), label: 'X' })).toThrow('not registered');
    });

    it('should throw for unknown edge type', () => {
        expect(() => factory.createEdge('unknown', { id: EdgeID('x'), source: NodeID('a'), target: NodeID('b') })).toThrow('not registered');
    });

    it('should create multiple nodes at once', () => {
        const nodes = factory.createNodes([
            { type: 'process', data: { id: NodeID('p1'), label: 'P1' } },
            { type: 'artifact', data: { id: NodeID('a1'), label: 'A1' } },
        ]);

        expect(nodes).toHaveLength(2);
        expect(nodes[0].kind).toBe('process');
        expect(nodes[1].kind).toBe('artifact');
    });
});

describe('Validation', () => {
    let registry: SchemaRegistry;

    beforeEach(() => {
        registry = new SchemaRegistry();
        registerBuiltinNodeSchemas(registry);
        registerBuiltinEdgeSchemas(registry);
    });

    it('should validate a correct process node', () => {
        const result = validateNode(registry, 'process', {
            id: NodeID('p1'),
            label: 'Process 1',
            kind: 'process',
            status: 'running',
            pid: 1234,
        });

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data?.pid).toBe(1234);
    });

    it('should reject invalid process node', () => {
        const result = validateNode(registry, 'process', {
            id: NodeID('p1'),
            label: 'Process 1',
            kind: 'process',
            status: 'invalid-status',
        });

        expect(result.success).toBe(false);
        expect(result.errors).toBeDefined();
        expect(result.errors?.length).toBeGreaterThan(0);
    });

    it('should reject unknown node type', () => {
        const result = validateNode(registry, 'unknown-type', {
            id: NodeID('p1'),
            label: 'Process 1',
        });

        expect(result.success).toBe(false);
        expect(result.errors?.[0].message).toContain('Unknown node type');
    });

    it('should validate a correct edge', () => {
        const result = validateEdge(registry, 'data-flow', {
            id: EdgeID('e1'),
            source: NodeID('p1'),
            target: NodeID('p2'),
            kind: 'data-flow',
        });

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
    });

    it('should validate a full graph', () => {
        const result = validateGraph(registry, {
            nodes: [
                { id: NodeID('p1'), label: 'P1', kind: 'process', type: 'process' },
                { id: NodeID('a1'), label: 'A1', kind: 'artifact', type: 'artifact' },
            ],
            edges: [
                { id: EdgeID('e1'), source: NodeID('p1'), target: NodeID('a1'), kind: 'data-flow', type: 'data-flow' },
            ],
        });

        expect(result.success).toBe(true);
        expect(result.data?.nodes).toHaveLength(2);
        expect(result.data?.edges).toHaveLength(1);
    });

    it('should collect errors from invalid graph', () => {
        const result = validateGraph(registry, {
            nodes: [
                { id: NodeID('p1'), label: 'P1', kind: 'process', status: 'invalid' },
            ],
            edges: [
                { id: EdgeID('e1'), source: NodeID('p1'), target: NodeID('p2'), kind: 'data-flow' },
            ],
        });

        expect(result.success).toBe(false);
        expect(result.errors).toBeDefined();
    });
});

describe('Schema Definition Helpers', () => {
    it('should create a node schema with defineNodeSchema', () => {
        const schema = defineNodeSchema({
            type: 'custom-node',
            displayName: 'Custom Node',
            category: 'custom',
            fields: {
                customField: Schema.String,
                customNumber: Schema.optional(Schema.Number),
            },
            defaults: {
                customField: 'default',
            },
            visual: { shape: 'badge' },
            behavior: { landmark: true },
            description: 'A custom node type',
        });

        expect(schema.type).toBe('custom-node');
        expect(schema.displayName).toBe('Custom Node');
        expect(schema.category).toBe('custom');
        expect(schema.visual.shape).toBe('badge');
        expect(schema.behavior.landmark).toBe(true);
        expect(schema.defaults.customField).toBe('default');
    });

    it('should create an edge schema with defineEdgeSchema', () => {
        const schema = defineEdgeSchema({
            type: 'custom-edge',
            displayName: 'Custom Edge',
            category: 'custom',
            fields: {
                weight: Schema.Number,
            },
            visual: { style: 'dotted', thickness: 2 },
            behavior: { bundlable: false },
        });

        expect(schema.type).toBe('custom-edge');
        expect(schema.visual.style).toBe('dotted');
        expect(schema.visual.thickness).toBe(2);
        expect(schema.behavior.bundlable).toBe(false);
    });
});

describe('Schema Inference', () => {
    it('should infer schema from samples', () => {
        const samples = [
            { id: '1', label: 'A', kind: 'sample', customField: 'value1', count: 10 },
            { id: '2', label: 'B', kind: 'sample', customField: 'value2', count: 20 },
            { id: '3', label: 'C', kind: 'sample', customField: 'value3', count: 30 },
        ];

        const schema = inferNodeSchema('sample', 'Sample', 'test', samples);

        expect(schema.type).toBe('sample');
        expect(schema.displayName).toBe('Sample');
        expect(schema.category).toBe('test');
        expect(schema.defaults.customField).toBe('value1');
        expect(schema.defaults.count).toBe(10);
    });
});

describe('Migration', () => {
    it('should migrate untyped nodes to typed nodes', () => {
        const registry = createDefaultRegistry();
        const untyped = [
            { id: '1', label: 'Process 1', type: 'process', kind: 'process', pid: 100 },
            { id: '2', label: 'Artifact 1', type: 'artifact', kind: 'artifact', mimeType: 'text/plain' },
            { id: '3', label: 'Unknown', type: 'unknown-type' },
        ];

        const result = migrateNodeData(registry, untyped);

        expect(result.migrated).toHaveLength(2);
        expect(result.migrated[0].kind).toBe('process');
        expect(result.migrated[1].kind).toBe('artifact');
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0].index).toBe(2);
    });
});

describe('Default Registry & Factory', () => {
    it('should create a default registry with built-in schemas', () => {
        const registry = createDefaultRegistry();

        expect(registry.hasNode('process')).toBe(true);
        expect(registry.hasNode('artifact')).toBe(true);
        expect(registry.hasNode('agent')).toBe(true);
        expect(registry.hasNode('quantum-gate')).toBe(true);
        expect(registry.hasNode('neuron')).toBe(true);
        expect(registry.hasNode('particle')).toBe(true);
        expect(registry.hasNode('group')).toBe(true);

        expect(registry.hasEdge('data-flow')).toBe(true);
        expect(registry.hasEdge('control-flow')).toBe(true);
        expect(registry.hasEdge('dependency')).toBe(true);
        expect(registry.hasEdge('entanglement')).toBe(true);
        expect(registry.hasEdge('synapse')).toBe(true);
        expect(registry.hasEdge('interaction')).toBe(true);
        expect(registry.hasEdge('contains')).toBe(true);
    });

    it('should create a default factory', () => {
        const factory = createDefaultFactory();

        const node = factory.createNode('process', { id: NodeID('p1'), label: 'Test' });
        expect(node.kind).toBe('process');
    });
});