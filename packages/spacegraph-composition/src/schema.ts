/** Typed node/edge schema registry — kernel has vocabulary but no schema validation layer. */

export interface NodeData {
    id: string;
    label: string;
    kind: string;
    [key: string]: unknown;
}

export interface EdgeData {
    id: string;
    source: string;
    target: string;
    kind: string;
    [key: string]: unknown;
}

export interface Schema<T> {
    readonly type: string;
    readonly defaults: Partial<T>;
    validate(value: unknown): value is T;
}

export interface ValidationError {
    path: string;
    message: string;
}

export type ValidationResult<T> =
    { success: true; data: T } | { success: false; errors: ValidationError[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const hasString = (value: Record<string, unknown>, key: string): boolean =>
    typeof value[key] === 'string';

/** Define a node schema from a validator and defaults. */
export function defineNodeSchema<T extends NodeData>(
    type: string,
    validate: (value: unknown) => value is T,
    defaults: Partial<T> = {},
): Schema<T> {
    return {
        type,
        defaults,
        validate: (value): value is T =>
            isRecord(value) &&
            hasString(value, 'id') &&
            hasString(value, 'label') &&
            value.kind === type &&
            validate(value),
    };
}

/** Define an edge schema from a validator and defaults. */
export function defineEdgeSchema<T extends EdgeData>(
    type: string,
    validate: (value: unknown) => value is T,
    defaults: Partial<T> = {},
): Schema<T> {
    return {
        type,
        defaults,
        validate: (value): value is T =>
            isRecord(value) &&
            hasString(value, 'id') &&
            hasString(value, 'source') &&
            hasString(value, 'target') &&
            value.kind === type &&
            validate(value),
    };
}

export interface SchemaRegistry {
    registerNode<T extends NodeData>(schema: Schema<T>): void;
    registerEdge<T extends EdgeData>(schema: Schema<T>): void;
    getNode(type: string): Schema<NodeData> | undefined;
    getEdge(type: string): Schema<EdgeData> | undefined;
    nodeTypes(): string[];
    edgeTypes(): string[];
    validateNode(value: unknown): ValidationResult<NodeData>;
    validateEdge(value: unknown): ValidationResult<EdgeData>;
    createNode(type: string, data: Partial<NodeData>): NodeData;
    createEdge(type: string, data: Partial<EdgeData>): EdgeData;
}

export function createSchemaRegistry(): SchemaRegistry {
    const nodes = new Map<string, Schema<NodeData>>();
    const edges = new Map<string, Schema<EdgeData>>();

    const validate = <T extends NodeData | EdgeData>(
        value: unknown,
        registry: Map<string, Schema<T>>,
        kind: string,
    ): ValidationResult<T> => {
        if (!isRecord(value))
            return { success: false, errors: [{ path: '', message: 'Expected an object' }] };
        const type = typeof value.kind === 'string' ? value.kind : '';
        const schema = registry.get(type);
        if (!schema)
            return {
                success: false,
                errors: [{ path: 'kind', message: `Unknown ${kind} type: ${type}` }],
            };
        if (!schema.validate(value))
            return { success: false, errors: [{ path: '', message: `Invalid ${kind} data` }] };
        return { success: true, data: value as T };
    };

    return {
        registerNode(schema) {
            nodes.set(schema.type, schema as Schema<NodeData>);
        },
        registerEdge(schema) {
            edges.set(schema.type, schema as Schema<EdgeData>);
        },
        getNode: (type) => nodes.get(type),
        getEdge: (type) => edges.get(type),
        nodeTypes: () => [...nodes.keys()],
        edgeTypes: () => [...edges.keys()],
        validateNode: (value) => validate(value, nodes, 'node'),
        validateEdge: (value) => validate(value, edges, 'edge'),
        createNode(type, data) {
            const schema = nodes.get(type);
            if (!schema) throw new Error(`Unknown node type: ${type}`);
            return { ...schema.defaults, ...data, kind: type } as NodeData;
        },
        createEdge(type, data) {
            const schema = edges.get(type);
            if (!schema) throw new Error(`Unknown edge type: ${type}`);
            return { ...schema.defaults, ...data, kind: type } as EdgeData;
        },
    };
}
