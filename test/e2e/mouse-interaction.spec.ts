import { expect, test } from '@playwright/test';
import { demoEntry } from '../../app/demo/src/registry.js';
import { bootEntry, callSg } from './demo-harness.js';

/**
 * The mouse contract of the demo: the right button pans, the middle button frames a node, the
 * wheel zooms, and the left button belongs to the nodes.
 *
 * The demo pages are served from the `demo` root, so their path carries no `demo/` prefix.
 */

type CameraControls = { target: { toArray(): number[] }; camera: { zoom: number } };
type Renderer = { getZoom(): number };
type GraphNodes = Map<string, { position: { x: number; y: number }; object: { scale: { x: number } }; controlState: string; data: { width: number } }>;
type Selection = { list: unknown[] };

const camera = async (page: import('@playwright/test').Page) => {
    const sg = await callSg<{ cameraControls: CameraControls; renderer: Renderer }>(page, 'cameraControls');
    return {
        target: sg?.cameraControls.target.toArray() ?? [0, 0, 0],
        zoom: sg?.cameraControls.camera && 'zoom' in sg.cameraControls.camera ? sg.cameraControls.camera.zoom : 0,
    };
};

/**
 * The demo frames the graph with an animation, and a card on the screen changes size while the
 * camera moves. A measurement waits for the camera to hold still.
 */
async function waitForSettledCamera(page: import('@playwright/test').Page): Promise<void> {
    const zoom = async () => {
        const sg = await callSg<{ renderer: { getZoom(): number } }>(page, 'renderer');
        return sg?.renderer.getZoom() ?? 0;
    };
    let previous = await zoom();
    let stable = 0;

    await expect
        .poll(
            async () => {
                const current = await zoom();
                stable = current === previous ? stable + 1 : 0;
                previous = current;
                return stable >= 3;
            },
            { intervals: [100, 150, 200, 250, 300, 400] },
        )
        .toBe(true);
}

test.describe('The mouse contract', () => {
    test.beforeEach(async ({ page }) => {
        await bootEntry(page, demoEntry('interaction')!);
        await page.waitForFunction(() => Boolean((window as any).__sgDemo?.sg));
    });

    test('the right button pans the view', async ({ page }) => {
        const before = await camera(page);
        const canvas = page.locator('canvas').first();
        const box = (await canvas.boundingBox())!;

        await page.mouse.move(box.x + box.width - 40, box.y + box.height - 40);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(box.x + box.width - 140, box.y + box.height - 140, { steps: 10 });
        await page.mouse.up({ button: 'right' });

        await expect.poll(async () => (await camera(page)).target).not.toEqual(before.target);
    });

    test('the left button pans the view over the background', async ({ page }) => {
        const before = await camera(page);
        const canvas = page.locator('canvas').first();
        const box = (await canvas.boundingBox())!;

        await page.mouse.move(box.x + box.width - 40, box.y + box.height - 40);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width - 140, box.y + box.height - 140, { steps: 10 });
        await page.mouse.up();

        await expect.poll(async () => (await camera(page)).target).not.toEqual(before.target);
    });

    test('a click on the background still reports a background click', async ({ page }) => {
        const canvas = page.locator('canvas').first();
        const box = (await canvas.boundingBox())!;

        await page.evaluate(() => {
            const sg = (window as any).__sgDemo?.sg;
            (window as any).__backgroundClicks = 0;
            sg.events.on('background:click', () => {
                (window as any).__backgroundClicks++;
            });
        });

        await page.mouse.click(box.x + box.width - 40, box.y + box.height - 40);

        await expect.poll(() => page.evaluate(() => (window as any).__backgroundClicks)).toBe(1);
    });

    test('the wheel zooms the view', async ({ page }) => {
        const before = await camera(page);
        const canvas = page.locator('canvas').first();
        const box = (await canvas.boundingBox())!;

        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, -300);

        await expect.poll(async () => (await camera(page)).zoom).not.toBe(before.zoom);
    });

    test('a click on a card selects it', async ({ page }) => {
        const card = page.locator('.spacegraph-html-node').first();

        await card.click();

        await expect
            .poll(async () => {
                const sg = await callSg<{ selection: Selection }>(page, 'selection');
                return sg?.selection.list.length ?? 0;
            })
            .toBeGreaterThan(0);
    });

    test('the middle button frames the node under it', async ({ page }) => {
        const card = page.locator('.spacegraph-html-node').first();
        const before = await camera(page);

        await card.click({ button: 'middle' });

        await expect.poll(async () => (await camera(page)).target).not.toEqual(before.target);
    });

    test('a card keeps its markup when the model updates it', async ({ page }) => {
        await bootEntry(page, demoEntry('html')!);
        await page.waitForFunction(() => Boolean((window as any).__sgDemo?.sg));

        const content = page.locator('#node-html-control-center .node-content');
        await content.evaluate((node) => ((node as HTMLElement).dataset.probe = 'keep'));
        await callSg<{ graph: { updateNode(id: string, data: unknown): void } }>(page, 'graph').then((sg) => {
            sg?.graph.updateNode('control-center', { label: 'Renamed' });
        });

        await expect(content).toHaveAttribute('data-probe', 'keep');
    });
});

test.describe('The card and the pointer', () => {
    test.beforeEach(async ({ page }) => {
        await bootEntry(page, demoEntry('html')!);
        await page.waitForFunction(() => Boolean((window as any).__sgDemo?.sg));
    });

    test('a card does not grow when the pointer hovers it', async ({ page }) => {
        await waitForSettledCamera(page);
        const card = page.locator('#node-html-control-center');
        const before = await card.boundingBox();

        await card.hover();
        await page.waitForTimeout(300);

        // The card is hovered: it draws the hover around itself, and it does not grow.
        await expect
            .poll(async () => {
                const sg = await callSg<{ graph: { nodes: GraphNodes } }>(page, 'graph');
                return sg?.graph.nodes.get('control-center')?.controlState;
            })
            .toBe('hovered');
        expect(
            await callSg<{ graph: { nodes: GraphNodes } }>(page, 'graph').then(
                (sg) => sg?.graph.nodes.get('control-center')?.object.scale.x,
            ),
        ).toBe(1);

        const after = await card.boundingBox();
        expect(after!.width).toBeCloseTo(before!.width, 0);
        expect(after!.height).toBeCloseTo(before!.height, 0);
    });

    test('a control inside a card takes the mouse, and the card still moves by its background', async ({
        page,
    }) => {
        await waitForSettledCamera(page);
        const position = async () =>
            callSg<{ graph: { nodes: GraphNodes } }>(page, 'graph').then(
                (sg) => sg?.graph.nodes.get('control-center')?.position,
            );

        const slider = page.locator('#node-html-control-center input[type="range"]');
        const sliderBox = (await slider.boundingBox())!;
        const before = await position();

        // The slider takes the mouse: the card does not move.
        await page.mouse.move(
            sliderBox.x + sliderBox.width / 2,
            sliderBox.y + sliderBox.height / 2,
        );
        await page.mouse.down();
        await page.mouse.move(
            sliderBox.x + sliderBox.width / 2 + 60,
            sliderBox.y + sliderBox.height / 2,
            {
                steps: 8,
            },
        );
        await page.mouse.up();

        await expect.poll(position).toEqual(before);

        // The card's background still drags the card.
        const cardBox = (await page.locator('#node-html-control-center').boundingBox())!;
        await page.mouse.move(cardBox.x + 6, cardBox.y + cardBox.height - 6);
        await page.mouse.down();
        await page.mouse.move(cardBox.x + 66, cardBox.y + cardBox.height + 34, { steps: 8 });
        await page.mouse.up();

        await expect.poll(position).not.toEqual(before);
    });

    test('a resize moves only the corner under the pointer', async ({ page }) => {
        await waitForSettledCamera(page);
        const card = page.locator('#node-html-control-center');
        const before = (await card.boundingBox())!;
        const width = async () =>
            callSg<{ graph: { nodes: GraphNodes } }>(page, 'graph').then(
                (sg) => sg?.graph.nodes.get('control-center')?.data.width,
            );

        await page.mouse.move(before.x + before.width - 2, before.y + before.height - 2);
        await page.mouse.down();
        await page.mouse.move(before.x + before.width + 78, before.y + before.height + 38, {
            steps: 10,
        });
        await page.mouse.up();

        // The card grew under the pointer.
        await expect.poll(width).toBeGreaterThan(500);

        const after = (await card.boundingBox())!;
        // The corner opposite the handle stayed where it was.
        expect(after.x).toBeCloseTo(before.x, 0);
        expect(after.y).toBeCloseTo(before.y, 0);
    });
});

test.describe('The outline of a dragged node', () => {
    test('follows the node it belongs to', async ({ page }) => {
        await bootEntry(page, demoEntry('interaction')!);
        await page.waitForFunction(() => Boolean((window as any).__sgDemo?.sg));

        const at = await page.evaluate(() => {
            const node = (window as any).__sgDemo?.sg.graph.nodes.get('n4')!;
            const projected = node.position
                .clone()
                .project((window as any).__sgDemo?.sg.renderer.camera);
            const rect = (
                window as any
            ).__sgDemo?.sg.renderer.renderer.domElement.getBoundingClientRect();
            return {
                x: rect.left + ((projected.x + 1) / 2) * rect.width,
                y: rect.top + ((-projected.y + 1) / 2) * rect.height,
            };
        });

        await page.mouse.click(at.x, at.y);
        await expect
            .poll(async () => {
                const sg = await callSg<{ selection: Selection }>(page, 'selection');
                return sg?.selection.list.length ?? 0;
            })
            .toBe(1);

        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.mouse.move(at.x + 120, at.y + 60, { steps: 10 });
        await page.mouse.up();

        // The outline is a box around the node: it sits where the node is.
        const centres = await page.evaluate(() => {
            const node = (window as any).__sgDemo?.sg.graph.nodes.get('n4')!;
            const attribute = node.outlineObject!.geometry.getAttribute('position');
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (let i = 0; i < attribute.count; i++) {
                minX = Math.min(minX, attribute.getX(i));
                maxX = Math.max(maxX, attribute.getX(i));
                minY = Math.min(minY, attribute.getY(i));
                maxY = Math.max(maxY, attribute.getY(i));
            }
            return {
                outline: [(minX + maxX) / 2, (minY + maxY) / 2],
                node: [node.position.x, node.position.y],
            };
        });

        expect(centres.outline[0]).toBeCloseTo(centres.node[0], 1);
        expect(centres.outline[1]).toBeCloseTo(centres.node[1] - 16.5, 1);
    });
});
