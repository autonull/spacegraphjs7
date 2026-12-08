import { createDemoWithNodes, type SpaceGraph } from '../../framework';
import type { ParticleNode } from 'spacegraphjs/nodes';

/**
 * WebGL Particle System: one dense core cloud (3,000 points) ringed by three smaller
 * seeded systems. Every cloud is a library `ParticleNode` rendered as `THREE.Points`;
 * hosts drive motion by calling `setTime(t)` from their own clock.
 */
export default async function webglParticleSystemDemo(): Promise<SpaceGraph> {
    const systems = [
        {
            id: 'core',
            position: [0, 0, 0] as [number, number, number],
            count: 3000,
            seed: 5,
            color: 0x66aaff,
            spread: 260,
            speed: 9,
        },
        {
            id: 'ring-a',
            position: [-300, 90, -60] as [number, number, number],
            count: 700,
            seed: 17,
            color: 0xffbb55,
            spread: 150,
            speed: 16,
        },
        {
            id: 'ring-b',
            position: [300, -70, 40] as [number, number, number],
            count: 700,
            seed: 29,
            color: 0x55ffbb,
            spread: 150,
            speed: 13,
        },
        {
            id: 'ring-c',
            position: [40, 210, 90] as [number, number, number],
            count: 500,
            seed: 43,
            color: 0xff77cc,
            spread: 120,
            speed: 19,
        },
    ];

    const graph = await createDemoWithNodes(
        [
            ...systems.map((system) => ({
                id: system.id,
                type: 'ParticleNode',
                position: system.position,
                data: {
                    count: system.count,
                    seed: system.seed,
                    spread: system.spread,
                    speed: system.speed,
                    color: system.color,
                    size: 2,
                    opacity: 0.7,
                },
            })),
            ...systems.map((system) => ({
                id: `anchor-${system.id}`,
                type: 'ShapeNode',
                position: system.position,
                data: { color: system.color, size: 26 },
            })),
        ],
        systems.slice(1).map((system) => ({
            id: `link-${system.id}`,
            source: 'core',
            target: system.id,
            type: 'CurvedEdge',
            data: { color: system.color },
        })),
    );

    const particles = [...graph.graph.getNodes()].filter(
        (node): node is ParticleNode => node.type === 'ParticleNode',
    );
    const clock = performance.now();
    const tick = () => {
        const t = (performance.now() - clock) / 1000;
        for (const particle of particles) particle.setTime(t);
        graph.render();
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    const legend = document.createElement('div');
    legend.style.cssText =
        'position:fixed;left:12px;bottom:12px;background:rgba(10,12,16,.82);color:#dfe6f2;' +
        'padding:10px 14px;border-radius:10px;font:13px system-ui;z-index:10';
    legend.innerHTML =
        '<strong>WebGL Particle System</strong><br>4,900 points across four `ParticleNode` clouds;<br>' +
        'positions are a pure function of (seed, time), scrubbed by the demo clock.';
    document.body.appendChild(legend);

    return graph;
}
