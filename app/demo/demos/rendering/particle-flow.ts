import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface ParticleFlowNode {
    id: string;
    type: 'ShapeNode' | 'ParticleNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        particleCount?: number;
        flowSpeed?: number;
        flowDirection?: [number, number, number];
        emitterRadius?: number;
        particleSize?: number;
        particleLifetime?: number;
        colorGradient?: number[];
    };
}

interface ParticleFlowEdge {
    id: string;
    source: string;
    target: string;
    type: 'FlowEdge';
    data: {
        flowSpeed: number;
        particleCount: number;
        color: number;
        thickness: number;
    };
}

const PARTICLE_COLORS = [
    0xff6b6b, 0x4ecdc4, 0xffe66d, 0x95e1d3, 0xf38181,
    0xaa96da, 0xfcbad3, 0xa8d0e6, 0xffd3b6, 0xffaaa5,
];

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createEmitter(
    id: string,
    position: [number, number, number],
    rand: () => number,
    index: number
): ParticleFlowNode {
    const color = PARTICLE_COLORS[index % PARTICLE_COLORS.length];
    return {
        id,
        type: 'ShapeNode',
        position,
        data: {
            shape: 'sphere',
            color,
            particleCount: 200 + Math.floor(rand() * 300),
            flowSpeed: 0.5 + rand() * 2,
            flowDirection: [
                (rand() - 0.5) * 2,
                (rand() - 0.5) * 2,
                (rand() - 0.5) * 2,
            ],
            emitterRadius: 20 + rand() * 40,
            particleSize: 1 + rand() * 3,
            particleLifetime: 2 + rand() * 4,
            colorGradient: [color, 0xffffff, color],
        },
    };
}

function createFlowNode(
    id: string,
    position: [number, number, number],
    rand: () => number
): ParticleFlowNode {
    return {
        id,
        type: 'ParticleNode',
        position,
        data: {
            particleCount: 100 + Math.floor(rand() * 200),
            flowSpeed: 0.3 + rand() * 1.5,
            particleSize: 0.5 + rand() * 2,
            particleLifetime: 1 + rand() * 3,
            colorGradient: [
                PARTICLE_COLORS[Math.floor(rand() * PARTICLE_COLORS.length)],
                0xffffff,
            ],
        },
    };
}

export default async function particleFlowDemo(): Promise<SpaceGraph> {
    const nodes: ParticleFlowNode[] = [];
    const edges: ParticleFlowEdge[] = [];
    const count = 50;
    const rand = seededRandom(12345);

    const centerX = 0;
    const centerY = 0;
    const centerZ = 0;
    const radius = 800;

    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const spiralRadius = radius * (0.3 + 0.7 * (i / count));
        const height = (rand() - 0.5) * 400;

        const x = centerX + spiralRadius * Math.cos(angle + rand() * 0.5);
        const y = centerY + height;
        const z = centerZ + spiralRadius * Math.sin(angle + rand() * 0.5);

        if (i % 5 === 0) {
            nodes.push(createEmitter(`emitter-${i}`, [x, y, z], rand, i));
        } else {
            nodes.push(createFlowNode(`flow-${i}`, [x, y, z], rand));
        }

        if (i > 0 && rand() > 0.4) {
            const targetIndex = Math.floor(rand() * i);
            edges.push({
                id: `flow-edge-${i}`,
                source: `emitter-${targetIndex}`,
                target: nodes[i].id,
                type: 'FlowEdge',
                data: {
                    flowSpeed: 0.5 + rand() * 2,
                    particleCount: 50 + Math.floor(rand() * 150),
                    color: PARTICLE_COLORS[targetIndex % PARTICLE_COLORS.length],
                    thickness: 1 + rand() * 3,
                },
            });
        }
    }

    for (let i = 0; i < 5; i++) {
        const emitterId = `emitter-${i * 5}`;
        const targetId = `emitter-${((i + 1) * 5) % count}`;
        if (nodes.some(n => n.id === emitterId) && nodes.some(n => n.id === targetId)) {
            edges.push({
                id: `main-flow-${i}`,
                source: emitterId,
                target: targetId,
                type: 'FlowEdge',
                data: {
                    flowSpeed: 1.5 + rand() * 1.5,
                    particleCount: 300 + Math.floor(rand() * 200),
                    color: 0xffffff,
                    thickness: 4 + rand() * 4,
                },
            });
        }
    }

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = 'radial-gradient(ellipse at center, #0a0a1a 0%, #000000 100%)';
    }

    return graph;
}