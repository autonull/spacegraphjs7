import { ZoomBandsPlugin, ZoomUIPlugin } from 'spacegraphjs';
import { createDemoWithNodes, type SpaceGraph } from '../../framework';

export default async function fractalDebugDemo(): Promise<SpaceGraph> {
    const nodes = [
        {
            id: 'debug-group',
            type: 'GroupNode',
            label: 'DEBUG GROUP',
            position: [0, 0, 0],
            data: { width: 500, height: 500, depth: 500, color: 0xff0000, lodThreshold: 1000 },
        },
        {
            id: 'debug-child',
            type: 'ShapeNode',
            position: [0, 0, 0],
            data: { parent: 'debug-group', color: 0x00ff00, size: 50 },
        },
    ];

    const sg = await createDemoWithNodes(nodes, [], {
        // Two custom bands declared up front, instead of mutating a plugin after the fact.
        plugins: [
            new ZoomBandsPlugin({
                bands: [
                    { id: 'alpha', min: 0, max: 0.5, label: 'Alpha' },
                    { id: 'beta', min: 0.5, max: 1, label: 'Beta' },
                ],
            }),
            new ZoomUIPlugin({ showHint: false }),
        ],
    });

    const levelText = document.createElement('div');
    levelText.id = 'debug-level-text';
    levelText.style.position = 'fixed';
    levelText.style.top = '100px';
    levelText.style.left = '20px';
    levelText.style.color = 'white';
    levelText.style.fontSize = '24px';
    levelText.textContent = 'Wait...';
    document.body.appendChild(levelText);

    sg.events.on('fractal:level-change', ({ label }: any) => {
        levelText.textContent = label;
    });

    return sg;
}
