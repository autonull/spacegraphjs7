import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface ForceNode {
    id: string;
    type: 'ShapeNode' | 'InstancedNode';
    position: [number, number, number];
    velocity: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        mass?: number;
        charge?: number;
        cluster?: number;
        isFixed?: boolean;
        label?: string;
        metadata?: Record<string, unknown>;
    };
}

interface ForceEdge {
    id: string;
    source: string;
    target: string;
    type: 'CurvedEdge' | 'BundledEdge' | 'Wire';
    data?: {
        length?: number;
        stiffness?: number;
        damping?: number;
        color?: number;
        thickness?: number;
        metadata?: Record<string, unknown>;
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

function createForceGraph(
    nodeCount: number,
    clusterCount: number,
    rand: () => number,
): { nodes: ForceNode[]; edges: ForceEdge[] } {
    const nodes: ForceNode[] = [];
    const edges: ForceEdge[] = [];

    const clusters: Array<{ centerX: number; centerY: number; centerZ: number; color: number }> =
        [];

    for (let c = 0; c < clusterCount; c++) {
        const angle = (c / clusterCount) * Math.PI * 2;
        const radius = 400 + rand() * 300;
        clusters.push({
            centerX: radius * Math.cos(angle),
            centerY: (rand() - 0.5) * 200,
            centerZ: radius * Math.sin(angle),
            color: CLUSTER_COLORS[c % CLUSTER_COLORS.length],
        });
    }

    const nodesPerCluster = Math.floor(nodeCount / clusterCount);

    for (let c = 0; c < clusterCount; c++) {
        const cluster = clusters[c];
        for (let i = 0; i < nodesPerCluster; i++) {
            const nodeIndex = c * nodesPerCluster + i;
            if (nodeIndex >= nodeCount) break;

            const angle = rand() * Math.PI * 2;
            const radius = 20 + rand() * 150;
            const height = (rand() - 0.5) * 100;

            const x = cluster.centerX + radius * Math.cos(angle);
            const y = cluster.centerY + height;
            const z = cluster.centerZ + radius * Math.sin(angle);

            const isHub = i < 2;
            const mass = isHub ? 5 + rand() * 5 : 1 + rand() * 2;
            const charge = isHub ? -500 + rand() * -500 : -100 + rand() * -200;

            nodes.push({
                id: `node-${nodeIndex}`,
                type: nodeCount > 1000 && !isHub ? 'InstancedNode' : 'ShapeNode',
                position: [x, y, z],
                velocity: [0, 0, 0],
                data: {
                    shape: isHub ? 'sphere' : 'box',
                    color: isHub ? 0xffffff : cluster.color,
                    size: isHub ? 18 + rand() * 8 : 4 + rand() * 4,
                    mass,
                    charge,
                    cluster: c,
                    isFixed: false,
                    label: isHub ? `Hub ${c}` : undefined,
                    metadata: {
                        cluster: c,
                        isHub,
                        degree: 0,
                    },
                },
            });
        }
    }

    for (let c = 0; c < clusterCount; c++) {
        const clusterStart = c * nodesPerCluster;
        const clusterEnd = Math.min(clusterStart + nodesPerCluster, nodeCount);
        const hubIndices = [clusterStart, clusterStart + 1].filter((i) => i < clusterEnd);

        for (let i = clusterStart; i < clusterEnd; i++) {
            if (hubIndices.includes(i)) continue;

            const hubIdx = hubIndices[Math.floor(rand() * hubIndices.length)];
            const length = 80 + rand() * 120;
            const stiffness = 0.02 + rand() * 0.03;
            const damping = 0.1 + rand() * 0.1;

            edges.push({
                id: `edge-${edges.length}`,
                source: `node-${i}`,
                target: `node-${hubIdx}`,
                type: 'CurvedEdge',
                data: {
                    length,
                    stiffness,
                    damping,
                    color: cluster.color,
                    thickness: 0.5 + rand() * 1.5,
                    metadata: { isInternal: true, cluster: c },
                },
            });
            nodes[i].data.metadata!.degree++;
            nodes[hubIdx].data.metadata!.degree++;
        }

        if (hubIndices.length === 2) {
            edges.push({
                id: `edge-${edges.length}`,
                source: `node-${hubIndices[0]}`,
                target: `node-${hubIndices[1]}`,
                type: 'CurvedEdge',
                data: {
                    length: 150 + rand() * 100,
                    stiffness: 0.015 + rand() * 0.02,
                    damping: 0.15 + rand() * 0.1,
                    color: cluster.color,
                    thickness: 2 + rand() * 2,
                    metadata: { isHubLink: true, cluster: c },
                },
            });
        }
    }

    const hubs: number[] = [];
    for (let c = 0; c < clusterCount; c++) {
        hubs.push(c * nodesPerCluster);
    }

    for (let i = 0; i < hubs.length; i++) {
        for (let j = i + 1; j < hubs.length; j++) {
            if (rand() > 0.6) {
                const cluster1 = clusters[Math.floor(hubs[i] / nodesPerCluster)];
                const cluster2 = clusters[Math.floor(hubs[j] / nodesPerCluster)];
                const dx = cluster1.centerX - cluster2.centerX;
                const dy = cluster1.centerY - cluster2.centerY;
                const dz = cluster1.centerZ - cluster2.centerZ;
                const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

                edges.push({
                    id: `edge-${edges.length}`,
                    source: `node-${hubs[i]}`,
                    target: `node-${hubs[j]}`,
                    type: 'BundledEdge',
                    data: {
                        length: dist * 0.8,
                        stiffness: 0.005 + rand() * 0.01,
                        damping: 0.2 + rand() * 0.1,
                        color: 0xffffff,
                        thickness: 1.5 + rand() * 2,
                        metadata: { isInterCluster: true },
                    },
                });
            }
        }
    }

    for (let i = 0; i < Math.min(5, clusterCount); i++) {
        const anchorIdx = i * nodesPerCluster;
        if (anchorIdx < nodeCount && rand() > 0.5) {
            nodes[anchorIdx].data.isFixed = true;
            nodes[anchorIdx].data.color = 0xffff00;
            nodes[anchorIdx].data.size *= 1.3;
            nodes[anchorIdx].data.label = `Anchor ${i}`;
        }
    }

    return { nodes, edges };
}

export default async function force3dDemo(): Promise<SpaceGraph> {
    const NODE_COUNT = 2000;
    const CLUSTER_COUNT = 12;
    const rand = seededRandom(161803);

    const { nodes, edges } = createForceGraph(NODE_COUNT, CLUSTER_COUNT, rand);

    console.log(`Created 3D force graph: ${nodes.length} nodes, ${edges.length} edges`);

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = '#000000';
    }

    const controlPanel = document.createElement('div');
    controlPanel.id = 'force-controls';
    controlPanel.style.cssText = `
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: rgba(0, 0, 0, 0.95);
        color: #fff;
        padding: 15px;
        font-family: 'JetBrains Mono', monospace;
        font-size: 11px;
        border-radius: 8px;
        z-index: 1000;
        border: 1px solid #333;
        min-width: 220px;
    `;

    const params = {
        repulsion: 10000,
        attraction: 0.01,
        damping: 0.9,
        gravity: 0.001,
        centerForce: 0.0005,
        timeStep: 0.5,
        running: true,
    };

    controlPanel.innerHTML = `
        <div style="font-weight: bold; color: #4ecdc4; margin-bottom: 12px; font-size: 13px;">3D Force-Directed Layout</div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Repulsion</span>
                <input id="repulsion" type="range" min="1000" max="50000" value="${params.repulsion}" style="width: 100px;">
                <span id="repulsion-val">${params.repulsion}</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Attraction</span>
                <input id="attraction" type="range" min="0.001" max="0.1" step="0.001" value="${params.attraction}" style="width: 100px;">
                <span id="attraction-val">${params.attraction}</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Damping</span>
                <input id="damping" type="range" min="0.5" max="0.99" step="0.01" value="${params.damping}" style="width: 100px;">
                <span id="damping-val">${params.damping}</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Gravity</span>
                <input id="gravity" type="range" min="0" max="0.01" step="0.0001" value="${params.gravity}" style="width: 100px;">
                <span id="gravity-val">${params.gravity.toFixed(4)}</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Center Force</span>
                <input id="center-force" type="range" min="0" max="0.005" step="0.0001" value="${params.centerForce}" style="width: 100px;">
                <span id="center-val">${params.centerForce.toFixed(4)}</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Time Step</span>
                <input id="time-step" type="range" min="0.1" max="2" step="0.1" value="${params.timeStep}" style="width: 100px;">
                <span id="timestep-val">${params.timeStep}</span>
            </label>
        </div>
        <div style="display: flex; gap: 8px; margin-top: 12px;">
            <button id="pause-btn" style="flex: 1; padding: 6px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">Pause</button>
            <button id="reset-btn" style="flex: 1; padding: 6px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">Reset</button>
        </div>
        <div style="margin-top: 12px; padding-top: 8px; border-top: 1px solid #333; font-size: 10px; color: #888;">
            <div>Nodes: ${nodes.length} | Edges: ${edges.length}</div>
            <div>Clusters: ${CLUSTER_COUNT}</div>
            <div id="energy">Energy: --</div>
            <div id="temp">Temperature: --</div>
        </div>
    `;
    document.body.appendChild(controlPanel);

    const originalPositions = nodes.map((n) => [...n.position] as [number, number, number]);

    function setupControls() {
        const sliders = [
            'repulsion',
            'attraction',
            'damping',
            'gravity',
            'center-force',
            'time-step',
        ] as const;
        sliders.forEach((key) => {
            const slider = document.getElementById(key) as HTMLInputElement;
            const val = document.getElementById(`${key}-val`)!;
            if (slider) {
                slider.addEventListener('input', () => {
                    params[key as keyof typeof params] = parseFloat(slider.value);
                    val.textContent =
                        key === 'gravity' || key === 'center-force'
                            ? params[key].toFixed(4)
                            : params[key].toString();
                });
            }
        });

        const pauseBtn = document.getElementById('pause-btn')!;
        pauseBtn.addEventListener('click', () => {
            params.running = !params.running;
            pauseBtn.textContent = params.running ? 'Pause' : 'Resume';
        });

        const resetBtn = document.getElementById('reset-btn')!;
        resetBtn.addEventListener('click', () => {
            nodes.forEach((node, i) => {
                node.position = [...originalPositions[i]];
                node.velocity = [0, 0, 0];
            });
        });
    }
    setupControls();

    function simulateForce() {
        if (!params.running) {
            requestAnimationFrame(simulateForce);
            return;
        }

        const dt = params.timeStep;
        let totalEnergy = 0;
        let maxVelocity = 0;

        nodes.forEach((node) => {
            if (node.data.isFixed) return;

            let fx = 0,
                fy = 0,
                fz = 0;

            nodes.forEach((other) => {
                if (node === other) return;
                const dx = node.position[0] - other.position[0];
                const dy = node.position[1] - other.position[1];
                const dz = node.position[2] - other.position[2];
                const distSq = dx * dx + dy * dy + dz * dz;
                const dist = Math.sqrt(distSq) || 0.1;

                const charge = (node.data.charge || -100) * (other.data.charge || -100);
                const force = charge / (distSq * 100);
                fx += (dx / dist) * force * params.repulsion * 0.0001;
                fy += (dy / dist) * force * params.repulsion * 0.0001;
                fz += (dz / dist) * force * params.repulsion * 0.0001;
            });

            edges.forEach((edge) => {
                if (edge.source === node.id || edge.target === node.id) {
                    const otherId = edge.source === node.id ? edge.target : edge.source;
                    const other = nodes.find((n) => n.id === otherId);
                    if (!other) return;

                    const dx = other.position[0] - node.position[0];
                    const dy = other.position[1] - node.position[1];
                    const dz = other.position[2] - node.position[2];
                    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.1;
                    const targetLength = edge.data?.length || 100;
                    const diff = dist - targetLength;
                    const stiffness = edge.data?.stiffness || 0.01;

                    fx += (dx / dist) * diff * stiffness;
                    fy += (dy / dist) * diff * stiffness;
                    fz += (dz / dist) * diff * stiffness;
                }
            });

            fx -= node.position[0] * params.gravity;
            fy -= node.position[1] * params.gravity;
            fz -= node.position[2] * params.gravity;

            fx -= node.position[0] * params.centerForce;
            fy -= node.position[1] * params.centerForce;
            fz -= node.position[2] * params.centerForce;

            const mass = node.data.mass || 1;
            node.velocity[0] = (node.velocity[0] + (fx / mass) * dt) * params.damping;
            node.velocity[1] = (node.velocity[1] + (fy / mass) * dt) * params.damping;
            node.velocity[2] = (node.velocity[2] + (fz / mass) * dt) * params.damping;

            node.position[0] += node.velocity[0] * dt;
            node.position[1] += node.velocity[1] * dt;
            node.position[2] += node.velocity[2] * dt;

            const velMag = Math.sqrt(
                node.velocity[0] ** 2 + node.velocity[1] ** 2 + node.velocity[2] ** 2,
            );
            maxVelocity = Math.max(maxVelocity, velMag);
            totalEnergy += 0.5 * mass * velMag * velMag;
        });

        const energyEl = document.getElementById('energy');
        const tempEl = document.getElementById('temp');
        if (energyEl) energyEl.textContent = `Energy: ${totalEnergy.toFixed(2)}`;
        if (tempEl) tempEl.textContent = `Temperature: ${maxVelocity.toFixed(4)}`;

        requestAnimationFrame(simulateForce);
    }
    simulateForce();

    return graph;
}
