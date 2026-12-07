import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';
import { layoutRegistryAlias, piAliases } from '../pi-kit/vite.ts';

const root = resolve(import.meta.dirname);
const workspace = resolve(root, '../..');
const server = process.env.PI_DURABLE_SERVER_PORT ?? '8788';

export default defineConfig({
    plugins: [solid()],
    root,
    resolve: {
        dedupe: ['three'],
        alias: piAliases(
            workspace,
            [
                ['adapter', 'adapter'],
                ['agent', 'domain/agent'],
                ['config', 'config'],
                ['fractal-workspace', 'fractal-workspace'],
                ['kernel', 'kernel'],
                ['renderer', 'renderer'],
                ['spacegraph-renderer', 'spacegraph-renderer'],
                ['weave', 'weave'],
            ],
            [
                layoutRegistryAlias(workspace),
                {
                    find: /^@spacegraphjs\/config\/library$/,
                    replacement: resolve(workspace, 'packages/config/src/library.ts'),
                },
            ],
        ),
    },
    server: {
        host: '0.0.0.0',
        port: Number(process.env.PI_DURABLE_WEB_PORT ?? 5176),
        headers:
            process.env.SG_DURABLE_E2E === '1'
                ? { 'Cache-Control': 'public, max-age=3600' }
                : undefined,
        proxy: {
            '/events': { target: `http://127.0.0.1:${server}`, changeOrigin: false },
            '/api': { target: `http://127.0.0.1:${server}`, changeOrigin: false },
        },
    },
    build: {
        outDir: resolve(root, 'dist'),
        emptyOutDir: true,
    },
});
