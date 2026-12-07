import { resolve } from 'node:path';
import type { Alias } from 'vite';

/** Alias entries every pi app shares: the library and pi-kit from source, plus its workspace packages. */
export const piAliases = (
    workspace: string,
    packages: readonly (readonly [name: string, dir: string])[],
    extra: readonly Alias[] = [],
): Alias[] => [
    ...extra,
    { find: /^spacegraphjs$/, replacement: resolve(workspace, 'src/index.ts') },
    { find: /^spacegraphjs\/(.+)$/, replacement: resolve(workspace, 'src/$1') },
    {
        find: /^pi-kit\/durable$/,
        replacement: resolve(workspace, 'app/pi-kit/src/durable/index.ts'),
    },
    { find: /^pi-kit$/, replacement: resolve(workspace, 'app/pi-kit/src/index.ts') },
    ...packages.map(([name, dir]) => ({
        find: new RegExp(`^@spacegraphjs/${name}$`),
        replacement: resolve(workspace, 'packages', dir, 'src/index.ts'),
    })),
];

/** The layout registry lives outside the `src/$1` subpath convention. */
export const layoutRegistryAlias = (workspace: string): Alias => ({
    find: /^spacegraphjs\/layout-registry$/,
    replacement: resolve(workspace, 'src/core/layout-registry.ts'),
});
