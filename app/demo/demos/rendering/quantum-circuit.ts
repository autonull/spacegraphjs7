import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface QuantumNode {
    id: string;
    type: 'ShapeNode' | 'TextMeshNode' | 'GroupNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        gateType?: string;
        qubit?: number;
        step?: number;
        params?: number[];
        label?: string;
        isControl?: boolean;
        isTarget?: boolean;
        metadata?: Record<string, unknown>;
    };
}

interface QuantumEdge {
    id: string;
    source: string;
    target: string;
    type: 'CurvedEdge' | 'Wire' | 'FlowEdge';
    data?: {
        color?: number;
        thickness?: number;
        style?: 'solid' | 'dashed' | 'dotted';
        animated?: boolean;
    };
}

const GATE_COLORS: Record<string, number> = {
    H: 0x4ecdc4,
    X: 0xff6b6b,
    Y: 0xffa500,
    Z: 0xaa96da,
    CX: 0xf38181,
    CZ: 0xffe66d,
    RX: 0x95e1d3,
    RY: 0xfcbad3,
    RZ: 0xa8d0e6,
    SWAP: 0xffd3b6,
    TOFFOLI: 0xffaaa5,
    MEASURE: 0xffffff,
    RESET: 0x888888,
};

const GATE_SYMBOLS: Record<string, string> = {
    H: 'H',
    X: 'X',
    Y: 'Y',
    Z: 'Z',
    CX: '●──●',
    CZ: '●──●',
    RX: 'Rx',
    RY: 'Ry',
    RZ: 'Rz',
    SWAP: '×',
    TOFFOLI: '●●●',
    MEASURE: '□',
    RESET: '|0⟩',
};

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createQuantumCircuit(
    qubitCount: number,
    depth: number,
    rand: () => number,
): { nodes: QuantumNode[]; edges: QuantumEdge[] } {
    const nodes: QuantumNode[] = [];
    const edges: QuantumEdge[] = [];

    const gateTypes = Object.keys(GATE_COLORS);
    const singleQubitGates = ['H', 'X', 'Y', 'Z', 'RX', 'RY', 'RZ'];
    const twoQubitGates = ['CX', 'CZ', 'SWAP'];
    const threeQubitGates = ['TOFFOLI'];

    const qubitSpacing = 100;
    const stepSpacing = 180;
    const startX = -((depth - 1) * stepSpacing) / 2;
    const startY = -((qubitCount - 1) * qubitSpacing) / 2;

    for (let q = 0; q < qubitCount; q++) {
        for (let step = 0; step < depth; step++) {
            const x = startX + step * stepSpacing;
            const y = startY + q * qubitSpacing;
            const z = 0;

            const wireNode: QuantumNode = {
                id: `wire-${q}-${step}`,
                type: 'ShapeNode',
                position: [x, y, z],
                data: {
                    shape: 'sphere',
                    color: 0x444444,
                    size: 3,
                    qubit: q,
                    step,
                    gateType: 'wire',
                    metadata: { isWire: true },
                },
            };
            nodes.push(wireNode);

            if (step > 0) {
                edges.push({
                    id: `wire-edge-${q}-${step}`,
                    source: `wire-${q}-${step - 1}`,
                    target: `wire-${q}-${step}`,
                    type: 'Wire',
                    data: {
                        color: 0x666666,
                        thickness: 2,
                        style: 'solid',
                    },
                });
            }
        }
    }

    for (let step = 0; step < depth; step++) {
        const availableQubits = Array.from({ length: qubitCount }, (_, i) => i);
        rand();

        while (availableQubits.length > 0 && rand() > 0.15) {
            const gateChoice = rand();

            if (gateChoice < 0.5 && availableQubits.length >= 1) {
                const q = availableQubits.splice(Math.floor(rand() * availableQubits.length), 1)[0];
                const gateType = singleQubitGates[Math.floor(rand() * singleQubitGates.length)];
                const color = GATE_COLORS[gateType];

                const x = startX + step * stepSpacing;
                const y = startY + q * qubitSpacing;
                const z = 20;

                const gateNode: QuantumNode = {
                    id: `gate-${gateType}-${q}-${step}`,
                    type: 'ShapeNode',
                    position: [x, y, z],
                    data: {
                        shape: gateType === 'H' ? 'box' : 'sphere',
                        color,
                        size: 12,
                        gateType,
                        qubit: q,
                        step,
                        label: GATE_SYMBOLS[gateType],
                        metadata: { isGate: true, gateType },
                    },
                };
                nodes.push(gateNode);

                edges.push({
                    id: `gate-wire-${gateType}-${q}-${step}`,
                    source: `wire-${q}-${step}`,
                    target: `gate-${gateType}-${q}-${step}`,
                    type: 'CurvedEdge',
                    data: {
                        color,
                        thickness: 1.5,
                        style: 'dashed',
                    },
                });

                if (step < depth - 1) {
                    edges.push({
                        id: `gate-next-${gateType}-${q}-${step}`,
                        source: `gate-${gateType}-${q}-${step}`,
                        target: `wire-${q}-${step + 1}`,
                        type: 'CurvedEdge',
                        data: {
                            color,
                            thickness: 1.5,
                            style: 'dashed',
                        },
                    });
                }
            } else if (gateChoice < 0.8 && availableQubits.length >= 2) {
                const q1 = availableQubits.splice(
                    Math.floor(rand() * availableQubits.length),
                    1,
                )[0];
                const q2Index = Math.floor(rand() * availableQubits.length);
                const q2 = availableQubits.splice(q2Index, 1)[0];
                const gateType = twoQubitGates[Math.floor(rand() * twoQubitGates.length)];
                const color = GATE_COLORS[gateType];

                const x = startX + step * stepSpacing;
                const y1 = startY + q1 * qubitSpacing;
                const y2 = startY + q2 * qubitSpacing;
                const z = 20;

                const controlNode: QuantumNode = {
                    id: `control-${gateType}-${q1}-${q2}-${step}`,
                    type: 'ShapeNode',
                    position: [x, y1, z],
                    data: {
                        shape: 'sphere',
                        color: 0x000000,
                        size: 8,
                        gateType: `${gateType}-control`,
                        qubit: q1,
                        step,
                        isControl: true,
                        metadata: { isControl: true, pairGate: gateType },
                    },
                };

                const targetNode: QuantumNode = {
                    id: `target-${gateType}-${q1}-${q2}-${step}`,
                    type: 'ShapeNode',
                    position: [x, y2, z],
                    data: {
                        shape: gateType === 'SWAP' ? 'sphere' : 'box',
                        color,
                        size: gateType === 'SWAP' ? 8 : 10,
                        gateType: `${gateType}-target`,
                        qubit: q2,
                        step,
                        isTarget: true,
                        label: GATE_SYMBOLS[gateType],
                        metadata: { isTarget: true, pairGate: gateType },
                    },
                };

                nodes.push(controlNode, targetNode);

                edges.push({
                    id: `control-wire-${q1}-${step}`,
                    source: `wire-${q1}-${step}`,
                    target: `control-${gateType}-${q1}-${q2}-${step}`,
                    type: 'CurvedEdge',
                    data: { color: 0x666666, thickness: 1.5, style: 'dashed' },
                });
                edges.push({
                    id: `target-wire-${q2}-${step}`,
                    source: `wire-${q2}-${step}`,
                    target: `target-${gateType}-${q1}-${q2}-${step}`,
                    type: 'CurvedEdge',
                    data: { color, thickness: 1.5, style: 'dashed' },
                });

                edges.push({
                    id: `gate-connection-${gateType}-${q1}-${q2}-${step}`,
                    source: `control-${gateType}-${q1}-${q2}-${step}`,
                    target: `target-${gateType}-${q1}-${q2}-${step}`,
                    type: 'Wire',
                    data: { color, thickness: 3, style: 'solid', animated: true },
                });

                if (step < depth - 1) {
                    edges.push({
                        id: `control-next-${q1}-${step}`,
                        source: `control-${gateType}-${q1}-${q2}-${step}`,
                        target: `wire-${q1}-${step + 1}`,
                        type: 'CurvedEdge',
                        data: { color: 0x666666, thickness: 1.5, style: 'dashed' },
                    });
                    edges.push({
                        id: `target-next-${q2}-${step}`,
                        source: `target-${gateType}-${q1}-${q2}-${step}`,
                        target: `wire-${q2}-${step + 1}`,
                        type: 'CurvedEdge',
                        data: { color, thickness: 1.5, style: 'dashed' },
                    });
                }
            } else if (availableQubits.length >= 3) {
                const q1 = availableQubits.splice(
                    Math.floor(rand() * availableQubits.length),
                    1,
                )[0];
                const q2 = availableQubits.splice(
                    Math.floor(rand() * availableQubits.length),
                    1,
                )[0];
                const q3 = availableQubits.splice(
                    Math.floor(rand() * availableQubits.length),
                    1,
                )[0];
                const gateType = 'TOFFOLI';
                const color = GATE_COLORS[gateType];

                const x = startX + step * stepSpacing;
                const y1 = startY + q1 * qubitSpacing;
                const y2 = startY + q2 * qubitSpacing;
                const y3 = startY + q3 * qubitSpacing;
                const z = 20;

                const nodes3 = [q1, q2, q3].map((q, idx) => {
                    const isControl = idx < 2;
                    return {
                        id: `toffoli-${idx}-${q1}-${q2}-${q3}-${step}`,
                        type: 'ShapeNode',
                        position: [x, startY + q * qubitSpacing, z],
                        data: {
                            shape: isControl ? 'sphere' : 'box',
                            color: isControl ? 0x000000 : color,
                            size: isControl ? 8 : 12,
                            gateType: `${gateType}-${isControl ? 'control' : 'target'}`,
                            qubit: q,
                            step,
                            isControl,
                            label: isControl ? '●' : '⊕',
                            metadata: { isControl, isToffoli: true },
                        },
                    } as QuantumNode;
                });

                nodes.push(...nodes3);

                for (let idx = 0; idx < 3; idx++) {
                    const q = [q1, q2, q3][idx];
                    edges.push({
                        id: `toffoli-wire-${idx}-${q}-${step}`,
                        source: `wire-${q}-${step}`,
                        target: nodes3[idx].id,
                        type: 'CurvedEdge',
                        data: { color: color, thickness: 1.5, style: 'dashed' },
                    });

                    if (step < depth - 1) {
                        edges.push({
                            id: `toffoli-next-${idx}-${q}-${step}`,
                            source: nodes3[idx].id,
                            target: `wire-${q}-${step + 1}`,
                            type: 'CurvedEdge',
                            data: { color, thickness: 1.5, style: 'dashed' },
                        });
                    }
                }

                edges.push({
                    id: `toffoli-ctrl-link-${q1}-${q2}-${step}`,
                    source: nodes3[0].id,
                    target: nodes3[1].id,
                    type: 'Wire',
                    data: { color: 0xffffff, thickness: 2, style: 'solid' },
                });
                edges.push({
                    id: `toffoli-target-link-${q2}-${q3}-${step}`,
                    source: nodes3[1].id,
                    target: nodes3[2].id,
                    type: 'Wire',
                    data: { color, thickness: 3, style: 'solid', animated: true },
                });
            }
        }

        if (step === depth - 1 && rand() > 0.3) {
            for (let q = 0; q < qubitCount; q++) {
                if (rand() > 0.4) {
                    const x = startX + step * stepSpacing;
                    const y = startY + q * qubitSpacing;
                    const z = 20;

                    const measureNode: QuantumNode = {
                        id: `measure-${q}-${step}`,
                        type: 'ShapeNode',
                        position: [x, y, z],
                        data: {
                            shape: 'box',
                            color: 0xffffff,
                            size: 10,
                            gateType: 'MEASURE',
                            qubit: q,
                            step,
                            label: '□',
                            metadata: { isMeasurement: true },
                        },
                    };
                    nodes.push(measureNode);

                    edges.push({
                        id: `measure-wire-${q}-${step}`,
                        source: `wire-${q}-${step}`,
                        target: `measure-${q}-${step}`,
                        type: 'CurvedEdge',
                        data: { color: 0xffffff, thickness: 1.5, style: 'dashed' },
                    });
                }
            }
        }
    }

    return { nodes, edges };
}

export default async function quantumCircuitDemo(): Promise<SpaceGraph> {
    const QUBIT_COUNT = 8;
    const DEPTH = 12;
    const rand = seededRandom(314159);

    const { nodes, edges } = createQuantumCircuit(QUBIT_COUNT, DEPTH, rand);

    console.log(`Created quantum circuit: ${nodes.length} nodes, ${edges.length} edges`);

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = 'radial-gradient(ellipse at center, #050510 0%, #000000 70%)';
    }

    const legendDiv = document.createElement('div');
    legendDiv.id = 'qc-legend';
    legendDiv.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: rgba(0, 0, 0, 0.95);
        color: #fff;
        padding: 15px;
        font-family: 'JetBrains Mono', monospace;
        font-size: 11px;
        border-radius: 8px;
        z-index: 1000;
        border: 1px solid #333;
        max-width: 200px;
    `;

    const gateCounts: Record<string, number> = {};
    nodes.forEach((n) => {
        if (n.data.gateType && !n.data.metadata?.isWire) {
            const baseType = n.data.gateType.split('-')[0];
            gateCounts[baseType] = (gateCounts[baseType] || 0) + 1;
        }
    });

    legendDiv.innerHTML = `
        <div style="font-weight: bold; margin-bottom: 10px; color: #4ecdc4; font-size: 13px;">
            Quantum Circuit — ${QUBIT_COUNT} Qubits × ${DEPTH} Steps
        </div>
        <div style="margin-bottom: 8px;">
            <span style="color: #888;">Total Gates: </span>
            <span>${nodes.filter((n) => n.data.metadata?.isGate).length}</span>
        </div>
        <div style="margin-bottom: 8px;">
            <span style="color: #888;">Measurements: </span>
            <span>${nodes.filter((n) => n.data.metadata?.isMeasurement).length}</span>
        </div>
        <div style="border-top: 1px solid #333; padding-top: 8px; margin-top: 8px;">
            <div style="color: #888; margin-bottom: 4px;">Gate Breakdown:</div>
            ${Object.entries(gateCounts)
                .map(
                    ([gate, count]) => `
                <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span style="color: #${GATE_COLORS[gate].toString(16).padStart(6, '0')}">${GATE_SYMBOLS[gate]} ${gate}</span>
                    <span>${count}</span>
                </div>
            `,
                )
                .join('')}
        </div>
        <div style="border-top: 1px solid #333; padding-top: 8px; margin-top: 8px; font-size: 10px; color: #888;">
            ← → Rotate | Scroll Zoom | Drag Pan
        </div>
    `;
    document.body.appendChild(legendDiv);

    return graph;
}
