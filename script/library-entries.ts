// The published surface of the root package: one entry per export subpath.
//
// `source` is the module the bundler takes, `name` is the flat file name it emits under `dist/`, and
// `types` is the declaration file `vite-plugin-dts` writes for that entry. The package's `exports` map
// and the build read the same list, and `test/package-exports.test.ts` asserts the two agree, so a
// subpath cannot be published without a build artifact behind it.
export type LibraryEntry = {
    /** The export subpath, "." for the package root. */
    subpath: string;
    /** The flat file name under `dist/`. */
    name: string;
    /** The module the bundler takes, relative to the repository root. */
    source: string;
    /** The declaration file under `dist/`, relative to the repository root. */
    types: string;
};

export const LIBRARY_ENTRIES: LibraryEntry[] = [
    { subpath: '.', name: 'index', source: 'src/index.ts', types: 'dist/index.d.ts' },
    {
        subpath: './activity',
        name: 'activity',
        source: 'src/activity.ts',
        types: 'dist/activity.d.ts',
    },
    { subpath: './core', name: 'core', source: 'src/core/index.ts', types: 'dist/core.d.ts' },
    {
        subpath: './layout-registry',
        name: 'layout-registry',
        source: 'src/core/layout-registry.ts',
        types: 'dist/layout-registry.d.ts',
    },
    { subpath: './edges', name: 'edges', source: 'src/edges/index.ts', types: 'dist/edges.d.ts' },
    {
        subpath: './edges/ladder',
        name: 'edges-ladder',
        source: 'src/edges/ladder.ts',
        types: 'dist/edges-ladder.d.ts',
    },
    { subpath: './nodes', name: 'nodes', source: 'src/nodes/index.ts', types: 'dist/nodes.d.ts' },
    {
        subpath: './plugins',
        name: 'plugins',
        source: 'src/plugins/index.ts',
        types: 'dist/plugins.d.ts',
    },
    {
        subpath: './plugins/mermaid',
        name: 'plugins-mermaid',
        source: 'src/plugins/mermaid/index.ts',
        types: 'dist/plugins-mermaid.d.ts',
    },
    { subpath: './input', name: 'input', source: 'src/input/index.ts', types: 'dist/input.d.ts' },
    {
        subpath: './inspect',
        name: 'inspect',
        source: 'src/inspect/index.ts',
        types: 'dist/inspect.d.ts',
    },
    {
        subpath: './policy',
        name: 'policy',
        source: 'src/policy/index.ts',
        types: 'dist/policy.d.ts',
    },
    { subpath: './utils', name: 'utils', source: 'src/utils/index.ts', types: 'dist/utils.d.ts' },
    { subpath: './types', name: 'types', source: 'src/types.ts', types: 'dist/types.d.ts' },
    { subpath: './builder', name: 'builder', source: 'src/builder.ts', types: 'dist/builder.d.ts' },
    { subpath: './zoom', name: 'zoom', source: 'src/zoom/index.ts', types: 'dist/zoom.d.ts' },
    {
        subpath: './layout',
        name: 'layout',
        source: 'src/layout/index.ts',
        types: 'dist/layout.d.ts',
    },
    {
        subpath: './levels',
        name: 'levels',
        source: 'src/levels/index.ts',
        types: 'dist/levels.d.ts',
    },
    {
        subpath: './representations',
        name: 'representations',
        source: 'src/representations/index.ts',
        types: 'dist/representations.d.ts',
    },
    { subpath: './reading', name: 'reading', source: 'src/reading.ts', types: 'dist/reading.d.ts' },
    {
        subpath: './commands',
        name: 'commands',
        source: 'src/commands/index.ts',
        types: 'dist/commands.d.ts',
    },
    {
        subpath: './view-state',
        name: 'view-state',
        source: 'src/view-state.ts',
        types: 'dist/view-state.d.ts',
    },
    {
        subpath: './composer',
        name: 'composer',
        source: 'src/composer.ts',
        types: 'dist/composer.d.ts',
    },
    {
        subpath: './terminal',
        name: 'terminal',
        source: 'src/terminal.ts',
        types: 'dist/terminal.d.ts',
    },
    {
        subpath: './documents',
        name: 'documents',
        source: 'src/documents.ts',
        types: 'dist/documents.d.ts',
    },
    {
        subpath: './salience',
        name: 'salience',
        source: 'src/salience/index.ts',
        types: 'dist/salience.d.ts',
    },
    {
        subpath: './widgets',
        name: 'widgets',
        source: 'src/widgets/index.ts',
        types: 'dist/widgets.d.ts',
    },
    { subpath: './a11y', name: 'a11y', source: 'src/a11y/index.ts', types: 'dist/a11y.d.ts' },
    {
        subpath: './navigation',
        name: 'navigation',
        source: 'src/navigation/index.ts',
        types: 'dist/navigation.d.ts',
    },
    {
        subpath: './overlays',
        name: 'overlays',
        source: 'src/overlays/index.ts',
        types: 'dist/overlays.d.ts',
    },
    { subpath: './depth', name: 'depth', source: 'src/depth/index.ts', types: 'dist/depth.d.ts' },
    {
        subpath: './control',
        name: 'control',
        source: 'src/control/index.ts',
        types: 'dist/control.d.ts',
    },
    {
        subpath: './vision',
        name: 'vision',
        source: 'src/vision/index.ts',
        types: 'dist/vision.d.ts',
    },
    {
        subpath: './motion',
        name: 'motion',
        source: 'src/motion/index.ts',
        types: 'dist/motion.d.ts',
    },
    { subpath: './world', name: 'world', source: 'src/world/index.ts', types: 'dist/world.d.ts' },
    {
        subpath: './experiments',
        name: 'experiments',
        source: 'src/experiments/index.ts',
        types: 'dist/experiments.d.ts',
    },
    {
        subpath: './quality',
        name: 'quality',
        source: 'src/quality/index.ts',
        types: 'dist/quality.d.ts',
    },
    {
        subpath: './SpaceGraph',
        name: 'SpaceGraph',
        source: 'src/SpaceGraph.ts',
        types: 'dist/SpaceGraph.d.ts',
    },
    {
        subpath: './plugins/MinimapPlugin',
        name: 'plugins/MinimapPlugin',
        source: 'src/plugins/MinimapPlugin.ts',
        types: 'dist/plugins/MinimapPlugin.d.ts',
    },
];
