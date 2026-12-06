import { createDemoWithNodes, type SpaceGraph } from '../../framework';

interface ParticleSystemNode {
    id: string;
    type: 'ParticleSystemNode';
    position: [number, number, number];
    data: {
        emitterType: 'point' | 'sphere' | 'box' | 'cone';
        emissionRate: number;
        maxParticles: number;
        particleLifetime: [number, number];
        startSize: [number, number];
        endSize: [number, number];
        startColor: number;
        endColor: number;
        velocity: [number, number, number];
        velocitySpread: [number, number, number];
        acceleration: [number, number, number];
        gravity: number;
        radialAcceleration: number;
        tangentialAcceleration: number;
        rotation: [number, number];
        rotationSpeed: number;
        textureUrl?: string;
        blendMode: 'additive' | 'alpha' | 'multiply' | 'screen';
        sorting: 'none' | 'front-to-back' | 'back-to-front';
        metadata?: Record<string, unknown>;
    };
}

function seededRandom(seed: number) {
    let x = seed;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 0x100000000;
    };
}

const PRESETS = {
    fire: {
        emitterType: 'point' as const,
        emissionRate: 100,
        maxParticles: 500,
        particleLifetime: [0.5, 1.5],
        startSize: [2, 4],
        endSize: [0.5, 1],
        startColor: 0xff4400,
        endColor: 0xffff00,
        velocity: [0, 20, 0],
        velocitySpread: [5, 5, 5],
        acceleration: [0, -5, 0],
        gravity: 0,
        radialAcceleration: 0,
        tangentialAcceleration: 0,
        rotation: [0, 0],
        rotationSpeed: 0,
        blendMode: 'additive' as const,
        sorting: 'back-to-front' as const,
    },
    smoke: {
        emitterType: 'sphere' as const,
        emissionRate: 30,
        maxParticles: 200,
        particleLifetime: [2, 5],
        startSize: [5, 10],
        endSize: [20, 40],
        startColor: 0x444444,
        endColor: 0x111111,
        velocity: [0, 10, 0],
        velocitySpread: [3, 3, 3],
        acceleration: [0, 2, 0],
        gravity: -1,
        radialAcceleration: 0,
        tangentialAcceleration: 5,
        rotation: [0, Math.PI * 2],
        rotationSpeed: 10,
        blendMode: 'alpha' as const,
        sorting: 'back-to-front' as const,
    },
    magic: {
        emitterType: 'sphere' as const,
        emissionRate: 80,
        maxParticles: 400,
        particleLifetime: [1, 3],
        startSize: [1, 3],
        endSize: [0, 0.5],
        startColor: 0xff00ff,
        endColor: 0x00ffff,
        velocity: [0, 0, 0],
        velocitySpread: [15, 15, 15],
        acceleration: [0, 0, 0],
        gravity: 0,
        radialAcceleration: -20,
        tangentialAcceleration: 30,
        rotation: [0, Math.PI * 2],
        rotationSpeed: 180,
        blendMode: 'additive' as const,
        sorting: 'back-to-front' as const,
    },
    sparks: {
        emitterType: 'cone' as const,
        emissionRate: 200,
        maxParticles: 800,
        particleLifetime: [0.2, 0.8],
        startSize: [0.5, 1.5],
        endSize: [0.1, 0.3],
        startColor: 0xffff00,
        endColor: 0xff8800,
        velocity: [0, 50, 0],
        velocitySpread: [20, 10, 20],
        acceleration: [0, -98, 0],
        gravity: 0,
        radialAcceleration: 0,
        tangentialAcceleration: 0,
        rotation: [0, Math.PI * 2],
        rotationSpeed: 720,
        blendMode: 'additive' as const,
        sorting: 'front-to-back' as const,
    },
    snow: {
        emitterType: 'box' as const,
        emissionRate: 50,
        maxParticles: 1000,
        particleLifetime: [5, 10],
        startSize: [0.5, 1.5],
        endSize: [0.5, 1.5],
        startColor: 0xffffff,
        endColor: 0xcccccc,
        velocity: [0, -5, 0],
        velocitySpread: [2, 1, 2],
        acceleration: [0.5, 0, 0.5],
        gravity: 0,
        radialAcceleration: 0,
        tangentialAcceleration: 2,
        rotation: [0, Math.PI * 2],
        rotationSpeed: 30,
        blendMode: 'alpha' as const,
        sorting: 'front-to-back' as const,
    },
    plasma: {
        emitterType: 'point' as const,
        emissionRate: 60,
        maxParticles: 300,
        particleLifetime: [1, 2],
        startSize: [3, 6],
        endSize: [0, 1],
        startColor: 0xff0088,
        endColor: 0x8800ff,
        velocity: [0, 0, 0],
        velocitySpread: [10, 10, 10],
        acceleration: [0, 0, 0],
        gravity: 0,
        radialAcceleration: 50,
        tangentialAcceleration: 100,
        rotation: [0, Math.PI * 2],
        rotationSpeed: 360,
        blendMode: 'screen' as const,
        sorting: 'back-to-front' as const,
    },
} as const;

type PresetName = keyof typeof PRESETS;

export default async function webglParticleSystemDemo(): Promise<SpaceGraph> {
    const rand = seededRandom(12345);
    const nodes: ParticleSystemNode[] = [];
    const edges: any[] = [];

    const presetNames: PresetName[] = ['fire', 'smoke', 'magic', 'sparks', 'snow', 'plasma'];
    const positions = [
        [-200, 0, -200],
        [200, 0, -200],
        [0, 0, 0],
        [-200, 0, 200],
        [200, 0, 200],
        [0, 100, 0],
    ];

    presetNames.forEach((presetName, i) => {
        const preset = PRESETS[presetName];
        const [x, y, z] = positions[i];

        nodes.push({
            id: `particle-system-${presetName}`,
            type: 'ParticleSystemNode',
            position: [x, y, z],
            data: {
                ...preset,
                metadata: {
                    presetName,
                    isPreset: true,
                },
            },
        });
    });

    for (let i = 0; i < 4; i++) {
        const presetName = presetNames[Math.floor(rand() * presetNames.length)];
        const preset = PRESETS[presetName];
        const x = (rand() - 0.5) * 600;
        const y = (rand() - 0.5) * 200;
        const z = (rand() - 0.5) * 600;

        nodes.push({
            id: `particle-system-custom-${i}`,
            type: 'ParticleSystemNode',
            position: [x, y, z],
            data: {
                ...preset,
                emissionRate: Math.floor(preset.emissionRate * (0.5 + rand())),
                maxParticles: Math.floor(preset.maxParticles * (0.5 + rand())),
                startColor: Math.floor(rand() * 0xffffff),
                endColor: Math.floor(rand() * 0xffffff),
                blendMode: ['additive', 'alpha', 'screen', 'multiply'][
                    Math.floor(rand() * 4)
                ] as any,
                metadata: {
                    isCustom: true,
                    basedOn: presetName,
                },
            },
        });
    }

    const attractorNodes = [
        { id: 'attractor-1', position: [-300, 100, 0], strength: 500, color: 0xff4444 },
        { id: 'attractor-2', position: [300, -100, 0], strength: -300, color: 0x4444ff },
        { id: 'attractor-3', position: [0, 200, 300], strength: 200, color: 0x44ff44 },
    ];

    attractorNodes.forEach((attractor) => {
        nodes.push({
            id: attractor.id,
            type: 'ParticleSystemNode',
            position: attractor.position,
            data: {
                emitterType: 'point',
                emissionRate: 0,
                maxParticles: 0,
                particleLifetime: [0, 0],
                startSize: [0, 0],
                endSize: [0, 0],
                startColor: attractor.color,
                endColor: attractor.color,
                velocity: [0, 0, 0],
                velocitySpread: [0, 0, 0],
                acceleration: [0, 0, 0],
                gravity: 0,
                radialAcceleration: attractor.strength,
                tangentialAcceleration: 0,
                rotation: [0, 0],
                rotationSpeed: 0,
                blendMode: 'alpha',
                sorting: 'none',
                metadata: {
                    isAttractor: true,
                    strength: attractor.strength,
                },
            },
        });
    });

    for (let i = 0; i < 3; i++) {
        const source = `particle-system-${presetNames[i]}`;
        const target = `attractor-${i + 1}`;
        edges.push({
            id: `field-${i}`,
            source,
            target,
            type: 'FlowEdge',
            data: {
                color: attractorNodes[i].color,
                thickness: 0.5,
                flowSpeed: 0.2,
                metadata: { isFieldLine: true },
            },
        });
    }

    const graph = await createDemoWithNodes(nodes as any, edges as any);

    const canvas = document.querySelector('#canvas canvas');
    if (canvas) {
        canvas.style.background = '#000000';
    }

    const panel = document.createElement('div');
    panel.id = 'particle-panel';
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
        min-width: 280px;
        max-height: 80vh;
        overflow-y: auto;
    `;

    const presetList = Object.keys(PRESETS)
        .map(
            (name) => `
        <option value="${name}">${name}</option>
    `,
        )
        .join('');

    panel.innerHTML = `
        <div style="font-weight: bold; color: #4ecdc4; margin-bottom: 12px; font-size: 13px;">WebGL Particle System</div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Preset</span>
                <select id="preset-select" style="background: #222; border: 1px solid #444; color: #fff; padding: 4px 8px; border-radius: 4px;">
                    ${presetList}
                </select>
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Emission Rate</span>
                <input id="emission-rate" type="range" min="1" max="500" value="100" style="width: 100px;">
                <span id="emission-rate-val">100</span>
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Max Particles</span>
                <input id="max-particles" type="range" max="2000" value="500" style="width: 100px;">
                <span id="max-particles-val">500</span>
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Lifetime</span>
                <input id="lifetime-min" type="range" min="0.1" max="5" step="0.1" value="0.5" style="width: 60px;">
                <span>-</span>
                <input id="lifetime-max" type="range" min="0.1" max="10" step="0.1" value="1.5" style="width: 60px;">
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Size</span>
                <input id="size-start" type="range" min="0.1" max="20" step="0.1" value="2" style="width: 60px;">
                <span>→</span>
                <input id="size-end" type="range" min="0.1" max="20" step="0.1" value="0.5" style="width: 60px;">
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Start Color</span>
                <input id="color-start" type="color" value="#ff4400" style="width: 40px; height: 24px; border: none; border-radius: 4px; cursor: pointer;">
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>End Color</span>
                <input id="color-end" type="color" value="#ffff00" style="width: 40px; height: 24px; border: none; border-radius: 4px; cursor: pointer;">
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Blend Mode</span>
                <select id="blend-mode" style="background: #222; border: 1px solid #444; color: #fff; padding: 4px 8px; border-radius: 4px;">
                    <option value="additive">Additive</option>
                    <option value="alpha">Alpha</option>
                    <option value="screen">Screen</option>
                    <option value="multiply">Multiply</option>
                </select>
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Velocity Spread</span>
                <input id="vel-spread" type="range" min="0" max="50" value="5" style="width: 100px;">
                <span id="vel-spread-val">5</span>
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Gravity</span>
                <input id="gravity" type="range" min="-20" max="20" step="0.1" value="0" style="width: 100px;">
                <span id="gravity-val">0</span>
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Radial Accel</span>
                <input id="radial-accel" type="range" min="-100" max="100" value="0" style="width: 100px;">
                <span id="radial-accel-val">0</span>
            </label>
        </div>
        <div style="margin-bottom: 12px;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
                <span>Tangential Accel</span>
                <input id="tangential-accel" type="range" min="-100" max="100" value="0" style="width: 100px;">
                <span id="tangential-accel-val">0</span>
            </label>
        </div>
        <div style="display: flex; gap: 8px; margin-top: 12px;">
            <button id="apply-preset" style="flex: 1; padding: 6px; background: #4ecdc4; border: none; color: #000; border-radius: 4px; cursor: pointer;">Apply to Selected</button>
            <button id="reset-all" style="flex: 1; padding: 6px; background: #333; border: 1px solid #555; color: #fff; border-radius: 4px; cursor: pointer;">Reset All</button>
        </div>
        <div style="margin-top: 12px; padding-top: 8px; border-top: 1px solid #333; font-size: 10px; color: #888;">
            <div>Systems: ${nodes.filter((n) => !n.data.metadata?.isAttractor).length}</div>
            <div>Attractors: ${attractorNodes.length}</div>
            <div id="total-particles">Total Particles: --</div>
        </div>
    `;
    document.body.appendChild(panel);

    let selectedSystem: ParticleSystemNode | null = null;
    let animationTime = 0;

    function setupControls() {
        document.getElementById('preset-select')?.addEventListener('change', (e) => {
            const presetName = (e.target as HTMLSelectElement).value as PresetName;
            loadPreset(presetName);
        });

        const sliders = [
            { id: 'emission-rate', val: 'emission-rate-val' },
            { id: 'max-particles', val: 'max-particles-val' },
            { id: 'vel-spread', val: 'vel-spread-val' },
            { id: 'gravity', val: 'gravity-val' },
            { id: 'radial-accel', val: 'radial-accel-val' },
            { id: 'tangential-accel', val: 'tangential-accel-val' },
        ];

        sliders.forEach(({ id, val }) => {
            const slider = document.getElementById(id) as HTMLInputElement;
            slider?.addEventListener('input', () => {
                document.getElementById(val)!.textContent = slider.value;
                if (selectedSystem) {
                    const key = id.replace(/-val$/, '').replace(/-/g, '');
                    (selectedSystem.data as any)[key] = parseFloat(slider.value);
                }
            });
        });

        ['lifetime-min', 'lifetime-max', 'size-start', 'size-end'].forEach((id) => {
            const slider = document.getElementById(id) as HTMLInputElement;
            slider?.addEventListener('input', () => {
                if (selectedSystem) {
                    const key = id.replace(/-/g, '');
                    (selectedSystem.data as any)[key] = parseFloat(slider.value);
                }
            });
        });

        document.getElementById('color-start')?.addEventListener('input', (e) => {
            if (selectedSystem) {
                selectedSystem.data.startColor = parseInt(
                    (e.target as HTMLInputElement).value.replace('#', ''),
                    16,
                );
            }
        });

        document.getElementById('color-end')?.addEventListener('input', (e) => {
            if (selectedSystem) {
                selectedSystem.data.endColor = parseInt(
                    (e.target as HTMLInputElement).value.replace('#', ''),
                    16,
                );
            }
        });

        document.getElementById('blend-mode')?.addEventListener('change', (e) => {
            if (selectedSystem) {
                selectedSystem.data.blendMode = (e.target as HTMLSelectElement).value as any;
            }
        });

        document.getElementById('apply-preset')?.addEventListener('click', () => {
            const presetName = (document.getElementById('preset-select') as HTMLSelectElement)
                .value as PresetName;
            loadPreset(presetName);
        });

        document.getElementById('reset-all')?.addEventListener('click', () => {
            nodes.forEach((node) => {
                if (!node.data.metadata?.isAttractor && node.data.metadata?.isPreset) {
                    const presetName = node.data.metadata.presetName as PresetName;
                    const preset = PRESETS[presetName];
                    Object.assign(node.data, { ...preset });
                }
            });
            if (selectedSystem) loadUIFromSystem(selectedSystem);
        });

        graph.on('nodeClick', (nodeId: string) => {
            const node = nodes.find((n) => n.id === nodeId);
            if (node && !node.data.metadata?.isAttractor) {
                selectedSystem = node;
                loadUIFromSystem(node);
            }
        });
    }
    setupControls();

    function loadPreset(presetName: PresetName) {
        const preset = PRESETS[presetName];
        if (selectedSystem) {
            Object.assign(selectedSystem.data, { ...preset });
            loadUIFromSystem(selectedSystem);
        }
    }

    function loadUIFromSystem(system: ParticleSystemNode) {
        const d = system.data;
        const setVal = (id: string, value: number | string) => {
            const el = document.getElementById(id) as HTMLInputElement;
            if (el) el.value = String(value);
            const valEl = document.getElementById(`${id}-val`);
            if (valEl) valEl.textContent = String(value);
        };

        setVal('emission-rate', d.emissionRate);
        setVal('max-particles', d.maxParticles);
        setVal('lifetime-min', d.particleLifetime[0]);
        setVal('lifetime-max', d.particleLifetime[1]);
        setVal('size-start', d.startSize[0]);
        setVal('size-end', d.endSize[0]);
        setVal('color-start', '#' + d.startColor.toString(16).padStart(6, '0'));
        setVal('color-end', '#' + d.endColor.toString(16).padStart(6, '0'));
        const blendEl = document.getElementById('blend-mode') as HTMLSelectElement;
        if (blendEl) blendEl.value = d.blendMode;
        setVal('vel-spread', d.velocitySpread[0]);
        setVal('gravity', d.gravity);
        setVal('radial-accel', d.radialAcceleration);
        setVal('tangential-accel', d.tangentialAcceleration);
    }

    function animateParticles() {
        animationTime += 0.016;

        let totalParticles = 0;
        nodes.forEach((node) => {
            if (!node.data.metadata?.isAttractor) {
                const emissionRate = node.data.emissionRate;
                const lifetime =
                    (node.data.particleLifetime[0] + node.data.particleLifetime[1]) / 2;
                totalParticles += Math.min(node.data.maxParticles, emissionRate * lifetime);
            }
        });

        const totalEl = document.getElementById('total-particles');
        if (totalEl)
            totalEl.textContent = `Total Particles: ~${Math.floor(totalParticles).toLocaleString()}`;

        attractorNodes.forEach((attractor, i) => {
            const node = nodes.find((n) => n.id === attractor.id);
            if (node) {
                node.position[0] =
                    attractor.position[0] + Math.sin(animationTime * (0.5 + i * 0.3)) * 50;
                node.position[2] =
                    attractor.position[2] + Math.cos(animationTime * (0.5 + i * 0.3)) * 50;
            }
        });

        requestAnimationFrame(animateParticles);
    }
    animateParticles();

    return graph;
}
