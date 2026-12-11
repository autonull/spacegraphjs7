import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { waitForReady } from '../../../script/dev-runner';
import type { ZtApi } from '../src/api';

export type Zt = ZtApi;

/** The saved/current window shape `__zt.defs()` reports. */
export type Def = ReturnType<Zt['defs']>[number];

declare global {
    interface Window {
        __zt: Zt;
    }
}

/** Wait until the host's `__zt` API is installed (boot finished). */
export const readyOf = async (page: Page, timeout?: number): Promise<void> => {
    await page.waitForFunction(
        () => window.__zt?.ready === true,
        timeout === undefined ? undefined : { timeout },
    );
};

/** Shared dev-server boot and page geometry for the scripts and e2e tests. */
const root = resolve(import.meta.dirname, '..');

export const PORT = 5199;
export const BASE = `http://localhost:${PORT}/`;

/** Spawn vite on the harness port and wait until it answers. */
export const startVite = async (): Promise<ChildProcess> => {
    const proc = spawn(
        'pnpm',
        ['exec', 'vite', '--config', 'vite.config.ts', '--port', String(PORT), '--strictPort'],
        { cwd: root, stdio: 'ignore', env: { ...process.env, ZOOM_TERMINAL_NO_PTY: '1' } },
    );
    const ready = await waitForReady(
        BASE,
        30_000,
        () => proc.exitCode !== null || proc.signalCode !== null,
    );
    if (ready) return proc;
    proc.kill('SIGTERM');
    throw new Error(
        proc.exitCode === null ? 'vite did not come up' : `vite exited early (${proc.exitCode})`,
    );
};

export const centerOf = async (page: Page, selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`no box for ${selector}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** A window's one matrix node: its box is exactly the rendered grid. */
export const matrixOf = async (page: Page, key: string) => {
    const box = await page.evaluate((k) => window.__zt.screenBox(k), key);
    if (!box) throw new Error(`no matrix for ${key}`);
    const def = await page.evaluate(
        (k) => window.__zt.defs().find((entry) => entry.key === k),
        key,
    );
    if (!def) throw new Error(`no def ${key}`);
    const columns = Math.max(1, def.columns);
    const rows = Math.max(1, def.rows);
    return { box, columns, rows, width: box.width / columns, height: box.height / rows };
};

/** The screen point at the centre of a cell in a window's matrix. */
export const cellCenter = async (page: Page, key: string, x: number, y: number) => {
    const matrix = await matrixOf(page, key);
    return {
        x: matrix.box.x + (x + 0.5) * matrix.width,
        y: matrix.box.y + (y + 0.5) * matrix.height,
    };
};
