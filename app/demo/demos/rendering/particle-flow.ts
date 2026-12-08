import { createDemoWithNodes, type SpaceGraph } from '../../framework';
import type { ParticleNode } from 'spacegraphjs/nodes';

/**
 * Particle Flow: three emitter clouds drift between hub nodes while flow edges carry the
 * throughput story. Particle motion is `ParticleNode.setTime(t)` — a pure function of
 * (seed, time) — driven here by one rAF clock shared by every emitter.
 */
export default async function particleFlowDemo(): Promise<SpaceGraph> {
    const hubs = [
        { id: 'source', position: [-320, 0, 0] as [number, number, number], color: 0x4ecdc4 },
        { id: 'mixer', position: [0, 80, 0] as [number, number, number], color: 0xaa96da },
        { id: 'sink', position: [320, 0, 0] as [number, number, number], color: 0xff6b6b },
    ];
    const emitters = [
        { id: 'emit-source', at: hubs[0]!, color: 0x4ecdc4, seed: 11 },
        { id: 'emit-mixer', at: hubs[1]!, color: 0xaa96da, seed: 23 },
        { id: 'emit-sink', at: hubs[2]!, color: 0xff6b6b, seed: 37 },
    ];

    const graph = await createDemoWithNodes(
        [
            ...hubs.map((hub) => ({
                id: hub.id,
                type: 'ShapeNode',
                position: hub.position,
                data: { color: hub.color, size: 90 },
            })),
            ...emitters.map((emitter) => ({
                id: emitter.id,
                type: 'ParticleNode',
                position: emitter.at.position,
                data: {
                    count: 260,
                    seed: emitter.seed,
                    spread: 190,
                    speed: 14,
                    color: emitter.color,
                    size: 2.2,
                    opacity: 0.75,
                },
            })),
        ],
        [
            {
                id: 'flow-1',
                source: 'source',
                target: 'mixer',
                type: 'FlowEdge',
                data: { color: 0x4ecdc4 },
            },
            {
                id: 'flow-2',
                source: 'mixer',
                target: 'sink',
                type: 'FlowEdge',
                data: { color: 0xff6b6b },
            },
            {
                id: 'flow-3',
                source: 'source',
                target: 'sink',
                type: 'FlowEdge',
                data: { color: 0xaa96da },
            },
        ],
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
        '<strong>Particle Flow</strong><br>Three seeded emitter clouds (260 particles each)<br>' +
        'drift through hub volumes; one clock drives every `setTime(t)` reposition.';
    document.body.appendChild(legend);

    return graph;
}
