import type { SpaceGraph } from '../SpaceGraph';
// builder/graph.ts - Graph spec builder
import type { EdgeSpec, GraphSpec, NodeSpec, SpaceGraphOptions } from '../types';
import { seededRandom } from '../utils/math';
import { gridPoint, ringPoint } from '../utils/points';
import { EdgeBuilder } from './edge';
import { NodeBuilder } from './node';

export class GraphBuilder {
    #nodes: NodeSpec[] = [];
    #edges: EdgeSpec[] = [];

    get nodes(): NodeSpec[] {
        return this.#nodes;
    }

    get edges(): EdgeSpec[] {
        return this.#edges;
    }

    get nodeCount(): number {
        return this.#nodes.length;
    }

    get edgeCount(): number {
        return this.#edges.length;
    }

    get isEmpty(): boolean {
        return this.#nodes.length === 0;
    }

    node(id: string, type?: string): NodeBuilder {
        const builder = new NodeBuilder(id, type);
        this.#nodes.push(builder.build());
        return builder;
    }

    addNode(node: NodeSpec): this {
        this.#nodes.push(node);
        return this;
    }

    edge(id: string, source: string, target: string, type?: string): EdgeBuilder {
        const builder = new EdgeBuilder(id, source, target, type);
        this.#edges.push(builder.build());
        return builder;
    }

    addEdge(edge: EdgeSpec): this {
        this.#edges.push(edge);
        return this;
    }

    addNodes(nodes: Array<{ id: string; type?: string; label?: string } | string>): this {
        for (const n of nodes) {
            if (typeof n === 'string') this.node(n, 'ShapeNode');
            else this.node(n.id, n.type).label(n.label ?? '');
        }
        return this;
    }

    connect(source: string, target: string, id?: string): this {
        this.edge(id ?? `e-${source}-${target}`, source, target);
        return this;
    }

    connectChain(nodeIds: string[]): this {
        for (let i = 1; i < nodeIds.length; i++) {
            this.edge(`edge-${nodeIds[i - 1]}-${nodeIds[i]}`, nodeIds[i - 1], nodeIds[i]);
        }
        return this;
    }

    connectStar(centerId: string, spokeIds: string[]): this {
        spokeIds.forEach((spokeId) => this.edge(`edge-${centerId}-${spokeId}`, centerId, spokeId));
        return this;
    }

    connectAll(pairs: Array<[string, string]>): this {
        pairs.forEach(([s, t]) => this.connect(s, t));
        return this;
    }

    bidirectional(pairs: Array<[string, string]>): this {
        pairs.forEach(([s, t]) => {
            this.edge(`e-${s}-${t}`, s, t);
            this.edge(`e-${t}-${s}`, t, s);
        });
        return this;
    }

    complete(nodeIds: string[]): this {
        for (let i = 0; i < nodeIds.length; i++) {
            for (let j = i + 1; j < nodeIds.length; j++) {
                this.edge(`e-${nodeIds[i]}-${nodeIds[j]}`, nodeIds[i], nodeIds[j]);
            }
        }
        return this;
    }

    eachNode(fn: (spec: NodeSpec, index: number) => void): this {
        this.#nodes.forEach(fn);
        return this;
    }

    eachEdge(fn: (spec: EdgeSpec, index: number) => void): this {
        this.#edges.forEach(fn);
        return this;
    }

    filterNodes(predicate: (spec: NodeSpec) => boolean): this {
        this.#nodes = this.#nodes.filter(predicate);
        return this;
    }

    filterEdges(predicate: (spec: EdgeSpec) => boolean): this {
        this.#edges = this.#edges.filter(predicate);
        return this;
    }

    transformNodes(fn: (spec: NodeSpec) => NodeSpec): this {
        this.#nodes = this.#nodes.map(fn);
        return this;
    }

    transformEdges(fn: (spec: EdgeSpec) => EdgeSpec): this {
        this.#edges = this.#edges.map(fn);
        return this;
    }

    styleAllNodes(style: Record<string, unknown>): this {
        this.#nodes = this.#nodes.map((n) => ({ ...n, data: { ...n.data, ...style } }));
        return this;
    }

    typeAllNodes(type: string): this {
        this.#nodes = this.#nodes.map((n) => ({ ...n, type }));
        return this;
    }

    gridLayout(cols: number, spacing = 100): this {
        this.#nodes.forEach((node, i) => (node.position = gridPoint(i, cols, spacing)));
        return this;
    }

    circularLayout(radius = 100): this {
        const count = this.#nodes.length;
        this.#nodes.forEach((node, i) => (node.position = ringPoint(i, count, radius)));
        return this;
    }

    private mapPositions(
        transform: (p: [number, number, number]) => [number, number, number],
    ): this {
        for (const node of this.#nodes) {
            const [x = 0, y = 0, z = 0] = node.position ?? [];
            node.position = transform([x, y, z]);
        }
        return this;
    }

    centerNodes(): this {
        if (this.#nodes.length === 0) return this;
        let minX = Number.POSITIVE_INFINITY,
            minY = Number.POSITIVE_INFINITY,
            maxX = Number.NEGATIVE_INFINITY,
            maxY = Number.NEGATIVE_INFINITY;
        for (const node of this.#nodes) {
            const [x, y] = node.position ?? [0, 0, 0];
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
        }
        const cx = (minX + maxX) / 2,
            cy = (minY + maxY) / 2;
        return this.mapPositions(([x, y, z]) => [x - cx, y - cy, z]);
    }

    scalePositions(scale: number): this {
        return this.mapPositions(([x, y, z]) => [x * scale, y * scale, z * scale]);
    }

    translateNodes(dx: number, dy: number, dz = 0): this {
        return this.mapPositions(([x, y, z]) => [x + dx, y + dy, z + dz]);
    }

    randomizePositions(spread = 100, seed?: number): this {
        const random = seed === undefined ? Math.random : seededRandom(seed);
        return this.mapPositions(([x, y, z]) => [
            x + (random() - 0.5) * spread,
            y + (random() - 0.5) * spread,
            z + (random() - 0.5) * spread,
        ]);
    }

    colorNodes(color: string | number): this {
        for (const node of this.#nodes) {
            node.data = { ...node.data, color };
        }
        return this;
    }

    opacityNodes(opacity: number): this {
        for (const node of this.#nodes) {
            node.data = { ...node.data, opacity };
        }
        return this;
    }

    filterByType(type: string): this {
        this.#nodes = this.#nodes.filter((n) => n.type === type);
        return this;
    }

    filterByLabel(pattern: RegExp): this {
        this.#nodes = this.#nodes.filter((n) => n.label && pattern.test(n.label));
        return this;
    }

    build(): GraphSpec & Required<Pick<GraphSpec, 'nodes' | 'edges'>> {
        return { nodes: this.#nodes, edges: this.#edges };
    }

    async create(
        container: string | HTMLElement,
        options?: SpaceGraphOptions,
    ): Promise<SpaceGraph> {
        const { SpaceGraph } = await import('../SpaceGraph');
        return SpaceGraph.create(container, this.build(), options);
    }

    loadInto(sg: SpaceGraph): this {
        sg.loadSpec(this.build()).render();
        return this;
    }

    clone(): GraphBuilder {
        const builder = new GraphBuilder();
        const copied = new Set(this.#nodes.map((n) => n.id));
        const remap = (id: string) => (copied.has(id) ? `${id}-copy` : id);
        builder.#nodes = this.#nodes.map((n) => ({
            ...n,
            data: { ...n.data },
            id: remap(n.id),
        }));
        builder.#edges = this.#edges.map((e) => ({
            ...e,
            data: { ...e.data },
            id: `${e.id}-copy`,
            source: remap(e.source),
            target: remap(e.target),
        }));
        return builder;
    }

    mirrorNodes(axis: 'x' | 'y' | 'z' = 'x'): this {
        return this.mapPositions(([x, y, z]) =>
            axis === 'x' ? [-x, y, z] : axis === 'y' ? [x, -y, z] : [x, y, -z],
        );
    }

    reverseEdges(): this {
        for (const edge of this.#edges) {
            const temp = edge.source;
            edge.source = edge.target;
            edge.target = temp;
        }
        return this;
    }
}
