// Shared shot-script scaffolding for the pi apps: run playwright spec groups with env
// filters, then optionally watch source files and recapture on change. Each app keeps its
// own shot catalogues and selection logic; this owns only the mechanics.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { watchFingerprints } from './watch';

export interface ShotGroup {
    readonly spec: string;
    readonly env: Record<string, string>;
    readonly ids: readonly string[];
    readonly extraArgs?: readonly string[];
}

/** Run one playwright spec group; empty groups are skipped. Returns false on failure. */
export function runShotGroup(root: string, group: ShotGroup): boolean {
    if (group.ids.length === 0) return true;
    return (
        spawnSync(
            'pnpm',
            [
                'exec',
                'playwright',
                'test',
                '--config',
                'playwright.config.ts',
                group.spec,
                ...(group.extraArgs ?? []),
            ],
            { cwd: root, env: { ...process.env, ...group.env }, stdio: 'inherit' },
        ).status === 0
    );
}

/** Run every group in order, stopping at the first failure. */
export function captureShotGroups(
    root: string,
    groups: readonly ShotGroup[],
    baseEnv: Record<string, string>,
): boolean {
    for (const group of groups) {
        if (!runShotGroup(root, { ...group, env: { ...baseEnv, ...group.env } })) return false;
    }
    return true;
}

/**
 * Fingerprint of explicit files plus every `.ts` file under the given dirs (paths relative
 * to the app root, `../` segments allowed), for watch-mode recapture decisions.
 */
export function sourceFingerprint(
    root: string,
    files: readonly string[],
    dirs: readonly string[],
): () => string {
    const tracked = [...files];
    const walk = (dir: string): void => {
        const full = resolve(root, dir);
        if (!existsSync(full)) return;
        for (const entry of readdirSync(full, { withFileTypes: true })) {
            const relative = `${dir}/${entry.name}`;
            if (entry.isDirectory()) walk(relative);
            else if (entry.name.endsWith('.ts')) tracked.push(relative);
        }
    };
    for (const dir of dirs) walk(dir);
    return () =>
        tracked
            .map(
                (file) =>
                    `${file}:${existsSync(resolve(root, file)) ? statSync(resolve(root, file)).mtimeMs : 0}`,
            )
            .join('|');
}

/** Watch sources and recapture on change (the shared `--watch` loop for shot scripts). */
export function watchShotSources(
    intervalMs: number,
    fingerprint: () => string,
    capture: () => boolean,
): void {
    console.log('Watching source files. Ctrl-C to stop.');
    watchFingerprints(intervalMs, fingerprint, () => {
        capture();
    });
}

/** Ensure the output directory exists and return it resolved. */
export function shotOutDir(root: string, out: string): string {
    const resolved = resolve(root, out);
    mkdirSync(dirname(resolved), { recursive: true });
    mkdirSync(resolved, { recursive: true });
    return resolved;
}
