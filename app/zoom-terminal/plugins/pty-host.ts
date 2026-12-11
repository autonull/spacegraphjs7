import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { waitForReady } from '../../../script/dev-runner.ts';

/**
 * Start the PTY host beside the Vite dev server. The host is local and
 * optional: an already-running host is reused, a failed start leaves the
 * simulated fallback and the header retry. `ZOOM_TERMINAL_NO_PTY=1` opts
 * out (the shot and render benches run simulated shells only).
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
                server.config.logger.warn(
                    `[zoom-terminal] ${url} did not answer — the PTY host failed to start; see its output above (after library changes, run \`pnpm run build:lib\` at the repo root)`,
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
