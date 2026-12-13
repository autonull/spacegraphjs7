import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { BASE, cellCenter, matrixOf, readyOf, startVite } from './harness';

/**
 * Local screenshots for review. Everything is captured from the simulated
 * shells (`?mode=sim`): the virtual filesystem only, so no real home
 * directory, hostname, or process output can leak into an image. Output goes
 * to `shots/`, which is git-ignored — never commit it.
 */
const root = resolve(import.meta.dirname, '..');
const out = resolve(root, 'shots');
const URL = `${BASE}?mode=sim`;

// Headless SwiftShader composites stale tiles of the WebGL canvas layer
// after content changes (hover reveals render partial in captures while
// the GL backing store is correct). Overlay a readback <img> of each GL
// canvas for the capture so screenshots show what the backing store has.
const snap = async (page: Page, path: string): Promise<void> => {
    await page.evaluate(() => {
        for (const gl of document.querySelectorAll<HTMLCanvasElement>(
            'canvas:not([data-sg-affordance-overlay])',
        )) {
            const img = document.createElement('img');
            img.src = gl.toDataURL('image/png');
            img.dataset['shotGl'] = '1';
            const rect = gl.getBoundingClientRect();
            Object.assign(img.style, {
                position: 'fixed',
                left: `${rect.left}px`,
                top: `${rect.top}px`,
                width: `${rect.width}px`,
                height: `${rect.height}px`,
                pointerEvents: 'none',
            });
            gl.style.visibility = 'hidden';
            document.body.append(img);
        }
    });
    await page.screenshot({ path });
    await page.evaluate(() => {
        document.querySelectorAll('img[data-shot-gl]').forEach((img) => img.remove());
        document
            .querySelectorAll<HTMLCanvasElement>('canvas:not([data-sg-affordance-overlay])')
            .forEach((canvas) => {
                canvas.style.visibility = '';
            });
    });
};

const main = async (): Promise<void> => {
    mkdirSync(out, { recursive: true });
    const proc = await startVite();
    try {
        const browser = await chromium.launch();
        const page = await browser.newPage({
            viewport: { width: 1600, height: 1000 },
            // Review shots are the canonical dark look; the light scheme
            // (prefers-color-scheme) is verified separately.
            colorScheme: 'dark',
            // Capture at hi-DPI: DPR1 shots hid the minimap viewport-units
            // bug (physical pixels to THREE, doubled at DPR 2 — TODO9 §7).
            deviceScaleFactor: 2,
        });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (msg) => {
            if (msg.type() === 'error') errors.push(msg.text());
        });
        await page.goto(URL);
        await readyOf(page, 20_000);
        await page.evaluate(() => window.__zt.fitAll());
        await page.waitForTimeout(900);
        await snap(page, resolve(out, '01-overview.png'));

        // Glyph band: a short title and the unread dot, no buttons.
        await page.evaluate(() => {
            const vp = window.__zt.renderer.getViewport();
            if (vp) window.__zt.renderer.setViewport({ zoom: 0.35, center: vp.center });
        });
        await page.waitForTimeout(900);
        await snap(page, resolve(out, '01b-glyph-band.png'));
        await page.evaluate(() => window.__zt.fitAll());
        await page.waitForTimeout(900);

        // Headless tile lag: a freshly revealed plate can miss the first
        // screenshot (backing store is correct). A small camera nudge
        // invalidates the tile; the view returns to the same framing.
        const nudge = async (): Promise<void> => {
            for (const dx of [150, -150]) {
                await page.evaluate((shift) => {
                    const renderer = window.__zt.renderer;
                    const vp = renderer.getViewport();
                    renderer.setViewport({
                        zoom: vp.zoom,
                        center: [vp.center[0] + shift, vp.center[1], 0],
                    });
                }, dx);
                await page.waitForTimeout(250);
            }
        };

        // Head revealed on hover (native frame plate).
        const head = (await page.evaluate(() => window.__zt.framePoint('build', 'head')))!;
        await page.mouse.move(head.x, head.y);
        await page.waitForTimeout(450);
        await nudge();
        await page.mouse.move(head.x, head.y);
        await page.waitForTimeout(300);
        await snap(page, resolve(out, '02-metaframe-move.png'));

        // Grip accent on the corner.
        const grip = (await page.evaluate(() => window.__zt.framePoint('shell', 'grip')))!;
        await page.mouse.move(grip.x, grip.y);
        await page.waitForTimeout(450);
        await nudge();
        await page.mouse.move(grip.x, grip.y);
        await page.waitForTimeout(300);
        await snap(page, resolve(out, '03-metaframe-resize.png'));

        // Typing in the shell (virtual filesystem only).
        const row = await cellCenter(page, 'shell', 0, 2);
        await page.mouse.click(row.x, row.y);
        await page.waitForTimeout(300);
        await page.keyboard.type('ls');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(700);
        await snap(page, resolve(out, '04-typing.png'));

        // Dive into one window.
        const logs = await cellCenter(page, 'logs', 0, 1);
        await page.mouse.click(logs.x, logs.y, { clickCount: 2 });
        await page.waitForTimeout(900);
        await snap(page, resolve(out, '05-dive.png'));

        // Control satellite up close: a graph node beside its terminal;
        // its font stepper grows only that terminal.
        await page.evaluate(() => window.__zt.togglePanel('shell'));
        await page.waitForTimeout(900);
        for (let i = 0; i < 2; i += 1) {
            const fontUp = await page.evaluate(() =>
                window.__zt.dockPoint('shell:panel', 'font-up'),
            );
            if (!fontUp) throw new Error('no font-up dock point');
            await page.mouse.click(fontUp.x, fontUp.y);
            await page.waitForTimeout(250);
        }
        await page.waitForTimeout(700);
        await page.evaluate(() => window.__zt.fitPanel('shell'));
        await page.waitForTimeout(900);
        await snap(page, resolve(out, '06b-control-panel.png'));
        await page.evaluate(() => window.__zt.togglePanel('shell'));
        await page.waitForTimeout(400);

        // Composed grid, framed.
        await page.evaluate(() => (document.getElementById('tile') as HTMLButtonElement).click());
        await page.waitForTimeout(400);
        await page.evaluate(() => window.__zt.fitAll());
        await page.waitForTimeout(900);
        await snap(page, resolve(out, '06-tiled.png'));

        // Deep zoom: prove nothing sits between the lines.
        await page.evaluate(() => window.__zt.fitTerminal('shell'));
        await page.waitForTimeout(700);
        const zoomBox = (await matrixOf(page, 'shell')).box;
        if (zoomBox) {
            // Ctrl+wheel is the camera's: a bare wheel over a window scrolls
            // its history, exactly as it would in a real terminal.
            await page.mouse.move(zoomBox.x + 120, zoomBox.y + zoomBox.height / 2);
            await page.keyboard.down('Control');
            for (let i = 0; i < 14; i += 1) {
                await page.mouse.wheel(0, -400);
                await page.waitForTimeout(110);
            }
            await page.keyboard.up('Control');
        }
        await page.waitForTimeout(2500);
        await snap(page, resolve(out, '07-deep-zoom.png'));

        // History: scroll a window back through output it already printed.
        await page.evaluate(() => window.__zt.fitAll());
        await page.waitForTimeout(700);
        const logRow = await cellCenter(page, 'logs', 0, 3);
        await page.mouse.click(logRow.x, logRow.y);
        await page.waitForTimeout(200);
        await page.keyboard.type('seq 1 60');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(700);
        await page.mouse.move(logRow.x, logRow.y);
        await page.mouse.wheel(0, -240);
        await page.waitForTimeout(500);
        await snap(page, resolve(out, '08-history.png'));

        // A note in the space, beside the window it describes.
        await page.evaluate(() =>
            (document.getElementById('add-note') as HTMLButtonElement).click(),
        );
        await page.waitForTimeout(300);
        await page.keyboard.type('the log tail keeps printing\nwhile the camera is elsewhere');
        await page.waitForTimeout(300);
        await snap(page, resolve(out, '09-note.png'));

        // Selection: shift-drag over a window whose program takes the mouse,
        // then the highlight that Ctrl+Shift+C copies.
        const selected = await cellCenter(page, 'logs', 0, 4);
        await page.keyboard.down('Shift');
        await page.mouse.move(selected.x - 50, selected.y);
        await page.mouse.down();
        await page.mouse.move(selected.x + 120, selected.y + 3 * 40, { steps: 10 });
        await page.mouse.up();
        await page.keyboard.up('Shift');
        await page.waitForTimeout(400);
        await snap(page, resolve(out, '10-selection.png'));

        // On-screen keyboard satellite docked beneath the main shell.
        await page.evaluate(() => {
            window.__zt.toggleKeyboard('shell');
            window.__zt.fitAll();
        });
        await page.waitForTimeout(800);
        await snap(page, resolve(out, '12-keyboard.png'));

        // The light scheme in the friendly theme with the minimap on: its
        // backdrop follows the live theme switch, and unread windows ride
        // the same thumbnail pass as accent dots (P4's owed shot).
        const light = await browser.newPage({
            viewport: { width: 1600, height: 1000 },
            colorScheme: 'light',
            deviceScaleFactor: 2,
        });
        await light.goto(URL);
        await readyOf(light, 20_000);
        await light.evaluate(() => {
            (document.getElementById('minimap-toggle') as HTMLButtonElement).click();
            (document.getElementById('theme-friendly') as HTMLButtonElement).click();
            window.__zt.fitAll();
        });
        await light.waitForTimeout(1200);
        const lightState = await light.evaluate(() => ({
            theme: document.documentElement.dataset['theme'],
            minimap: document.getElementById('minimap-toggle')?.getAttribute('aria-pressed'),
            light: matchMedia('(prefers-color-scheme: light)').matches,
        }));
        if (lightState.theme !== 'friendly' || lightState.minimap !== 'true' || !lightState.light)
            throw new Error(`light minimap shot state: ${JSON.stringify(lightState)}`);
        await snap(light, resolve(out, '13-minimap-light.png'));
        await light.close();

        await browser.close();
        if (errors.length) {
            console.error('page errors:\n' + errors.join('\n'));
            process.exitCode = 1;
        } else {
            console.log(`shots written to ${out} (git-ignored, local review only)`);
        }
    } finally {
        proc.kill('SIGTERM');
    }
};

void main();
