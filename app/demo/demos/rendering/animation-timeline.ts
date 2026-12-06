import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface TimelineNode {
    id: string;
    type: 'ShapeNode' | 'HtmlNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        label?: string;
        tracks?: AnimationTrack[];
        currentTime?: number;
        duration?: number;
        isPlaying?: boolean;
        metadata?: Record<string, unknown>;
        html?: string;
    };
}

interface TimelineEdge {
    id: string;
    source: string;
    target: string;
    type: 'CurvedEdge' | 'FlowEdge';
    data?: {
        color?: number;
        thickness?: number;
        metadata?: Record<string, unknown>;
    };
}

interface AnimationTrack {
    id: string;
    name: string;
    targetProperty: string;
    targetNodeId?: string;
    keyframes: Keyframe[];
    interpolation: 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'cubic-bezier';
    easingParams?: [number, number, number, number];
    enabled: boolean;
}

interface Keyframe {
    time: number;
    value: any;
    easing?: string;
}

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createKeyframes(
    startTime: number,
    endTime: number,
    startValue: any,
    endValue: any,
    count: number,
    easing: 'linear' | 'ease' | 'bounce' | 'elastic' = 'ease',
): Keyframe[] {
    const keyframes: Keyframe[] = [];
    for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const time = startTime + t * (endTime - startTime);
        let value: any;

        if (typeof startValue === 'number' && typeof endValue === 'number') {
            let easedT = t;
            switch (easing) {
                case 'ease':
                    easedT = t * t * (3 - 2 * t);
                    break;
                case 'bounce':
                    easedT = 1 - Math.pow(2, -10 * t) * Math.cos(t * 20 * Math.PI);
                    break;
                case 'elastic':
                    easedT = Math.pow(2, -10 * t) * Math.sin((t - 0.1) * 5 * Math.PI) + 1;
                    break;
            }
            value = startValue + (endValue - startValue) * easedT;
        } else if (Array.isArray(startValue) && Array.isArray(endValue)) {
            value = startValue.map((v, i) => v + (endValue[i] - v) * t);
        } else {
            value = t < 0.5 ? startValue : endValue;
        }

        keyframes.push({ time, value });
    }
    return keyframes;
}

function createAnimationTracks(rand: () => number, nodeId: string): AnimationTrack[] {
    const tracks: AnimationTrack[] = [];
    const duration = 10;
    const trackCount = 3 + Math.floor(rand() * 3);

    const properties = [
        { name: 'Position X', property: 'position[0]', start: -200, end: 200 },
        { name: 'Position Y', property: 'position[1]', start: -100, end: 100 },
        { name: 'Position Z', property: 'position[2]', start: -200, end: 200 },
        { name: 'Scale', property: 'size', start: 5, end: 30 },
        { name: 'Rotation X', property: 'rotation[0]', start: 0, end: Math.PI * 2 },
        { name: 'Rotation Y', property: 'rotation[1]', start: 0, end: Math.PI * 2 },
        { name: 'Color Hue', property: 'colorHue', start: 0, end: 360 },
        { name: 'Opacity', property: 'opacity', start: 0.2, end: 1 },
    ];

    for (let i = 0; i < trackCount; i++) {
        const prop = properties[Math.floor(rand() * properties.length)];
        const keyframeCount = 3 + Math.floor(rand() * 5);
        const easing = ['linear', 'ease', 'bounce', 'elastic'][Math.floor(rand() * 4)] as any;

        tracks.push({
            id: `track-${nodeId}-${i}`,
            name: prop.name,
            targetProperty: prop.property,
            targetNodeId: nodeId,
            keyframes: createKeyframes(0, duration, prop.start, prop.end, keyframeCount, easing),
            interpolation: easing === 'linear' ? 'linear' : 'ease-in-out',
            easingParams: easing === 'cubic-bezier' ? [0.42, 0, 0.58, 1] : undefined,
            enabled: true,
        });
    }

    return tracks;
}

function evaluateTrack(track: AnimationTrack, time: number): any {
    if (!track.enabled || track.keyframes.length === 0) return null;

    const kfs = track.keyframes;
    if (time <= kfs[0].time) return kfs[0].value;
    if (time >= kfs[kfs.length - 1].time) return kfs[kfs.length - 1].value;

    for (let i = 0; i < kfs.length - 1; i++) {
        if (time >= kfs[i].time && time <= kfs[i + 1].time) {
            const t = (time - kfs[i].time) / (kfs[i + 1].time - kfs[i].time);
            let easedT = t;

            switch (track.interpolation) {
                case 'ease':
                    easedT = t * t * (3 - 2 * t);
                    break;
                case 'ease-in':
                    easedT = t * t;
                    break;
                case 'ease-out':
                    easedT = 1 - (1 - t) * (1 - t);
                    break;
                case 'ease-in-out':
                    easedT = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
                    break;
                case 'cubic-bezier':
                    if (track.easingParams) {
                        const [x1, y1, x2, y2] = track.easingParams;
                        easedT = cubicBezier(t, x1, y1, x2, y2);
                    }
                    break;
            }

            const v0 = kfs[i].value;
            const v1 = kfs[i + 1].value;

            if (typeof v0 === 'number' && typeof v1 === 'number') {
                return v0 + (v1 - v0) * easedT;
            } else if (Array.isArray(v0) && Array.isArray(v1)) {
                return v0.map((val, idx) => val + (v1[idx] - val) * easedT);
            }
            return easedT < 0.5 ? v0 : v1;
        }
    }
    return kfs[kfs.length - 1].value;
}

function cubicBezier(t: number, x1: number, y1: number, x2: number, y2: number): number {
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * y1;
    const by = 3 * (y2 - y1) - cy;
    const ay = 1 - cy - by;

    const sampleCurveX = (t: number) => ((ax * t + bx) * t + cx) * t;
    const sampleCurveY = (t: number) => ((ay * t + by) * t + cy) * t;
    const sampleCurveDerivativeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

    let tGuess = t;
    for (let i = 0; i < 8; i++) {
        const x = sampleCurveX(tGuess) - t;
        if (Math.abs(x) < 1e-6) break;
        const dx = sampleCurveDerivativeX(tGuess);
        if (dx === 0) break;
        tGuess -= x / dx;
    }
    return sampleCurveY(tGuess);
}

export default async function animationTimelineDemo(): Promise<SpaceGraph> {
    const rand = seededRandom(98765);
    const nodes: TimelineNode[] = [];
    const edges: TimelineEdge[] = [];

    const trackNodes = 8;
    const radius = 300;

    for (let i = 0; i < trackNodes; i++) {
        const angle = (i / trackNodes) * Math.PI * 2;
        const x = radius * Math.cos(angle);
        const z = radius * Math.sin(angle);
        const y = (rand() - 0.5) * 100;

        const tracks = createAnimationTracks(rand, `node-${i}`);
        const duration = 10;

        const html = `
            <div style="
                font-family: 'JetBrains Mono', monospace;
                font-size: 10px;
                color: #fff;
                background: rgba(0,0,0,0.9);
                border: 2px solid #4ecdc4;
                border-radius: 6px;
                padding: 8px 12px;
                min-width: 180px;
                max-height: 300px;
                overflow-y: auto;
            ">
                <div style="font-weight: bold; color: #4ecdc4; margin-bottom: 8px;">ANIMATION TRACKS</div>
                <div style="color: #888; font-size: 9px; margin-bottom: 4px;">Duration: ${duration}s</div>
                <div style="color: #888; font-size: 9px; margin-bottom: 8px;">Tracks: ${tracks.length}</div>
                ${tracks
                    .map(
                        (track) => `
                    <div style="margin: 4px 0; padding: 4px; background: rgba(255,255,255,0.05); border-radius: 3px; font-size: 9px;">
                        <div style="display: flex; justify-content: space-between;">
                            <span style="color: #ffe66d;">${track.name}</span>
                            <span style="color: ${track.enabled ? '#4ecdc4' : '#ff6b6b'}">${track.enabled ? '▶' : '⏸'}</span>
                        </div>
                        <div style="color: #888;">${track.keyframes.length} keyframes • ${track.interpolation}</div>
                    </div>
                `,
                    )
                    .join('')}
            </div>
        `;

        nodes.push({
            id: `node-${i}`,
            type: 'HtmlNode',
            position: [x, y, z],
            data: {
                shape: 'sphere',
                color: 0x4ecdc4,
                size: 20,
                label: `Timeline ${i}`,
                tracks,
                currentTime: 0,
                duration,
                isPlaying: true,
                html,
                metadata: {
                    isTimelineNode: true,
                    trackCount: tracks.length,
                },
            },
        });
    }

    const controllerNode: TimelineNode = {
        id: 'timeline-controller',
        type: 'HtmlNode',
        position: [0, 0, 0],
        data: {
            shape: 'box',
            color: 0xff6b6b,
            size: 40,
            label: 'CONTROLLER',
            tracks: [],
            currentTime: 0,
            duration: 10,
            isPlaying: true,
            html: `
                <div style="
                    font-family: 'JetBrains Mono', monospace;
                    font-size: 11px;
                    color: #fff;
                    background: rgba(0,0,0,0.95);
                    border: 2px solid #ff6b6b;
                    border-radius: 8px;
                    padding: 12px;
                    min-width: 200px;
                ">
                    <div style="font-weight: bold; color: #ff6b6b; margin-bottom: 8px;">MASTER TIMELINE</div>
                    <div style="color: #888; font-size: 10px;">Controls all child timelines</div>
                </div>
            `,
            metadata: { isController: true },
        },
    };
    nodes.push(controllerNode);

    for (let i = 0; i < trackNodes; i++) {
        edges.push({
            id: `edge-controller-${i}`,
            source: 'timeline-controller',
            target: `node-${i}`,
            type: 'FlowEdge',
            data: {
                color: 0x4ecdc4,
                thickness: 1.5,
                flowSpeed: 0.5,
                metadata: { isTimelineLink: true },
            },
        });
    }

    for (let i = 0; i < trackNodes; i++) {
        const next = (i + 1) % trackNodes;
        if (rand() > 0.5) {
            edges.push({
                id: `edge-${i}-${next}`,
                source: `node-${i}`,
                target: `node-${next}`,
                type: 'CurvedEdge',
                data: {
                    color: 0x666666,
                    thickness: 0.5,
                    metadata: { isSyncLink: true },
                },
            });
        }
    }

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = 'linear-gradient(135deg, #0a0a1a 0%, #1a0a2a 100%)';
    }

    const panel = document.createElement('div');
    panel.id = 'timeline-panel';
    panel.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 20px;
        right: 20px;
        max-width: 1000px;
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

    panel.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <span style="font-weight: bold; color: #4ecdc4; font-size: 13px;">Animation Timeline System</span>
            <div style="display: flex; align-items: center; gap: 16px;">
                <span style="color: #888; font-size: 10px;">Time:</span>
                <span id="current-time" style="font-weight: bold; color: #ffe66d; font-family: monospace;">0.00s</span>
                <span style="color: #888;">/</span>
                <span id="duration" style="color: #888;">10.00s</span>
            </div>
        </div>
        <div style="margin-bottom: 12px;">
            <input id="timeline-slider" type="range" min="0" max="10" step="0.01" value="0" style="width: 100%; accent-color: #4ecdc4;">
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
            <button id="btn-play" style="padding: 8px 16px; background: #4ecdc4; border: none; color: #000; border-radius: 4px; cursor: pointer; font-weight: bold;">▶ Play</button>
            <button id="btn-pause" style="padding: 8px 16px; background: #ffe66d; border: none; color: #000; border-radius: 4px; cursor: pointer;">⏸ Pause</button>
            <button id="btn-stop" style="padding: 8px 16px; background: #ff6b6b; border: none; color: #fff; border-radius: 4px; cursor: pointer;">⏹ Stop</button>
            <button id="btn-loop" style="padding: 8px 16px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">🔁 Loop</button>
            <label style="display: flex; align-items: center; gap: 6px; padding: 8px 16px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">
                <input type="checkbox" id="chk-sync" checked> <span>Sync All</span>
            </label>
            <label style="display: flex; align-items: center; gap: 6px; padding: 8px 16px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">
                <input type="checkbox" id="chk-trails" checked> <span>Show Trails</span>
            </label>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
            <label style="display: flex; align-items: center; gap: 6px; padding: 6px 12px; background: #222; border: 1px solid #444; color: #fff; border-radius: 4px; cursor: pointer;">
                <input type="radio" name="speed" value="0.25" ${0.25 === 1 ? 'checked' : ''}> 0.25x
            </label>
            <label style="display: flex; align-items: center; gap: 6px; padding: 6px 12px; background: #222; border: 1px solid #444; color: #fff; border-radius: 4px; cursor: pointer;">
                <input type="radio" name="speed" value="0.5" ${0.5 === 1 ? 'checked' : ''}> 0.5x
            </label>
            <label style="display: flex; align-items: center; gap: 6px; padding: 6px 12px; background: #4ecdc4; border: none; color: #000; border-radius: 4px; cursor: pointer;">
                <input type="radio" name="speed" value="1" checked> 1x
            </label>
            <label style="display: flex; align-items: center; gap: 6px; padding: 6px 12px; background: #222; border: 1px solid #444; color: #fff; border-radius: 4px; cursor: pointer;">
                <input type="radio" name="speed" value="2"> 2x
            </label>
            <label style="display: flex; align-items: center; gap: 6px; padding: 6px 12px; background: #222; border: 1px solid #444; color: #fff; border-radius: 4px; cursor: pointer;">
                <input type="radio" name="speed" value="4"> 4x
            </label>
        </div>
        <div style="border-top: 1px solid #333; padding-top: 8px; font-size: 10px; color: #888;">
            <div>Nodes: ${trackNodes} animated + 1 controller | Tracks per node: 3-5 | Total tracks: ~${trackNodes * 4}</div>
            <div id="stats">FPS: -- | Active: -- | Evaluated: --</div>
        </div>
    `;
    document.body.appendChild(panel);

    let currentTime = 0;
    let isPlaying = true;
    let isLooping = true;
    let speed = 1;
    let syncAll = true;
    let showTrails = true;
    let lastFrameTime = performance.now();
    let frameCount = 0;
    let evaluatedTracks = 0;
    let animationTime = 0;

    const trailHistory: Map<string, Array<[number, number, number]>> = new Map();

    function setupControls() {
        const slider = document.getElementById('timeline-slider') as HTMLInputElement;
        slider?.addEventListener('input', () => {
            currentTime = parseFloat(slider.value);
            updateAllNodes(currentTime);
        });

        document.getElementById('btn-play')?.addEventListener('click', () => {
            isPlaying = true;
            lastFrameTime = performance.now();
        });
        document.getElementById('btn-pause')?.addEventListener('click', () => {
            isPlaying = false;
        });
        document.getElementById('btn-stop')?.addEventListener('click', () => {
            isPlaying = false;
            currentTime = 0;
            slider.value = '0';
            updateAllNodes(0);
        });
        document.getElementById('btn-loop')?.addEventListener('click', () => {
            isLooping = !isLooping;
            const btn = document.getElementById('btn-loop');
            if (btn) btn.style.background = isLooping ? '#4ecdc4' : '#333';
        });

        document.getElementById('chk-sync')?.addEventListener('change', (e) => {
            syncAll = (e.target as HTMLInputElement).checked;
        });
        document.getElementById('chk-trails')?.addEventListener('change', (e) => {
            showTrails = (e.target as HTMLInputElement).checked;
            if (!showTrails) trailHistory.clear();
        });

        document.querySelectorAll('input[name="speed"]').forEach((radio) => {
            radio.addEventListener('change', (e) => {
                speed = parseFloat((e.target as HTMLInputElement).value);
                document.querySelectorAll('input[name="speed"]').forEach((r) => {
                    const label = r.closest('label');
                    if (label) label.style.background = r.checked ? '#4ecdc4' : '#222';
                    label.style.color = r.checked ? '#000' : '#fff';
                });
            });
        });
    }
    setupControls();

    function updateAllNodes(time: number) {
        evaluatedTracks = 0;
        const clampedTime = Math.min(time, 10);

        nodes.forEach((node) => {
            if (node.data.metadata?.isController) return;
            if (!syncAll && !node.data.isPlaying) return;

            node.data.currentTime = clampedTime;

            if (node.data.tracks) {
                node.data.tracks.forEach((track) => {
                    const value = evaluateTrack(track, clampedTime);
                    evaluatedTracks++;

                    if (track.targetProperty === 'position[0]') {
                        node.position[0] = value;
                    } else if (track.targetProperty === 'position[1]') {
                        node.position[1] = value;
                    } else if (track.targetProperty === 'position[2]') {
                        node.position[2] = value;
                    } else if (track.targetProperty === 'size') {
                        node.data.size = value;
                    } else if (track.targetProperty === 'colorHue') {
                        const hue = value / 360;
                        const rgb = hslToRgb(hue, 0.8, 0.6);
                        node.data.color =
                            (Math.floor(rgb.r * 255) << 16) |
                            (Math.floor(rgb.g * 255) << 8) |
                            Math.floor(rgb.b * 255);
                    }
                });
            }

            if (showTrails) {
                const history = trailHistory.get(node.id) || [];
                history.push([...node.position] as [number, number, number]);
                if (history.length > 50) history.shift();
                trailHistory.set(node.id, history);
            }
        });

        const slider = document.getElementById('timeline-slider') as HTMLInputElement;
        if (slider) slider.value = clampedTime.toFixed(2);

        const timeEl = document.getElementById('current-time');
        if (timeEl) timeEl.textContent = clampedTime.toFixed(2) + 's';
    }

    function hslToRgb(h: number, s: number, l: number) {
        const hue2rgb = (p: number, q: number, t: number) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        return { r: hue2rgb(p, q, h + 1 / 3), g: hue2rgb(p, q, h), b: hue2rgb(p, q, h - 1 / 3) };
    }

    function animateTimeline() {
        const now = performance.now();
        const delta = (now - lastFrameTime) / 1000;
        lastFrameTime = now;

        frameCount++;
        if (frameCount % 30 === 0) {
            const fps = Math.round(30 / (delta * 30));
            const active = nodes.filter(
                (n) => n.data.isPlaying && !n.data.metadata?.isController,
            ).length;
            const statsEl = document.getElementById('stats');
            if (statsEl)
                statsEl.textContent = `FPS: ${fps} | Active: ${active} | Evaluated: ${evaluatedTracks}/frame`;
        }

        if (isPlaying) {
            currentTime += delta * speed;
            if (currentTime >= 10) {
                if (isLooping) {
                    currentTime = 0;
                    trailHistory.clear();
                } else {
                    currentTime = 10;
                    isPlaying = false;
                    const playBtn = document.getElementById('btn-play');
                    const pauseBtn = document.getElementById('btn-pause');
                    if (playBtn) playBtn.style.display = 'inline-block';
                    if (pauseBtn) pauseBtn.style.display = 'none';
                }
            }
            updateAllNodes(currentTime);
        }

        animationTime += 0.016;

        edges.forEach((edge) => {
            if (edge.data?.metadata?.isTimelineLink) {
                edge.data.flowSpeed = 0.5 + Math.sin(animationTime * 2) * 0.3;
            }
        });

        requestAnimationFrame(animateTimeline);
    }
    animateTimeline();

    return graph;
}
