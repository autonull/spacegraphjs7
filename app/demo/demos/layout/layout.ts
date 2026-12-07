import { createDemoWithNodes, seededRandom, type SpaceGraph, shapeNode } from '../../framework';

export default async function layoutDemo(): Promise<SpaceGraph> {
    const rand = seededRandom(42);
    const nodes: any[] = [];
    for (let i = 0; i < 12; i++) {
        nodes.push(shapeNode(`n${i}`, [0, 0, 0], { color: rand() * 0xffffff, size: 40 }));
    }

    return await createDemoWithNodes(nodes);
}
