import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { SESSION_SHOTS } from '../src/session-shots';
import { CONSOLE_SHOTS, HERO_SHOTS } from '../src/shots';
import { STORIES } from '../src/stories';
import { watchFingerprints } from '../../../script/watch';
const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const watch = args.includes('--watch') || args.includes('-w');
const storiesOnly = args.includes('stories') || args.includes('--composite');
const requested = (args.find((arg) => !arg.startsWith('-')) ?? 'all').split(',').filter(Boolean);
const out = process.env.SG_DURABLE_SHOTS ?? resolve(root, '../../docs/screenshots');
mkdirSync(out, { recursive: true });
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
const play = (spec: string, env: Record<string, string>): boolean =>
    spawnSync('pnpm', ['exec', 'playwright', 'test', '--config', 'playwright.config.ts', spec], {
        cwd: root,
        env: { ...process.env, ...env },
        stdio: 'inherit',
    }).status === 0;
const capture = (): boolean => {
    const env = { ...process.env, SG_DURABLE_SHOTS: out, PI_DURABLE_FAUX_SEED: 'fixed' };
    if (heroes.length) {
        if (!play('tests/screenshots.spec.ts', { ...env, SG_DURABLE_SHOT: heroes.join(',') }))
            return false;
    }
    if (consoles.length) {
        if (
            !play('tests/console-screenshots.spec.ts', {
                ...env,
                SG_DURABLE_CONSOLE_SHOT: consoles.join(','),
            })
        )
            return false;
    }
    if (stories.length) {
        if (!play('tests/stories.spec.ts', { ...env, SG_DURABLE_STORY: stories.join(',') }))
            return false;
    }
    if (sessions.length) {
        if (
            !play('tests/session-screenshots.spec.ts', {
                ...env,
                SG_DURABLE_SESSION_SHOT: sessions.join(','),
            })
        )
            return false;
    }
    return true;
};
if (!capture()) process.exit(1);
console.log(`\nScreenshots written to ${out}`);
if (watch) {
    const tracked = [
        ...heroes.map((id) => `pi-durable/${id}.png`),
        ...consoles.map((id) => `pi-durable/console/${id}.png`),
        ...stories.map((id) => `pi-durable/stories/${id}.png`),
        ...sessions.map((id) => `pi-durable/sessions/${id}.png`),
    ];
    const fingerprint = (): string =>
        tracked
            .map((file) => {
                const path = resolve(out, file);
                return existsSync(path) ? statSync(path).mtimeMs : 0;
            })
            .join('|');
    console.log('Watching captures. Ctrl-C to stop.');
    watchFingerprints(4000, fingerprint, () => {
        capture();
    });
}
