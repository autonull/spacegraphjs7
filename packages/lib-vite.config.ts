import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

const DEFAULT_EXTERNAL = [
    'three',
    'gsap',
    'mitt',
    'onnxruntime-web',
    'three-mesh-bvh',
    'chart.js',
    'katex',
    'cytoscape',
    '@monaco-editor/loader',
    'spacegraphjs',
    /^spacegraphjs\//,
    /^@spacegraphjs\//,
];

/** The shared Vite build for a plain-TS package; pass record entries for a multi-entry package. */
export const libConfig = (
    entry: string | Record<string, string> = 'src/index.ts',
    external: (string | RegExp)[] = DEFAULT_EXTERNAL,
) =>
    defineConfig({
        build: {
            lib: {
                entry,
                formats: ['es'],
                fileName:
                    typeof entry === 'string'
                        ? () => 'index.js'
                        : (_format, entryName) => `${entryName}.js`,
            },
            outDir: 'dist',
            emptyOutDir: true,
            rollupOptions: { external },
        },
        plugins: [
            dts({
                include: ['src'],
                exclude: ['src/**/*.test.ts'],
                outDir: 'dist',
                entryRoot: 'src',
                skipDiagnostics: true,
            }),
        ],
    });

export default libConfig();
