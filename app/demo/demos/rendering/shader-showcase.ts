import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface ShaderNode {
    id: string;
    type: 'ShapeNode' | 'CustomShaderNode' | 'TexturedMeshNode';
    position: [number, number, number];
    data: {
        shape?: string;
        color?: number;
        size?: number;
        shaderType?:
            'pulse' | 'wave' | 'noise' | 'hologram' | 'plasma' | 'crystal' | 'nebula' | 'grid';
        parameters?: Record<string, number>;
        textureUrl?: string;
        animationSpeed?: number;
        metadata?: Record<string, unknown>;
    };
}

interface ShaderEdge {
    id: string;
    source: string;
    target: string;
    type: 'FlowEdge' | 'CurvedEdge' | 'Wire' | 'AnimatedEdge';
    data?: {
        color?: number;
        thickness?: number;
        flowSpeed?: number;
        shaderType?: 'energy' | 'data' | 'plasma' | 'lightning';
        metadata?: Record<string, unknown>;
    };
}

const SHADER_TYPES = [
    'pulse',
    'wave',
    'noise',
    'hologram',
    'plasma',
    'crystal',
    'nebula',
    'grid',
] as const;

const SHADER_COLORS: Record<string, number> = {
    pulse: 0xff6b6b,
    wave: 0x4ecdc4,
    noise: 0xffe66d,
    hologram: 0xaa96da,
    plasma: 0xf38181,
    crystal: 0x95e1d3,
    nebula: 0xfcbad3,
    grid: 0xa8d0e6,
};

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

function createShaderShowcase(rand: () => number): { nodes: ShaderNode[]; edges: ShaderEdge[] } {
    const nodes: ShaderNode[] = [];
    const edges: ShaderEdge[] = [];

    const gridSize = 4;
    const spacing = 180;
    const start = -((gridSize - 1) * spacing) / 2;

    SHADER_TYPES.forEach((shaderType, shaderIndex) => {
        const gx = shaderIndex % gridSize;
        const gz = Math.floor(shaderIndex / gridSize);
        const x = start + gx * spacing;
        const z = start + gz * spacing;
        const y = 0;

        const mainNode: ShaderNode = {
            id: `shader-${shaderType}`,
            type: 'ShapeNode',
            position: [x, y, z],
            data: {
                shape: 'sphere',
                color: SHADER_COLORS[shaderType],
                size: 40,
                shaderType: shaderType as any,
                parameters: {
                    speed: 0.5 + rand() * 2,
                    intensity: 0.5 + rand() * 0.5,
                    frequency: 1 + rand() * 3,
                    amplitude: 0.5 + rand() * 0.5,
                },
                animationSpeed: 0.5 + rand() * 1.5,
                metadata: {
                    isMainShader: true,
                    shaderType,
                    basePosition: [x, y, z],
                },
            },
        };
        nodes.push(mainNode);

        const satelliteCount = 6;
        for (let s = 0; s < satelliteCount; s++) {
            const angle = (s / satelliteCount) * Math.PI * 2;
            const radius = 60 + rand() * 30;
            const satX = x + radius * Math.cos(angle);
            const satZ = z + radius * Math.sin(angle);
            const satY = (rand() - 0.5) * 40;

            const satNode: ShaderNode = {
                id: `shader-${shaderType}-sat-${s}`,
                type: 'ShapeNode',
                position: [satX, satY, satZ],
                data: {
                    shape: ['box', 'sphere', 'cone', 'cylinder', 'torus'][Math.floor(rand() * 5)],
                    color: SHADER_COLORS[shaderType],
                    size: 8 + rand() * 8,
                    shaderType: shaderType as any,
                    parameters: {
                        speed: 0.3 + rand() * 1.5,
                        intensity: 0.3 + rand() * 0.4,
                        frequency: 0.5 + rand() * 2,
                        phase: rand() * Math.PI * 2,
                    },
                    animationSpeed: 0.3 + rand() * 1,
                    metadata: {
                        isSatellite: true,
                        parentShader: shaderType,
                        orbitAngle: angle,
                        orbitRadius: radius,
                        orbitSpeed: 0.1 + rand() * 0.3,
                    },
                },
            };
            nodes.push(satNode);

            edges.push({
                id: `edge-${shaderType}-sat-${s}`,
                source: `shader-${shaderType}`,
                target: `shader-${shaderType}-sat-${s}`,
                type: 'FlowEdge',
                data: {
                    color: SHADER_COLORS[shaderType],
                    thickness: 1 + rand() * 2,
                    flowSpeed: 0.5 + rand() * 1.5,
                    shaderType: 'energy',
                    metadata: { isOrbitLink: true },
                },
            });
        }
    });

    for (let i = 0; i < SHADER_TYPES.length - 1; i++) {
        for (let j = i + 1; j < SHADER_TYPES.length; j++) {
            if (rand() > 0.7) {
                edges.push({
                    id: `cross-${i}-${j}`,
                    source: `shader-${SHADER_TYPES[i]}`,
                    target: `shader-${SHADER_TYPES[j]}`,
                    type: 'CurvedEdge',
                    data: {
                        color: 0xffffff,
                        thickness: 0.5,
                        flowSpeed: 0.2,
                        shaderType: 'data',
                        metadata: { isCrossLink: true },
                    },
                });
            }
        }
    }

    const centerNode: ShaderNode = {
        id: 'shader-center',
        type: 'ShapeNode',
        position: [0, 0, 0],
        data: {
            shape: 'sphere',
            color: 0xffffff,
            size: 30,
            shaderType: 'hologram',
            parameters: {
                speed: 1,
                intensity: 1,
                frequency: 2,
                amplitude: 1,
            },
            animationSpeed: 2,
            metadata: {
                isCenter: true,
                connectsToAll: true,
            },
        },
    };
    nodes.push(centerNode);

    SHADER_TYPES.forEach((shaderType) => {
        edges.push({
            id: `center-${shaderType}`,
            source: 'shader-center',
            target: `shader-${shaderType}`,
            type: 'AnimatedEdge',
            data: {
                color: SHADER_COLORS[shaderType],
                thickness: 2,
                flowSpeed: 1.5,
                shaderType: 'plasma',
                metadata: { isCenterLink: true },
            },
        });
    });

    return { nodes, edges };
}

export default async function shaderShowcaseDemo(): Promise<SpaceGraph> {
    const rand = seededRandom(1337);

    const { nodes, edges } = createShaderShowcase(rand);

    console.log(`Created shader showcase: ${nodes.length} nodes, ${edges.length} edges`);

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = 'radial-gradient(ellipse at center, #0a0a1a 0%, #000000 100%)';
    }

    const controlPanel = document.createElement('div');
    controlPanel.id = 'shader-controls';
    controlPanel.style.cssText = `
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
        max-height: 80vh;
        overflow-y: auto;
    `;

    const globalParams = {
        globalSpeed: 1.0,
        globalIntensity: 1.0,
        timeScale: 1.0,
        wireframe: false,
        bloom: true,
    };

    controlPanel.innerHTML = `
        <div style="font-weight: bold; color: #4ecdc4; margin-bottom: 12px; font-size: 13px;">Shader Showcase</div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Global Speed</span>
                <input id="global-speed" type="range" min="0" max="3" step="0.1" value="${globalParams.globalSpeed}" style="width: 100px;">
                <span id="global-speed-val">${globalParams.globalSpeed.toFixed(1)}</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Global Intensity</span>
                <input id="global-intensity" type="range" min="0" max="2" step="0.1" value="${globalParams.globalIntensity}" style="width: 100px;">
                <span id="global-intensity-val">${globalParams.globalIntensity.toFixed(1)}</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Time Scale</span>
                <input id="time-scale" type="range" min="0" max="5" step="0.1" value="${globalParams.timeScale}" style="width: 100px;">
                <span id="time-scale-val">${globalParams.timeScale.toFixed(1)}</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; align-items: center; gap: 8px;">
                <input id="wireframe" type="checkbox" ${globalParams.wireframe ? 'checked' : ''}>
                <span>Wireframe</span>
            </label>
        </div>
        <div style="margin-bottom: 8px;">
            <label style="display: flex; align-items: center; gap: 8px;">
                <input id="bloom" type="checkbox" ${globalParams.bloom ? 'checked' : ''}>
                <span>Bloom Effect</span>
            </label>
        </div>
        <div style="border-top: 1px solid #333; padding-top: 8px; margin-top: 8px;">
            <div style="color: #888; margin-bottom: 4px; font-size: 10px;">Individual Shaders:</div>
            <div id="shader-list" style="max-height: 300px; overflow-y: auto;">
                ${SHADER_TYPES.map(
                    (shaderType) => `
                    <details style="margin: 4px 0; border: 1px solid #333; border-radius: 4px;">
                        <summary style="padding: 4px 8px; cursor: pointer; color: #${SHADER_COLORS[shaderType].toString(16).padStart(6, '0')}; font-weight: bold;">
                            ${shaderType.toUpperCase()}
                        </summary>
                        <div style="padding: 8px; font-size: 10px;">
                            <label style="display: flex; justify-content: space-between; margin: 3px 0;">
                                <span>Speed</span>
                                <input type="range" data-shader="${shaderType}" data-param="speed" min="0" max="5" step="0.1" value="1" style="width: 80px;">
                            </label>
                            <label style="display: flex; justify-content: space-between; margin: 3px 0;">
                                <span>Intensity</span>
                                <input type="range" data-shader="${shaderType}" data-param="intensity" min="0" max="2" step="0.1" value="1" style="width: 80px;">
                            </label>
                            <label style="display: flex; justify-content: space-between; margin: 3px 0;">
                                <span>Frequency</span>
                                <input type="range" data-shader="${shaderType}" data-param="frequency" min="0" max="10" step="0.1" value="1" style="width: 80px;">
                            </label>
                            <label style="display: flex; justify-content: space-between; margin: 3px 0;">
                                <span>Amplitude</span>
                                <input type="range" data-shader="${shaderType}" data-param="amplitude" min="0" max="2" step="0.1" value="1" style="width: 80px;">
                            </label>
                        </div>
                    </details>
                `,
                ).join('')}
            </div>
        </div>
    `;
    document.body.appendChild(controlPanel);

    const shaderParams: Record<string, Record<string, number>> = {};
    SHADER_TYPES.forEach((type) => {
        shaderParams[type] = { speed: 1, intensity: 1, frequency: 1, amplitude: 1 };
    });

    function setupControls() {
        const globalSpeed = document.getElementById('global-speed') as HTMLInputElement;
        globalSpeed?.addEventListener('input', () => {
            globalParams.globalSpeed = parseFloat(globalSpeed.value);
            document.getElementById('global-speed-val')!.textContent =
                globalParams.globalSpeed.toFixed(1);
        });

        const globalIntensity = document.getElementById('global-intensity') as HTMLInputElement;
        globalIntensity?.addEventListener('input', () => {
            globalParams.globalIntensity = parseFloat(globalIntensity.value);
            document.getElementById('global-intensity-val')!.textContent =
                globalParams.globalIntensity.toFixed(1);
        });

        const timeScale = document.getElementById('time-scale') as HTMLInputElement;
        timeScale?.addEventListener('input', () => {
            globalParams.timeScale = parseFloat(timeScale.value);
            document.getElementById('time-scale-val')!.textContent =
                globalParams.timeScale.toFixed(1);
        });

        const wireframe = document.getElementById('wireframe') as HTMLInputElement;
        wireframe?.addEventListener('change', () => {
            globalParams.wireframe = wireframe.checked;
        });

        const bloom = document.getElementById('bloom') as HTMLInputElement;
        bloom?.addEventListener('change', () => {
            globalParams.bloom = bloom.checked;
        });

        document.querySelectorAll('#shader-list input[type="range"]').forEach((input) => {
            input.addEventListener('input', (e) => {
                const target = e.target as HTMLInputElement;
                const shaderType = target.dataset.shader!;
                const param = target.dataset.param!;
                shaderParams[shaderType][param] = parseFloat(target.value);
            });
        });
    }
    setupControls();

    let animationTime = 0;

    function animateShaders() {
        animationTime += 0.016 * globalParams.timeScale;

        nodes.forEach((node) => {
            const meta = node.data.metadata || {};
            const shaderType = node.data.shaderType;

            if (!shaderType || !SHADER_TYPES.includes(shaderType as any)) return;

            const params = shaderParams[shaderType] || {
                speed: 1,
                intensity: 1,
                frequency: 1,
                amplitude: 1,
            };
            const baseParams = node.data.parameters || {};
            const effectiveSpeed =
                (baseParams.speed || 1) * params.speed * globalParams.globalSpeed;
            const effectiveIntensity =
                (baseParams.intensity || 1) * params.intensity * globalParams.globalIntensity;
            const effectiveFrequency = (baseParams.frequency || 1) * params.frequency;
            const effectiveAmplitude = (baseParams.amplitude || 1) * params.amplitude;

            const phase = animationTime * effectiveSpeed + (baseParams.phase || 0);

            switch (shaderType) {
                case 'pulse': {
                    const pulse = Math.sin(phase * effectiveFrequency) * effectiveAmplitude;
                    const scale = 1 + pulse * 0.3 * effectiveIntensity;
                    node.data.size = (baseParams.baseSize || 40) * scale;

                    const color = SHADER_COLORS[shaderType];
                    const intensity = 0.5 + 0.5 * Math.sin(phase * effectiveFrequency * 2);
                    const r = ((color >> 16) & 0xff) * (0.3 + intensity * 0.7 * effectiveIntensity);
                    const g = ((color >> 8) & 0xff) * (0.3 + intensity * 0.7 * effectiveIntensity);
                    const b = (color & 0xff) * (0.3 + intensity * 0.7 * effectiveIntensity);
                    node.data.color = (Math.floor(r) << 16) | (Math.floor(g) << 8) | Math.floor(b);
                    break;
                }
                case 'wave': {
                    const wave = Math.sin(phase * effectiveFrequency) * effectiveAmplitude;
                    node.position[1] = wave * 30 * effectiveIntensity;
                    node.data.size =
                        (baseParams.baseSize || 40) *
                        (1 + Math.abs(wave) * 0.2 * effectiveIntensity);
                    break;
                }
                case 'noise': {
                    const noise = (Math.sin(phase * 12.9898) * 43758.5453) % 1;
                    const noise2 = (Math.sin(phase * 12.9898 * 1.7) * 43758.5453) % 1;
                    node.position[0] =
                        (meta.basePosition?.[0] || 0) + (noise - 0.5) * 20 * effectiveIntensity;
                    node.position[2] =
                        (meta.basePosition?.[2] || 0) + (noise2 - 0.5) * 20 * effectiveIntensity;
                    node.data.size =
                        (baseParams.baseSize || 40) * (0.8 + noise * 0.4 * effectiveIntensity);
                    break;
                }
                case 'hologram': {
                    const scanline =
                        Math.sin(phase * effectiveFrequency * 5 + node.position[1] * 0.1) *
                        effectiveAmplitude;
                    const opacity = 0.3 + 0.7 * Math.abs(scanline) * effectiveIntensity;
                    node.data.color = SHADER_COLORS[shaderType];
                    node.data.size =
                        (baseParams.baseSize || 30) *
                        (1 + Math.sin(phase * effectiveFrequency * 0.5) * 0.1 * effectiveIntensity);

                    if (meta.isCenter) {
                        const rotation = phase * 0.2;
                        node.position[0] = Math.sin(rotation) * 5;
                        node.position[2] = Math.cos(rotation) * 5;
                    }
                    break;
                }
                case 'plasma': {
                    const plasma =
                        Math.sin(
                            phase * effectiveFrequency + Math.sin(phase * effectiveFrequency * 1.3),
                        ) * effectiveAmplitude;
                    const colorShift = Math.sin(phase * effectiveFrequency * 0.7) * 180;
                    const baseHue = (shaderType === 'plasma' ? 30 : 0) + colorShift;
                    const h = baseHue / 360;
                    const s = 0.8;
                    const l = 0.5 + plasma * 0.3 * effectiveIntensity;
                    const rgb = hslToRgb(h, s, l);
                    node.data.color =
                        (Math.floor(rgb.r * 255) << 16) |
                        (Math.floor(rgb.g * 255) << 8) |
                        Math.floor(rgb.b * 255);
                    node.data.size =
                        (baseParams.baseSize || 40) *
                        (1 + Math.abs(plasma) * 0.3 * effectiveIntensity);
                    break;
                }
                case 'crystal': {
                    const facets = Math.floor(3 + Math.sin(phase * effectiveFrequency * 0.5) * 2);
                    node.data.size =
                        (baseParams.baseSize || 40) *
                        (1 + Math.sin(phase * effectiveFrequency) * 0.15 * effectiveIntensity);
                    const sparkle = Math.sin(phase * effectiveFrequency * 10) > 0.95 ? 1 : 0;
                    if (sparkle) {
                        node.data.color = 0xffffff;
                    } else {
                        node.data.color = SHADER_COLORS[shaderType];
                    }
                    break;
                }
                case 'nebula': {
                    const drift = Math.sin(phase * effectiveFrequency * 0.3) * effectiveAmplitude;
                    const swirl = Math.cos(phase * effectiveFrequency * 0.5) * effectiveAmplitude;
                    node.position[0] =
                        (meta.basePosition?.[0] || 0) + drift * 15 * effectiveIntensity;
                    node.position[2] =
                        (meta.basePosition?.[2] || 0) + swirl * 15 * effectiveIntensity;
                    node.position[1] =
                        Math.sin(phase * effectiveFrequency * 0.7) * 10 * effectiveIntensity;
                    node.data.size =
                        (baseParams.baseSize || 40) *
                        (0.7 +
                            0.3 * Math.sin(phase * effectiveFrequency * 0.4) * effectiveIntensity);
                    break;
                }
                case 'grid': {
                    const gridPulse = Math.sin(phase * effectiveFrequency * 2) * effectiveAmplitude;
                    node.data.size =
                        (baseParams.baseSize || 40) * (1 + gridPulse * 0.2 * effectiveIntensity);
                    const gridPhase = Math.floor(phase * effectiveFrequency * 4) % 4;
                    const colors = [
                        SHADER_COLORS[shaderType],
                        0xffffff,
                        SHADER_COLORS[shaderType],
                        0x888888,
                    ];
                    node.data.color = colors[gridPhase];
                    break;
                }
            }

            if (meta.isSatellite) {
                const orbitAngle =
                    (meta.orbitAngle || 0) + animationTime * (meta.orbitSpeed || 0.1);
                const orbitRadius = meta.orbitRadius || 60;
                const parentNode = nodes.find((n) => n.id === `shader-${meta.parentShader}`);
                if (parentNode) {
                    node.position[0] = parentNode.position[0] + Math.cos(orbitAngle) * orbitRadius;
                    node.position[2] = parentNode.position[2] + Math.sin(orbitAngle) * orbitRadius;
                    node.position[1] =
                        parentNode.position[1] +
                        Math.sin(orbitAngle * 2 + phase) * 15 * effectiveIntensity;
                }
            }
        });

        edges.forEach((edge) => {
            if (edge.data?.shaderType) {
                const shaderType = edge.data.shaderType;
                const baseSpeed = edge.data.flowSpeed || 1;
                edge.data.flowSpeed =
                    baseSpeed *
                    globalParams.globalSpeed *
                    (0.8 + Math.sin(animationTime * 2) * 0.2);

                if (shaderType === 'energy') {
                    edge.data.color =
                        SHADER_COLORS[edge.data.metadata?.parentShader as string] || 0xffffff;
                } else if (shaderType === 'plasma') {
                    const hue = ((animationTime * 50) % 360) / 360;
                    const rgb = hslToRgb(hue, 0.8, 0.6);
                    edge.data.color =
                        (Math.floor(rgb.r * 255) << 16) |
                        (Math.floor(rgb.g * 255) << 8) |
                        Math.floor(rgb.b * 255);
                } else if (shaderType === 'lightning') {
                    edge.data.color = Math.random() > 0.5 ? 0xffffff : 0x00ffff;
                }
            }
        });

        requestAnimationFrame(animateShaders);
    }
    animateShaders();

    function hslToRgb(h: number, s: number, l: number) {
        let r, g, b;
        if (s === 0) {
            r = g = b = l;
        } else {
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
            r = hue2rgb(p, q, h + 1 / 3);
            g = hue2rgb(p, q, h);
            b = hue2rgb(p, q, h - 1 / 3);
        }
        return { r, g, b };
    }

    return graph;
}
