import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface NeuralNode {
    id: string;
    type: 'ShapeNode' | 'InstancedNode' | 'ChartNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        layer?: number;
        neuronIndex?: number;
        activation?: number;
        weights?: number[];
        bias?: number;
        layerType?: 'input' | 'hidden' | 'output' | 'conv' | 'pool' | 'attention';
        metadata?: Record<string, unknown>;
    };
}

interface NeuralEdge {
    id: string;
    source: string;
    target: string;
    type: 'FlowEdge' | 'CurvedEdge' | 'BundledEdge';
    data?: {
        weight?: number;
        color?: number;
        thickness?: number;
        animated?: boolean;
        flowSpeed?: number;
    };
}

const LAYER_COLORS = {
    input: 0x4ecdc4,
    conv: 0xff6b6b,
    pool: 0xffe66d,
    hidden: 0xaa96da,
    attention: 0xf38181,
    output: 0x95e1d3,
};

const LAYER_NAMES = ['input', 'conv', 'pool', 'hidden', 'attention', 'output'];

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createLayer(
    layerIndex: number,
    layerType: string,
    neuronCount: number,
    prevLayerEnd: number,
    nodes: NeuralNode[],
    edges: NeuralEdge[],
    rand: () => number,
    baseX: number,
    layerSpacing: number,
    layerRadius: number,
): number {
    const color = LAYER_COLORS[layerType as keyof typeof LAYER_COLORS] || 0x888888;
    const isInput = layerType === 'input';
    const isOutput = layerType === 'output';

    for (let i = 0; i < neuronCount; i++) {
        const nodeIndex = nodes.length;
        const angle = (i / neuronCount) * Math.PI * 2;
        const radius = isInput || isOutput ? layerRadius * 0.8 : layerRadius * (0.5 + rand() * 0.5);
        const x = baseX + layerIndex * layerSpacing;
        const y = radius * Math.sin(angle) + (rand() - 0.5) * 20;
        const z = radius * Math.cos(angle) + (rand() - 0.5) * 20;

        const activation = rand();

        nodes.push({
            id: `neuron-${nodeIndex}`,
            type: neuronCount > 100 ? 'InstancedNode' : 'ShapeNode',
            position: [x, y, z],
            data: {
                shape: isInput ? 'sphere' : isOutput ? 'cone' : neuronCount > 50 ? 'box' : 'sphere',
                color: isInput || isOutput ? color : Math.floor(color * (0.5 + activation * 0.5)),
                size: isInput || isOutput ? 8 : neuronCount > 100 ? 2 : 4 + activation * 6,
                layer: layerIndex,
                neuronIndex: i,
                activation,
                layerType: layerType as any,
                bias: (rand() - 0.5) * 2,
                weights: Array.from(
                    { length: Math.min(10, prevLayerEnd) },
                    () => (rand() - 0.5) * 2,
                ),
                metadata: {
                    layerType,
                    activation,
                    firingRate: activation * 100,
                },
            },
        });

        if (layerIndex > 0 && prevLayerEnd > 0) {
            const connectionsPerNeuron = isInput
                ? 0
                : Math.min(8, Math.max(1, Math.floor(neuronCount * 0.1)));

            for (let c = 0; c < connectionsPerNeuron; c++) {
                const sourceIndex = prevLayerEnd - Math.floor(rand() * Math.min(prevLayerEnd, 50));
                if (sourceIndex >= 0 && sourceIndex < nodes.length - neuronCount + i) {
                    const weight = (rand() - 0.5) * 2;
                    const edgeColor = weight > 0 ? 0x4ecdc4 : 0xff6b6b;
                    const thickness = Math.abs(weight) * 3 + 0.5;

                    edges.push({
                        id: `synapse-${edges.length}`,
                        source: `neuron-${sourceIndex}`,
                        target: `neuron-${nodeIndex}`,
                        type: neuronCount > 200 ? 'BundledEdge' : 'FlowEdge',
                        data: {
                            weight,
                            color: edgeColor,
                            thickness,
                            animated: true,
                            flowSpeed: 0.5 + Math.abs(weight) * 2,
                        },
                    });
                }
            }
        }
    }

    return nodes.length - 1;
}

export default async function neuralNetworkDemo(): Promise<SpaceGraph> {
    const rand = seededRandom(789);

    const layerConfigs = [
        { type: 'input', count: 32 },
        { type: 'conv', count: 64 },
        { type: 'pool', count: 32 },
        { type: 'conv', count: 128 },
        { type: 'pool', count: 64 },
        { type: 'hidden', count: 256 },
        { type: 'attention', count: 128 },
        { type: 'hidden', count: 256 },
        { type: 'output', count: 10 },
    ];

    const nodes: NeuralNode[] = [];
    const edges: NeuralEdge[] = [];

    const layerSpacing = 200;
    const layerRadius = 150;
    const baseX = -((layerConfigs.length - 1) * layerSpacing) / 2;

    let prevLayerEnd = 0;

    for (let i = 0; i < layerConfigs.length; i++) {
        const config = layerConfigs[i];
        prevLayerEnd = createLayer(
            i,
            config.type,
            config.count,
            prevLayerEnd,
            nodes,
            edges,
            rand,
            baseX,
            layerSpacing,
            layerRadius,
        );
    }

    for (let i = 0; i < 5; i++) {
        const sourceLayer = Math.floor(rand() * (layerConfigs.length - 2)) + 1;
        const targetLayer =
            sourceLayer + 1 + Math.floor(rand() * (layerConfigs.length - sourceLayer - 1));

        const sourceStart = nodes.findIndex((n) => n.data.layer === sourceLayer);
        const targetStart = nodes.findIndex((n) => n.data.layer === targetLayer);

        if (sourceStart >= 0 && targetStart >= 0) {
            const sourceCount = nodes.filter((n) => n.data.layer === sourceLayer).length;
            const targetCount = nodes.filter((n) => n.data.layer === targetLayer).length;

            for (let s = 0; s < Math.min(3, sourceCount); s++) {
                for (let t = 0; t < Math.min(3, targetCount); t++) {
                    if (rand() > 0.5) {
                        edges.push({
                            id: `skip-${edges.length}`,
                            source: `neuron-${sourceStart + s}`,
                            target: `neuron-${targetStart + t}`,
                            type: 'CurvedEdge',
                            data: {
                                weight: (rand() - 0.5) * 1.5,
                                color: 0xffff00,
                                thickness: 2,
                                animated: true,
                                flowSpeed: 1.5,
                            },
                        });
                    }
                }
            }
        }
    }

    console.log(`Created neural network: ${nodes.length} neurons, ${edges.length} synapses`);

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = 'linear-gradient(135deg, #0a0a1a 0%, #1a0a2a 50%, #0a1a2a 100%)';
    }

    const legendDiv = document.createElement('div');
    legendDiv.id = 'nn-legend';
    legendDiv.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 20px;
        background: rgba(0, 0, 0, 0.9);
        color: #fff;
        padding: 15px;
        font-family: monospace;
        font-size: 11px;
        border-radius: 8px;
        z-index: 1000;
        border: 1px solid #333;
    `;

    const uniqueLayers = [...new Set(nodes.map((n) => n.data.layerType).filter(Boolean))];
    legendDiv.innerHTML = `
        <div style="font-weight: bold; margin-bottom: 8px; color: #4ecdc4;">Neural Network Architecture</div>
        <div>Total Neurons: ${nodes.length.toLocaleString()}</div>
        <div>Total Synapses: ${edges.length.toLocaleString()}</div>
        <div>Layers: ${layerConfigs.length}</div>
        <div style="margin-top: 8px;">Layer Types:</div>
        ${uniqueLayers
            .map(
                (type) => `
            <div style="display: flex; align-items: center; gap: 6px; margin: 2px 0;">
                <div style="width: 12px; height: 12px; border-radius: 50%; background: #${LAYER_COLORS[type as keyof typeof LAYER_COLORS].toString(16).padStart(6, '0')}"></div>
                <span>${type} (${nodes.filter((n) => n.data.layerType === type).length})</span>
            </div>
        `,
            )
            .join('')}
    `;
    document.body.appendChild(legendDiv);

    let animationPhase = 0;
    function animateActivations() {
        animationPhase += 0.05;
        nodes.forEach((node, index) => {
            if (node.data.layerType !== 'input' && node.data.layerType !== 'output') {
                const newActivation = 0.5 + 0.5 * Math.sin(animationPhase + index * 0.1);
                node.data.activation = newActivation;
                node.data.color = Math.floor(
                    (LAYER_COLORS[node.data.layerType as keyof typeof LAYER_COLORS] || 0x888888) *
                        (0.3 + newActivation * 0.7),
                );
            }
        });
        requestAnimationFrame(animateActivations);
    }
    animateActivations();

    return graph;
}
