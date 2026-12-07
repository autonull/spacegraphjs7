import { createDemoWithNodes, type SpaceGraph, seededRandom } from '../../framework';

export default async function performanceDemo(): Promise<SpaceGraph> {
    const nodes: any[] = [];
    const edges: any[] = [];
    const count = 500;
    const rand = seededRandom(42);

    for (let i = 0; i < count; i++) {
        nodes.push({
            id: `node-${i}`,
            type: 'ShapeNode',
            position: [(rand() - 0.5) * 2000, (rand() - 0.5) * 2000, (rand() - 0.5) * 2000],
            data: {
                shape: ['box', 'sphere', 'cone', 'cylinder'][Math.floor(rand() * 4)],
                color: Math.floor(rand() * 0xffffff),
            },
        });

        if (i > 0 && rand() > 0.7) {
            edges.push({
                id: `edge-${i}`,
                source: `node-${Math.floor(rand() * i)}`,
                target: `node-${i}`,
                type: 'CurvedEdge',
            });
        }
    }

    return await createDemoWithNodes(nodes, edges);
}
