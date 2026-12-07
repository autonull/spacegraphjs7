import { describe, expect, it } from 'vitest';
import { Patterns } from '../src/builder/patterns';

describe('Patterns.tree', () => {
    it('attaches every node to a parent in the previous level', () => {
        const { nodes, edges } = Patterns.tree([1, 2, 2]).build();

        expect(nodes.map((node) => node.id)).toEqual([
            'node-0',
            'node-1',
            'node-2',
            'node-3',
            'node-4',
        ]);
        expect(edges.map((edge) => [edge.source, edge.target])).toEqual([
            ['node-0', 'node-1'],
            ['node-0', 'node-2'],
            ['node-1', 'node-3'],
            ['node-2', 'node-4'],
        ]);
    });
});

describe('Patterns.barbell', () => {
    it('joins both cliques through a single bridge node', () => {
        const { nodes, edges } = Patterns.barbell(2, 1).build();

        expect(nodes.map((node) => node.id)).toContain('right-0');
        expect(edges.map((edge) => [edge.source, edge.target])).toContainEqual([
            'bridge-0',
            'right-0',
        ]);
    });

    it('connects every bridge node to the next and the last to the right clique', () => {
        const { edges } = Patterns.barbell(2, 3).build();
        const links = edges.map((edge) => [edge.source, edge.target]);

        expect(links).toContainEqual(['bridge-0', 'bridge-1']);
        expect(links).toContainEqual(['bridge-1', 'bridge-2']);
        expect(links).toContainEqual(['bridge-2', 'right-0']);
    });
});

describe('Patterns seeded randomness', () => {
    const positionsOf = (build: () => { nodes: readonly { id: string; position?: unknown }[] }) =>
        build().nodes.map((node) => [node.id, node.position]);

    it('reproduces positions and edges for the same seed', () => {
        expect(Patterns.random(4, 100, 7).build()).toEqual(Patterns.random(4, 100, 7).build());
        expect(Patterns.clusters(2, 3, 100, 7).build()).toEqual(
            Patterns.clusters(2, 3, 100, 7).build(),
        );
        expect(Patterns.dag([2, 3], 0.5, 7).build()).toEqual(Patterns.dag([2, 3], 0.5, 7).build());
        expect(Patterns.erdosRenyi(6, 0.5, 7).build()).toEqual(
            Patterns.erdosRenyi(6, 0.5, 7).build(),
        );
    });

    it('changes positions for a different seed', () => {
        expect(positionsOf(() => Patterns.random(4, 100, 7).build())).not.toEqual(
            positionsOf(() => Patterns.random(4, 100, 8).build()),
        );
    });

    it('keeps every seeded position inside the requested spread', () => {
        for (const node of Patterns.random(8, 100, 7).build().nodes) {
            for (const coordinate of node.position ?? []) {
                expect(Math.abs(coordinate)).toBeLessThanOrEqual(50);
            }
        }
    });

    it('reproduces randomizePositions for the same seed', () => {
        const jittered = () =>
            Patterns.chain(3)
                .randomizePositions(10, 7)
                .build()
                .nodes.map((node) => node.position);
        expect(jittered()).toEqual(jittered());
        expect(jittered()).not.toEqual(
            Patterns.chain(3)
                .randomizePositions(10, 8)
                .build()
                .nodes.map((node) => node.position),
        );
    });
});
