import { resolve } from 'node:path';
import { SHOTS } from '../src/shots';
import {
    captureShotGroups,
    shotOutDir,
    sourceFingerprint,
    watchShotSources,
} from '../../../script/shot-runner';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const watch = args.includes('--watch') || args.includes('-w');
const positional = args.filter((arg) => !arg.startsWith('-'));
const id = positional[0] ?? 'all';
const requested = id
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
const outIndex = args.indexOf('--out');
const out = shotOutDir(root, outIndex >= 0 ? args[outIndex + 1]! : '../../docs/screenshots');
const valid = id === 'all' ? SHOTS : SHOTS.filter((shot) => requested.includes(shot.id));
if (id !== 'all' && (!valid.length || valid.length !== requested.length)) {
    console.error(`Unknown shot "${id}". Available: ${SHOTS.map((shot) => shot.id).join(', ')}`);
    process.exit(1);
}
const capture = (): boolean =>
    captureShotGroups(
        root,
        [
            {
                spec: 'tests/screenshots.spec.ts',
                ids: valid.map((shot) => shot.id),
                env: { SG_PI_SHOT: id === 'all' ? '' : requested.join(',') },
                extraArgs: ['--grep', id === 'all' ? 'shot:' : `shot: (${requested.join('|')})`],
            },
        ],
        { SG_PI_SHOTS: out },
    );
if (!capture()) process.exit(1);
console.log(`\nScreenshots written to ${out}`);
if (watch) {
    watchShotSources(
        700,
        sourceFingerprint(
            root,
            ['index.html', 'tests/screenshots.spec.ts'],
            ['src', '../../packages/shared/src'],
        ),
        capture,
    );
}
