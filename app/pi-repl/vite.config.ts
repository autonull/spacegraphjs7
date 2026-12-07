import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = resolve(import.meta.dirname);
const workspace = resolve(root, '../..');

export default defineConfig({
    root,
    resolve: {
        dedupe: ['three'],
        alias: [
            { find: /^spacegraphjs$/, replacement: resolve(workspace, 'src/index.ts') },
            { find: /^spacegraphjs\/(.+)$/, replacement: resolve(workspace, 'src/$1') },
            {
                find: /^pi-kit\/durable$/,
                replacement: resolve(root, '../pi-kit/src/durable/index.ts'),
            },
            { find: /^pi-kit$/, replacement: resolve(root, '../pi-kit/src/index.ts') },
            {
                find: /^@spacegraphjs\/kernel$/,
                replacement: resolve(workspace, 'packages/kernel/src/index.ts'),
            },
            {
                find: /^@spacegraphjs\/agent$/,
                replacement: resolve(workspace, 'packages/domain/agent/src/index.ts'),
            },
            {
                find: /^@spacegraphjs\/source$/,
                replacement: resolve(workspace, 'packages/domain/source/src/index.ts'),
            },
            {
                find: /^@spacegraphjs\/renderer$/,
                replacement: resolve(workspace, 'packages/renderer/src/index.ts'),
            },
            {
                find: /^@spacegraphjs\/spacegraph-renderer$/,
                replacement: resolve(workspace, 'packages/spacegraph-renderer/src/index.ts'),
            },
            {
                find: /^@spacegraphjs\/shared\/tokens$/,
                replacement: resolve(workspace, 'packages/shared/src/tokens.ts'),
            },
        ],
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
            },
        },
    },
});
