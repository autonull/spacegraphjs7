// The catalogue is one handoff: the folder tree, the generated registry, the meta overlay, the
// labs catalogue, the capability gallery and the tuning targets must agree. Drift is a failure.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEMOS, demoEntry } from '../app/demo/src/registry.ts';
import { DEMO_META } from '../app/demo/src/demo-meta.ts';
import { LAB_EXPERIMENTS } from '../app/demo/src/lab-catalogue.ts';
import { TARGET_DEMOS_FOR_TUNING } from '../app/demo/demo-capture.config.ts';

const root = resolve(import.meta.dirname, '..');
const demoRoot = resolve(root, 'app/demo');
const failures: string[] = [];
const fail = (message: string) => failures.push(message);
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

// Unique catalogue keys; stub entries carry a reason a menu can render.
const keys = new Set<string>();
for (const entry of DEMOS) {
    if (keys.has(entry.key)) fail(`duplicate catalogue key ${entry.key}`);
    keys.add(entry.key);
    if (entry.status === 'stub' && !entry.reason) fail(`${entry.key}: stub without a reason`);
    if (!['__ready', '__DEMO_READY', 'dom'].includes(entry.ready))
        fail(`${entry.key}: unknown ready flag ${entry.ready}`);
}

// Every catalogued path exists; every file in the tree is catalogued exactly once.
const catalogued = new Set(DEMOS.map((entry) => entry.path));
for (const entry of DEMOS) {
    const file = entry.external ? resolve(root, entry.path) : resolve(demoRoot, entry.path);
    if (!existsSync(file)) fail(`${entry.key}: missing ${entry.path}`);
}
const walk = (dir: string, extension: string, prefix: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
        if (item.name === 'node_modules' || item.name === 'dist') return [];
        const relative = `${prefix}${item.name}`;
        if (item.isDirectory()) return walk(resolve(dir, item.name), extension, `${relative}/`);
        return item.name.endsWith(extension) && item.name !== 'index.ts' ? [relative] : [];
    });
for (const path of [
    ...walk(resolve(demoRoot, 'html'), '.html', 'html/'),
    ...walk(resolve(demoRoot, 'demos'), '.ts', 'demos/'),
])
    if (!catalogued.has(path)) fail(`${path}: in the folder tree but not in the catalogue`);
for (const path of Object.keys(DEMO_META))
    if (!catalogued.has(path)) fail(`demo-meta.ts names ${path}, which is not catalogued`);

// A stub page or host must say so in the page itself; module stubs are rendered by showcase.html.
for (const entry of DEMOS.filter((candidate) => candidate.status === 'stub')) {
    if (entry.kind === 'module' || entry.kind === 'app') continue;
    if (!read(`app/demo/${entry.path}`).includes('Not implemented yet'))
        fail(`${entry.key}: stub page does not say “Not implemented yet”`);
}
const showcase = read('app/demo/showcase.html');
if (!showcase.includes('dataset.demoStub') || !showcase.includes('not implemented yet'))
    fail('showcase.html no longer renders stub panels for module demos');

// Labs are experiments with a proof; a stub lab would fail its own JOB line.
for (const lab of LAB_EXPERIMENTS)
    if (demoEntry(lab.id)?.status !== 'implemented')
        fail(`lab ${lab.id}: catalogue status is ${demoEntry(lab.id)?.status ?? 'missing'}`);

// Gallery stubs are declared in source next to their run(); each needs a reason.
const gallery = read('app/demo/src/gallery.ts');
const stubDecls = gallery.match(/status: 'stub',\n\s*reason: '[^']+'/g) ?? [];
const stubCount = (gallery.match(/status: 'stub'/g) ?? []).length;
if (stubDecls.length !== stubCount)
    fail(`gallery.ts: ${stubCount} stub capabilities but ${stubDecls.length} with reasons`);

// Tuning targets are catalogue facts, not a second hand list.
const tuneIds = DEMOS.filter((entry) => entry.tune).map((entry) => entry.id);
if (JSON.stringify([...TARGET_DEMOS_FOR_TUNING].sort()) !== JSON.stringify([...tuneIds].sort()))
    fail(`tuning targets ${TARGET_DEMOS_FOR_TUNING.join(', ')} != catalogue ${tuneIds.join(', ')}`);

// The browsable catalogue page renders from the registry, and every capture collection in the
// repo declares its shots against the catalogue (or, for the apps, its own scenario list).
const cataloguePage = read('app/demo/catalogue.html');
for (const needle of [
    "from './src/registry'",
    'DEMOS',
    'demoHref',
    'Not implemented yet',
    'CAPABILITIES',
    'LAB_EXPERIMENTS',
])
    if (!cataloguePage.includes(needle)) fail(`catalogue.html no longer renders ${needle}`);
for (const [file, needle] of [
    ['verification/capture.ts', 'bootEntry'],
    ['app/pi/src/shots.ts', 'export const SHOTS'],
    ['app/pi-durable/src/console-shots.ts', 'CONSOLE_SHOT_META'],
    ['app/pi-durable/src/session-shots.ts', 'SESSION_SHOTS'],
    ['app/pi-durable/src/shots.ts', 'HERO_SHOTS'],
] as const)
    if (!read(file).includes(needle)) fail(`${file} no longer declares ${needle}`);
if (!read('app/demo/tests/demo-screenshots.spec.ts').includes('entry.smoke'))
    fail('demo-screenshots.spec.ts no longer filters to catalogue `smoke` entries');
for (const file of ['app/demo/src/boot.ts', 'app/demo/framework.ts'])
    if (!read(file).includes('__sgDemo'))
        fail(`${file} no longer publishes the __sgDemo window protocol`);

// Screenshot baselines mirror the demo tree exactly: one PNG per gated entry at its demo
// path, nothing else (no legacy project-suffix files, no baselines for live entries).
const baselineRoot = resolve(demoRoot, 'tests/demo-screenshots.spec.ts-snapshots');
const expectedBaselines = new Set(
    DEMOS.filter((entry) => entry.smoke).map((entry) => entry.path.replace(/\.(html|ts)$/, '.png')),
);
for (const entry of DEMOS.filter((candidate) => candidate.smoke && candidate.live))
    fail(`${entry.key}: smoke entries must be deterministic (not live)`);
const actualBaselines = new Set(
    walk(baselineRoot, '.png', '').map((path) => path.replace(/\\/g, '/')),
);
for (const path of expectedBaselines)
    if (!actualBaselines.has(path)) fail(`missing baseline ${path}`);
for (const path of actualBaselines)
    if (!expectedBaselines.has(path)) fail(`stale baseline ${path} (no gated catalogue entry)`);

// Tours assert behavior and capture plain frames; pixel baselines under tours/ are stale.
const tourRoot = resolve(demoRoot, 'tests/tours');
for (const path of walk(tourRoot, '.png', '')) fail(`stale tour baseline ${path}`);
for (const entry of readdirSync(tourRoot, { withFileTypes: true }))
    if (entry.isDirectory() && entry.name.endsWith('-snapshots'))
        fail(`stale tour snapshots dir ${entry.name}`);
for (const file of readdirSync(tourRoot).filter((name) => name.endsWith('.spec.ts')))
    if (read(`app/demo/tests/tours/${file}`).includes('toHaveScreenshot'))
        fail(`tours/${file} pixel-gates; tours capture frames and assert state instead`);

// Screenshots are the artifact — no generated HTML indexes/reports anywhere in the pipeline.
for (const file of [
    'test/e2e/demo-capture.spec.ts',
    'test/e2e/inner-layout.spec.ts',
    'test/e2e/retro-style.spec.ts',
])
    if (read(file).includes("'index.html'")) fail(`${file} still writes an index.html report`);
for (const gone of [
    'script/shot-studio.ts',
    'test/e2e/atlas-kit.ts',
    'test/e2e/atlas-report.ts',
    'test/e2e/demo-atlas.spec.ts',
    'test/e2e/interaction-atlas.spec.ts',
])
    if (existsSync(resolve(root, gone)))
        fail(`${gone} returned: the harness/capture names replaced the atlas labels`);
if (existsSync(resolve(root, 'script/shot-studio.ts')))
    fail('script/shot-studio.ts returned: screenshots are plain PNGs, no HTML studio');

if (failures.length) throw new Error(`demo catalogue check failed:\n  ${failures.join('\n  ')}`);
console.log(
    `demo catalogue check passed: ${DEMOS.length} entries (${DEMOS.filter((e) => e.status === 'stub').length} stubs, ${stubCount} stub capabilities), tree, labs, gallery and tuning targets agree`,
);
