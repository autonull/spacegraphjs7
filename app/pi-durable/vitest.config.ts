import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import root from '../../vitest.config.ts';
import { piVitestAliases } from '../pi-kit/vite.ts';

const workspace = resolve(import.meta.dirname, '../..');

export default defineConfig({
    ...root,
    resolve: {
        ...root.resolve,
        alias: [
            ...(Array.isArray(root.resolve?.alias) ? root.resolve.alias : []),
            ...piVitestAliases(workspace),
        ],
    },
    test: {
        ...root.test,
        environment: 'node',
        include: ['tests/**/*.test.ts'],
        setupFiles: [
            resolve(workspace, 'test/setupTests.ts'),
            resolve(workspace, 'test/vitest.setup.ts'),
        ],
    },
});
