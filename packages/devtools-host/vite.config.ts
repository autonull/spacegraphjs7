import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
    root: __dirname,
    build: {
        outDir: resolve(__dirname, 'dist'),
        emptyOutDir: true,
        rollupOptions: {
            input: {
                devtools: resolve(__dirname, 'devtools.html'),
                panel: resolve(__dirname, 'panel.html'),
                background: resolve(__dirname, 'src/background.ts'),
                content: resolve(__dirname, 'src/content.ts'),
            },
            output: {
                entryFileNames: '[name].js',
                chunkFileNames: '[name].js',
                assetFileNames: '[name].[ext]',
            },
        },
        minify: false,
        sourcemap: true,
    },
    publicDir: resolve(__dirname, 'public'),
});
