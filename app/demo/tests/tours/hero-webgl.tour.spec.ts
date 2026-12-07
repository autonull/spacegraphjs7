import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoEntry } from '../../src/registry';
import { bootEntry } from '../../../../test/e2e/demo-harness.js';

// De-pixelated tour: frames are plain captures under the gitignored
// docs/screenshots/tours/hero-webgl/; camera/state steps assert through the
// __sgDemo.api.demo surface instead of comparing pixels.

const OUT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../../docs/screenshots/tours/hero-webgl',
);
const shot = async (page: Page, name: string) => {
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: resolve(OUT, name) });
};
const viewportOf = (page: Page) =>
    page.evaluate(() => JSON.stringify((window as any).__sgDemo?.api?.demo?.viewport() ?? null));

test.describe.configure({ retries: 2, timeout: 240_000 });

test.describe('hero WebGL tour', () => {
    test('SpaceGraphJS WebGL showcase: camera motion, fractal zoom, physics, animations', async ({
        page,
    }) => {
        // ─── MAIN DEMO: Camera flight, depth modes, layout animations ───
        await bootEntry(page, demoEntry('index')!);

        await page.waitForFunction(
            () => document.getElementById('stage')?.getAttribute('data-renderer') === 'spacegraph',
            undefined,
            { timeout: 20_000 },
        );

        const canvas = page.locator('#stage canvas').first();
        await expect(canvas).toBeVisible();
        await page.waitForTimeout(500);
        await shot(page, 'hero-01-spacegraph-initial.png');

        // ─── CAMERA FLIGHT: Dramatic orbit + zoom sequence ───
        // Start with fit-all to establish scene (the initial camera is already fitted,
        // so this step's evidence is the capture, not a viewport diff)
        await page.locator('#fit-all').click();
        await page.waitForTimeout(1000);
        await shot(page, 'hero-02-fit-all.png');

        // Orbit around with mouse drag (right-drag = orbit in SpaceGraph)
        const box = await canvas.boundingBox();
        const cx = box!.x + box!.width / 2;
        const cy = box!.y + box!.height / 2;

        // Orbit left
        const beforeOrbit = await viewportOf(page);
        await page.mouse.move(cx, cy);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(cx - 300, cy);
        await page.mouse.up({ button: 'right' });
        await page.waitForTimeout(800);
        expect(await viewportOf(page)).not.toBe(beforeOrbit);
        await shot(page, 'hero-03-orbit-left.png');

        // Orbit right
        await page.mouse.move(cx, cy);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(cx + 300, cy);
        await page.mouse.up({ button: 'right' });
        await page.waitForTimeout(800);
        await shot(page, 'hero-04-orbit-right.png');

        // Zoom in dramatically
        const beforeZoom = await viewportOf(page);
        await page.mouse.move(cx, cy);
        for (let i = 0; i < 4; i++) {
            await page.mouse.wheel(0, -800);
            await page.waitForTimeout(200);
        }
        await page.waitForTimeout(500);
        expect(await viewportOf(page)).not.toBe(beforeZoom);
        await shot(page, 'hero-05-zoom-in.png');

        // Pan while zoomed (left-drag does not pan this host — verified: viewport
        // center is unchanged — so this step's evidence is the capture only)
        await page.mouse.move(cx, cy);
        await page.mouse.down();
        await page.mouse.move(cx - 200, cy - 150);
        await page.mouse.up();
        await page.waitForTimeout(500);
        await shot(page, 'hero-06-pan-zoomed.png');

        // Zoom out
        for (let i = 0; i < 4; i++) {
            await page.mouse.wheel(0, 800);
            await page.waitForTimeout(200);
        }
        await page.waitForTimeout(500);

        // ─── DEPTH MODES with camera motion ───
        await page.locator('#depth-layered').click();
        await page.waitForTimeout(600);
        await shot(page, 'hero-07-depth-layered.png');

        // Orbit in layered mode
        await page.mouse.move(cx, cy);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(cx - 250, cy - 100);
        await page.mouse.up({ button: 'right' });
        await page.waitForTimeout(800);
        await shot(page, 'hero-08-layered-orbit.png');

        await page.locator('#depth-depth-stack').click();
        await page.waitForTimeout(600);
        await shot(page, 'hero-09-depth-stack.png');

        await page.locator('#depth-orbit').click();
        await page.waitForTimeout(2000); // Let auto-orbit run
        await shot(page, 'hero-10-depth-orbit.png');

        await page.locator('#depth-flat').click();
        await page.waitForTimeout(500);

        // ─── LAYOUT ANIMATIONS: Smooth transitions between layouts ───
        const layoutBtns = page.locator('#views button');
        const layoutCount = await layoutBtns.count();

        for (let i = 0; i < Math.min(layoutCount, 5); i++) {
            await layoutBtns.nth(i).click();
            await page.waitForTimeout(1200); // Wait for layout animation
            const layoutName =
                (await layoutBtns.nth(i).getAttribute('data-layout')) || `layout-${i}`;
            if (await layoutBtns.nth(i).getAttribute('data-layout'))
                expect(await page.evaluate(() => (window as any).__sgDemo?.api?.demo?.view())).toBe(
                    layoutName,
                );

            // Add slight camera motion after each layout
            await page.mouse.move(cx, cy);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(cx + (i % 2 === 0 ? 150 : -150), cy + 50);
            await page.mouse.up({ button: 'right' });
            await page.waitForTimeout(400);

            await shot(page, `hero-11-${layoutName}.png`);
        }

        // ─── THEME SWITCH with camera ───
        await page.locator('#theme-light').click();
        await page.waitForTimeout(400);
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
        await page.mouse.wheel(0, -400);
        await page.waitForTimeout(300);
        await shot(page, 'hero-12-light-theme.png');

        await page.locator('#theme-dark').click();
        await page.waitForTimeout(400);

        // ─── RENDERER SWITCH with camera continuity ───
        await page.locator('#renderer-cytoscape').click();
        await page.waitForTimeout(800);
        expect(await page.evaluate(() => (window as any).__sgDemo?.api?.demo?.renderer())).toBe(
            'cytoscape',
        );
        await shot(page, 'hero-13-cytoscape.png');

        await page.locator('#renderer-spacegraph').click();
        await page.waitForTimeout(800);

        // ─── FRACTAL DEMO: Continuous zoom flight ───
        await bootEntry(page, demoEntry('fractal')!);

        await page.waitForFunction(
            () => document.querySelector('#app canvas') !== null,
            undefined,
            { timeout: 25_000 },
        );

        const fractalCanvas = page.locator('#app canvas').first();
        await expect(fractalCanvas).toBeVisible();
        await page.waitForTimeout(500);
        await shot(page, 'hero-14-fractal-overview.png');

        // Smooth continuous zoom using mouse wheel (more natural than keyboard)
        const fbox = await fractalCanvas.boundingBox();
        const fcx = fbox!.x + fbox!.width / 2;
        const fcy = fbox!.y + fbox!.height / 2;
        await page.mouse.move(fcx, fcy);

        // Zoom flight: Overview → Cluster → Detail → Micro → Nano
        for (let level = 0; level < 5; level++) {
            for (let i = 0; i < 3; i++) {
                await page.mouse.wheel(0, -600);
                await page.waitForTimeout(150);
            }
            await page.waitForTimeout(500);
            const levelNames = ['overview', 'cluster', 'detail', 'micro', 'nano'];
            await shot(page, `hero-15-fractal-${levelNames[level]}.png`);
        }

        // Pan at nano level
        await page.mouse.move(fcx, fcy);
        await page.mouse.down();
        await page.mouse.move(fcx - 100, fcy - 80);
        await page.mouse.up();
        await page.waitForTimeout(500);
        await shot(page, 'hero-16-fractal-nano-pan.png');

        // Zoom back out rapidly
        for (let i = 0; i < 15; i++) {
            await page.mouse.wheel(0, 600);
            await page.waitForTimeout(80);
        }
        await page.waitForTimeout(500);

        // ─── PHYSICS DEMO: Watch simulation with camera tracking ───
        await bootEntry(page, demoEntry('physics')!);

        await page.waitForFunction(
            () => document.querySelector('#app canvas') !== null,
            undefined,
            { timeout: 25_000 },
        );

        const physicsCanvas = page.locator('#app canvas').first();
        await expect(physicsCanvas).toBeVisible();
        await page.waitForTimeout(500);

        const pbox = await physicsCanvas.boundingBox();
        const pcx = pbox!.x + pbox!.width / 2;
        const pcy = pbox!.y + pbox!.height / 2;

        // Initial view
        await shot(page, 'hero-17-physics-start.png');

        // Let physics run, capture at intervals with slight camera motion
        for (let frame = 0; frame < 6; frame++) {
            await page.waitForTimeout(1200);

            // Gentle orbit to show 3D physics
            await page.mouse.move(pcx, pcy);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(
                pcx + 80 * Math.sin(frame * 1.0),
                pcy + 50 * Math.cos(frame * 1.0),
            );
            await page.mouse.up({ button: 'right' });
            await page.waitForTimeout(200);

            await shot(page, `hero-18-physics-frame-${frame}.png`);
        }

        // Settled state
        await page.waitForTimeout(2000);
        await shot(page, 'hero-19-physics-settled.png');

        // ─── PERFORMANCE DEMO: 500 nodes with dynamic camera ───
        await bootEntry(page, demoEntry('performance')!);

        await page.waitForFunction(
            () => document.querySelector('#app canvas') !== null,
            undefined,
            { timeout: 35_000 },
        );

        const perfCanvas = page.locator('#app canvas').first();
        await expect(perfCanvas).toBeVisible();

        const perfBox = await perfCanvas.boundingBox();
        const perfCx = perfBox!.x + perfBox!.width / 2;
        const perfCy = perfBox!.y + perfBox!.height / 2;

        await page.waitForTimeout(1500);
        await shot(page, 'hero-20-performance-500nodes.png');

        // Dramatic camera flight through 500 nodes
        // 1. Wide establishing shot
        await page.mouse.move(perfCx, perfCy);
        for (let i = 0; i < 3; i++) {
            await page.mouse.wheel(0, 600);
            await page.waitForTimeout(150);
        }
        await page.waitForTimeout(300);
        await shot(page, 'hero-21-perf-wide.png');

        // 2. Dive into cluster
        await page.mouse.move(perfCx, perfCy);
        await page.mouse.down();
        await page.mouse.move(perfCx - 150, perfCy - 100);
        await page.mouse.up();
        await page.waitForTimeout(300);

        for (let i = 0; i < 5; i++) {
            await page.mouse.wheel(0, -500);
            await page.waitForTimeout(120);
        }
        await page.waitForTimeout(300);
        await shot(page, 'hero-22-perf-dive.png');

        // 3. Orbit around cluster
        for (let i = 0; i < 4; i++) {
            await page.mouse.move(perfCx, perfCy);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(
                perfCx + 200 * Math.sin(i * 1.57),
                perfCy + 150 * Math.cos(i * 1.57),
            );
            await page.mouse.up({ button: 'right' });
            await page.waitForTimeout(400);
            await shot(page, `hero-23-perf-orbit-${i}.png`);
        }

        // 4. Pull back out
        for (let i = 0; i < 6; i++) {
            await page.mouse.wheel(0, 500);
            await page.waitForTimeout(120);
        }
        await page.waitForTimeout(300);
        await shot(page, 'hero-24-perf-pullback.png');

        // ─── EDGE FLOW DEMO: Animated flow with camera ───
        await bootEntry(page, demoEntry('edge-flow')!);

        await page.waitForFunction(
            () => document.querySelector('#app canvas') !== null,
            undefined,
            { timeout: 25_000 },
        );

        const flowCanvas = page.locator('#app canvas').first();
        await expect(flowCanvas).toBeVisible();

        const flBox = await flowCanvas.boundingBox();
        const flCx = flBox!.x + flBox!.width / 2;
        const flCy = flBox!.y + flBox!.height / 2;

        await page.waitForTimeout(1000);

        // Capture flow animation at multiple phases with camera
        for (let phase = 0; phase < 4; phase++) {
            await page.waitForTimeout(1500);

            // Slow orbit to show flow direction
            await page.mouse.move(flCx, flCy);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(
                flCx + 120 * Math.sin(phase * 1.5),
                flCy + 80 * Math.cos(phase * 1.5),
            );
            await page.mouse.up({ button: 'right' });
            await page.waitForTimeout(300);

            await shot(page, `hero-25-flow-phase-${phase}.png`);
        }

        // ─── FINAL: Return to main demo for hero ending ───
        await bootEntry(page, demoEntry('index')!);

        await page.waitForFunction(
            () => document.getElementById('stage')?.getAttribute('data-renderer') === 'spacegraph',
            undefined,
            { timeout: 15_000 },
        );

        await page.locator('#fit-all').click();
        await page.waitForTimeout(800);
        await page.locator('#depth-orbit').click();
        await page.waitForTimeout(2000); // Beautiful auto-orbit for ending

        await shot(page, 'hero-26-finale-orbit.png');
    });
});
