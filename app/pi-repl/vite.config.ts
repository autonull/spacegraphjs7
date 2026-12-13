import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';
import { piAliases } from '../pi-kit/vite.ts';

const root = resolve(import.meta.dirname);
const workspace = resolve(root, '../..');

export default defineConfig({
    plugins: [solid()],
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
                // headless apps these configs drive never call it (see
                // pi-kit/src/node-fs-shim.ts).
                {
                    find: /^node:fs$/,
                    replacement: resolve(root, '../pi-kit/src/node-fs-shim.ts'),
                },
            ],
        ),
    },
    server: {
        host: '0.0.0.0',
        port: Number(process.env.PI_REPL_PORT ?? 5177),
        headers:
            process.env.SG_DURABLE_E2E === '1'
                ? { 'Cache-Control': 'public, max-age=3600' }
                : undefined,
        proxy: {
            '/events': { target: 'http://127.0.0.1:8788', changeOrigin: false },
            '/api': { target: 'http://127.0.0.1:8788', changeOrigin: false },
        },
    },
    build: {
        outDir: resolve(root, 'dist'),
        emptyOutDir: true,
        rollupOptions: {
            input: {
                main: resolve(root, 'index.html'),
                hybrid: resolve(root, 'hybrid.html'),
                tui: resolve(root, 'tui.html'),
            },
        },
    },
});
