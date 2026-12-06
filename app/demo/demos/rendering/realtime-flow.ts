import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface FlowNode {
    id: string;
    type: 'ShapeNode' | 'HtmlNode' | 'ChartNode' | 'MeterNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        nodeType?: 'source' | 'processor' | 'sink' | 'router' | 'transform' | 'monitor';
        label?: string;
        throughput?: number;
        latency?: number;
        errorRate?: number;
        bufferSize?: number;
        metadata?: Record<string, unknown>;
        html?: string;
    };
}

interface FlowEdge {
    id: string;
    source: string;
    target: string;
    type: 'FlowEdge' | 'AnimatedEdge' | 'BundledEdge' | 'CurvedEdge';
    data?: {
        capacity?: number;
        currentFlow?: number;
        color?: number;
        thickness?: number;
        flowSpeed?: number;
        particleCount?: number;
        direction?: 'forward' | 'bidirectional';
        metadata?: Record<string, unknown>;
    };
}

const NODE_TYPE_CONFIG: Record<string, { color: number; shape: string; baseSize: number }> = {
    source: { color: 0x4ecdc4, shape: 'cone', baseSize: 20 },
    processor: { color: 0xaa96da, shape: 'box', baseSize: 18 },
    sink: { color: 0xff6b6b, shape: 'sphere', baseSize: 20 },
    router: { color: 0xffe66d, shape: 'cylinder', baseSize: 16 },
    transform: { color: 0xf38181, shape: 'torus', baseSize: 16 },
    monitor: { color: 0x95e1d3, shape: 'octahedron', baseSize: 14 },
};

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createDataFlowTopology(rand: () => number): { nodes: FlowNode[]; edges: FlowEdge[] } {
    const nodes: FlowNode[] = [];
    const edges: FlowEdge[] = [];

    const layers = [
        { type: 'source', count: 3, y: 300 },
        { type: 'router', count: 2, y: 150 },
        { type: 'transform', count: 4, y: 0 },
        { type: 'processor', count: 5, y: -150 },
        { type: 'monitor', count: 2, y: -300 },
        { type: 'sink', count: 3, y: -450 },
    ];

    const layerSpacing = 400;
    const nodeSpacing = 180;

    let nodeIndex = 0;
    const layerNodes: number[][] = [];

    layers.forEach((layer, layerIndex) => {
        const xStart = -((layer.count - 1) * nodeSpacing) / 2;
        const layerNodeIndices: number[] = [];

        for (let i = 0; i < layer.count; i++) {
            const config = NODE_TYPE_CONFIG[layer.type];
            const x = xStart + i * nodeSpacing;
            const z = (rand() - 0.5) * 100;

            const throughput = 1000 + rand() * 9000;
            const latency = 1 + rand() * 50;
            const errorRate = rand() * 0.05;
            const bufferSize = 100 + Math.floor(rand() * 1000);

            const html = `
                <div style="
                    font-family: 'JetBrains Mono', monospace;
                    font-size: 10px;
                    color: #fff;
                    text-align: center;
                    padding: 4px 8px;
                    background: rgba(0,0,0,0.7);
                    border-radius: 4px;
                    border: 1px solid #${config.color.toString(16).padStart(6, '0')};
                    min-width: 100px;
                ">
                    <div style="font-weight: bold; color: #${config.color.toString(16).padStart(6, '0')};">${layer.type.toUpperCase()}-${i}</div>
                    <div style="color: #888; font-size: 9px;">${(throughput / 1000).toFixed(1)}k msg/s</div>
                    <div style="color: #888; font-size: 9px;">${latency.toFixed(1)}ms / ${(errorRate * 100).toFixed(2)}% err</div>
                </div>
            `;

            nodes.push({
                id: `node-${nodeIndex}`,
                type: layer.type === 'monitor' ? 'HtmlNode' : 'ShapeNode',
                position: [x, layer.y, z],
                data: {
                    shape: config.shape,
                    color: config.color,
                    size: config.baseSize + rand() * 6,
                    nodeType: layer.type as any,
                    label: `${layer.type}-${i}`,
                    throughput,
                    latency,
                    errorRate,
                    bufferSize,
                    html,
                    metadata: {
                        layer: layerIndex,
                        indexInLayer: i,
                        utilization: 0.3 + rand() * 0.6,
                    },
                },
            });

            layerNodeIndices.push(nodeIndex);
            nodeIndex++;
        }
        layerNodes.push(layerNodeIndices);
    });

    for (let layerIdx = 0; layerIdx < layerNodes.length - 1; layerIdx++) {
        const currentLayer = layerNodes[layerIdx];
        const nextLayer = layerNodes[layerIdx + 1];

        currentLayer.forEach((sourceIdx) => {
            const connections = 1 + Math.floor(rand() * Math.min(3, nextLayer.length));
            const shuffled = [...nextLayer].sort(() => rand() - 0.5);

            for (let c = 0; c < connections; c++) {
                const targetIdx = shuffled[c];
                const sourceNode = nodes[sourceIdx];
                const targetNode = nodes[targetIdx];

                const capacity = 5000 + rand() * 15000;
                const currentFlow = capacity * (0.2 + rand() * 0.6);
                const utilization = currentFlow / capacity;

                const sourceConfig = NODE_TYPE_CONFIG[sourceNode.data.nodeType!];
                const targetConfig = NODE_TYPE_CONFIG[targetNode.data.nodeType!];
                const edgeColor =
                    utilization > 0.8 ? 0xff6b6b : utilization > 0.5 ? 0xffe66d : 0x4ecdc4;

                edges.push({
                    id: `edge-${edges.length}`,
                    source: `node-${sourceIdx}`,
                    target: `node-${targetIdx}`,
                    type: 'FlowEdge',
                    data: {
                        capacity,
                        currentFlow,
                        color: edgeColor,
                        thickness: 2 + utilization * 6,
                        flowSpeed: 0.5 + utilization * 3,
                        particleCount: Math.floor(10 + utilization * 50),
                        direction: 'forward',
                        metadata: {
                            utilization,
                            latency: 0.5 + rand() * 5,
                            packetLoss: rand() * 0.01,
                        },
                    },
                });
            }
        });
    }

    for (let i = 0; i < 3; i++) {
        const layerIdx = 1 + Math.floor(rand() * (layerNodes.length - 3));
        const layer = layerNodes[layerIdx];
        if (layer.length >= 2) {
            const idx1 = layer[Math.floor(rand() * layer.length)];
            const idx2 = layer[Math.floor(rand() * layer.length)];
            if (idx1 !== idx2) {
                edges.push({
                    id: `cross-${edges.length}`,
                    source: `node-${idx1}`,
                    target: `node-${idx2}`,
                    type: 'CurvedEdge',
                    data: {
                        capacity: 10000,
                        currentFlow: 1000 + rand() * 3000,
                        color: 0xffaa55,
                        thickness: 1.5,
                        flowSpeed: 1,
                        particleCount: 20,
                        direction: 'bidirectional',
                        metadata: { isCrossLink: true },
                    },
                });
            }
        }
    }

    return { nodes, edges };
}

export default async function realtimeFlowDemo(): Promise<SpaceGraph> {
    const rand = seededRandom(271828);

    const { nodes, edges } = createDataFlowTopology(rand);

    console.log(`Created real-time flow: ${nodes.length} nodes, ${edges.length} edges`);

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = 'linear-gradient(180deg, #0a1a2a 0%, #0a0a1a 50%, #1a0a2a 100%)';
    }

    const dashboardDiv = document.createElement('div');
    dashboardDiv.id = 'flow-dashboard';
    dashboardDiv.style.cssText = `
        position: fixed;
        top: 20px;
        left: 20px;
        background: rgba(0, 0, 0, 0.95);
        color: #fff;
        padding: 15px;
        font-family: 'JetBrains Mono', monospace;
        font-size: 11px;
        border-radius: 8px;
        z-index: 1000;
        border: 1px solid #333;
        min-width: 280px;
    `;

    const totalThroughput = nodes.reduce((sum, n) => sum + (n.data.throughput || 0), 0);
    const avgLatency = nodes.reduce((sum, n) => sum + (n.data.latency || 0), 0) / nodes.length;
    const totalErrors = nodes.reduce(
        (sum, n) => sum + (n.data.errorRate || 0) * (n.data.throughput || 0),
        0,
    );

    dashboardDiv.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <span style="font-weight: bold; color: #4ecdc4; font-size: 14px;">Real-Time Data Flow</span>
            <span id="flow-status" style="color: #4ecdc4;">● LIVE</span>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px;">
            <div style="background: rgba(255,255,255,0.05); padding: 8px; border-radius: 4px;">
                <div style="color: #888; font-size: 10px;">TOTAL THROUGHPUT</div>
                <div id="total-tput" style="font-size: 18px; font-weight: bold; color: #4ecdc4;">${(totalThroughput / 1e6).toFixed(2)}M/s</div>
            </div>
            <div style="background: rgba(255,255,255,0.05); padding: 8px; border-radius: 4px;">
                <div style="color: #888; font-size: 10px;">AVG LATENCY</div>
                <div id="avg-lat" style="font-size: 18px; font-weight: bold; color: #ffe66d;">${avgLatency.toFixed(1)}ms</div>
            </div>
            <div style="background: rgba(255,255,255,0.05); padding: 8px; border-radius: 4px;">
                <div style="color: #888; font-size: 10px;">ERROR RATE</div>
                <div id="err-rate" style="font-size: 18px; font-weight: bold; color: #ff6b6b;">${((totalErrors / totalThroughput) * 100).toFixed(3)}%</div>
            </div>
            <div style="background: rgba(255,255,255,0.05); padding: 8px; border-radius: 4px;">
                <div style="color: #888; font-size: 10px;">ACTIVE NODES</div>
                <div id="active-nodes" style="font-size: 18px; font-weight: bold; color: #95e1d3;">${nodes.length}</div>
            </div>
        </div>
        <div style="border-top: 1px solid #333; padding-top: 8px;">
            <div style="color: #888; margin-bottom: 6px;">Node Types:</div>
            ${Object.entries(NODE_TYPE_CONFIG)
                .map(([type, config]) => {
                    const count = nodes.filter((n) => n.data.nodeType === type).length;
                    return `
                    <div style="display: flex; align-items: center; gap: 8px; margin: 3px 0;">
                        <div style="width: 10px; height: 10px; border-radius: 50%; background: #${config.color.toString(16).padStart(6, '0')}"></div>
                        <span style="text-transform: capitalize; flex: 1;">${type}</span>
                        <span style="color: #888;">${count}</span>
                    </div>
                `;
                })
                .join('')}
        </div>
    `;
    document.body.appendChild(dashboardDiv);

    let animationTime = 0;
    function animateFlow() {
        animationTime += 0.03;

        const statusEl = document.getElementById('flow-status');
        if (statusEl) {
            statusEl.style.opacity = (0.5 + 0.5 * Math.sin(animationTime * 5)).toString();
        }

        const tputEl = document.getElementById('total-tput');
        const latEl = document.getElementById('avg-lat');
        const errEl = document.getElementById('err-rate');

        if (tputEl) {
            const variation = 0.95 + Math.sin(animationTime) * 0.1;
            tputEl.textContent = `${((totalThroughput * variation) / 1e6).toFixed(2)}M/s`;
        }
        if (latEl) {
            const variation = 0.9 + Math.sin(animationTime * 0.7) * 0.2;
            latEl.textContent = `${(avgLatency * variation).toFixed(1)}ms`;
        }
        if (errEl) {
            const variation = 0.8 + Math.sin(animationTime * 1.3) * 0.4;
            errEl.textContent = `${(((totalErrors * variation) / totalThroughput) * 100).toFixed(3)}%`;
        }

        edges.forEach((edge) => {
            if (edge.data && typeof edge.data.flowSpeed === 'number') {
                edge.data.flowSpeed =
                    0.5 +
                    (edge.data.metadata?.utilization || 0.5) *
                        3 *
                        (0.8 + Math.sin(animationTime + Math.random()) * 0.2);
                edge.data.currentFlow =
                    (edge.data.capacity || 10000) *
                    (edge.data.metadata?.utilization || 0.5) *
                    (0.9 + Math.sin(animationTime * 1.5) * 0.1);
                edge.data.thickness = 2 + (edge.data.metadata?.utilization || 0.5) * 6;
                const util = edge.data.metadata?.utilization || 0.5;
                edge.data.color = util > 0.8 ? 0xff6b6b : util > 0.5 ? 0xffe66d : 0x4ecdc4;
            }
        });

        nodes.forEach((node) => {
            if (node.data.metadata) {
                node.data.metadata.utilization =
                    0.3 + 0.5 * (0.5 + 0.5 * Math.sin(animationTime + Math.random()));
            }
        });

        requestAnimationFrame(animateFlow);
    }
    animateFlow();

    return graph;
}
