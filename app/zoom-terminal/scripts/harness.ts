import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';

/** Shared dev-server boot for the screenshot and render-bench scripts. */
const root = resolve(import.meta.dirname, '..');

export const PORT = 5199;
export const BASE = `http://localhost:${PORT}/`;

/** Spawn vite on the harness port and wait until it answers. */
export const startVite = async (): Promise<ChildProcess> => {
    const proc = spawn(
        'pnpm',
        ['exec', 'vite', '--config', 'vite.config.ts', '--port', String(PORT), '--strictPort'],
        { cwd: root, stdio: 'ignore' },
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
