import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';
import { ptyHostPlugin } from './plugins/pty-host.ts';
import { piAliases } from '../pi-kit/vite.ts';

const root = resolve(import.meta.dirname);
const PTY_PORT = Number(process.env.ZOOM_TERMINAL_PTY_PORT ?? 5190);
const workspace = resolve(root, '../..');

export default defineConfig({
    plugins: [solid(), ptyHostPlugin(PTY_PORT)],
    root,
    resolve: {
        dedupe: ['three'],
        alias: piAliases(
            workspace,
            [
                ['kernel', 'kernel'],
                ['agent', 'domain/agent'],
                ['source', 'domain/source'],
                ['renderer', 'renderer'],
                ['spacegraph-renderer', 'spacegraph-renderer'],
            ],
            [
                {
                    find: /^@spacegraphjs\/shared\/tokens$/,
                    replacement: resolve(workspace, 'packages/shared/src/tokens.ts'),
                },
                // `tui` imports `node:fs` for its real-terminal stdout path only; the
                // headless app this demo drives never calls it (see pi-repl's shim).
                {
                    find: /^node:fs$/,
                    replacement: resolve(root, '../pi-repl/src/node-fs-shim.ts'),
                },
            ],
        ),
    },
    server: {
        host: '0.0.0.0',
        port: Number(process.env.ZOOM_TERMINAL_PORT ?? 5188),
        strictPort: true,
        proxy: {
            '/pty': { target: `http://127.0.0.1:${PTY_PORT}`, ws: true },
            '/pty-health': { target: `http://127.0.0.1:${PTY_PORT}` },
            '/pty-stats': { target: `http://127.0.0.1:${PTY_PORT}` },
        },
    },
    build: {
        outDir: resolve(root, 'dist'),
        emptyOutDir: true,
        rollupOptions: {
            input: {
                main: resolve(root, 'index.html'),
            },
        },
    },
});
