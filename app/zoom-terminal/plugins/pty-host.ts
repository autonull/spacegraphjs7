import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { waitForReady } from '../../../script/dev-runner.ts';

/**
 * Start the PTY host beside the Vite dev server. The host is local and
 * required for a real-shell page: an already-running host is reused, and
 * a failed start stops the dev server with the reason instead of serving
 * a page whose windows cannot run the shell. `ZOOM_TERMINAL_NO_PTY=1`
 * opts out (the shot and render benches run simulated shells with
 * `?mode=sim`).
 */
export const ptyHostPlugin = (port: number): Plugin => {
    let child: ChildProcess | undefined;
    return {
        name: 'zoom-terminal-pty-host',
        apply: 'serve',
        async configureServer(server) {
            if (process.env.ZOOM_TERMINAL_NO_PTY === '1') return;
            const url = `http://127.0.0.1:${port}/pty-health`;
            if (await waitForReady(url, 250)) return;
            child = spawn('pnpm', ['exec', 'tsx', 'server/pty-host.ts'], {
                cwd: resolve(import.meta.dirname, '..'),
                stdio: 'inherit',
                shell: process.platform === 'win32',
                env: { ...process.env, ZOOM_TERMINAL_PTY_PORT: String(port) },
            });
            const ready = await waitForReady(
                url,
                10_000,
                () => child?.exitCode !== null || child?.signalCode !== null,
            );
            if (!ready)
                throw new Error(
                    `[zoom-terminal] the PTY host did not answer ${url} — see its output above. ` +
                        `If another process owns port ${port}, stop it or set ZOOM_TERMINAL_PTY_PORT.`,
                );
            const stop = (): void => {
                child?.kill('SIGTERM');
                child = undefined;
            };
            server.httpServer?.once('close', stop);
            process.once('exit', stop);
        },
    };
};
