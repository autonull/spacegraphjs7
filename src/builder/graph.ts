import type { SpaceGraph } from '../SpaceGraph';
// builder/graph.ts - Graph spec builder
import type { EdgeSpec, GraphSpec, NodeSpec, SpaceGraphOptions } from '../types';
import { seededRandom } from '../utils/math';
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

    private mapPositions(
        transform: (p: [number, number, number]) => [number, number, number],
    ): this {
        for (const node of this.#nodes) {
            const [x = 0, y = 0, z = 0] = node.position ?? [];
            node.position = transform([x, y, z]);
        }
        return this;
    }

    randomizePositions(spread = 100, seed?: number): this {
        const random = seed === undefined ? Math.random : seededRandom(seed);
        return this.mapPositions(([x, y, z]) => [
            x + (random() - 0.5) * spread,
            y + (random() - 0.5) * spread,
            z + (random() - 0.5) * spread,
        ]);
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
}
