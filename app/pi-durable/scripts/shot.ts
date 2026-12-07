import { resolve } from 'node:path';
import { SESSION_SHOTS } from '../src/session-shots';
import { CONSOLE_SHOTS, HERO_SHOTS } from '../src/shots';
import { STORIES } from '../src/stories';
import {
    captureShotGroups,
    shotOutDir,
    sourceFingerprint,
    watchShotSources,
} from '../../../script/shot-runner';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const watch = args.includes('--watch') || args.includes('-w');
const storiesOnly = args.includes('stories') || args.includes('--composite');
const requested = (args.find((arg) => !arg.startsWith('-')) ?? 'all').split(',').filter(Boolean);
const out = shotOutDir(root, process.env.SG_DURABLE_SHOTS ?? '../../docs/screenshots');
const heroIDs = HERO_SHOTS.map((shot) => shot.id);
const consoleIDs = CONSOLE_SHOTS.map((shot) => shot.id);
const storyIDs = STORIES.map((story) => story.id);
const sessionIDs = SESSION_SHOTS.map((shot) => shot.id);
const known = new Set([...heroIDs, ...consoleIDs, ...storyIDs, ...sessionIDs]);
const consolesOnly = requested[0] === 'console';
const sessionsOnly = requested[0] === 'sessions';
if (
    requested[0] !== 'all' &&
    requested[0] !== 'stories' &&
    !consolesOnly &&
    !sessionsOnly &&
    requested.some((id) => !known.has(id))
) {
    console.error(`Unknown shot: ${requested.join(',')}`);
    process.exit(1);
}
const heroes =
    requested[0] === 'all'
        ? heroIDs
        : storiesOnly || consolesOnly || sessionsOnly
          ? []
          : requested.filter((id) => heroIDs.includes(id));
const consoles =
    requested[0] === 'all' || consolesOnly
        ? consoleIDs
        : storiesOnly || sessionsOnly
          ? []
          : requested.filter((id) => consoleIDs.includes(id));
const stories =
    requested[0] === 'all' || storiesOnly
        ? requested[0] === 'stories' && requested.length > 1
            ? requested.slice(1)
            : storyIDs
        : sessionsOnly || consolesOnly
          ? []
          : requested.filter((id) => storyIDs.includes(id));
const sessions =
    requested[0] === 'all' || sessionsOnly
        ? requested[0] === 'sessions' && requested.length > 1
            ? requested.slice(1)
            : sessionIDs
        : requested.filter((id) => sessionIDs.includes(id));
const capture = (): boolean =>
    captureShotGroups(
        root,
        [
            {
                spec: 'tests/screenshots.spec.ts',
                ids: heroes,
                env: { SG_DURABLE_SHOT: heroes.join(',') },
            },
            {
                spec: 'tests/console-screenshots.spec.ts',
                ids: consoles,
                env: { SG_DURABLE_CONSOLE_SHOT: consoles.join(',') },
            },
            {
                spec: 'tests/stories.spec.ts',
                ids: stories,
                env: { SG_DURABLE_STORY: stories.join(',') },
            },
            {
                spec: 'tests/session-screenshots.spec.ts',
                ids: sessions,
                env: { SG_DURABLE_SESSION_SHOT: sessions.join(',') },
            },
        ],
        { SG_DURABLE_SHOTS: out, PI_DURABLE_FAUX_SEED: 'fixed' },
    );
if (!capture()) process.exit(1);
console.log(`\nScreenshots written to ${out}`);
if (watch) {
    watchShotSources(
        1500,
        sourceFingerprint(
            root,
            [
                'tests/screenshots.spec.ts',
                'tests/console-screenshots.spec.ts',
                'tests/stories.spec.ts',
                'tests/session-screenshots.spec.ts',
            ],
            ['src'],
        ),
        capture,
    );
}
