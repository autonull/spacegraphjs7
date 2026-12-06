import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface MassiveNode {
    id: string;
    type: 'ShapeNode' | 'InstancedNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        cluster?: number;
        label?: string;
        metadata?: Record<string, unknown>;
    };
}

interface MassiveEdge {
    id: string;
    source: string;
    target: string;
    type: 'CurvedEdge' | 'BundledEdge';
    data?: {
        color?: number;
        thickness?: number;
        bundleId?: string;
    };
}

const CLUSTER_COLORS = [
    0xff6b6b, 0x4ecdc4, 0xffe66d, 0x95e1d3, 0xf38181, 0xaa96da, 0xfcbad3, 0xa8d0e6, 0xffd3b6,
    0xffaaa5, 0x87ceeb, 0xdda0dd, 0x98fb98, 0xf0e68c, 0xffa07a,
];

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createClusteredGraph(
    nodeCount: number,
    clusterCount: number,
    rand: () => number,
): { nodes: MassiveNode[]; edges: MassiveEdge[] } {
    const nodes: MassiveNode[] = [];
    const edges: MassiveEdge[] = [];

    const clusterCenters: Array<{ x: number; y: number; z: number }> = [];
    const clusterRadius = 3000;

    for (let c = 0; c < clusterCount; c++) {
        const angle = (c / clusterCount) * Math.PI * 2;
        const r = clusterRadius * (0.5 + rand() * 0.5);
        clusterCenters.push({
            x: r * Math.cos(angle),
            y: (rand() - 0.5) * 1000,
            z: r * Math.sin(angle),
        });
    }

    const nodesPerCluster = Math.floor(nodeCount / clusterCount);

    for (let c = 0; c < clusterCount; c++) {
        const center = clusterCenters[c];
        const color = CLUSTER_COLORS[c % CLUSTER_COLORS.length];

        for (let i = 0; i < nodesPerCluster; i++) {
            const nodeIndex = c * nodesPerCluster + i;
            if (nodeIndex >= nodeCount) break;

            const localAngle = rand() * Math.PI * 2;
            const localRadius = 50 + rand() * 400;
            const localHeight = (rand() - 0.5) * 300;

            const x = center.x + localRadius * Math.cos(localAngle);
            const y = center.y + localHeight;
            const z = center.z + localRadius * Math.sin(localAngle);

            const isHub = i < 3;

            const node = {
                id: `node-${nodeIndex}`,
                type: 'ShapeNode',
                position: [x, y, z] as [number, number, number],
                data: {
                    shape: isHub ? 'sphere' : 'box',
                    color: isHub ? 0xffffff : color,
                    size: isHub ? 20 + rand() * 15 : 3 + rand() * 5,
                    cluster: c,
                    label: isHub ? `Hub ${c}-${i}` : undefined,
                    metadata: {
                        cluster: c,
                        isHub,
                        degree: 0,
                        centrality: rand(),
                    },
                },
            };
            nodes.push(node);
        }
    }

    for (let c = 0; c < clusterCount; c++) {
        const clusterStart = c * nodesPerCluster;
        const clusterEnd = Math.min(clusterStart + nodesPerCluster, nodeCount);

        for (let i = clusterStart; i < clusterEnd; i++) {
            const hubIndex =
                clusterStart + Math.floor(rand() * Math.min(3, clusterEnd - clusterStart));
            if (i !== hubIndex) {
                edges.push({
                    id: `edge-${edges.length}`,
                    source: `node-${i}`,
                    target: `node-${hubIndex}`,
                    type: 'CurvedEdge',
                    data: {
                        color: CLUSTER_COLORS[c % CLUSTER_COLORS.length],
                        thickness: 1 + rand() * 2,
                    },
                });
                (nodes[i].data.metadata as any).degree++;
                (nodes[hubIndex].data.metadata as any).degree++;
            }
        }
    }

    const hubs: number[] = [];
    for (let c = 0; c < clusterCount; c++) {
        hubs.push(c * nodesPerCluster);
    }

    for (let i = 0; i < hubs.length - 1; i++) {
        for (let j = i + 1; j < hubs.length; j++) {
            if (rand() > 0.7) {
                edges.push({
                    id: `edge-${edges.length}`,
                    source: `node-${hubs[i]}`,
                    target: `node-${hubs[j]}`,
                    type: 'BundledEdge',
                    data: {
                        color: 0xffffff,
                        thickness: 2 + rand() * 3,
                        bundleId: `bundle-${i}-${j}`,
                    },
                });
                (nodes[hubs[i]].data.metadata as any).degree++;
                (nodes[hubs[j]].data.metadata as any).degree++;
            }
        }
    }

    const actualNodeCount = nodes.length;
    for (let i = 0; i < actualNodeCount; i++) {
        const extraEdges = Math.floor(rand() * 3);
        for (let e = 0; e < extraEdges; e++) {
            const target = Math.floor(rand() * actualNodeCount);
            if (target !== i && rand() > 0.5) {
                const sourceCluster = nodes[i].data.cluster ?? 0;
                const targetCluster = nodes[target].data.cluster ?? 0;
                const isCrossCluster = sourceCluster !== targetCluster;

                edges.push({
                    id: `edge-${edges.length}`,
                    source: `node-${i}`,
                    target: `node-${target}`,
                    type: isCrossCluster ? 'BundledEdge' : 'CurvedEdge',
                    data: {
                        color: isCrossCluster
                            ? 0x8888ff
                            : CLUSTER_COLORS[sourceCluster % CLUSTER_COLORS.length],
                        thickness: isCrossCluster ? 1.5 : 0.5 + rand(),
                    },
                });
            }
        }
    }

    return { nodes, edges };
}

export default async function massiveGraphDemo(): Promise<SpaceGraph> {
    const NODE_COUNT = 5000;
    const CLUSTER_COUNT = 15;
    const rand = seededRandom(42);

    const { nodes, edges } = createClusteredGraph(NODE_COUNT, CLUSTER_COUNT, rand);

    const graph = await createDemoWithNodes(nodes as any, edges as any);
    return graph;

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = '#000000';
    }

    const statsDiv = document.createElement('div');
    statsDiv.id = 'massive-stats';
    statsDiv.style.cssText = `
        position: fixed;
        top: 10px;
        right: 10px;
        background: rgba(0, 0, 0, 0.8);
        color: #0f0;
        padding: 10px 15px;
        font-family: monospace;
        font-size: 12px;
        border-radius: 4px;
        z-index: 1000;
        pointer-events: none;
    `;
    statsDiv.innerHTML = `
        <div>Nodes: ${nodes.length.toLocaleString()}</div>
        <div>Edges: ${edges.length.toLocaleString()}</div>
        <div>Clusters: ${CLUSTER_COUNT}</div>
        <div id="fps">FPS: --</div>
    `;
    document.body.appendChild(statsDiv);

    let frameCount = 0;
    let lastTime = performance.now();
    const fpsElement = document.getElementById('fps');

    function updateStats() {
        frameCount++;
        const now = performance.now();
        if (now - lastTime >= 1000) {
            const fps = Math.round((frameCount * 1000) / (now - lastTime));
            if (fpsElement) fpsElement.textContent = `FPS: ${fps}`;
            frameCount = 0;
            lastTime = now;
        }
        requestAnimationFrame(updateStats);
    }
    requestAnimationFrame(updateStats);

    return graph;
}
