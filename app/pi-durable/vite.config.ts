import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = resolve(import.meta.dirname);
const workspace = resolve(root, '../..');
const server = process.env.PI_DURABLE_SERVER_PORT ?? '8788';

export default defineConfig({
    root,
    resolve: {
        dedupe: ['three'],
        alias: [
            { find: /^spacegraphjs$/, replacement: resolve(workspace, 'src/index.ts') },
            {
                find: /^spacegraphjs\/layout-registry$/,
                replacement: resolve(workspace, 'src/core/layout-registry.ts'),
            },
            { find: /^spacegraphjs\/(.+)$/, replacement: resolve(workspace, 'src/$1') },
            {
                find: /^pi-kit\/durable$/,
                replacement: resolve(root, '../pi-kit/src/durable/index.ts'),
            },
            { find: /^pi-kit$/, replacement: resolve(root, '../pi-kit/src/index.ts') },
            {
                find: /^@spacegraphjs\/config\/library$/,
                replacement: resolve(workspace, 'packages/config/src/library.ts'),
            },
            ...[
                ['adapter', 'adapter'],
                ['agent', 'domain/agent'],
                ['config', 'config'],
                ['fractal-workspace', 'fractal-workspace'],
                ['kernel', 'kernel'],
                ['renderer', 'renderer'],
                ['spacegraph-renderer', 'spacegraph-renderer'],
                ['weave', 'weave'],
            ].map(([name, dir]) => ({
                find: new RegExp(`^@spacegraphjs/${name}$`),
                replacement: resolve(workspace, 'packages', dir, 'src/index.ts'),
            })),
        ],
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
