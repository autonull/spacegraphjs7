import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface DiffNode {
    id: string;
    type: 'ShapeNode' | 'HtmlNode' | 'TextMeshNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        diffType?: 'added' | 'removed' | 'modified' | 'unchanged' | 'moved';
        label?: string;
        oldValue?: string;
        newValue?: string;
        oldPosition?: [number, number, number];
        newPosition?: [number, number, number];
        metadata?: Record<string, unknown>;
        html?: string;
    };
}

interface DiffEdge {
    id: string;
    source: string;
    target: string;
    type: 'CurvedEdge' | 'FlowEdge' | 'Wire';
    data?: {
        color?: number;
        thickness?: number;
        style?: 'solid' | 'dashed' | 'dotted';
        diffType?: 'added' | 'removed' | 'modified' | 'unchanged';
        metadata?: Record<string, unknown>;
    };
}

const DIFF_COLORS = {
    added: 0x4ecdc4,
    removed: 0xff6b6b,
    modified: 0xffe66d,
    unchanged: 0x666666,
    moved: 0xaa96da,
};

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createGraphDiff(rand: () => number): { nodes: DiffNode[]; edges: DiffEdge[] } {
    const nodes: DiffNode[] = [];
    const edges: DiffEdge[] = [];

    const baseNodeCount = 30;
    const changes = {
        added: 8,
        removed: 5,
        modified: 10,
        moved: 6,
    };

    const basePositions: Map<string, [number, number, number]> = new Map();

    for (let i = 0; i < baseNodeCount; i++) {
        const angle = (i / baseNodeCount) * Math.PI * 2;
        const radius = 200 + rand() * 200;
        const x = radius * Math.cos(angle);
        const y = (rand() - 0.5) * 100;
        const z = radius * Math.sin(angle);

        basePositions.set(`base-${i}`, [x, y, z]);
    }

    let nodeIndex = 0;

    for (let i = 0; i < baseNodeCount - changes.removed; i++) {
        const basePos = basePositions.get(`base-${i}`)!;
        const isModified = i < changes.modified;
        const isMoved =
            i >= baseNodeCount - changes.removed - changes.moved &&
            i < baseNodeCount - changes.removed;

        let diffType: 'unchanged' | 'modified' | 'moved' = 'unchanged';
        if (isModified) diffType = 'modified';
        else if (isMoved) diffType = 'moved';

        const [x, y, z] = basePos;
        const newX = isMoved ? x + (rand() - 0.5) * 300 : x;
        const newY = isMoved ? y + (rand() - 0.5) * 200 : y;
        const newZ = isMoved ? z + (rand() - 0.5) * 300 : z;

        const color = DIFF_COLORS[diffType];

        const html = `
            <div style="
                font-family: 'JetBrains Mono', monospace;
                font-size: 10px;
                color: #fff;
                background: rgba(0,0,0,0.9);
                border: 2px solid #${color.toString(16).padStart(6, '0')};
                border-radius: 6px;
                padding: 8px 12px;
                min-width: 140px;
            ">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <span style="font-weight: bold; color: #${color.toString(16).padStart(6, '0')}">NODE ${i}</span>
                    <span style="font-size: 9px; color: #888; text-transform: capitalize;">${diffType}</span>
                </div>
                ${
                    diffType === 'modified'
                        ? `
                    <div style="color: #ff6b6b; font-size: 9px;">− oldProp: "value"</div>
                    <div style="color: #4ecdc4; font-size: 9px;">+ newProp: "updated"</div>
                `
                        : diffType === 'moved'
                          ? `
                    <div style="color: #ffe66d; font-size: 9px;">~ position changed</div>
                    <div style="color: #888; font-size: 8px;">Δx: ${(newX - x).toFixed(0)} Δy: ${(newY - y).toFixed(0)} Δz: ${(newZ - z).toFixed(0)}</div>
                `
                          : `
                    <div style="color: #888; font-size: 9px;">unchanged</div>
                `
                }
            </div>
        `;

        nodes.push({
            id: `node-${nodeIndex}`,
            type: 'HtmlNode',
            position: [newX, newY, newZ],
            data: {
                shape: 'box',
                color,
                size: diffType === 'unchanged' ? 18 : 22,
                label: `node-${i}`,
                diffType,
                oldValue: diffType === 'modified' ? 'oldProp: "value"' : undefined,
                newValue: diffType === 'modified' ? 'newProp: "updated"' : undefined,
                oldPosition: isMoved ? basePos : undefined,
                newPosition: isMoved ? [newX, newY, newZ] : undefined,
                html,
                metadata: {
                    originalIndex: i,
                    isModified,
                    isMoved,
                },
            },
        });
        nodeIndex++;
    }

    for (let a = 0; a < changes.added; a++) {
        const angle = rand() * Math.PI * 2;
        const radius = 150 + rand() * 350;
        const x = radius * Math.cos(angle);
        const y = (rand() - 0.5) * 150;
        const z = radius * Math.sin(angle);

        const html = `
            <div style="
                font-family: 'JetBrains Mono', monospace;
                font-size: 10px;
                color: #fff;
                background: rgba(0,0,0,0.9);
                border: 2px solid #${DIFF_COLORS.added.toString(16).padStart(6, '0')};
                border-radius: 6px;
                padding: 8px 12px;
                min-width: 140px;
                animation: pulse 1s infinite;
            ">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <span style="font-weight: bold; color: #${DIFF_COLORS.added.toString(16).padStart(6, '0')}">NEW NODE</span>
                    <span style="font-size: 9px; color: #4ecdc4;">added</span>
                </div>
                <div style="color: #4ecdc4; font-size: 9px;">+ id: "node-new-${a}"</div>
                <div style="color: #4ecdc4; font-size: 9px;">+ type: "component"</div>
                <div style="color: #4ecdc4; font-size: 9px;">+ props: {…}</div>
            </div>
            <style>@keyframes pulse { 0%, 100% { box-shadow: 0 0 10px #4ecdc480; } 50% { box-shadow: 0 0 30px #4ecdc4cc; } }</style>
        `;

        nodes.push({
            id: `added-${a}`,
            type: 'HtmlNode',
            position: [x, y, z],
            data: {
                shape: 'sphere',
                color: DIFF_COLORS.added,
                size: 20,
                label: `new-${a}`,
                diffType: 'added',
                html,
                metadata: { isNew: true },
            },
        });
    }

    const removedNodes: DiffNode[] = [];
    for (let r = 0; r < changes.removed; r++) {
        const baseIdx = baseNodeCount - changes.removed + r;
        const basePos = basePositions.get(`base-${baseIdx}`)!;

        const html = `
            <div style="
                font-family: 'JetBrains Mono', monospace;
                font-size: 10px;
                color: #888;
                background: rgba(0,0,0,0.7);
                border: 2px dashed #${DIFF_COLORS.removed.toString(16).padStart(6, '0')};
                border-radius: 6px;
                padding: 8px 12px;
                min-width: 140px;
                opacity: 0.6;
            ">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <span style="font-weight: bold; color: #${DIFF_COLORS.removed.toString(16).padStart(6, '0')}">REMOVED</span>
                    <span style="font-size: 9px; color: #ff6b6b;">removed</span>
                </div>
                <div style="color: #ff6b6b; font-size: 9px;">− id: "node-${baseIdx}"</div>
                <div style="color: #ff6b6b; font-size: 9px;">− type: "legacy"</div>
                <div style="color: #ff6b6b; font-size: 9px;">− props: {…}</div>
            </div>
        `;

        const removedNode: DiffNode = {
            id: `removed-${r}`,
            type: 'HtmlNode',
            position: [...basePos] as [number, number, number],
            data: {
                shape: 'box',
                color: DIFF_COLORS.removed,
                size: 18,
                label: `removed-${baseIdx}`,
                diffType: 'removed',
                html,
                metadata: { isRemoved: true, originalIndex: baseIdx },
            },
        };
        nodes.push(removedNode);
        removedNodes.push(removedNode);
    }

    const allNodes = [...nodes.filter((n) => n.data.diffType !== 'removed'), ...removedNodes];

    for (let i = 0; i < allNodes.length; i++) {
        for (let j = i + 1; j < allNodes.length; j++) {
            if (rand() > 0.85) {
                const nodeA = allNodes[i];
                const nodeB = allNodes[j];

                const metaA = nodeA.data.metadata || {};
                const metaB = nodeB.data.metadata || {};

                let diffType: 'added' | 'removed' | 'modified' | 'unchanged' = 'unchanged';
                if (metaA.isNew || metaB.isNew) diffType = 'added';
                else if (metaA.isRemoved || metaB.isRemoved) diffType = 'removed';
                else if (metaA.isModified || metaB.isModified) diffType = 'modified';

                const color = DIFF_COLORS[diffType];

                edges.push({
                    id: `edge-${edges.length}`,
                    source: nodeA.id,
                    target: nodeB.id,
                    type:
                        diffType === 'added' || diffType === 'removed' ? 'FlowEdge' : 'CurvedEdge',
                    data: {
                        color,
                        thickness: diffType === 'unchanged' ? 0.5 : 1.5,
                        style:
                            diffType === 'removed'
                                ? 'dashed'
                                : diffType === 'added'
                                  ? 'dotted'
                                  : 'solid',
                        diffType,
                        metadata: { isDiffEdge: true },
                    },
                });
            }
        }
    }

    for (let r = 0; r < changes.removed; r++) {
        const removedNode = removedNodes[r];
        const connectedNodes = nodes.filter((n) => {
            const edges_ = edges.filter(
                (e) =>
                    (e.source === n.id && e.target === removedNode.id) ||
                    (e.target === n.id && e.source === removedNode.id),
            );
            return edges_.length > 0;
        });

        connectedNodes.slice(0, 2).forEach((connected) => {
            edges.push({
                id: `ghost-${r}-${connected.id}`,
                source: connected.id,
                target: removedNode.id,
                type: 'Wire',
                data: {
                    color: DIFF_COLORS.removed,
                    thickness: 1,
                    style: 'dashed',
                    diffType: 'removed',
                    metadata: { isGhostEdge: true },
                },
            });
        });
    }

    return { nodes, edges };
}

export default async function graphDiffVisualDemo(): Promise<SpaceGraph> {
    const rand = seededRandom(999999);

    const { nodes, edges } = createGraphDiff(rand);

    const stats = {
        added: nodes.filter((n) => n.data.diffType === 'added').length,
        removed: nodes.filter((n) => n.data.diffType === 'removed').length,
        modified: nodes.filter((n) => n.data.diffType === 'modified').length,
        moved: nodes.filter((n) => n.data.diffType === 'moved').length,
        unchanged: nodes.filter((n) => n.data.diffType === 'unchanged').length,
    };

    console.log(`Created graph diff: ${nodes.length} nodes, ${edges.length} edges`, stats);

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = '#000000';
    }

    const panel = document.createElement('div');
    panel.id = 'diff-panel';
    panel.style.cssText = `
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
        min-width: 240px;
    `;

    panel.innerHTML = `
        <div style="font-weight: bold; color: #4ecdc4; margin-bottom: 12px; font-size: 13px;">Graph Diff Visualization</div>
        <div style="margin-bottom: 12px;">
            <div style="display: flex; justify-content: space-between; margin: 4px 0;">
                <span style="display: flex; align-items: center; gap: 6px;">
                    <div style="width: 10px; height: 10px; border-radius: 50%; background: #${DIFF_COLORS.added.toString(16).padStart(6, '0')}"></div>
                    <span>Added</span>
                </span>
                <span style="color: #${DIFF_COLORS.added.toString(16).padStart(6, '0')}; font-weight: bold;">+${stats.added}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin: 4px 0;">
                <span style="display: flex; align-items: center; gap: 6px;">
                    <div style="width: 10px; height: 10px; border-radius: 50%; background: #${DIFF_COLORS.removed.toString(16).padStart(6, '0')}"></div>
                    <span>Removed</span>
                </span>
                <span style="color: #${DIFF_COLORS.removed.toString(16).padStart(6, '0')}; font-weight: bold;">−${stats.removed}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin: 4px 0;">
                <span style="display: flex; align-items: center; gap: 6px;">
                    <div style="width: 10px; height: 10px; border-radius: 50%; background: #${DIFF_COLORS.modified.toString(16).padStart(6, '0')}"></div>
                    <span>Modified</span>
                </span>
                <span style="color: #${DIFF_COLORS.modified.toString(16).padStart(6, '0')}; font-weight: bold;">~${stats.modified}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin: 4px 0;">
                <span style="display: flex; align-items: center; gap: 6px;">
                    <div style="width: 10px; height: 10px; border-radius: 50%; background: #${DIFF_COLORS.moved.toString(16).padStart(6, '0')}"></div>
                    <span>Moved</span>
                </span>
                <span style="color: #${DIFF_COLORS.moved.toString(16).padStart(6, '0')}; font-weight: bold;">↷${stats.moved}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin: 4px 0; border-top: 1px solid #333; padding-top: 8px; margin-top: 8px;">
                <span style="display: flex; align-items: center; gap: 6px;">
                    <div style="width: 10px; height: 10px; border-radius: 50%; background: #${DIFF_COLORS.unchanged.toString(16).padStart(6, '0')}"></div>
                    <span>Unchanged</span>
                </span>
                <span style="color: #888;">${stats.unchanged}</span>
            </div>
        </div>
        <div style="border-top: 1px solid #333; padding-top: 8px; margin-bottom: 8px;">
            <div style="color: #888; margin-bottom: 6px; font-size: 10px;">View Options:</div>
            <label style="display: flex; align-items: center; gap: 8px; margin: 4px 0; cursor: pointer;">
                <input type="checkbox" id="show-removed" checked> <span>Show Removed</span>
            </label>
            <label style="display: flex; align-items: center; gap: 8px; margin: 4px 0; cursor: pointer;">
                <input type="checkbox" id="show-unchanged" checked> <span>Show Unchanged</span>
            </label>
            <label style="display: flex; align-items: center; gap: 8px; margin: 4px 0; cursor: pointer;">
                <input type="checkbox" id="show-ghost" checked> <span>Show Ghost Edges</span>
            </label>
        </div>
        <div style="display: flex; gap: 8px;">
            <button id="side-by-side" style="flex: 1; padding: 6px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">Side by Side</button>
            <button id="unified" style="flex: 1; padding: 6px; background: #4ecdc4; border: none; color: #000; border-radius: 4px; cursor: pointer;">Unified</button>
        </div>
        <div style="margin-top: 12px; padding-top: 8px; border-top: 1px solid #333; font-size: 10px; color: #888;">
            <div>Total Nodes: ${nodes.length}</div>
            <div>Total Edges: ${edges.length}</div>
            <div>Net Change: +${stats.added - stats.removed}</div>
        </div>
    `;
    document.body.appendChild(panel);

    let showRemoved = true;
    let showUnchanged = true;
    let showGhost = true;
    let viewMode = 'unified';
    let animationTime = 0;

    function setupControls() {
        document.getElementById('show-removed')?.addEventListener('change', (e) => {
            showRemoved = (e.target as HTMLInputElement).checked;
            updateVisibility();
        });
        document.getElementById('show-unchanged')?.addEventListener('change', (e) => {
            showUnchanged = (e.target as HTMLInputElement).checked;
            updateVisibility();
        });
        document.getElementById('show-ghost')?.addEventListener('change', (e) => {
            showGhost = (e.target as HTMLInputElement).checked;
            updateVisibility();
        });
        document.getElementById('side-by-side')?.addEventListener('click', () => {
            viewMode = 'side-by-side';
            updateViewMode();
        });
        document.getElementById('unified')?.addEventListener('click', () => {
            viewMode = 'unified';
            updateViewMode();
        });
    }
    setupControls();

    function updateVisibility() {
        nodes.forEach((node) => {
            const meta = node.data.metadata || {};
            if (meta.isRemoved) {
                node.data.size = showRemoved ? 18 : 0.1;
                node.data.color = showRemoved ? DIFF_COLORS.removed : 0x000000;
            }
            if (node.data.diffType === 'unchanged') {
                node.data.size = showUnchanged ? 18 : 0.1;
            }
        });

        edges.forEach((edge) => {
            const meta = edge.data?.metadata || {};
            if (meta.isGhostEdge) {
                edge.data.thickness = showGhost ? 1 : 0.1;
            }
            if (edge.data.diffType === 'removed') {
                edge.data.thickness = showRemoved ? 1 : 0.1;
            }
            if (edge.data.diffType === 'unchanged') {
                edge.data.thickness = showUnchanged ? 0.5 : 0.1;
            }
        });
    }

    function updateViewMode() {
        if (viewMode === 'side-by-side') {
            nodes.forEach((node) => {
                const meta = node.data.metadata || {};
                if (meta.isRemoved || node.data.diffType === 'added') {
                    const x = node.position[0];
                    node.position[0] = x < 0 ? x - 200 : x + 200;
                }
            });
        } else {
            nodes.forEach((node) => {
                const meta = node.data.metadata || {};
                if (meta.isRemoved || node.data.diffType === 'added') {
                    const x = node.position[0];
                    node.position[0] = x < 0 ? x + 200 : x - 200;
                }
            });
        }

        const sideBtn = document.getElementById('side-by-side');
        const unifiedBtn = document.getElementById('unified');
        if (sideBtn) sideBtn.style.background = viewMode === 'side-by-side' ? '#4ecdc4' : '#333';
        if (unifiedBtn) unifiedBtn.style.background = viewMode === 'unified' ? '#4ecdc4' : '#333';
        if (sideBtn) sideBtn.style.color = viewMode === 'side-by-side' ? '#000' : '#fff';
        if (unifiedBtn) unifiedBtn.style.color = viewMode === 'unified' ? '#000' : '#fff';
    }

    function animateDiff() {
        animationTime += 0.02;

        nodes.forEach((node) => {
            const diffType = node.data.diffType;
            if (diffType === 'added') {
                node.data.size = 20 + Math.sin(animationTime * 3) * 3;
                const intensity = 0.7 + 0.3 * Math.sin(animationTime * 5);
                const color = DIFF_COLORS.added;
                const r = ((color >> 16) & 0xff) * intensity;
                const g = ((color >> 8) & 0xff) * intensity;
                const b = (color & 0xff) * intensity;
                node.data.color = (Math.floor(r) << 16) | (Math.floor(g) << 8) | Math.floor(b);
            }
            if (diffType === 'modified') {
                node.data.size = 22 + Math.sin(animationTime * 2) * 2;
            }
            if (diffType === 'moved') {
                const meta = node.data.metadata || {};
                if (meta.originalIndex !== undefined) {
                    const basePos = node.data.oldPosition;
                    const newPos = node.data.newPosition;
                    if (basePos && newPos) {
                        const t = (Math.sin(animationTime) + 1) / 2;
                        node.position[0] = basePos[0] + (newPos[0] - basePos[0]) * t;
                        node.position[1] = basePos[1] + (newPos[1] - basePos[1]) * t;
                        node.position[2] = basePos[2] + (newPos[2] - basePos[2]) * t;
                    }
                }
            }
        });

        edges.forEach((edge) => {
            if (edge.data?.diffType === 'added') {
                edge.data.flowSpeed = 1 + Math.sin(animationTime * 2) * 0.5;
            }
            if (edge.data?.diffType === 'removed') {
                edge.data.color = Math.sin(animationTime * 4) > 0 ? DIFF_COLORS.removed : 0x440000;
            }
        });

        requestAnimationFrame(animateDiff);
    }
    animateDiff();

    return graph;
}
