import { ZoomBandsPlugin, ZoomUIPlugin } from 'spacegraphjs';
import {
    addOverlayPanel,
    createDemoWithNodes,
    edge,
    type SpaceGraph,
    shapeNode,
} from '../../framework';

export default async function fractalDemo(): Promise<SpaceGraph> {
    const LEVELS = ['Overview', 'Cluster', 'Detail', 'Micro', 'Nano'];

    const sg = await createDemoWithNodes(
        [
            {
                id: 'world',
                type: 'GroupNode',
                position: [0, 0, 0],
                data: {
                    label: 'The World',
                    width: 1000,
                    height: 1000,
                    depth: 100,
                    color: 0x1e1e3f,
                },
            },

            // Level 1: Clusters inside world
            {
                id: 'cluster-a',
                type: 'GroupNode',
                position: [-250, 0, 0],
                data: {
                    parent: 'world',
                    label: 'Cluster A',
                    width: 400,
                    height: 400,
                    depth: 50,
                    color: 0x3b82f6,
                    lodThreshold: 2000,
                },
            },
            {
                id: 'cluster-b',
                type: 'GroupNode',
                position: [250, 0, 0],
                data: {
                    parent: 'world',
                    label: 'Cluster B',
                    width: 400,
                    height: 400,
                    depth: 50,
                    color: 0x10b981,
                    lodThreshold: 2000,
                },
            },

            // Level 2: Detailed nodes inside clusters
            shapeNode('node-a1', [-350, 100, 0], {
                parent: 'cluster-a',
                color: 0x60a5fa,
                size: 40,
            }),
            shapeNode('node-a2', [-150, -100, 0], {
                parent: 'cluster-a',
                color: 0x60a5fa,
                size: 40,
            }),

            shapeNode('node-b1', [150, 100, 0], { parent: 'cluster-b', color: 0x34d399, size: 40 }),
            shapeNode('node-b2', [350, -100, 0], {
                parent: 'cluster-b',
                color: 0x34d399,
                size: 40,
            }),

            // Micro-level: Small details inside nodes
            shapeNode('detail-a1-1', [-370, 120, 10], {
                parent: 'node-a1',
                color: 0xffffff,
                size: 10,
            }),
            shapeNode('detail-a1-2', [-330, 80, 10], {
                parent: 'node-a1',
                color: 0xffffff,
                size: 10,
            }),
        ],
        // No cluster-to-cluster edge: group panels fade out at this LOD, so an arc ending at
        // their invisible centres reads as dangling. The a1-b1 edge below carries the link.
        [edge('node-a1', 'node-a2'), edge('node-b1', 'node-b2'), edge('node-a1', 'node-b1')],
        {
            // The library zoom chrome names the bands; the pill steps, fits, and reports them.
            plugins: [
                new ZoomBandsPlugin({
                    bands: LEVELS.map((label, index) => ({
                        id: `level-${index}`,
                        min: index / LEVELS.length,
                        max: (index + 1) / LEVELS.length,
                        label,
                    })),
                }),
                new ZoomUIPlugin(),
            ],
        },
    );

    // Frame the world first, so the pill's percentage and bands start from the fitted view.
    sg.fitView(100);

    document.addEventListener('keydown', (e) => {
        if (e.key === '+' || e.key === '=') sg.zoomBy(1.25);
        else if (e.key === '-' || e.key === '_') sg.zoomBy(1 / 1.25);
    });

    addOverlayPanel(
        sg,
        'bottom-left',
        {},
        `<div style="font-weight: bold; margin-bottom: 8px;">Fractal UI Demo</div>
  <div style="opacity: 0.8; line-height: 1.6;">
    • Pinch zoom to change levels<br>
    • Scroll wheel to zoom<br>
    • <code>+</code> / <code>-</code> keys<br>
    • Use the zoom pill (top right) to step between levels<br>
    • Each level reveals more detail
  </div>`,
    );

    return sg;
}
