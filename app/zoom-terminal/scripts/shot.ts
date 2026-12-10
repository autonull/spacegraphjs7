import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

/**
 * Local screenshots for review. Everything is captured from the simulated
 * shells (`?mode=sim`): the virtual filesystem only, so no real home
 * directory, hostname, or process output can leak into an image. Output goes
 * to `shots/`, which is git-ignored — never commit it.
 */
const root = resolve(import.meta.dirname, '..');
const out = resolve(root, 'shots');
const PORT = 5199;
const BASE = `http://localhost:${PORT}/`;
const URL = `${BASE}?mode=sim`;

const waitForServer = async (proc: ReturnType<typeof spawn>): Promise<void> => {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
        if (proc.exitCode !== null) throw new Error(`vite exited early (${proc.exitCode})`);
        try {
            const res = await fetch(BASE);
            if (res.ok) return;
        } catch {
            // not up yet
        }
        await new Promise((done) => setTimeout(done, 400));
    }
    throw new Error('vite did not come up');
};

const ready = (page: import('@playwright/test').Page) =>
    page.waitForFunction(() => (window as { __zt?: { ready?: boolean } }).__zt?.ready === true, {
        timeout: 20_000,
    });

const centerOf = async (page: import('@playwright/test').Page, selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`no box for ${selector}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** The defs' promised grid; the matrix node's box is that grid. */
const matrixOf = async (page: import('@playwright/test').Page, key: string) => {
    const box = await page.locator(`[data-node-id="${key}:screen"]`).boundingBox();
    if (!box) throw new Error(`no matrix for ${key}`);
    const def = await page.evaluate(
        (k) =>
            (window as { __zt: { defs(): { key: string; columns: number; rows: number }[] } }).__zt
                .defs()
                .find((entry) => entry.key === k),
        key,
    );
    if (!def) throw new Error(`no def ${key}`);
    return {
        box,
        columns: def.columns,
        rows: def.rows,
        width: box.width / def.columns,
        height: box.height / def.rows,
    };
};

/** The centre of a cell in a window's matrix. */
const cellCenter = async (
    page: import('@playwright/test').Page,
    key: string,
    x: number,
    y: number,
) => {
    const matrix = await matrixOf(page, key);
    return {
        x: matrix.box.x + (x + 0.5) * matrix.width,
        y: matrix.box.y + (y + 0.5) * matrix.height,
    };
};

const main = async (): Promise<void> => {
    mkdirSync(out, { recursive: true });
    const proc = spawn(
        'pnpm',
        ['exec', 'vite', '--config', 'vite.config.ts', '--port', String(PORT), '--strictPort'],
        { cwd: root, stdio: 'ignore' },
    );
    try {
        await waitForServer(proc);
        const browser = await chromium.launch();
        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (msg) => {
            if (msg.type() === 'error') {
                const text = msg.text();
                // Filter out debug logs from setupScreenNodeDrag and resize handlers
                if (!text.includes('[setupScreenNodeDrag]') && !text.includes('[resize]')) {
                    errors.push(text);
                }
            }
        });
        await page.goto(URL);
        await ready(page);
        await page.evaluate(() =>
            (window as unknown as { __zt: { fitAll(): void } }).__zt.fitAll(),
        );
        await page.waitForTimeout(900);
        await page.screenshot({ path: resolve(out, '01-overview.png') });

        // Debug: dump frame-related DOM
        const frameDebug = await page.evaluate(() => {
            const frames = document.querySelectorAll('[data-zt-key]');
            const metaframes = document.querySelectorAll('[data-metaframe-move], [data-metaframe-resize]');
            const matrixNodes = document.querySelectorAll('[data-node-id$=":screen"]');
            return {
                frameCount: frames.length,
                metaframeCount: metaframes.length,
                matrixNodeCount: matrixNodes.length,
                frameKeys: Array.from(frames).map(f => f.getAttribute('data-zt-key')),
                matrixNodeKeys: Array.from(matrixNodes).map(n => n.getAttribute('data-node-id')),
            };
        });
        console.log('Frame debug:', JSON.stringify(frameDebug, null, 2));

        // Amber move metaframe on the head.
        const head = await centerOf(page, '[data-zt-key="build"] .pane-head[data-metaframe-move]');
        await page.mouse.move(head.x, head.y);
        await page.waitForTimeout(450);
        await page.screenshot({ path: resolve(out, '02-metaframe-move.png') });

        // Green resize metaframe on the corner grip.
        const grip = await centerOf(page, '[data-zt-key="shell"] .pane-resize[data-metaframe-resize]');
        await page.mouse.move(grip.x, grip.y);
        await page.waitForTimeout(450);
        await page.screenshot({ path: resolve(out, '03-metaframe-resize.png') });

        // Typing in the shell (virtual filesystem only).
        const row = await cellCenter(page, 'shell', 0, 2);
        await page.mouse.click(row.x, row.y);
        await page.waitForTimeout(300);
        await page.keyboard.type('ls');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(700);
        await page.screenshot({ path: resolve(out, '04-typing.png') });

        // Dive into one window.
        const logs = await cellCenter(page, 'logs', 0, 1);
        await page.mouse.click(logs.x, logs.y, { clickCount: 2 });
        await page.waitForTimeout(900);
        await page.screenshot({ path: resolve(out, '05-dive.png') });

        // Control satellite up close: a graph node beside its terminal;
        // its font stepper grows only that terminal.
        await page.evaluate(() =>
            (
                window as unknown as {
                    __zt: { togglePanel(k: string): void; fitPanel(k: string): void };
                }
            ).__zt.togglePanel('shell'),
        );
        await page.waitForTimeout(900);
        await page.locator('[data-node-id="shell:panel"] [data-zt-act="font-up"]').click();
        await page.locator('[data-node-id="shell:panel"] [data-zt-act="font-up"]').click();
        await page.waitForTimeout(700);
        await page.evaluate(() =>
            (window as unknown as { __zt: { fitPanel(k: string): void } }).__zt.fitPanel('shell'),
        );
        await page.waitForTimeout(900);
        await page.screenshot({ path: resolve(out, '06b-control-panel.png') });
        await page.evaluate(() =>
            (
                window as unknown as {
                    __zt: { togglePanel(k: string): void };
                }
            ).__zt.togglePanel('shell'),
        );
        await page.waitForTimeout(400);

        // Composed grid, framed.
        await page.locator('#tile').click();
        await page.waitForTimeout(400);
        await page.evaluate(() =>
            (window as unknown as { __zt: { fitAll(): void } }).__zt.fitAll(),
        );
        await page.waitForTimeout(900);
        await page.screenshot({ path: resolve(out, '06-tiled.png') });


        // Deep zoom: prove nothing sits between the lines.
        await page.evaluate(() =>
            (window as unknown as { __zt: { fitTerminal(k: string): void } }).__zt.fitTerminal(
                'shell',
            ),
        );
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
        await page.screenshot({ path: resolve(out, '07-deep-zoom.png') });

        // History: scroll a window back through output it already printed.
        await page.evaluate(() =>
            (window as unknown as { __zt: { fitAll(): void } }).__zt.fitAll(),
        );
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
        await page.screenshot({ path: resolve(out, '08-history.png') });

        // A note in the space, beside the window it describes.
        await page.locator('#add-note').click();
        await page.waitForTimeout(300);
        await page.keyboard.type('the log tail keeps printing\nwhile the camera is elsewhere');
        await page.waitForTimeout(300);
        await page.screenshot({ path: resolve(out, '09-note.png') });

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
        await page.screenshot({ path: resolve(out, '10-selection.png') });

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
