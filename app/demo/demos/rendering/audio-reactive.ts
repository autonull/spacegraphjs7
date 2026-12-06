import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface AudioNode {
    id: string;
    type: 'ShapeNode' | 'InstancedNode' | 'MeterNode' | 'ChartNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        bandIndex?: number;
        frequency?: number;
        amplitude?: number;
        smoothedAmplitude?: number;
        peakAmplitude?: number;
        nodeType?: 'bar' | 'wave' | 'circle' | 'particle' | 'meter';
        metadata?: Record<string, unknown>;
    };
}

interface AudioEdge {
    id: string;
    source: string;
    target: string;
    type: 'FlowEdge' | 'CurvedEdge' | 'Wire';
    data?: {
        color?: number;
        thickness?: number;
        flowSpeed?: number;
        metadata?: Record<string, unknown>;
    };
}

const BAND_COLORS = [
    0xff0000, 0xff4400, 0xff8800, 0xffcc00, 0xffff00, 0x88ff00, 0x44ff00, 0x00ff44, 0x00ff88,
    0x00ffcc, 0x00ffff, 0x00ccff, 0x0088ff, 0x0044ff, 0x0000ff, 0x4400ff, 0x8800ff, 0xcc00ff,
    0xff00ff, 0xff00cc, 0xff0088, 0xff0044, 0xff0000, 0xff4444, 0xff8888, 0xffcccc, 0xffffcc,
    0xccffcc, 0xccccff, 0xffccff,
];

const VISUALIZER_MODES = ['bars', 'wave', 'circle', 'particle-field', '3d-landscape'] as const;
type VisualizerMode = (typeof VISUALIZER_MODES)[number];

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function generateAudioData(bandCount: number, time: number): Float32Array {
    const data = new Float32Array(bandCount);
    for (let i = 0; i < bandCount; i++) {
        const freq = (i + 1) / bandCount;
        let amplitude = 0;

        amplitude += Math.sin(time * 2 + freq * 10) * 0.3;
        amplitude += Math.sin(time * 3.7 + freq * 15) * 0.2;
        amplitude += Math.sin(time * 5.1 + freq * 7) * 0.15;
        amplitude += Math.sin(time * 1.3 + freq * 20) * 0.1;

        const beat = Math.sin(time * 1.5) > 0.7 ? 1 : 0;
        amplitude += beat * (0.5 + Math.random() * 0.5) * Math.exp(-freq * 5);

        amplitude += (Math.random() - 0.5) * 0.1;

        data[i] = Math.max(0, Math.min(1, amplitude * 1.5));
    }
    return data;
}

function createAudioVisualizer(
    mode: VisualizerMode,
    bandCount: number,
    rand: () => number,
): { nodes: AudioNode[]; edges: AudioEdge[] } {
    const nodes: AudioNode[] = [];
    const edges: AudioEdge[] = [];

    switch (mode) {
        case 'bars': {
            const barWidth = 2;
            const spacing = 3;
            const startX = -((bandCount - 1) * (barWidth + spacing)) / 2;

            for (let i = 0; i < bandCount; i++) {
                const x = startX + i * (barWidth + spacing);
                const freq = ((i + 1) / bandCount) * 22050;

                nodes.push({
                    id: `bar-${i}`,
                    type: 'ShapeNode',
                    position: [x, 0, 0],
                    data: {
                        shape: 'box',
                        color: BAND_COLORS[i % BAND_COLORS.length],
                        size: 1,
                        bandIndex: i,
                        frequency: freq,
                        amplitude: 0,
                        smoothedAmplitude: 0,
                        peakAmplitude: 0,
                        nodeType: 'bar',
                        metadata: { baseX: x, baseY: 0, baseZ: 0 },
                    },
                });
            }
            break;
        }

        case 'wave': {
            const wavePoints = 64;
            const radius = 200;

            for (let i = 0; i < wavePoints; i++) {
                const angle = (i / wavePoints) * Math.PI * 2;
                const x = radius * Math.cos(angle);
                const z = radius * Math.sin(angle);

                nodes.push({
                    id: `wave-${i}`,
                    type: 'ShapeNode',
                    position: [x, 0, z],
                    data: {
                        shape: 'sphere',
                        color: BAND_COLORS[i % BAND_COLORS.length],
                        size: 4,
                        bandIndex: Math.floor((i / wavePoints) * bandCount),
                        frequency: 0,
                        amplitude: 0,
                        smoothedAmplitude: 0,
                        peakAmplitude: 0,
                        nodeType: 'wave',
                        metadata: { baseAngle: angle, baseRadius: radius, baseY: 0 },
                    },
                });
            }

            for (let i = 0; i < wavePoints; i++) {
                edges.push({
                    id: `wave-edge-${i}`,
                    source: `wave-${i}`,
                    target: `wave-${(i + 1) % wavePoints}`,
                    type: 'Wire',
                    data: {
                        color: 0x444444,
                        thickness: 1,
                        flowSpeed: 0,
                        metadata: { isWaveConnection: true },
                    },
                });
            }
            break;
        }

        case 'circle': {
            const rings = 5;
            const pointsPerRing = 24;

            for (let r = 0; r < rings; r++) {
                const radius = 50 + r * 40;
                for (let i = 0; i < pointsPerRing; i++) {
                    const angle = (i / pointsPerRing) * Math.PI * 2;
                    const x = radius * Math.cos(angle);
                    const z = radius * Math.sin(angle);
                    const bandIndex = (r * pointsPerRing + i) % bandCount;

                    nodes.push({
                        id: `circle-${r}-${i}`,
                        type: 'ShapeNode',
                        position: [x, 0, z],
                        data: {
                            shape: 'sphere',
                            color: BAND_COLORS[bandIndex],
                            size: 3 + r,
                            bandIndex,
                            frequency: 0,
                            amplitude: 0,
                            smoothedAmplitude: 0,
                            peakAmplitude: 0,
                            nodeType: 'circle',
                            metadata: { baseRadius: radius, baseAngle: angle, ring: r },
                        },
                    });
                }
            }
            break;
        }

        case 'particle-field': {
            const particleCount = 500;
            for (let i = 0; i < particleCount; i++) {
                const theta = rand() * Math.PI * 2;
                const phi = Math.acos(2 * rand() - 1);
                const radius = 50 + rand() * 200;
                const x = radius * Math.sin(phi) * Math.cos(theta);
                const y = radius * Math.cos(phi);
                const z = radius * Math.sin(phi) * Math.sin(theta);

                nodes.push({
                    id: `particle-${i}`,
                    type: 'InstancedNode',
                    position: [x, y, z],
                    data: {
                        shape: 'sphere',
                        color: BAND_COLORS[Math.floor(rand() * BAND_COLORS.length)],
                        size: 1 + rand() * 2,
                        bandIndex: Math.floor(rand() * bandCount),
                        frequency: 0,
                        amplitude: 0,
                        smoothedAmplitude: 0,
                        peakAmplitude: 0,
                        nodeType: 'particle',
                        metadata: {
                            baseRadius: radius,
                            baseTheta: theta,
                            basePhi: phi,
                            phase: rand() * Math.PI * 2,
                        },
                    },
                });
            }
            break;
        }

        case '3d-landscape': {
            const gridSize = 32;
            const spacing = 15;

            for (let gz = 0; gz < gridSize; gz++) {
                for (let gx = 0; gx < gridSize; gx++) {
                    const x = (gx - gridSize / 2) * spacing;
                    const z = (gz - gridSize / 2) * spacing;
                    const bandIndex = (gz * gridSize + gx) % bandCount;

                    nodes.push({
                        id: `landscape-${gz}-${gx}`,
                        type: 'ShapeNode',
                        position: [x, 0, z],
                        data: {
                            shape: 'box',
                            color: BAND_COLORS[bandIndex],
                            size: 1,
                            bandIndex,
                            frequency: 0,
                            amplitude: 0,
                            smoothedAmplitude: 0,
                            peakAmplitude: 0,
                            nodeType: 'landscape',
                            metadata: { baseX: x, baseZ: z, gridX: gx, gridZ: gz },
                        },
                    });
                }
            }
            break;
        }
    }

    return { nodes, edges };
}

export default async function audioReactiveDemo(): Promise<SpaceGraph> {
    const BAND_COUNT = 32;
    const rand = seededRandom(440);

    let currentMode: VisualizerMode = 'bars';
    let modeIndex = 0;

    const { nodes, edges } = createAudioVisualizer(currentMode, BAND_COUNT, rand);

    console.log(
        `Created audio reactive (${currentMode}): ${nodes.length} nodes, ${edges.length} edges`,
    );

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = '#000000';
    }

    const smoothedData = new Float32Array(BAND_COUNT).fill(0);
    const peakData = new Float32Array(BAND_COUNT).fill(0);
    const peakDecay = new Float32Array(BAND_COUNT).fill(0);

    const controlPanel = document.createElement('div');
    controlPanel.id = 'audio-controls';
    controlPanel.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 20px;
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

    controlPanel.innerHTML = `
        <div style="font-weight: bold; color: #4ecdc4; margin-bottom: 12px; font-size: 13px;">Audio Reactive Visualizer</div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Mode</span>
                <select id="mode-select" style="background: #222; border: 1px solid #444; color: #fff; padding: 4px 8px; border-radius: 4px;">
                    ${VISUALIZER_MODES.map((m) => `<option value="${m}" ${m === currentMode ? 'selected' : ''}>${m}</option>`).join('')}
                </select>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Smoothing</span>
                <input id="smoothing" type="range" min="0" max="0.99" step="0.01" value="0.8" style="width: 100px;">
                <span id="smoothing-val">0.80</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Sensitivity</span>
                <input id="sensitivity" type="range" min="0.1" max="5" step="0.1" value="1.5" style="width: 100px;">
                <span id="sensitivity-val">1.5</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Peak Hold</span>
                <input id="peak-hold" type="range" min="0" max="0.99" step="0.01" value="0.95" style="width: 100px;">
                <span id="peak-val">0.95</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Rotation Speed</span>
                <input id="rotation" type="range" min="0" max="2" step="0.01" value="0.3" style="width: 100px;">
                <span id="rotation-val">0.30</span>
            </label>
        </div>
        <div style="display: flex; gap: 8px; margin-top: 12px;">
            <button id="randomize-btn" style="flex: 1; padding: 6px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">Randomize</button>
            <button id="beat-btn" style="flex: 1; padding: 6px; background: #ff6b6b; border: none; color: #fff; border-radius: 4px; cursor: pointer;">BEAT</button>
        </div>
        <div style="margin-top: 12px; padding-top: 8px; border-top: 1px solid #333; font-size: 10px; color: #888;">
            <div>Bands: ${BAND_COUNT} | Nodes: ${nodes.length}</div>
            <div id="audio-stats">RMS: 0.00 | Peak: 0.00</div>
        </div>
    `;
    document.body.appendChild(controlPanel);

    let smoothing = 0.8;
    let sensitivity = 1.5;
    let peakHold = 0.95;
    let rotationSpeed = 0.3;
    let beatTriggered = false;

    function setupControls() {
        const modeSelect = document.getElementById('mode-select') as HTMLSelectElement;
        modeSelect?.addEventListener('change', () => {
            currentMode = modeSelect.value as VisualizerMode;
            rebuildVisualizer();
        });

        const smoothingSlider = document.getElementById('smoothing') as HTMLInputElement;
        smoothingSlider?.addEventListener('input', () => {
            smoothing = parseFloat(smoothingSlider.value);
            document.getElementById('smoothing-val')!.textContent = smoothing.toFixed(2);
        });

        const sensitivitySlider = document.getElementById('sensitivity') as HTMLInputElement;
        sensitivitySlider?.addEventListener('input', () => {
            sensitivity = parseFloat(sensitivitySlider.value);
            document.getElementById('sensitivity-val')!.textContent = sensitivity.toFixed(1);
        });

        const peakSlider = document.getElementById('peak-hold') as HTMLInputElement;
        peakSlider?.addEventListener('input', () => {
            peakHold = parseFloat(peakSlider.value);
            document.getElementById('peak-val')!.textContent = peakHold.toFixed(2);
        });

        const rotationSlider = document.getElementById('rotation') as HTMLInputElement;
        rotationSlider?.addEventListener('input', () => {
            rotationSpeed = parseFloat(rotationSlider.value);
            document.getElementById('rotation-val')!.textContent = rotationSpeed.toFixed(2);
        });

        document.getElementById('randomize-btn')?.addEventListener('click', () => {
            modeIndex = (modeIndex + 1) % VISUALIZER_MODES.length;
            currentMode = VISUALIZER_MODES[modeIndex];
            if (modeSelect) modeSelect.value = currentMode;
            rebuildVisualizer();
        });

        document.getElementById('beat-btn')?.addEventListener('click', () => {
            beatTriggered = true;
        });
    }
    setupControls();

    let animationTime = 0;
    let lastRebuild = 0;

    function rebuildVisualizer() {
        nodes.length = 0;
        edges.length = 0;
        const newViz = createAudioVisualizer(currentMode, BAND_COUNT, seededRandom(Date.now()));
        nodes.push(...newViz.nodes);
        edges.push(...newViz.edges);
        lastRebuild = animationTime;
    }

    function animateAudio() {
        animationTime += 0.016;

        const audioData = generateAudioData(BAND_COUNT, animationTime);

        if (beatTriggered) {
            for (let i = 0; i < BAND_COUNT; i++) {
                audioData[i] = Math.min(1, audioData[i] + 0.5 * Math.exp(-i * 0.1));
            }
            beatTriggered = false;
        }

        let rms = 0;
        let peak = 0;

        for (let i = 0; i < BAND_COUNT; i++) {
            const raw = audioData[i] * sensitivity;
            smoothedData[i] = smoothedData[i] * smoothing + raw * (1 - smoothing);
            peakData[i] = Math.max(peakData[i] * peakHold, smoothedData[i]);
            rms += smoothedData[i] * smoothedData[i];
            peak = Math.max(peak, peakData[i]);
        }
        rms = Math.sqrt(rms / BAND_COUNT);

        nodes.forEach((node, index) => {
            const bandIndex = node.data.bandIndex ?? index % BAND_COUNT;
            const amp = smoothedData[bandIndex];
            const peakAmp = peakData[bandIndex];

            node.data.amplitude = amp;
            node.data.smoothedAmplitude = smoothedData[bandIndex];
            node.data.peakAmplitude = peakAmp;

            const baseColor = BAND_COLORS[bandIndex % BAND_COLORS.length];
            const intensity = Math.min(1, amp * 2);
            const r = ((baseColor >> 16) & 0xff) * (0.3 + intensity * 0.7);
            const g = ((baseColor >> 8) & 0xff) * (0.3 + intensity * 0.7);
            const b = (baseColor & 0xff) * (0.3 + intensity * 0.7);
            node.data.color = (Math.floor(r) << 16) | (Math.floor(g) << 8) | Math.floor(b);

            const meta = node.data.metadata || {};

            switch (currentMode) {
                case 'bars': {
                    const height = amp * 150;
                    node.position[1] = height / 2;
                    node.data.size = Math.max(0.5, 1 + amp * 3);
                    break;
                }
                case 'wave': {
                    const radius = meta.baseRadius + amp * 80;
                    const angle = meta.baseAngle + animationTime * rotationSpeed;
                    node.position[0] = radius * Math.cos(angle);
                    node.position[2] = radius * Math.sin(angle);
                    node.position[1] = Math.sin(angle * 4 + animationTime * 2) * amp * 30;
                    node.data.size = 4 + amp * 8;
                    break;
                }
                case 'circle': {
                    const radius = meta.baseRadius + amp * 50;
                    const angle =
                        meta.baseAngle +
                        animationTime * rotationSpeed * (meta.ring % 2 === 0 ? 1 : -1);
                    node.position[0] = radius * Math.cos(angle);
                    node.position[2] = radius * Math.sin(angle);
                    node.position[1] = Math.sin(animationTime * 3 + meta.ring) * amp * 20;
                    node.data.size = (3 + meta.ring) * (1 + amp);
                    break;
                }
                case 'particle-field': {
                    const radius = meta.baseRadius * (1 + amp * 0.5);
                    const theta = meta.baseTheta + animationTime * rotationSpeed * 0.5;
                    const phi = meta.basePhi + amp * 0.3;
                    node.position[0] = radius * Math.sin(phi) * Math.cos(theta);
                    node.position[1] =
                        radius * Math.cos(phi) +
                        Math.sin(animationTime * 2 + meta.phase) * amp * 20;
                    node.position[2] = radius * Math.sin(phi) * Math.sin(theta);
                    node.data.size = (1 + meta.baseRadius * 0.01) * (1 + amp * 2);
                    break;
                }
                case '3d-landscape': {
                    const height = amp * 100;
                    node.position[1] = height;
                    node.data.size = 1 + amp * 4;
                    break;
                }
            }
        });

        const statsEl = document.getElementById('audio-stats');
        if (statsEl) {
            statsEl.textContent = `RMS: ${rms.toFixed(3)} | Peak: ${peak.toFixed(3)}`;
        }

        requestAnimationFrame(animateAudio);
    }
    animateAudio();

    return graph;
}
