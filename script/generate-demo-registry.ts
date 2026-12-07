import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DEMO_META } from '../app/demo/src/demo-meta.ts';

// Regenerates app/demo/src/registry.ts — the one catalogue every demo surface reads (the
// showcase menu, the labs index, the screenshot/atlas tests, the tuning loop). The folder tree
// decides membership: add or remove a file under html/ or demos/ and regenerate. Facts a walk
// cannot know (stub status, tuning targets, boot flags) live in app/demo/src/demo-meta.ts.
// Run after adding, removing or recategorizing a demo: `pnpm exec tsx script/generate-demo-registry.ts`.

const root = resolve(import.meta.dirname, '..');
const demo = resolve(root, 'app/demo');

const labels = {
    core: 'Core hosts',
    interaction: 'Interaction & navigation',
    layout: 'Layout & structure',
    rendering: 'Rendering & node types',
    plugins: 'Plugins & diagrams',
    smoke: 'Smoke & diagnostics',
} as const;

type Raw = { id: string; category: string; path: string; kind: string; external?: boolean };

const titleOf = (file: string, fallback: string): string => {
    const head = readFileSync(file, 'utf8').slice(0, 8192);
    const match = head.match(/<title>([^<]*)<\/title>/i);
    if (!match) return fallback;
    const title = match[1]!.trim().replace(/\s+/g, ' ');
    const brand = title.split(/\s+[—–-]\s+/).filter((part) => !/spacegraph/i.test(part));
    return brand.join(' — ').trim() || title;
};

const pretty = (id: string) =>
    id
        .split(/[-_]+/)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');

/** Local module scripts an HTML entry loads directly; their nondeterminism is the entry's. */
const entryScripts = (file: string): string[] =>
    [...readFileSync(file, 'utf8').matchAll(/<script[^>]*src=["']([^"']+)["']/g)]
        .map((match) => match[1]!)
        .filter((src) => src.startsWith('.'))
        .map((src) => resolve(dirname(file), src))
        .filter((path) => existsSync(path));

const discovered: Raw[] = [];
const walk = (dir: string, extension: string, prefix = '', category = 'core', kind = 'html') => {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
        if (item.name === 'node_modules' || item.name === 'dist') continue;
        const relative = `${prefix}${item.name}`;
        if (item.isDirectory())
            walk(resolve(dir, item.name), extension, `${relative}/`, item.name, kind);
        else if (item.name.endsWith(extension) && item.name !== 'index.ts')
            discovered.push({
                id: item.name.slice(0, -extension.length),
                category,
                path: relative,
                kind,
            });
    }
};
walk(resolve(demo, 'html'), '.html', 'html/');
walk(resolve(demo, 'demos'), '.ts', 'demos/', 'core', 'module');
for (const id of ['index', 'showcase', 'explorer', 'catalogue', 'flagship', 'learn', 'pi-durable'])
    discovered.push({ id, category: 'core', path: `${id}.html`, kind: 'host' });

// Sibling apps keep their own Vite servers and builds; the catalogue lists them so every menu
// can name them, but the demo build does not bundle them (`external`).
const apps: Raw[] = [
    { id: 'pi', category: 'core', path: 'app/pi/index.html', kind: 'app', external: true },
    { id: 'pi-engine', category: 'core', path: 'app/pi/engine.html', kind: 'app', external: true },
    { id: 'pi-study', category: 'core', path: 'app/pi/study.html', kind: 'app', external: true },
    {
        id: 'pi-durable-app',
        category: 'core',
        path: 'app/pi-durable/index.html',
        kind: 'app',
        external: true,
    },
    {
        id: 'pi-repl',
        category: 'core',
        path: 'app/pi-repl/index.html',
        kind: 'app',
        external: true,
    },
    {
        id: 'pi-repl-hybrid',
        category: 'core',
        path: 'app/pi-repl/hybrid.html',
        kind: 'app',
        external: true,
    },
    {
        id: 'devtools-host',
        category: 'core',
        path: 'packages/devtools-host/devtools.html',
        kind: 'app',
        external: true,
    },
    {
        id: 'devtools-host-panel',
        category: 'core',
        path: 'packages/devtools-host/panel.html',
        kind: 'app',
        external: true,
    },
];
discovered.push(...apps);

const seenKeys = new Set<string>();
const linesFor = (kind: string) =>
    discovered
        .filter((entry) => entry.kind === kind)
        .sort((a, b) => a.category.localeCompare(b.category) || a.id.localeCompare(b.id))
        .map((entry) => {
            const file = entry.external ? resolve(root, entry.path) : resolve(demo, entry.path);
            if (!existsSync(file)) throw new Error(`catalogue: missing ${entry.path}`);
            const meta = DEMO_META[entry.path];
            const status = meta?.status ?? 'implemented';
            if (status === 'stub' && !meta?.reason)
                throw new Error(
                    `catalogue: ${entry.path} is a stub without a reason in demo-meta.ts`,
                );
            const ready =
                meta?.ready ??
                (entry.kind === 'module' || entry.id === 'showcase'
                    ? '__DEMO_READY'
                    : entry.kind === 'html' || entry.id === 'index' || entry.id === 'explorer'
                      ? '__ready'
                      : 'dom');
            const live =
                meta?.live ??
                (!entry.external &&
                    /Math\.random|Date\.now|requestAnimationFrame/.test(
                        [file, ...entryScripts(file)]
                            .map((f) => readFileSync(f, 'utf8'))
                            .join('\n'),
                    ));
            const key = `${entry.kind}:${entry.category}:${entry.id}`;
            if (seenKeys.has(key)) throw new Error(`catalogue: duplicate key ${key}`);
            seenKeys.add(key);
            const title =
                meta?.title ??
                (entry.kind === 'module' ? pretty(entry.id) : titleOf(file, pretty(entry.id)));
            const fields = [
                `id: '${entry.id}'`,
                `key: '${key}'`,
                `category: '${entry.category}'`,
                `path: '${entry.path}'`,
                `kind: '${entry.kind}'`,
                `title: '${title.replace(/'/g, "\\'")}'`,
                `status: '${status}'`,
                ...(status === 'stub' ? [`reason: '${meta!.reason!.replace(/'/g, "\\'")}'`] : []),
                `ready: '${ready}'`,
                `tune: ${meta?.tune ?? false}`,
                ...(meta?.smoke ? ['smoke: true'] : []),
                ...(live ? ['live: true'] : []),
                ...(entry.external ? ['external: true'] : []),
            ];
            return `    { ${fields.join(', ')} },`;
        })
        .join('\n');

const knownPaths = new Set(discovered.map((entry) => entry.path));
for (const path of Object.keys(DEMO_META))
    if (!knownPaths.has(path))
        throw new Error(`catalogue: demo-meta.ts names ${path}, which is not a discovered demo`);

const hosts = linesFor('host');
const pages = linesFor('html');
const modules = linesFor('module');
const appsBlock = linesFor('app');

const source = `// Generated by script/generate-demo-registry.ts — edit the folder tree and src/demo-meta.ts,
// not this file. This catalogue is the single list every demo surface reads: the showcase menu,
// the labs index, the learn table, the screenshot/atlas tests and the tuning loop. See
// docs/demo-system.md for the metamodel.

export const CATEGORIES = ${JSON.stringify(labels, null, 4)} as const;

export type Category = keyof typeof CATEGORIES;
export type DemoKind = 'host' | 'html' | 'module' | 'app';
export type DemoStatus = 'implemented' | 'stub';
export type DemoReady = '__ready' | '__DEMO_READY' | 'dom';

export interface DemoEntry {
    readonly id: string;
    /** Unique across kinds (\`kind:category:id\`). Four ids exist twice — fractal, edge-flow,
        performance and physics are both an HTML page and a module demo. */
    readonly key: string;
    readonly category: Category;
    readonly path: string;
    readonly kind: DemoKind;
    readonly title: string;
    readonly status: DemoStatus;
    /** Stubs only: why the entry is not implemented yet. Menus render this verbatim. */
    readonly reason?: string;
    /** Window flag set at first frame (\`__ready\` / \`__DEMO_READY\`) or \`dom\` for pages without one. */
    readonly ready: DemoReady;
    /** Target of the aesthetic-tuning loop (scripts/tune.ts). */
    readonly tune: boolean;
    /** Keeps a pixel-smoke baseline; everything else is geometry-tested, not pixel-gated. */
    readonly smoke?: boolean;
    /**
     * Animated or nondeterministic source (Math.random / Date.now / requestAnimationFrame,
     * scanned by the generator, overridable in demo-meta.ts). The pixel-baseline gate skips
     * these; the demo atlas still captures them.
     */
    readonly live?: boolean;
    /** Sibling apps only: own Vite server and build; listed here, not bundled into dist-demo. */
    readonly external?: boolean;
}

const hosts: readonly DemoEntry[] = [
${hosts}
];

const pages: readonly DemoEntry[] = [
${pages}
];

const demos: readonly DemoEntry[] = [
${modules}
];

const apps: readonly DemoEntry[] = [
${appsBlock}
];

export const DEMOS: readonly DemoEntry[] = [...hosts, ...pages, ...demos, ...apps];

/** First entry with this id (hosts, then pages, then modules, then apps). Prefer demoByKey. */
const byId = new Map<string, DemoEntry>();
for (const entry of DEMOS) if (!byId.has(entry.id)) byId.set(entry.id, entry);
const byKey = new Map(DEMOS.map((entry) => [entry.key, entry]));

export const demoEntry = (id: string) => byId.get(id);
export const demoByKey = (key: string) => byKey.get(key);
export const demoPath = (id: string) => '/' + (byId.get(id)?.path ?? id + '.html');
/** Where a menu should send a click: modules run inside the showcase host, apps are external. */
export const demoHref = (entry: DemoEntry) =>
    entry.kind === 'module' ? '/showcase.html?demo=' + entry.id : '/' + entry.path;
export const isStub = (entry: DemoEntry) => entry.status === 'stub';
`;

const outIndex = process.argv.indexOf('--out');
const out = outIndex >= 0 ? resolve(process.argv[outIndex + 1]) : resolve(demo, 'src/registry.ts');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, source);
console.log(
    `registry: ${hosts.split('\n').length} hosts, ${pages.split('\n').length} html demos, ${modules.split('\n').length} modules, ${appsBlock.split('\n').length} apps`,
);
