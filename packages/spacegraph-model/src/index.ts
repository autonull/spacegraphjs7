/**
 * `@spacegraphjs/spacegraph-model` — Core types, schemas, and validation.
 *
 * Schema-first node/edge definitions replacing loose `data: Record<string, any>`.
 * Provides validation at creation, inspector UI generation, and serialization hints.
 */

import { Schema } from '@effect/schema';
import { z } from 'zod';
import type { RenderNode, RenderEdge, RenderModel, NodeStatus, RenderTheme } from '@spacegraphjs/renderer';

// ============================================================================
// Base Types
// ============================================================================

/** Unique identifier for a node. */
export type NodeID = string & { readonly __brand: unique symbol };
/** Unique identifier for an edge. */
export type EdgeID = string & { readonly __brand: unique symbol };

/** Creates a branded NodeID. */
export const NodeID = (id: string): NodeID => id as NodeID;
/** Creates a branded EdgeID. */
export const EdgeID = (id: string): EdgeID => id as EdgeID;

/** Base node data that all node types extend. */
export interface BaseNodeData {
    id: string;
    label: string;
    kind: string;
    status?: NodeStatus;
    summary?: string;
    position?: readonly [number, number, number];
    size?: readonly [number, number, number];
    visible?: boolean;
    interactive?: boolean;
    shape?: 'card' | 'panel' | 'dot' | 'badge' | 'group';
    parent?: string;
    emphasis?: number;
    widgets?: readonly string[];
    widgetSlots?: readonly string[];
}

/** Base edge data that all edge types extend. */
export interface BaseEdgeData {
    id: string;
    source: string;
    target: string;
    kind: string;
    label?: string;
    confidence?: 'explicit' | 'structural' | 'inferred';
    visible?: boolean;
    directed?: boolean;
    style?: 'solid' | 'dashed' | 'dotted';
    emphasis?: number;
}

/** Branded node ID for type safety. */
export type BrandedNodeID = NodeID;
/** Branded edge ID for type safety. */
export type BrandedEdgeID = EdgeID;

// ============================================================================
// Schema Definitions
// ============================================================================

/**
 * Visual defaults for a node type.
 * Used by renderers to provide sensible defaults without host configuration.
 */
export interface VisualDefaults {
    /** Default shape for this node type. */
    shape: 'card' | 'panel' | 'dot' | 'badge' | 'group';
    /** Default size [width, height, depth]. */
    size: readonly [number, number, number];
    /** Default color role from theme. */
    colorRole: keyof RenderTheme;
    /** Whether the node is interactive by default. */
    interactive: boolean;
    /** Default widgets to show. */
    widgets: readonly string[];
    /** Default widget slots available. */
    widgetSlots: readonly string[];
}

/**
 * Behavior flags for a node type.
 * Controls how the node behaves in the graph.
 */
export interface BehaviorFlags {
    /** Can this node be selected? */
    selectable: boolean;
    /** Can this node be dragged? */
    draggable: boolean;
    /** Can this node be a drop target? */
    droppable: boolean;
    /** Can this node contain other nodes (group)? */
    groupable: boolean;
    /** Can this node be connected to? */
    connectable: boolean;
    /** Does this node participate in layout? */
    layoutParticipant: boolean;
    /** Can this node be collapsed/expanded? */
    collapsible: boolean;
    /** Is this node a semantic landmark for navigation? */
    landmark: boolean;
}

/**
 * Schema definition for a node type.
 * Replaces loose `data: Record<string, any>` with typed schemas.
 */
export interface NodeSchema<T extends BaseNodeData = BaseNodeData> {
    /** Unique type identifier (e.g., "process", "artifact", "quantum-gate"). */
    type: string;
    /** Human-readable display name. */
    displayName: string;
    /** Category for grouping in UI (e.g., "compute", "data", "control"). */
    category: string;
    /** Effect Schema for validation and inference. */
    schema: Schema.Schema<T>;
    /** Zod schema alternative for environments without Effect. */
    zodSchema?: z.ZodType<T>;
    /** Default values for optional fields. */
    defaults: Partial<T>;
    /** Visual defaults for renderers. */
    visual: VisualDefaults;
    /** Behavior flags. */
    behavior: BehaviorFlags;
    /** Optional custom renderer factory. */
    renderer?: NodeRendererFactory<T>;
    /** Description for documentation/tooltips. */
    description?: string;
    /** Version of this schema for migration. */
    version: number;
}

/**
 * Schema definition for an edge type.
 */
export interface EdgeSchema<T extends BaseEdgeData = BaseEdgeData> {
    /** Unique type identifier (e.g., "data-flow", "control-flow", "dependency"). */
    type: string;
    /** Human-readable display name. */
    displayName: string;
    /** Category for grouping in UI. */
    category: string;
    /** Effect Schema for validation and inference. */
    schema: Schema.Schema<T>;
    /** Zod schema alternative. */
    zodSchema?: z.ZodType<T>;
    /** Default values for optional fields. */
    defaults: Partial<T>;
    /** Visual defaults for renderers. */
    visual: EdgeVisualDefaults;
    /** Behavior flags. */
    behavior: EdgeBehaviorFlags;
    /** Description for documentation/tooltips. */
    description?: string;
    /** Version of this schema for migration. */
    version: number;
}

/** Visual defaults for edge types. */
export interface EdgeVisualDefaults {
    /** Default style. */
    style: 'solid' | 'dashed' | 'dotted';
    /** Default color role from theme. */
    colorRole: keyof RenderTheme;
    /** Default thickness multiplier. */
    thickness: number;
    /** Whether to show arrow for directed edges. */
    showArrow: boolean;
    /** Default label visibility. */
    showLabel: boolean;
}

/** Behavior flags for edge types. */
export interface EdgeBehaviorFlags {
    /** Can this edge be selected? */
    selectable: boolean;
    /** Can this edge be reconnected? */
    reconnectable: boolean;
    /** Does this edge participate in layout? */
    layoutParticipant: boolean;
    /** Can this edge be bundled? */
    bundlable: boolean;
}

/**
 * Factory for creating custom node renderers.
 * Allows node types to provide their own rendering logic.
 */
export interface NodeRendererFactory<T extends BaseNodeData> {
    /** Create a renderer for this node type. */
    createRenderer(node: T, theme: RenderTheme): NodeRenderer<T>;
    /** Dispose of the renderer. */
    dispose(renderer: NodeRenderer<T>): void;
}

/** Custom node renderer interface. */
export interface NodeRenderer<T extends BaseNodeData> {
    /** Update the rendered node. */
    update(node: T, theme: RenderTheme): void;
    /** Get the rendered element. */
    getElement(): unknown;
    /** Set position. */
    setPosition(x: number, y: number, z?: number): void;
    /** Set visibility. */
    setVisible(visible: boolean): void;
    /** Set selection state. */
    setSelected(selected: boolean): void;
    /** Set hover state. */
    setHovered(hovered: boolean): void;
}

// ============================================================================
// Schema Registry
// ============================================================================

/** Base interface for node schemas without generics (for storage). */
interface NodeSchemaBase {
    type: string;
    displayName: string;
    category: string;
    schema: Schema.Schema<any>;
    zodSchema?: z.ZodType<any>;
    defaults: Partial<BaseNodeData>;
    visual: VisualDefaults;
    behavior: BehaviorFlags;
    renderer?: NodeRendererFactory<any>;
    description?: string;
    version: number;
}

/** Base interface for edge schemas without generics (for storage). */
interface EdgeSchemaBase {
    type: string;
    displayName: string;
    category: string;
    schema: Schema.Schema<any>;
    zodSchema?: z.ZodType<any>;
    defaults: Partial<BaseEdgeData>;
    visual: EdgeVisualDefaults;
    behavior: EdgeBehaviorFlags;
    description?: string;
    version: number;
}

/**
 * Registry for node and edge schemas.
 * Provides validation, type inference, and factory methods.
 */
export class SchemaRegistry {
    #nodeSchemas = new Map<string, NodeSchemaBase>();
    #edgeSchemas = new Map<string, EdgeSchemaBase>();

    /**
     * Register a node schema.
     * @throws If a schema with the same type already exists.
     */
    registerNode<T extends BaseNodeData>(schema: NodeSchema<T>): void {
        if (this.#nodeSchemas.has(schema.type)) {
            throw new Error(`Node schema "${schema.type}" already registered`);
        }
        this.#nodeSchemas.set(schema.type, schema as NodeSchemaBase);
    }

    /**
     * Register an edge schema.
     * @throws If a schema with the same type already exists.
     */
    registerEdge<T extends BaseEdgeData>(schema: EdgeSchema<T>): void {
        if (this.#edgeSchemas.has(schema.type)) {
            throw new Error(`Edge schema "${schema.type}" already registered`);
        }
        this.#edgeSchemas.set(schema.type, schema as EdgeSchemaBase);
    }

    /** Get a node schema by type. */
    getNode<T extends BaseNodeData = BaseNodeData>(type: string): NodeSchema<T> | undefined {
        return this.#nodeSchemas.get(type) as NodeSchema<T> | undefined;
    }

    /** Get an edge schema by type. */
    getEdge<T extends BaseEdgeData = BaseEdgeData>(type: string): EdgeSchema<T> | undefined {
        return this.#edgeSchemas.get(type) as EdgeSchema<T> | undefined;
    }

    /** Check if a node schema exists. */
    hasNode(type: string): boolean {
        return this.#nodeSchemas.has(type);
    }

    /** Check if an edge schema exists. */
    hasEdge(type: string): boolean {
        return this.#edgeSchemas.has(type);
    }

    /** Get all registered node schemas. */
    getAllNodes(): readonly NodeSchema<BaseNodeData>[] {
        return Array.from(this.#nodeSchemas.values());
    }

    /** Get all registered edge schemas. */
    getAllEdges(): readonly EdgeSchema<BaseEdgeData>[] {
        return Array.from(this.#edgeSchemas.values());
    }

    /** Get node schemas by category. */
    getNodesByCategory(category: string): readonly NodeSchema<BaseNodeData>[] {
        return Array.from(this.#nodeSchemas.values()).filter((s) => s.category === category);
    }

    /** Get edge schemas by category. */
    getEdgesByCategory(category: string): readonly EdgeSchema<BaseEdgeData>[] {
        return Array.from(this.#edgeSchemas.values()).filter((s) => s.category === category);
    }

    /** Get all categories. */
    getCategories(): readonly string[] {
        const categories = new Set<string>();
        for (const schema of this.#nodeSchemas.values()) categories.add(schema.category);
        for (const schema of this.#edgeSchemas.values()) categories.add(schema.category);
        return Array.from(categories).sort();
    }

    /** Unregister a node schema. */
    unregisterNode(type: string): boolean {
        return this.#nodeSchemas.delete(type);
    }

    /** Unregister an edge schema. */
    unregisterEdge(type: string): boolean {
        return this.#edgeSchemas.delete(type);
    }

    /** Clear all schemas. */
    clear(): void {
        this.#nodeSchemas.clear();
        this.#edgeSchemas.clear();
    }
}

// ============================================================================
// Validation Pipeline
// ============================================================================

/** Validation result. */
export interface ValidationResult<T> {
    /** Whether validation passed. */
    success: boolean;
    /** The validated data (if successful). */
    data?: T;
    /** Validation errors (if failed). */
    errors?: ValidationError[];
}

/** Single validation error. */
export interface ValidationError {
    /** Path to the invalid field. */
    path: string;
    /** Error message. */
    message: string;
    /** Expected type. */
    expected?: string;
    /** Received value. */
    received?: unknown;
}

/**
 * Validates node data against a registered schema.
 * Uses Effect Schema for validation with detailed error reporting.
 */
export function validateNode<T extends BaseNodeData>(
    registry: SchemaRegistry,
    type: string,
    data: unknown,
): ValidationResult<T> {
    const schema = registry.getNode(type);
    if (!schema) {
        return {
            success: false,
            errors: [{ path: 'type', message: `Unknown node type: ${type}` }],
        };
    }

    try {
        const validated = Schema.decodeUnknownEither(schema.schema)(data);
        if (validated._tag === 'Right') {
            return { success: true, data: validated.right as T };
        } else {
            const errors = formatEffectErrors(validated.left);
            return { success: false, errors };
        }
    } catch (error) {
        return {
            success: false,
            errors: [{ path: '', message: String(error) }],
        };
    }
}

/**
 * Validates edge data against a registered schema.
 */
export function validateEdge<T extends BaseEdgeData>(
    registry: SchemaRegistry,
    type: string,
    data: unknown,
): ValidationResult<T> {
    const schema = registry.getEdge(type);
    if (!schema) {
        return {
            success: false,
            errors: [{ path: 'type', message: `Unknown edge type: ${type}` }],
        };
    }

    try {
        const validated = Schema.decodeUnknownEither(schema.schema)(data);
        if (validated._tag === 'Right') {
            return { success: true, data: validated.right as T };
        } else {
            const errors = formatEffectErrors(validated.left);
            return { success: false, errors };
        }
    } catch (error) {
        return {
            success: false,
            errors: [{ path: '', message: String(error) }],
        };
    }
}

/** Format Effect Schema errors into our ValidationError format. */
function formatEffectErrors(error: unknown): ValidationError[] {
    // Simplified error formatting - in production, use Effect's built-in formatters
    const message = error instanceof Error ? error.message : String(error);
    return [{
        path: 'root',
        message,
    }];
}

/** Validation options. */
export interface ValidationOptions {
    /** Whether to apply defaults before validation. */
    applyDefaults?: boolean;
    /** Whether to allow extra properties not in schema. */
    allowExtra?: boolean;
    /** Whether to stop at first error. */
    failFast?: boolean;
}

/** Validates a complete graph model. */
export function validateGraph(
    registry: SchemaRegistry,
    model: { nodes: unknown[]; edges: unknown[] },
    options: ValidationOptions = {},
): ValidationResult<{ nodes: BaseNodeData[]; edges: BaseEdgeData[] }> {
    const nodeErrors: ValidationError[] = [];
    const edgeErrors: ValidationError[] = [];
    const validatedNodes: BaseNodeData[] = [];
    const validatedEdges: BaseEdgeData[] = [];

    for (const node of model.nodes) {
        const type = (node as Record<string, unknown>).type as string;
        const result = validateNode(registry, type, node);
        if (result.success && result.data) {
            validatedNodes.push(result.data);
        } else if (result.errors) {
            nodeErrors.push(...result.errors);
            if (options.failFast) break;
        }
    }

    for (const edge of model.edges) {
        const type = (edge as Record<string, unknown>).type as string;
        const result = validateEdge(registry, type, edge);
        if (result.success && result.data) {
            validatedEdges.push(result.data);
        } else if (result.errors) {
            edgeErrors.push(...result.errors);
            if (options.failFast) break;
        }
    }

    const allErrors = [...nodeErrors, ...edgeErrors];
    if (allErrors.length > 0) {
        return { success: false, errors: allErrors };
    }

    return { success: true, data: { nodes: validatedNodes, edges: validatedEdges } };
}

// ============================================================================
// Type-Safe Factory
// ============================================================================

/** Factory for creating typed nodes and edges. */
export class GraphFactory {
    constructor(private readonly registry: SchemaRegistry) {}

    /**
     * Create a node with type-safe defaults and validation.
     * @param type - The node type (must be registered).
     * @param data - Partial node data (defaults will be applied).
     * @returns The created node with all defaults applied and branded IDs.
     * @throws If the type is not registered or validation fails.
     */
    createNode<T extends BaseNodeData>(type: string, data: Partial<T>): T & { id: NodeID; parent?: NodeID } {
        const schema = this.registry.getNode(type);
        if (!schema) {
            throw new Error(`Node type "${type}" not registered`);
        }

        // Merge defaults with provided data
        const merged = { ...schema.defaults, ...data, type } as unknown as T;

        // Validate
        const result = validateNode(this.registry, type, merged);
        if (!result.success) {
            throw new Error(`Node validation failed: ${result.errors?.map(e => e.message).join(', ')}`);
        }

        const node = result.data!;
        // Apply branding to IDs
        return {
            ...node,
            id: NodeID(node.id),
            parent: node.parent ? NodeID(node.parent) : undefined,
        } as T & { id: NodeID; parent?: NodeID };
    }

    /**
     * Create an edge with type-safe defaults and validation.
     * Returns edge with branded IDs.
     */
    createEdge<T extends BaseEdgeData>(type: string, data: Partial<T>): T & { id: EdgeID; source: NodeID; target: NodeID } {
        const schema = this.registry.getEdge(type);
        if (!schema) {
            throw new Error(`Edge type "${type}" not registered`);
        }

        const merged = { ...schema.defaults, ...data, type } as unknown as T;

        const result = validateEdge(this.registry, type, merged);
        if (!result.success) {
            throw new Error(`Edge validation failed: ${result.errors?.map(e => e.message).join(', ')}`);
        }

        const edge = result.data!;
        // Apply branding to IDs
        return {
            ...edge,
            id: EdgeID(edge.id),
            source: NodeID(edge.source),
            target: NodeID(edge.target),
        } as T & { id: EdgeID; source: NodeID; target: NodeID };
    }

    /**
     * Create a node from a RenderNode (for renderer integration).
     * Applies schema defaults and validates.
     */
    createNodeFromRender<T extends BaseNodeData>(
        renderNode: RenderNode,
        type: string,
    ): T & { id: NodeID; parent?: NodeID } {
        return this.createNode(type, renderNode as unknown as Partial<T>);
    }

    /**
     * Create an edge from a RenderEdge (for renderer integration).
     */
    createEdgeFromRender<T extends BaseEdgeData>(
        renderEdge: RenderEdge,
        type: string,
    ): T & { id: EdgeID; source: NodeID; target: NodeID } {
        return this.createEdge(type, renderEdge as unknown as Partial<T>);
    }

    /** Create multiple nodes at once. */
    createNodes<T extends BaseNodeData>(nodes: Array<{ type: string; data: Partial<T> }>): (T & { id: NodeID; parent?: NodeID })[] {
        return nodes.map(({ type, data }) => this.createNode(type, data));
    }

    /** Create multiple edges at once. */
    createEdges<T extends BaseEdgeData>(edges: Array<{ type: string; data: Partial<T> }>): (T & { id: EdgeID; source: NodeID; target: NodeID })[] {
        return edges.map(({ type, data }) => this.createEdge(type, data));
    }
}

// ============================================================================
// Built-in Schemas
// ============================================================================

/** Create the default visual configuration for a node type. */
function defaultVisual(role: keyof RenderTheme = 'surfaceMuted'): VisualDefaults {
    return {
        shape: 'card',
        size: [200, 120, 1] as const,
        colorRole: role,
        interactive: true,
        widgets: [],
        widgetSlots: [],
    };
}

/** Create the default behavior flags for a node type. */
function defaultBehavior(): BehaviorFlags {
    return {
        selectable: true,
        draggable: true,
        droppable: false,
        groupable: false,
        connectable: true,
        layoutParticipant: true,
        collapsible: false,
        landmark: false,
    };
}

/** Create the default visual configuration for an edge type. */
function defaultEdgeVisual(role: keyof RenderTheme = 'edge'): EdgeVisualDefaults {
    return {
        style: 'solid',
        colorRole: role,
        thickness: 1,
        showArrow: true,
        showLabel: false,
    };
}

/** Create the default behavior flags for an edge type. */
function defaultEdgeBehavior(): EdgeBehaviorFlags {
    return {
        selectable: true,
        reconnectable: true,
        layoutParticipant: true,
        bundlable: true,
    };
}

/**
 * Register built-in node schemas.
 * These cover the common node types used in the 14 demos.
 */
export function registerBuiltinNodeSchemas(registry: SchemaRegistry): void {
    // Process node
    registry.registerNode({
        type: 'process',
        displayName: 'Process',
        category: 'compute',
        schema: Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            kind: Schema.Literal('process'),
            status: Schema.optional(Schema.Union(
                Schema.Literal('neutral'),
                Schema.Literal('pending'),
                Schema.Literal('running'),
                Schema.Literal('success'),
                Schema.Literal('warning'),
                Schema.Literal('error')
            )),
            summary: Schema.optional(Schema.String),
            position: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            size: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            visible: Schema.optional(Schema.Boolean),
            interactive: Schema.optional(Schema.Boolean),
            shape: Schema.optional(Schema.Union(
                Schema.Literal('card'),
                Schema.Literal('panel'),
                Schema.Literal('dot'),
                Schema.Literal('badge'),
                Schema.Literal('group')
            )),
            parent: Schema.optional(Schema.String),
            emphasis: Schema.optional(Schema.Number),
            widgets: Schema.optional(Schema.Array(Schema.String)),
            widgetSlots: Schema.optional(Schema.Array(Schema.String)),
            // Process-specific fields
            pid: Schema.optional(Schema.Number),
            command: Schema.optional(Schema.String),
            cpu: Schema.optional(Schema.Number),
            memory: Schema.optional(Schema.Number),
        }),
        defaults: {
            kind: 'process',
            status: 'neutral',
            visible: true,
            interactive: true,
            shape: 'card',
            emphasis: 0,
            widgets: [],
            widgetSlots: [],
        },
        visual: defaultVisual('surface'),
        behavior: { ...defaultBehavior(), groupable: true },
        description: 'A running process or task',
        version: 1,
    });

    // Artifact node
    registry.registerNode({
        type: 'artifact',
        displayName: 'Artifact',
        category: 'data',
        schema: Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            kind: Schema.Literal('artifact'),
            status: Schema.optional(Schema.Union(
                Schema.Literal('neutral'),
                Schema.Literal('pending'),
                Schema.Literal('running'),
                Schema.Literal('success'),
                Schema.Literal('warning'),
                Schema.Literal('error')
            )),
            summary: Schema.optional(Schema.String),
            position: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            size: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            visible: Schema.optional(Schema.Boolean),
            interactive: Schema.optional(Schema.Boolean),
            shape: Schema.optional(Schema.Union(
                Schema.Literal('card'),
                Schema.Literal('panel'),
                Schema.Literal('dot'),
                Schema.Literal('badge'),
                Schema.Literal('group')
            )),
            parent: Schema.optional(Schema.String),
            emphasis: Schema.optional(Schema.Number),
            widgets: Schema.optional(Schema.Array(Schema.String)),
            widgetSlots: Schema.optional(Schema.Array(Schema.String)),
            // Artifact-specific fields
            mimeType: Schema.optional(Schema.String),
            fileSize: Schema.optional(Schema.Number),
            hash: Schema.optional(Schema.String),
            path: Schema.optional(Schema.String),
        }),
        defaults: {
            kind: 'artifact',
            status: 'neutral',
            visible: true,
            interactive: true,
            shape: 'panel',
            emphasis: 0,
            widgets: [],
            widgetSlots: [],
        },
        visual: defaultVisual('surfaceMuted'),
        behavior: defaultBehavior(),
        description: 'A file or data artifact',
        version: 1,
    });

    // Agent node
    registry.registerNode({
        type: 'agent',
        displayName: 'Agent',
        category: 'compute',
        schema: Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            kind: Schema.Literal('agent'),
            status: Schema.optional(Schema.Union(
                Schema.Literal('neutral'),
                Schema.Literal('pending'),
                Schema.Literal('running'),
                Schema.Literal('success'),
                Schema.Literal('warning'),
                Schema.Literal('error')
            )),
            summary: Schema.optional(Schema.String),
            position: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            size: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            visible: Schema.optional(Schema.Boolean),
            interactive: Schema.optional(Schema.Boolean),
            shape: Schema.optional(Schema.Union(
                Schema.Literal('card'),
                Schema.Literal('panel'),
                Schema.Literal('dot'),
                Schema.Literal('badge'),
                Schema.Literal('group')
            )),
            parent: Schema.optional(Schema.String),
            emphasis: Schema.optional(Schema.Number),
            widgets: Schema.optional(Schema.Array(Schema.String)),
            widgetSlots: Schema.optional(Schema.Array(Schema.String)),
            // Agent-specific fields
            model: Schema.optional(Schema.String),
            tools: Schema.optional(Schema.Array(Schema.String)),
            iterations: Schema.optional(Schema.Number),
        }),
        defaults: {
            kind: 'agent',
            status: 'neutral',
            visible: true,
            interactive: true,
            shape: 'card',
            emphasis: 0,
            widgets: [],
            widgetSlots: [],
        },
        visual: defaultVisual('accent'),
        behavior: { ...defaultBehavior(), landmark: true },
        description: 'An AI agent or assistant',
        version: 1,
    });

    // Quantum gate node (for quantum-circuit demo)
    registry.registerNode({
        type: 'quantum-gate',
        displayName: 'Quantum Gate',
        category: 'quantum',
        schema: Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            kind: Schema.Literal('quantum-gate'),
            status: Schema.optional(Schema.Union(
                Schema.Literal('neutral'),
                Schema.Literal('pending'),
                Schema.Literal('running'),
                Schema.Literal('success'),
                Schema.Literal('warning'),
                Schema.Literal('error')
            )),
            summary: Schema.optional(Schema.String),
            position: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            size: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            visible: Schema.optional(Schema.Boolean),
            interactive: Schema.optional(Schema.Boolean),
            shape: Schema.optional(Schema.Union(
                Schema.Literal('card'),
                Schema.Literal('panel'),
                Schema.Literal('dot'),
                Schema.Literal('badge'),
                Schema.Literal('group')
            )),
            parent: Schema.optional(Schema.String),
            emphasis: Schema.optional(Schema.Number),
            widgets: Schema.optional(Schema.Array(Schema.String)),
            widgetSlots: Schema.optional(Schema.Array(Schema.String)),
            // Quantum-specific fields
            gateType: Schema.Union(
                Schema.Literal('H'),
                Schema.Literal('X'),
                Schema.Literal('Y'),
                Schema.Literal('Z'),
                Schema.Literal('CNOT'),
                Schema.Literal('CZ'),
                Schema.Literal('RX'),
                Schema.Literal('RY'),
                Schema.Literal('RZ'),
                Schema.Literal('Measure')
            ),
            qubits: Schema.Array(Schema.Number),
            params: Schema.optional(Schema.Array(Schema.Number)),
        }),
        defaults: {
            kind: 'quantum-gate',
            status: 'neutral',
            visible: true,
            interactive: true,
            shape: 'dot',
            emphasis: 0,
            widgets: [],
            widgetSlots: [],
        },
        visual: { ...defaultVisual('accent'), shape: 'dot', size: [30, 30, 30] as const },
        behavior: { ...defaultBehavior(), groupable: false, draggable: true },
        description: 'A quantum logic gate',
        version: 1,
    });

    // Neuron node (for neural-network demo)
    registry.registerNode({
        type: 'neuron',
        displayName: 'Neuron',
        category: 'ml',
        schema: Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            kind: Schema.Literal('neuron'),
            status: Schema.optional(Schema.Union(
                Schema.Literal('neutral'),
                Schema.Literal('pending'),
                Schema.Literal('running'),
                Schema.Literal('success'),
                Schema.Literal('warning'),
                Schema.Literal('error')
            )),
            summary: Schema.optional(Schema.String),
            position: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            size: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            visible: Schema.optional(Schema.Boolean),
            interactive: Schema.optional(Schema.Boolean),
            shape: Schema.optional(Schema.Union(
                Schema.Literal('card'),
                Schema.Literal('panel'),
                Schema.Literal('dot'),
                Schema.Literal('badge'),
                Schema.Literal('group')
            )),
            parent: Schema.optional(Schema.String),
            emphasis: Schema.optional(Schema.Number),
            widgets: Schema.optional(Schema.Array(Schema.String)),
            widgetSlots: Schema.optional(Schema.Array(Schema.String)),
            // Neuron-specific fields
            layer: Schema.Number,
            activation: Schema.optional(Schema.Number),
            bias: Schema.optional(Schema.Number),
            weights: Schema.optional(Schema.Array(Schema.Number)),
        }),
        defaults: {
            kind: 'neuron',
            status: 'neutral',
            visible: true,
            interactive: true,
            shape: 'dot',
            emphasis: 0,
            widgets: [],
            widgetSlots: [],
        },
        visual: { ...defaultVisual('accent'), shape: 'dot', size: [20, 20, 20] as const },
        behavior: { ...defaultBehavior(), groupable: false },
        description: 'A neural network neuron',
        version: 1,
    });

    // Particle node (for particle demos)
    registry.registerNode({
        type: 'particle',
        displayName: 'Particle',
        category: 'physics',
        schema: Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            kind: Schema.Literal('particle'),
            status: Schema.optional(Schema.Union(
                Schema.Literal('neutral'),
                Schema.Literal('pending'),
                Schema.Literal('running'),
                Schema.Literal('success'),
                Schema.Literal('warning'),
                Schema.Literal('error')
            )),
            summary: Schema.optional(Schema.String),
            position: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            size: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            visible: Schema.optional(Schema.Boolean),
            interactive: Schema.optional(Schema.Boolean),
            shape: Schema.optional(Schema.Union(
                Schema.Literal('card'),
                Schema.Literal('panel'),
                Schema.Literal('dot'),
                Schema.Literal('badge'),
                Schema.Literal('group')
            )),
            parent: Schema.optional(Schema.String),
            emphasis: Schema.optional(Schema.Number),
            widgets: Schema.optional(Schema.Array(Schema.String)),
            widgetSlots: Schema.optional(Schema.Array(Schema.String)),
            // Particle-specific fields
            velocity: Schema.Tuple(Schema.Number, Schema.Number, Schema.Number),
            mass: Schema.Number,
            charge: Schema.optional(Schema.Number),
            lifetime: Schema.optional(Schema.Number),
        }),
        defaults: {
            kind: 'particle',
            status: 'neutral',
            visible: true,
            interactive: false,
            shape: 'dot',
            emphasis: 0,
            widgets: [],
            widgetSlots: [],
        },
        visual: { ...defaultVisual('accent'), shape: 'dot', size: [5, 5, 5] as const },
        behavior: { ...defaultBehavior(), selectable: false, draggable: false, layoutParticipant: false },
        description: 'A physics particle',
        version: 1,
    });

    // Group node
    registry.registerNode({
        type: 'group',
        displayName: 'Group',
        category: 'structure',
        schema: Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            kind: Schema.Literal('group'),
            status: Schema.optional(Schema.Union(
                Schema.Literal('neutral'),
                Schema.Literal('pending'),
                Schema.Literal('running'),
                Schema.Literal('success'),
                Schema.Literal('warning'),
                Schema.Literal('error')
            )),
            summary: Schema.optional(Schema.String),
            position: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            size: Schema.optional(Schema.Tuple(Schema.Number, Schema.Number, Schema.Number)),
            visible: Schema.optional(Schema.Boolean),
            interactive: Schema.optional(Schema.Boolean),
            shape: Schema.optional(Schema.Union(
                Schema.Literal('card'),
                Schema.Literal('panel'),
                Schema.Literal('dot'),
                Schema.Literal('badge'),
                Schema.Literal('group')
            )),
            parent: Schema.optional(Schema.String),
            emphasis: Schema.optional(Schema.Number),
            widgets: Schema.optional(Schema.Array(Schema.String)),
            widgetSlots: Schema.optional(Schema.Array(Schema.String)),
            // Group-specific fields
            children: Schema.Array(Schema.String),
            collapsed: Schema.optional(Schema.Boolean),
        }),
        defaults: {
            kind: 'group',
            status: 'neutral',
            visible: true,
            interactive: true,
            shape: 'group',
            emphasis: 0,
            widgets: [],
            widgetSlots: [],
        },
        visual: defaultVisual('surfaceMuted'),
        behavior: { ...defaultBehavior(), groupable: true, collapsible: true, landmark: true },
        description: 'A group containing other nodes',
        version: 1,
    });
}

/**
 * Register built-in edge schemas.
 */
export function registerBuiltinEdgeSchemas(registry: SchemaRegistry): void {
    // Data flow edge
    registry.registerEdge({
        type: 'data-flow',
        displayName: 'Data Flow',
        category: 'data',
        schema: Schema.Struct({
            id: Schema.String,
            source: Schema.String,
            target: Schema.String,
            kind: Schema.Literal('data-flow'),
            label: Schema.optional(Schema.String),
            confidence: Schema.optional(Schema.Union(
                Schema.Literal('explicit'),
                Schema.Literal('structural'),
                Schema.Literal('inferred')
            )),
            visible: Schema.optional(Schema.Boolean),
            directed: Schema.optional(Schema.Boolean),
            style: Schema.optional(Schema.Union(
                Schema.Literal('solid'),
                Schema.Literal('dashed'),
                Schema.Literal('dotted')
            )),
            emphasis: Schema.optional(Schema.Number),
            // Data-flow specific
            dataType: Schema.optional(Schema.String),
            throughput: Schema.optional(Schema.Number),
        }),
        defaults: {
            kind: 'data-flow',
            confidence: 'explicit',
            visible: true,
            directed: true,
            style: 'solid',
            emphasis: 0,
        },
        visual: defaultEdgeVisual('edge'),
        behavior: defaultEdgeBehavior(),
        description: 'Data flowing between processes',
        version: 1,
    });

    // Control flow edge
    registry.registerEdge({
        type: 'control-flow',
        displayName: 'Control Flow',
        category: 'control',
        schema: Schema.Struct({
            id: Schema.String,
            source: Schema.String,
            target: Schema.String,
            kind: Schema.Literal('control-flow'),
            label: Schema.optional(Schema.String),
            confidence: Schema.optional(Schema.Union(
                Schema.Literal('explicit'),
                Schema.Literal('structural'),
                Schema.Literal('inferred')
            )),
            visible: Schema.optional(Schema.Boolean),
            directed: Schema.optional(Schema.Boolean),
            style: Schema.optional(Schema.Union(
                Schema.Literal('solid'),
                Schema.Literal('dashed'),
                Schema.Literal('dotted')
            )),
            emphasis: Schema.optional(Schema.Number),
            // Control-flow specific
            condition: Schema.optional(Schema.String),
            probability: Schema.optional(Schema.Number),
        }),
        defaults: {
            kind: 'control-flow',
            confidence: 'explicit',
            visible: true,
            directed: true,
            style: 'dashed',
            emphasis: 0,
        },
        visual: { ...defaultEdgeVisual('accent'), style: 'dashed' },
        behavior: defaultEdgeBehavior(),
        description: 'Control flow between nodes',
        version: 1,
    });

    // Dependency edge
    registry.registerEdge({
        type: 'dependency',
        displayName: 'Dependency',
        category: 'structure',
        schema: Schema.Struct({
            id: Schema.String,
            source: Schema.String,
            target: Schema.String,
            kind: Schema.Literal('dependency'),
            label: Schema.optional(Schema.String),
            confidence: Schema.optional(Schema.Union(
                Schema.Literal('explicit'),
                Schema.Literal('structural'),
                Schema.Literal('inferred')
            )),
            visible: Schema.optional(Schema.Boolean),
            directed: Schema.optional(Schema.Boolean),
            style: Schema.optional(Schema.Union(
                Schema.Literal('solid'),
                Schema.Literal('dashed'),
                Schema.Literal('dotted')
            )),
            emphasis: Schema.optional(Schema.Number),
            // Dependency specific
            version: Schema.optional(Schema.String),
            required: Schema.optional(Schema.Boolean),
        }),
        defaults: {
            kind: 'dependency',
            confidence: 'explicit',
            visible: true,
            directed: true,
            style: 'dotted',
            emphasis: 0,
        },
        visual: { ...defaultEdgeVisual('edgeMuted'), style: 'dotted' },
        behavior: defaultEdgeBehavior(),
        description: 'A dependency relationship',
        version: 1,
    });

    // Quantum entanglement edge
    registry.registerEdge({
        type: 'entanglement',
        displayName: 'Entanglement',
        category: 'quantum',
        schema: Schema.Struct({
            id: Schema.String,
            source: Schema.String,
            target: Schema.String,
            kind: Schema.Literal('entanglement'),
            label: Schema.optional(Schema.String),
            confidence: Schema.optional(Schema.Union(
                Schema.Literal('explicit'),
                Schema.Literal('structural'),
                Schema.Literal('inferred')
            )),
            visible: Schema.optional(Schema.Boolean),
            directed: Schema.optional(Schema.Boolean),
            style: Schema.optional(Schema.Union(
                Schema.Literal('solid'),
                Schema.Literal('dashed'),
                Schema.Literal('dotted')
            )),
            emphasis: Schema.optional(Schema.Number),
            // Entanglement specific
            strength: Schema.Number,
            bellState: Schema.optional(Schema.String),
        }),
        defaults: {
            kind: 'entanglement',
            confidence: 'explicit',
            visible: true,
            directed: false,
            style: 'solid',
            emphasis: 0.5,
        },
        visual: { ...defaultEdgeVisual('accent'), style: 'solid', thickness: 2, showArrow: false },
        behavior: { ...defaultEdgeBehavior(), reconnectable: false },
        description: 'Quantum entanglement between qubits',
        version: 1,
    });

    // Neural connection edge
    registry.registerEdge({
        type: 'synapse',
        displayName: 'Synapse',
        category: 'ml',
        schema: Schema.Struct({
            id: Schema.String,
            source: Schema.String,
            target: Schema.String,
            kind: Schema.Literal('synapse'),
            label: Schema.optional(Schema.String),
            confidence: Schema.optional(Schema.Union(
                Schema.Literal('explicit'),
                Schema.Literal('structural'),
                Schema.Literal('inferred')
            )),
            visible: Schema.optional(Schema.Boolean),
            directed: Schema.optional(Schema.Boolean),
            style: Schema.optional(Schema.Union(
                Schema.Literal('solid'),
                Schema.Literal('dashed'),
                Schema.Literal('dotted')
            )),
            emphasis: Schema.optional(Schema.Number),
            // Synapse specific
            weight: Schema.Number,
            delay: Schema.optional(Schema.Number),
            plastic: Schema.optional(Schema.Boolean),
        }),
        defaults: {
            kind: 'synapse',
            confidence: 'explicit',
            visible: true,
            directed: true,
            style: 'solid',
            emphasis: 0,
        },
        visual: { ...defaultEdgeVisual('edge'), thickness: 1 },
        behavior: defaultEdgeBehavior(),
        description: 'A neural network connection',
        version: 1,
    });

    // Particle interaction edge
    registry.registerEdge({
        type: 'interaction',
        displayName: 'Interaction',
        category: 'physics',
        schema: Schema.Struct({
            id: Schema.String,
            source: Schema.String,
            target: Schema.String,
            kind: Schema.Literal('interaction'),
            label: Schema.optional(Schema.String),
            confidence: Schema.optional(Schema.Union(
                Schema.Literal('explicit'),
                Schema.Literal('structural'),
                Schema.Literal('inferred')
            )),
            visible: Schema.optional(Schema.Boolean),
            directed: Schema.optional(Schema.Boolean),
            style: Schema.optional(Schema.Union(
                Schema.Literal('solid'),
                Schema.Literal('dashed'),
                Schema.Literal('dotted')
            )),
            emphasis: Schema.optional(Schema.Number),
            // Interaction specific
            forceType: Schema.Union(
                Schema.Literal('gravity'),
                Schema.Literal('electrostatic'),
                Schema.Literal('spring'),
                Schema.Literal('collision')
            ),
            strength: Schema.Number,
        }),
        defaults: {
            kind: 'interaction',
            confidence: 'explicit',
            visible: true,
            directed: false,
            style: 'dashed',
            emphasis: 0,
        },
        visual: { ...defaultEdgeVisual('warning'), style: 'dashed', showArrow: false },
        behavior: { ...defaultEdgeBehavior(), layoutParticipant: false },
        description: 'A physical interaction between particles',
        version: 1,
    });

    // Group membership edge
    registry.registerEdge({
        type: 'contains',
        displayName: 'Contains',
        category: 'structure',
        schema: Schema.Struct({
            id: Schema.String,
            source: Schema.String,
            target: Schema.String,
            kind: Schema.Literal('contains'),
            label: Schema.optional(Schema.String),
            confidence: Schema.optional(Schema.Union(
                Schema.Literal('explicit'),
                Schema.Literal('structural'),
                Schema.Literal('inferred')
            )),
            visible: Schema.optional(Schema.Boolean),
            directed: Schema.optional(Schema.Boolean),
            style: Schema.optional(Schema.Union(
                Schema.Literal('solid'),
                Schema.Literal('dashed'),
                Schema.Literal('dotted')
            )),
            emphasis: Schema.optional(Schema.Number),
        }),
        defaults: {
            kind: 'contains',
            confidence: 'structural',
            visible: true,
            directed: true,
            style: 'solid',
            emphasis: 0,
        },
        visual: { ...defaultEdgeVisual('edgeMuted'), style: 'solid', thickness: 0.5, showArrow: false },
        behavior: { ...defaultEdgeBehavior(), reconnectable: false, selectable: false },
        description: 'Group membership',
        version: 1,
    });
}

// ============================================================================
// Schema Inference & Migration
// ============================================================================

/**
 * Infers a NodeSchema from existing node data.
 * Useful for migrating from untyped `Record<string, any>` data.
 */
export function inferNodeSchema<T extends BaseNodeData>(
    type: string,
    displayName: string,
    category: string,
    samples: T[],
    options: {
        version?: number;
        description?: string;
    } = {},
): NodeSchema<T> {
    // Analyze samples to determine field types and defaults
    const fieldTypes = new Map<string, Set<unknown>>();
    const fieldCounts = new Map<string, number>();

    for (const sample of samples) {
        for (const [key, value] of Object.entries(sample)) {
            if (key === 'id' || key === 'type' || key === 'kind') continue;
            const types = fieldTypes.get(key) ?? new Set();
            types.add(typeof value);
            fieldTypes.set(key, types);
            fieldCounts.set(key, (fieldCounts.get(key) ?? 0) + 1);
        }
    }

    // Build schema fields
    const fields: Record<string, Schema.Schema<any>> = {};
    const defaults: Partial<T> = {};

    for (const [key, types] of fieldTypes) {
        const count = fieldCounts.get(key) ?? 0;
        const isOptional = count < samples.length;
        const primaryType = Array.from(types)[0];

        let fieldSchema: Schema.Schema<any>;
        switch (primaryType) {
            case 'string':
                fieldSchema = Schema.String;
                break;
            case 'number':
                fieldSchema = Schema.Number;
                break;
            case 'boolean':
                fieldSchema = Schema.Boolean;
                break;
            case 'object':
                fieldSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });
                break;
            default:
                fieldSchema = Schema.Unknown;
        }

        if (isOptional) {
            fieldSchema = Schema.optional(fieldSchema) as unknown as Schema.Schema<any>;
        }

        fields[key] = fieldSchema;

        // Use first sample's value as default
        if (samples[0] && key in samples[0]) {
            defaults[key as keyof T] = samples[0][key as keyof T];
        }
    }

    return {
        type,
        displayName,
        category,
        schema: Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            kind: Schema.Literal(type as any),
            ...fields,
        }) as Schema.Schema<T>,
        defaults: defaults as Partial<T>,
        visual: defaultVisual(),
        behavior: defaultBehavior(),
        description: options.description,
        version: options.version ?? 1,
    };
}

/**
 * Migration function to convert untyped nodes to typed nodes.
 */
export function migrateNodeData<T extends BaseNodeData>(
    registry: SchemaRegistry,
    untypedNodes: Array<Record<string, unknown>>,
): { migrated: T[]; errors: Array<{ index: number; error: string }> } {
    const migrated: T[] = [];
    const errors: Array<{ index: number; error: string }> = [];

    for (let i = 0; i < untypedNodes.length; i++) {
        const node = untypedNodes[i];
        const type = (node.type as string) ?? (node.kind as string) ?? 'process';

        const result = validateNode(registry, type, node);
        if (result.success && result.data) {
            migrated.push(result.data as T);
        } else {
            errors.push({
                index: i,
                error: result.errors?.map(e => e.message).join(', ') ?? 'Unknown error',
            });
        }
    }

    return { migrated, errors };
}

// ============================================================================
// Default Registry & Factory
// ============================================================================

/** Create a registry with all built-in schemas registered. */
export function createDefaultRegistry(): SchemaRegistry {
    const registry = new SchemaRegistry();
    registerBuiltinNodeSchemas(registry);
    registerBuiltinEdgeSchemas(registry);
    return registry;
}

/** Create a factory with the default registry. */
export function createDefaultFactory(): GraphFactory {
    return new GraphFactory(createDefaultRegistry());
}

// ============================================================================
// Export utilities for schema authors
// ============================================================================

/** Create a basic node schema with minimal boilerplate. */
export function defineNodeSchema<T extends BaseNodeData>(
    config: {
        type: string;
        displayName: string;
        category: string;
        fields: Record<string, Schema.Schema<any>>;
        defaults?: Partial<T>;
        visual?: Partial<VisualDefaults>;
        behavior?: Partial<BehaviorFlags>;
        description?: string;
        version?: number;
    },
): NodeSchema<T> {
    return {
        type: config.type,
        displayName: config.displayName,
        category: config.category,
        schema: Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            kind: Schema.Literal(config.type as any),
            ...config.fields,
        }) as Schema.Schema<T>,
        defaults: config.defaults ?? {},
        visual: { ...defaultVisual(), ...config.visual },
        behavior: { ...defaultBehavior(), ...config.behavior },
        description: config.description,
        version: config.version ?? 1,
    };
}

/** Create a basic edge schema with minimal boilerplate. */
export function defineEdgeSchema<T extends BaseEdgeData>(
    config: {
        type: string;
        displayName: string;
        category: string;
        fields: Record<string, Schema.Schema<any>>;
        defaults?: Partial<T>;
        visual?: Partial<EdgeVisualDefaults>;
        behavior?: Partial<EdgeBehaviorFlags>;
        description?: string;
        version?: number;
    },
): EdgeSchema<T> {
    return {
        type: config.type,
        displayName: config.displayName,
        category: config.category,
        schema: Schema.Struct({
            id: Schema.String,
            source: Schema.String,
            target: Schema.String,
            kind: Schema.Literal(config.type as any),
            ...config.fields,
        }) as Schema.Schema<T>,
        defaults: config.defaults ?? {},
        visual: { ...defaultEdgeVisual(), ...config.visual },
        behavior: { ...defaultEdgeBehavior(), ...config.behavior },
        description: config.description,
        version: config.version ?? 1,
    };
}

export { Schema } from '@effect/schema';
export { z } from 'zod';