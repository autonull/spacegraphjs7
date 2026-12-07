import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';
import { layoutRegistryAlias, piAliases } from '../pi-kit/vite.ts';

const root = resolve(import.meta.dirname);
const workspace = resolve(root, '../..');
const server = process.env.PI_SERVER_PORT ?? '8787';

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
            ],
            [
                layoutRegistryAlias(workspace),
                {
                    find: /^pi-kit\/(.+)$/,
                    replacement: resolve(root, '../pi-kit/src/$1.ts'),
                },
                {
                    find: /^@spacegraphjs\/config\/library$/,
                    replacement: resolve(workspace, 'packages/config/src/library.ts'),
                },
                {
                    find: /^@spacegraphjs\/navigation\/follow$/,
                    replacement: resolve(workspace, 'packages/navigation/src/follow.ts'),
                },
            ],
        ),
    },
    server: {
        port: 5175,
        proxy: {
            '/events': { target: `http://127.0.0.1:${server}`, changeOrigin: false },
            '/prompt': { target: `http://127.0.0.1:${server}`, changeOrigin: false },
        },
    },
    build: {
        outDir: resolve(root, 'dist'),
        emptyOutDir: true,
        rollupOptions: {
            input: {
                main: resolve(root, 'index.html'),
                engine: resolve(root, 'engine.html'),
                study: resolve(root, 'study.html'),
            },
        },
    },
});
