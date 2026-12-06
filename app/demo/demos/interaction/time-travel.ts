import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface TimeNode {
    id: string;
    type: 'ShapeNode' | 'HtmlNode' | 'ChartNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        timestamp?: number;
        timeIndex?: number;
        state?: 'past' | 'present' | 'future' | 'branch';
        label?: string;
        diff?: string;
        metadata?: Record<string, unknown>;
        html?: string;
    };
}

interface TimeEdge {
    id: string;
    source: string;
    target: string;
    type: 'CurvedEdge' | 'FlowEdge' | 'Wire';
    data?: {
        color?: number;
        thickness?: number;
        style?: 'solid' | 'dashed' | 'dotted';
        timeDirection?: 'forward' | 'backward' | 'bidirectional';
        metadata?: Record<string, unknown>;
    };
}

const TIME_COLORS = {
    past: 0x666666,
    present: 0x4ecdc4,
    future: 0xff6b6b,
    branch: 0xaa96da,
};

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createTimeTravelGraph(rand: () => number): { nodes: TimeNode[]; edges: TimeEdge[] } {
    const nodes: TimeNode[] = [];
    const edges: TimeEdge[] = [];

    const timelineLength = 20;
    const branchPoints = [5, 10, 15];
    const branchFactor = 3;

    const baseStates = [
        { label: 'init', type: 'init', color: 0x4ecdc4 },
        { label: 'add user', type: 'feature', color: 0xaa96da },
        { label: 'fix bug', type: 'fix', color: 0xff6b6b },
        { label: 'refactor', type: 'refactor', color: 0xffe66d },
        { label: 'add test', type: 'test', color: 0x95e1d3 },
        { label: 'deploy', type: 'deploy', color: 0xf38181 },
        { label: 'hotfix', type: 'fix', color: 0xff6b6b },
        { label: 'feature', type: 'feature', color: 0xaa96da },
        { label: 'cleanup', type: 'refactor', color: 0xffe66d },
        { label: 'optimize', type: 'perf', color: 0xfcbad3 },
    ];

    let nodeIndex = 0;

    function createNode(
        x: number,
        y: number,
        z: number,
        state: (typeof baseStates)[0],
        timeIndex: number,
        timelineState: 'past' | 'present' | 'future' | 'branch',
        branchId?: string,
    ) {
        const color = timelineState === 'branch' ? TIME_COLORS.branch : TIME_COLORS[timelineState];
        const isCurrent = timelineState === 'present';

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
                box-shadow: ${isCurrent ? `0 0 20px #${color.toString(16).padStart(6, '0')}80` : 'none'};
            ">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <span style="font-weight: bold; color: #${color.toString(16).padStart(6, '0')}">${state.label.toUpperCase()}</span>
                    <span style="font-size: 9px; color: #888;">t=${timeIndex}</span>
                </div>
                <div style="color: #888; font-size: 9px;">${state.type}</div>
                ${branchId ? `<div style="color: #${TIME_COLORS.branch.toString(16).padStart(6, '0')}; font-size: 9px; margin-top: 2px;">branch: ${branchId}</div>` : ''}
                ${isCurrent ? `<div style="color: #4ecdc4; font-size: 9px; margin-top: 2px;">▶ CURRENT</div>` : ''}
            </div>
        `;

        nodes.push({
            id: `node-${nodeIndex}`,
            type: 'HtmlNode',
            position: [x, y, z],
            data: {
                shape: 'box',
                color,
                size: isCurrent ? 30 : 20,
                label: state.label,
                timestamp: Date.now() - (timelineLength - timeIndex) * 3600000,
                timeIndex,
                state: timelineState,
                html,
                metadata: {
                    commitType: state.type,
                    branchId,
                    isCurrent,
                    diff: `+${(rand() * 50) | 0} -${(rand() * 30) | 0} lines`,
                    author: ['alice', 'bob', 'carol', 'dave'][Math.floor(rand() * 4)],
                },
            },
        });
        return nodeIndex++;
    }

    const mainTimelineY = 0;
    const branchOffsetY = 150;

    let prevNode = -1;
    for (let t = 0; t < timelineLength; t++) {
        const state = baseStates[t % baseStates.length];
        const x = (t - timelineLength / 2) * 80;
        const z = Math.sin(t * 0.5) * 50;

        let timelineState: 'past' | 'present' | 'future' = 'past';
        if (t === timelineLength - 1) timelineState = 'present';
        else if (t > timelineLength - 3) timelineState = 'future';

        const currentNode = createNode(x, mainTimelineY, z, state, t, timelineState);

        if (prevNode >= 0) {
            edges.push({
                id: `timeline-${prevNode}-${currentNode}`,
                source: `node-${prevNode}`,
                target: `node-${currentNode}`,
                type: 'FlowEdge',
                data: {
                    color: timelineState === 'present' ? TIME_COLORS.present : TIME_COLORS.past,
                    thickness: timelineState === 'present' ? 3 : 1.5,
                    flowSpeed: timelineState === 'present' ? 1 : 0.3,
                    timeDirection: 'forward',
                    metadata: { isMainTimeline: true },
                },
            });
        }
        prevNode = currentNode;

        if (branchPoints.includes(t)) {
            for (let b = 0; b < branchFactor; b++) {
                const branchId = `branch-${t}-${b}`;
                const branchX = x + (b - 1) * 120;
                const branchZ = z + 100;
                let branchPrev = currentNode;

                for (let bt = 1; bt <= 3; bt++) {
                    const branchState = baseStates[(t + bt) % baseStates.length];
                    const branchNode = createNode(
                        branchX + (bt - 1) * 60,
                        mainTimelineY + branchOffsetY * (b % 2 === 0 ? 1 : -1),
                        branchZ + bt * 40,
                        branchState,
                        t + bt,
                        'branch',
                        branchId,
                    );

                    edges.push({
                        id: `branch-${branchPrev}-${branchNode}`,
                        source: `node-${branchPrev}`,
                        target: `node-${branchNode}`,
                        type: 'CurvedEdge',
                        data: {
                            color: TIME_COLORS.branch,
                            thickness: 1.5,
                            style: 'dashed',
                            timeDirection: 'forward',
                            metadata: { isBranch: true, branchId },
                        },
                    });
                    branchPrev = branchNode;
                }

                edges.push({
                    id: `branch-origin-${currentNode}-${branchPrev}`,
                    source: `node-${currentNode}`,
                    target: `node-${branchPrev}`,
                    type: 'Wire',
                    data: {
                        color: TIME_COLORS.branch,
                        thickness: 1,
                        style: 'dotted',
                        metadata: { isBranchOrigin: true, branchId },
                    },
                });
            }
        }
    }

    for (let i = 0; i < 3; i++) {
        const futureState = baseStates[(timelineLength + i) % baseStates.length];
        const futureNode = createNode(
            (timelineLength - 1 + i) * 80,
            mainTimelineY,
            Math.sin((timelineLength + i) * 0.5) * 50,
            futureState,
            timelineLength + i,
            'future',
        );

        edges.push({
            id: `future-${prevNode}-${futureNode}`,
            source: `node-${prevNode}`,
            target: `node-${futureNode}`,
            type: 'FlowEdge',
            data: {
                color: TIME_COLORS.future,
                thickness: 2,
                flowSpeed: 0.5,
                timeDirection: 'forward',
                metadata: { isFuture: true, probability: 0.7 - i * 0.2 },
            },
        });
        prevNode = futureNode;
    }

    const headNode = nodes.find((n) => n.data.metadata?.isCurrent);
    if (headNode) {
        for (let i = 0; i < 5; i++) {
            const tagX = headNode.position[0] + (rand() - 0.5) * 200;
            const tagY = headNode.position[1] + 80 + i * 40;
            const tagZ = headNode.position[2] + (rand() - 0.5) * 200;

            nodes.push({
                id: `tag-${i}`,
                type: 'ShapeNode',
                position: [tagX, tagY, tagZ],
                data: {
                    shape: 'cone',
                    color: 0xffd3b6,
                    size: 10,
                    label: `tag v1.${i}`,
                    state: 'past',
                    metadata: {
                        isTag: true,
                        version: `v1.${i}`,
                        commitHash: Math.random().toString(36).substring(7),
                    },
                },
            });

            edges.push({
                id: `tag-link-${i}`,
                source: headNode.id,
                target: `tag-${i}`,
                type: 'Wire',
                data: {
                    color: 0xffd3b6,
                    thickness: 1,
                    style: 'dashed',
                    metadata: { isTagLink: true },
                },
            });
        }
    }

    return { nodes, edges };
}

export default async function timeTravelDemo(): Promise<SpaceGraph> {
    const rand = seededRandom(8675309);

    const { nodes, edges } = createTimeTravelGraph(rand);

    console.log(`Created time travel: ${nodes.length} nodes, ${edges.length} edges`);

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = 'linear-gradient(180deg, #0a0a1a 0%, #0a1a0a 50%, #1a0a0a 100%)';
    }

    const panel = document.createElement('div');
    panel.id = 'time-panel';
    panel.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 20px;
        right: 20px;
        max-width: 800px;
        margin: 0 auto;
        background: rgba(0, 0, 0, 0.95);
        color: #fff;
        padding: 15px;
        font-family: 'JetBrains Mono', monospace;
        font-size: 11px;
        border-radius: 8px;
        z-index: 1000;
        border: 1px solid #333;
    `;

    const currentTimeIndex = 19;
    const totalCommits = nodes.filter(
        (n) => !n.data.metadata?.isBranch && !n.data.metadata?.isFuture && !n.data.metadata?.isTag,
    ).length;

    panel.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <span style="font-weight: bold; color: #4ecdc4; font-size: 13px;">Time Travel Debugger</span>
            <div style="display: flex; gap: 8px; align-items: center;">
                <span style="color: #888; font-size: 10px;">Commit:</span>
                <span id="commit-info" style="color: #fff; font-weight: bold;">${currentTimeIndex}/${totalCommits - 1}</span>
            </div>
        </div>
        <div style="margin-bottom: 12px;">
            <input id="timeline-slider" type="range" min="0" max="${totalCommits - 1}" value="${currentTimeIndex}" style="width: 100%; accent-color: #4ecdc4;">
            <div style="display: flex; justify-content: space-between; font-size: 10px; color: #888; margin-top: 4px;">
                <span>t=0 (initial)</span>
                <span id="slider-time">t=${currentTimeIndex} (HEAD)</span>
                <span>t=${totalCommits - 1} (latest)</span>
            </div>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
            <button id="btn-first" style="padding: 6px 12px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">⏮ First</button>
            <button id="btn-prev" style="padding: 6px 12px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">◀ Prev</button>
            <button id="btn-play" style="padding: 6px 12px; background: #4ecdc4; border: none; color: #000; border-radius: 4px; cursor: pointer;">▶ Play</button>
            <button id="btn-next" style="padding: 6px 12px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">Next ▶</button>
            <button id="btn-last" style="padding: 6px 12px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">Last ⏭</button>
            <button id="btn-branches" style="padding: 6px 12px; background: #aa96da; border: none; color: #000; border-radius: 4px; cursor: pointer; margin-left: auto;">🌿 Branches</button>
        </div>
        <div style="display: flex; gap: 16px; flex-wrap: wrap; font-size: 10px; color: #888;">
            <div style="display: flex; align-items: center; gap: 4px;">
                <div style="width: 10px; height: 10px; border-radius: 50%; background: #${TIME_COLORS.past.toString(16).padStart(6, '0')}"></div>
                <span>Past</span>
            </div>
            <div style="display: flex; align-items: center; gap: 4px;">
                <div style="width: 10px; height: 10px; border-radius: 50%; background: #${TIME_COLORS.present.toString(16).padStart(6, '0')}; box-shadow: 0 0 8px #${TIME_COLORS.present.toString(16).padStart(6, '0')}"></div>
                <span>Present (HEAD)</span>
            </div>
            <div style="display: flex; align-items: center; gap: 4px;">
                <div style="width: 10px; height: 10px; border-radius: 50%; background: #${TIME_COLORS.future.toString(16).padStart(6, '0')}"></div>
                <span>Future (predicted)</span>
            </div>
            <div style="display: flex; align-items: center; gap: 4px;">
                <div style="width: 10px; height: 10px; border-radius: 50%; background: #${TIME_COLORS.branch.toString(16).padStart(6, '0')}"></div>
                <span>Branches</span>
            </div>
            <div style="display: flex; align-items: center; gap: 4px; margin-left: auto;">
                <div style="width: 10px; height: 10px; border-radius: 50%; background: #ffd3b6"></div>
                <span>Tags</span>
            </div>
        </div>
    `;
    document.body.appendChild(panel);

    let currentIndex = currentTimeIndex;
    let isPlaying = false;
    let playDirection = 1;
    let showBranches = true;
    let animationTime = 0;

    function updateTimeTravel(index: number) {
        currentIndex = Math.max(0, Math.min(totalCommits - 1, index));

        const slider = document.getElementById('timeline-slider') as HTMLInputElement;
        if (slider) slider.value = currentIndex.toString();

        const commitInfo = document.getElementById('commit-info');
        if (commitInfo) commitInfo.textContent = `${currentIndex}/${totalCommits - 1}`;

        const sliderTime = document.getElementById('slider-time');
        if (sliderTime)
            sliderTime.textContent =
                currentIndex === totalCommits - 1
                    ? `t=${currentIndex} (HEAD)`
                    : `t=${currentIndex}`;

        nodes.forEach((node) => {
            const meta = node.data.metadata || {};
            const timeIndex = node.data.timeIndex;

            if (timeIndex !== undefined && !meta.isBranch && !meta.isFuture && !meta.isTag) {
                if (timeIndex < currentIndex) {
                    node.data.state = 'past';
                    node.data.color = TIME_COLORS.past;
                    node.data.size = 20;
                } else if (timeIndex === currentIndex) {
                    node.data.state = 'present';
                    node.data.color = TIME_COLORS.present;
                    node.data.size = 30;
                } else {
                    node.data.state = 'future';
                    node.data.color = TIME_COLORS.future;
                    node.data.size = 20;
                }

                const isCurrent = timeIndex === currentIndex;
                const color = node.data.color.toString(16).padStart(6, '0');
                node.data.html = `
                    <div style="
                        font-family: 'JetBrains Mono', monospace;
                        font-size: 10px;
                        color: #fff;
                        background: rgba(0,0,0,0.9);
                        border: 2px solid #${color};
                        border-radius: 6px;
                        padding: 8px 12px;
                        min-width: 140px;
                        box-shadow: ${isCurrent ? `0 0 20px #${color}80` : 'none'};
                    ">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <span style="font-weight: bold; color: #${color}">${node.data.label?.toUpperCase()}</span>
                            <span style="font-size: 9px; color: #888;">t=${timeIndex}</span>
                        </div>
                        <div style="color: #888; font-size: 9px;">${meta.commitType}</div>
                        ${isCurrent ? `<div style="color: #4ecdc4; font-size: 9px; margin-top: 2px;">▶ CURRENT</div>` : ''}
                    </div>
                `;
            }

            if (meta.isBranch) {
                node.data.color = showBranches ? TIME_COLORS.branch : 0x222222;
                node.data.size = showBranches ? 18 : 2;
            }
            if (meta.isFuture) {
                node.data.color = TIME_COLORS.future;
                node.data.size = 20;
            }
            if (meta.isTag) {
                node.data.color = 0xffd3b6;
                node.data.size = 10;
            }
        });

        edges.forEach((edge) => {
            const meta = edge.data?.metadata || {};
            if (meta.isMainTimeline) {
                const sourceNode = nodes.find((n) => n.id === edge.source);
                const targetNode = nodes.find((n) => n.id === edge.target);
                const sourceTime = sourceNode?.data.timeIndex ?? 0;
                const targetTime = targetNode?.data.timeIndex ?? 0;

                if (targetTime <= currentIndex) {
                    edge.data.color = TIME_COLORS.present;
                    edge.data.thickness = 3;
                    edge.data.flowSpeed = 1;
                } else if (sourceTime < currentIndex && targetTime > currentIndex) {
                    edge.data.color = TIME_COLORS.future;
                    edge.data.thickness = 2;
                    edge.data.flowSpeed = 0.5;
                } else {
                    edge.data.color = TIME_COLORS.past;
                    edge.data.thickness = 1;
                    edge.data.flowSpeed = 0.1;
                }
            }
            if (meta.isBranch) {
                edge.data.color = showBranches ? TIME_COLORS.branch : 0x222222;
                edge.data.thickness = showBranches ? 1.5 : 0.5;
            }
        });
    }

    function setupControls() {
        const slider = document.getElementById('timeline-slider') as HTMLInputElement;
        slider?.addEventListener('input', () => {
            updateTimeTravel(parseInt(slider.value));
        });

        document.getElementById('btn-first')?.addEventListener('click', () => updateTimeTravel(0));
        document
            .getElementById('btn-prev')
            ?.addEventListener('click', () => updateTimeTravel(currentIndex - 1));
        document
            .getElementById('btn-next')
            ?.addEventListener('click', () => updateTimeTravel(currentIndex + 1));
        document
            .getElementById('btn-last')
            ?.addEventListener('click', () => updateTimeTravel(totalCommits - 1));

        const playBtn = document.getElementById('btn-play');
        playBtn?.addEventListener('click', () => {
            isPlaying = !isPlaying;
            if (playBtn) playBtn.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
            playBtn.style.background = isPlaying ? '#ff6b6b' : '#4ecdc4';
        });

        document.getElementById('btn-branches')?.addEventListener('click', () => {
            showBranches = !showBranches;
            const btn = document.getElementById('btn-branches');
            if (btn) btn.style.opacity = showBranches ? '1' : '0.5';
            updateTimeTravel(currentIndex);
        });
    }
    setupControls();

    function animateTimeTravel() {
        animationTime += 0.02;

        if (isPlaying) {
            currentIndex += playDirection;
            if (currentIndex >= totalCommits - 1) {
                currentIndex = totalCommits - 1;
                playDirection = -1;
            } else if (currentIndex <= 0) {
                currentIndex = 0;
                playDirection = 1;
            }
            updateTimeTravel(currentIndex);
        }

        nodes.forEach((node) => {
            const meta = node.data.metadata || {};
            if (meta.isCurrent) {
                node.data.size = 30 + Math.sin(animationTime * 3) * 2;
            }
            if (meta.isBranch) {
                node.position[1] += Math.sin(animationTime * 2 + node.position[0] * 0.01) * 0.3;
            }
            if (meta.isFuture) {
                node.data.size = 20 + Math.sin(animationTime * 4) * 3;
            }
            if (meta.isTag) {
                node.position[1] += Math.sin(animationTime * 1.5 + node.position[0] * 0.01) * 0.2;
            }
        });

        edges.forEach((edge) => {
            if (edge.data?.metadata?.isMainTimeline) {
                const sourceNode = nodes.find((n) => n.id === edge.source);
                const targetNode = nodes.find((n) => n.id === edge.target);
                if (sourceNode && targetNode) {
                    const sourceTime = sourceNode.data.timeIndex ?? 0;
                    const targetTime = targetNode.data.timeIndex ?? 0;
                    if (sourceTime < currentIndex && targetTime > currentIndex) {
                        edge.data.flowSpeed = 0.5 + Math.sin(animationTime * 2) * 0.3;
                    }
                }
            }
        });

        requestAnimationFrame(animateTimeTravel);
    }
    animateTimeTravel();

    updateTimeTravel(currentIndex);

    return graph;
}
