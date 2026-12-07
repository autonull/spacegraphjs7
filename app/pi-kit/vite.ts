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
    // Root src files import shared by bare specifier; resolution walks from the importer's
    // location, so the app's own link is not consulted — alias it here for every pi app.
    {
        find: /^@spacegraphjs\/shared$/,
        replacement: resolve(workspace, 'packages/shared/src/index.ts'),
    },
    {
        find: /^@spacegraphjs\/shared\/(.+)$/,
        replacement: resolve(workspace, 'packages/shared/src/$1'),
    },
    ...packages.map(([name, dir]) => ({
        find: new RegExp(`^@spacegraphjs/${name}$`),
        replacement: resolve(workspace, 'packages', dir, 'src/index.ts'),
    })),
];

/** Vitest aliases every pi app adds beyond the root config's: the agent domain package and pi-kit by subpath. */
export const piVitestAliases = (workspace: string): Alias[] => [
    {
        find: /^@spacegraphjs\/agent$/,
        replacement: resolve(workspace, 'packages/domain/agent/src/index.ts'),
    },
    { find: /^pi-kit$/, replacement: resolve(workspace, 'app/pi-kit/src/index.ts') },
    {
        find: /^pi-kit\/(.+)$/,
        replacement: resolve(workspace, 'app/pi-kit/src/$1.ts'),
    },
];

/** The layout registry lives outside the `src/$1` subpath convention. */
export const layoutRegistryAlias = (workspace: string): Alias => ({
    find: /^spacegraphjs\/layout-registry$/,
    replacement: resolve(workspace, 'src/core/layout-registry.ts'),
});
