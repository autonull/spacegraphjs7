import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';
import dts from 'vite-plugin-dts';
import { LIBRARY_ENTRIES } from './script/library-entries.ts';

export default defineConfig({
    // Resolve the workspace contract packages from source, as the dev and Vitest configs do: the
    // installed `file:` copies can lag an in-place rebuild (notably during a git-dependency `prepare`).
    resolve: {
        alias: [
            {
                find: /^@spacegraphjs\/shared$/,
                replacement: resolve(import.meta.dirname, 'packages/shared/src/index.ts'),
            },
            {
                find: /^@spacegraphjs\/shared\/(.+)$/,
                replacement: resolve(import.meta.dirname, 'packages/shared/src/$1'),
            },
            {
                find: /^@spacegraphjs\/renderer$/,
                replacement: resolve(import.meta.dirname, 'packages/renderer/src/index.ts'),
            },
            {
                find: /^@spacegraphjs\/renderer\/(.+)$/,
                replacement: resolve(import.meta.dirname, 'packages/renderer/src/$1'),
            },
        ],
    },
    build: {
        lib: {
            // One bundle per export subpath, so a consumer can import `spacegraphjs/layout` without pulling
            // the whole library. Shared code lands in common chunks that the entries import relatively.
            entry: Object.fromEntries(
                LIBRARY_ENTRIES.map((entry) => [
                    entry.name,
                    resolve(import.meta.dirname, entry.source),
                ]),
            ),
            formats: ['es'],
            fileName: (_format, name) => `${name}.js`,
        },
        outDir: 'dist',
        emptyOutDir: true,
        rollupOptions: {
            external: [
                'three',
                'gsap',
                'mitt',
                'onnxruntime-web',
                'three-mesh-bvh',
                'chart.js',
                'katex',
                '@monaco-editor/loader',
            ],
            output: {
                globals: {
                    three: 'THREE',
                    gsap: 'gsap',
                    mitt: 'mitt',
                    'onnxruntime-web': 'ort',
                    'three-mesh-bvh': 'ThreeMeshBVH',
                },
            },
        },
    },
    // @ts-expect-error
    plugins: [
        solid(),
        dts({
            insertTypesEntry: true,
            exclude: ['test/**', 'app/demo/**', 'script/**'],
            skipDiagnostics: true,
        }),
    ],
});
