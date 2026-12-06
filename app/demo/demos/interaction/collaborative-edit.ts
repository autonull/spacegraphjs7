import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface CollabNode {
    id: string;
    type: 'ShapeNode' | 'HtmlNode' | 'TextMeshNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        label?: string;
        content?: string;
        lastEditor?: string;
        lastEditTime?: number;
        version?: number;
        locks?: Record<string, string>;
        metadata?: Record<string, unknown>;
        html?: string;
    };
}

interface CollabEdge {
    id: string;
    source: string;
    target: string;
    type: 'CurvedEdge' | 'FlowEdge';
    data?: {
        color?: number;
        thickness?: number;
        style?: 'solid' | 'dashed' | 'dotted';
        metadata?: Record<string, unknown>;
    };
}

const USER_COLORS = [
    { id: 'user-1', name: 'Alice', color: 0xff6b6b, cursor: 0xff6b6b },
    { id: 'user-2', name: 'Bob', color: 0x4ecdc4, cursor: 0x4ecdc4 },
    { id: 'user-3', name: 'Carol', color: 0xffe66d, cursor: 0xffe66d },
    { id: 'user-4', name: 'Dave', color: 0xaa96da, cursor: 0xaa96da },
    { id: 'user-5', name: 'Eve', color: 0xf38181, cursor: 0xf38181 },
];

const NODE_TEMPLATES = [
    {
        type: 'function',
        label: 'fn',
        color: 0x4ecdc4,
        content: 'function process(data) {\n  return transform(data);\n}',
    },
    {
        type: 'class',
        label: 'class',
        color: 0xaa96da,
        content: 'class DataProcessor {\n  constructor() {}\n  process() {}\n}',
    },
    {
        type: 'interface',
        label: 'interface',
        color: 0xffe66d,
        content: 'interface Processable {\n  id: string;\n  transform(): void;\n}',
    },
    {
        type: 'component',
        label: 'component',
        color: 0xf38181,
        content: '<Component>\n  <Header />\n  <Body />\n</Component>',
    },
    {
        type: 'api',
        label: 'api',
        color: 0x95e1d3,
        content: 'POST /api/process\n{ data: Processable }\n→ { result: Processed }',
    },
    {
        type: 'test',
        label: 'test',
        color: 0xfcbad3,
        content: 'test("processes data", () => {\n  expect(process(input)).toEqual(output);\n});',
    },
];

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createCollaborativeGraph(rand: () => number): {
    nodes: CollabNode[];
    edges: CollabEdge[];
} {
    const nodes: CollabNode[] = [];
    const edges: CollabEdge[] = [];

    const centerX = 0;
    const centerY = 0;
    const centerZ = 0;
    const radius = 400;

    for (let i = 0; i < NODE_TEMPLATES.length; i++) {
        const template = NODE_TEMPLATES[i];
        const angle = (i / NODE_TEMPLATES.length) * Math.PI * 2;
        const r = radius * (0.7 + rand() * 0.3);
        const x = centerX + r * Math.cos(angle);
        const y = centerY + (rand() - 0.5) * 100;
        const z = centerZ + r * Math.sin(angle);

        const user = USER_COLORS[Math.floor(rand() * USER_COLORS.length)];

        const html = `
            <div style="
                font-family: 'JetBrains Mono', monospace;
                font-size: 11px;
                color: #fff;
                background: rgba(0,0,0,0.9);
                border: 2px solid #${template.color.toString(16).padStart(6, '0')};
                border-radius: 8px;
                padding: 12px;
                min-width: 200px;
                max-width: 300px;
                box-shadow: 0 0 20px #${template.color.toString(16).padStart(6, '0')}80;
            ">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid #333;">
                    <span style="font-weight: bold; color: #${template.color.toString(16).padStart(6, '0')}">${template.label.toUpperCase()}</span>
                    <span style="font-size: 10px; color: #888;">v1</span>
                </div>
                <pre style="margin: 0; white-space: pre-wrap; color: #ccc;">${template.content}</pre>
                <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #333; display: flex; gap: 12px; font-size: 10px; color: #888;">
                    <span>👤 ${user.name}</span>
                    <span>🔒 editing</span>
                </div>
            </div>
        `;

        nodes.push({
            id: `node-${i}`,
            type: 'HtmlNode',
            position: [x, y, z],
            data: {
                shape: 'box',
                color: template.color,
                size: 25,
                label: template.label,
                content: template.content,
                lastEditor: user.id,
                lastEditTime: Date.now() - rand() * 3600000,
                version: 1 + Math.floor(rand() * 10),
                locks: { [user.id]: 'edit' },
                html,
                metadata: {
                    templateType: template.type,
                    collaborators: [user.id],
                    editHistory: [
                        { user: user.id, time: Date.now() - rand() * 3600000, action: 'created' },
                        {
                            user: USER_COLORS[(USER_COLORS.indexOf(user) + 1) % USER_COLORS.length]
                                .id,
                            time: Date.now() - rand() * 1800000,
                            action: 'modified',
                        },
                    ],
                },
            },
        });
    }

    for (let i = 0; i < NODE_TEMPLATES.length; i++) {
        for (let j = i + 1; j < NODE_TEMPLATES.length; j++) {
            if (rand() > 0.5) {
                const user = USER_COLORS[Math.floor(rand() * USER_COLORS.length)];
                edges.push({
                    id: `edge-${i}-${j}`,
                    source: `node-${i}`,
                    target: `node-${j}`,
                    type: 'CurvedEdge',
                    data: {
                        color: user.color,
                        thickness: 1.5,
                        style: 'dashed',
                        metadata: {
                            createdBy: user.id,
                            relationship: ['depends', 'imports', 'calls', 'tests', 'extends'][
                                Math.floor(rand() * 5)
                            ],
                            strength: 0.5 + rand() * 0.5,
                        },
                    },
                });
            }
        }
    }

    for (let i = 0; i < 3; i++) {
        const user = USER_COLORS[i];
        const cursorX = (rand() - 0.5) * 800;
        const cursorY = (rand() - 0.5) * 600;
        const cursorZ = (rand() - 0.5) * 800;

        nodes.push({
            id: `cursor-${user.id}`,
            type: 'ShapeNode',
            position: [cursorX, cursorY, cursorZ],
            data: {
                shape: 'cone',
                color: user.cursor,
                size: 8,
                label: `${user.name}'s cursor`,
                metadata: {
                    isCursor: true,
                    userId: user.id,
                    userName: user.name,
                    targetNode: `node-${Math.floor(rand() * NODE_TEMPLATES.length)}`,
                },
            },
        });
    }

    for (let i = 0; i < 5; i++) {
        const user = USER_COLORS[Math.floor(rand() * USER_COLORS.length)];
        const targetNode = `node-${Math.floor(rand() * NODE_TEMPLATES.length)}`;

        nodes.push({
            id: `selection-${user.id}-${i}`,
            type: 'ShapeNode',
            position: [(rand() - 0.5) * 800, (rand() - 0.5) * 600, (rand() - 0.5) * 800],
            data: {
                shape: 'sphere',
                color: user.color,
                size: 4,
                label: `${user.name}'s selection`,
                metadata: {
                    isSelection: true,
                    userId: user.id,
                    targetNode,
                },
            },
        });

        edges.push({
            id: `selection-edge-${user.id}-${i}`,
            source: `selection-${user.id}-${i}`,
            target: targetNode,
            type: 'FlowEdge',
            data: {
                color: user.color,
                thickness: 2,
                flowSpeed: 1,
                metadata: { isSelectionLink: true },
            },
        });
    }

    return { nodes, edges };
}

export default async function collaborativeEditDemo(): Promise<SpaceGraph> {
    const rand = seededRandom(2024);

    const { nodes, edges } = createCollaborativeGraph(rand);

    console.log(`Created collaborative edit: ${nodes.length} nodes, ${edges.length} edges`);

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = 'linear-gradient(135deg, #0a0a1a 0%, #1a0a1a 50%, #0a1a1a 100%)';
    }

    const panel = document.createElement('div');
    panel.id = 'collab-panel';
    panel.style.cssText = `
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

    const activeUsers = USER_COLORS.slice(0, 3 + Math.floor(rand() * 3));

    panel.innerHTML = `
        <div style="font-weight: bold; color: #4ecdc4; margin-bottom: 12px; font-size: 13px; display: flex; justify-content: space-between; align-items: center;">
            <span>Collaborative Editing</span>
            <span id="live-indicator" style="color: #4ecdc4; animation: pulse 1s infinite;">● LIVE</span>
        </div>
        <style>
            @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
        </style>
        <div style="margin-bottom: 12px;">
            <div style="color: #888; margin-bottom: 6px; font-size: 10px;">Active Collaborators:</div>
            ${activeUsers
                .map(
                    (user) => `
                <div style="display: flex; align-items: center; gap: 8px; margin: 3px 0;">
                    <div style="width: 10px; height: 10px; border-radius: 50%; background: #${user.color.toString(16).padStart(6, '0')}; box-shadow: 0 0 6px #${user.color.toString(16).padStart(6, '0')}"></div>
                    <span>${user.name}</span>
                    <span style="color: #888; font-size: 10px; margin-left: auto;">editing</span>
                </div>
            `,
                )
                .join('')}
        </div>
        <div style="border-top: 1px solid #333; padding-top: 8px; margin-bottom: 8px;">
            <div style="color: #888; margin-bottom: 6px; font-size: 10px;">Recent Activity:</div>
            <div id="activity-log" style="max-height: 150px; overflow-y: auto; font-size: 10px;">
                ${[
                    { user: 'Alice', action: 'created', target: 'fn process', time: '2 min ago' },
                    {
                        user: 'Bob',
                        action: 'modified',
                        target: 'class DataProcessor',
                        time: '1 min ago',
                    },
                    {
                        user: 'Carol',
                        action: 'added test',
                        target: 'test process',
                        time: '30 sec ago',
                    },
                    {
                        user: 'Dave',
                        action: 'commented',
                        target: 'interface Processable',
                        time: '15 sec ago',
                    },
                    {
                        user: 'Eve',
                        action: 'refactored',
                        target: 'api /process',
                        time: '5 sec ago',
                    },
                ]
                    .map(
                        (a) => `
                    <div style="margin: 3px 0; padding: 3px; background: rgba(255,255,255,0.02); border-radius: 3px;">
                        <span style="color: #${
                            USER_COLORS.find((u) => u.name === a.user)
                                ?.color.toString(16)
                                .padStart(6, '0') || '888'
                        }">${a.user}</span>
                        <span style="color: #888;"> ${a.action} </span>
                        <span style="color: #4ecdc4">${a.target}</span>
                        <span style="color: #666; float: right;">${a.time}</span>
                    </div>
                `,
                    )
                    .join('')}
            </div>
        </div>
        <div style="display: flex; gap: 8px;">
            <button id="simulate-edit" style="flex: 1; padding: 6px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">Simulate Edit</button>
            <button id="add-comment" style="flex: 1; padding: 6px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">Add Comment</button>
        </div>
        <div style="margin-top: 12px; padding-top: 8px; border-top: 1px solid #333; font-size: 10px; color: #888;">
            <div>Nodes: ${NODE_TEMPLATES.length} | Edges: ${edges.length}</div>
            <div>Active Users: ${activeUsers.length}</div>
            <div id="conflict-count">Conflicts: 0</div>
        </div>
    `;
    document.body.appendChild(panel);

    let conflictCount = 0;
    let animationTime = 0;

    function simulateActivity() {
        const actions = [
            { user: 'Alice', action: 'edited', target: 'fn process', color: USER_COLORS[0].color },
            { user: 'Bob', action: 'added', target: 'test case', color: USER_COLORS[1].color },
            {
                user: 'Carol',
                action: 'refactored',
                target: 'class DataProcessor',
                color: USER_COLORS[2].color,
            },
            {
                user: 'Dave',
                action: 'commented',
                target: 'interface Processable',
                color: USER_COLORS[3].color,
            },
            {
                user: 'Eve',
                action: 'reviewed',
                target: 'api /process',
                color: USER_COLORS[4].color,
            },
        ];

        const action = actions[Math.floor(Math.random() * actions.length)];
        const log = document.getElementById('activity-log');
        if (log) {
            const entry = document.createElement('div');
            entry.style.cssText =
                'margin: 3px 0; padding: 3px; background: rgba(255,255,255,0.02); border-radius: 3px; animation: slideIn 0.3s ease;';
            entry.innerHTML = `
                <span style="color: #${action.color.toString(16).padStart(6, '0')}">${action.user}</span>
                <span style="color: #888;"> ${action.action} </span>
                <span style="color: #4ecdc4">${action.target}</span>
                <span style="color: #666; float: right;">just now</span>
            `;
            log.insertBefore(entry, log.firstChild);
            while (log.children.length > 10) log.removeChild(log.lastChild!);
        }

        if (Math.random() < 0.1) {
            conflictCount++;
            const conflictEl = document.getElementById('conflict-count');
            if (conflictEl) conflictEl.textContent = `Conflicts: ${conflictCount}`;

            setTimeout(
                () => {
                    conflictCount = Math.max(0, conflictCount - 1);
                    if (conflictEl) conflictEl.textContent = `Conflicts: ${conflictCount}`;
                },
                3000 + Math.random() * 5000,
            );
        }
    }

    function animateCursors() {
        animationTime += 0.02;

        nodes.forEach((node) => {
            const meta = node.data.metadata || {};

            if (meta.isCursor) {
                const targetNode = nodes.find((n) => n.id === meta.targetNode);
                if (targetNode) {
                    const dx = targetNode.position[0] - node.position[0];
                    const dy = targetNode.position[1] - node.position[1];
                    const dz = targetNode.position[2] - node.position[2];
                    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

                    if (dist > 5) {
                        node.position[0] += dx * 0.02;
                        node.position[1] += dy * 0.02;
                        node.position[2] += dz * 0.02;
                    } else {
                        meta.targetNode = `node-${Math.floor(Math.random() * NODE_TEMPLATES.length)}`;
                    }

                    node.position[1] +=
                        Math.sin(animationTime * 3 + meta.userId.charCodeAt(0)) * 0.5;
                }
            }

            if (meta.isSelection) {
                const targetNode = nodes.find((n) => n.id === meta.targetNode);
                if (targetNode) {
                    const angle = animationTime + meta.userId.charCodeAt(0);
                    const radius = 30;
                    node.position[0] = targetNode.position[0] + Math.cos(angle) * radius;
                    node.position[2] = targetNode.position[2] + Math.sin(angle) * radius;
                    node.position[1] = targetNode.position[1] + Math.sin(animationTime * 2) * 5;
                }
            }
        });

        edges.forEach((edge) => {
            if (edge.data?.metadata?.isSelectionLink) {
                edge.data.flowSpeed = 1 + Math.sin(animationTime * 3) * 0.5;
            }
        });

        requestAnimationFrame(animateCursors);
    }
    animateCursors();

    setInterval(simulateActivity, 2000 + Math.random() * 3000);

    document.getElementById('simulate-edit')?.addEventListener('click', () => {
        const user = activeUsers[Math.floor(Math.random() * activeUsers.length)];
        const targetNode = nodes[Math.floor(Math.random() * NODE_TEMPLATES.length)];
        targetNode.data.version = (targetNode.data.version || 1) + 1;
        targetNode.data.lastEditor = user.id;
        targetNode.data.lastEditTime = Date.now();

        const html = targetNode.data.html?.replace(/v\d+/, `v${targetNode.data.version}`);
        if (html) targetNode.data.html = html;
    });

    document.getElementById('add-comment')?.addEventListener('click', () => {
        const user = activeUsers[Math.floor(Math.random() * activeUsers.length)];
        const log = document.getElementById('activity-log');
        if (log) {
            const entry = document.createElement('div');
            entry.style.cssText =
                'margin: 3px 0; padding: 3px; background: rgba(255,255,255,0.02); border-radius: 3px;';
            entry.innerHTML = `
                <span style="color: #${user.color.toString(16).padStart(6, '0')}">${user.name}</span>
                <span style="color: #888;"> commented on </span>
                <span style="color: #4ecdc4">node-${Math.floor(Math.random() * NODE_TEMPLATES.length)}</span>
                <span style="color: #666; float: right;">just now</span>
            `;
            log.insertBefore(entry, log.firstChild);
        }
    });

    return graph;
}
