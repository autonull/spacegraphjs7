import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';

export type Def = {
    key: string;
    title: string;
    columns: number;
    rows: number;
    scale: number;
    offset: [number, number];
    kind: string;
};

export type Status = {
    unread: boolean;
    busy: boolean;
    idle: string;
    scroll?: { offset: number; total: number };
};

export type Zt = {
    ready?: boolean;
    mode(): string;
    defs(): Def[];
    focused(): string | undefined;
    text(key: string): string;
    setFocused(key: string | undefined): void;
    notes(): string[];
    panels(): string[];
    panelOpen(key: string): boolean;
    togglePanel(key: string): void;
    keyboards(): string[];
    keyboardOpen(key: string): boolean;
    toggleKeyboard(key: string): void;
    reopenClosed(): void;
    duplicate(key: string): void;
    severPty(key: string): void;
    addNote(): void;
    addTerminal(size?: { columns?: number; rows?: number }): void;
    rename(key: string, title: string): void;
    closedCount(): number;
    fitPanel(key: string): void;
    fitAll(): void;
    fitTerminal(key: string): void;
    history(key: string): { offset: number; total: number } | undefined;
    status(key: string): Status;
    cwd(key: string): string | undefined;
    selection(): { key: string; text: string } | undefined;
    copy(): void;
    capabilities(): string[];
    metaframes(): { active(): { affordance: string }[] };
    framePoint(key: string, areaId: string): { x: number; y: number } | undefined;
    screenBox(key: string): { x: number; y: number; width: number; height: number } | undefined;
    dockPoint(id: string, areaId: string): { x: number; y: number } | undefined;
    dockArea(
        id: string,
        areaId: string,
    ): { x: number; y: number; width: number; height: number } | undefined;
    frameHover(): { key: string; areaId?: string } | undefined;
    renderer: {
        getViewport(): { zoom: number; center: [number, number, number] };
        setViewport(viewport: { zoom: number; center: [number, number, number] }): void;
        getModel(): {
            nodes: {
                id: string;
                kind?: string;
                label?: string;
                position: [number, number, number];
                size: [number, number, number];
                data?: Record<string, unknown>;
            }[];
        } | null;
    };
};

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
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
        if (proc.exitCode !== null) throw new Error(`vite exited early (${proc.exitCode})`);
        try {
            const res = await fetch(BASE);
            if (res.ok) return proc;
        } catch {
            // not up yet
        }
        await new Promise((done) => setTimeout(done, 400));
    }
    proc.kill('SIGTERM');
    throw new Error('vite did not come up');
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
