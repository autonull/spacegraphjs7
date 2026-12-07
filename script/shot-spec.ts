import { expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/**
 * Shared scaffolding for the pi apps' capture-only shot specs: env-filtered shot lists,
 * the output directory, and the `?shot=<id>` boot + screenshot sequence. Each app keeps
 * its own ready predicate and settle step; everything else is identical.
 */
export interface ShotLike {
    readonly id: string;
    readonly file: string;
    readonly viewport?: { readonly width: number; readonly height: number };
}

/** The shots selected by a comma-separated env filter (all shots when unset/empty). */
export function shotsFromEnv<T extends { readonly id: string }>(
    all: readonly T[],
    envValue: string | undefined,
): readonly T[] {
    const requested = envValue
        ?.split(',')
        .map((id) => id.trim())
        .filter(Boolean);
    return requested?.length ? all.filter((shot) => requested.includes(shot.id)) : all;
}

/** The capture output dir: env override, else `<repo>/docs/screenshots` relative to a tests dir. */
export function shotOutDir(envValue: string | undefined, testDir: string): string {
    const out = envValue ?? resolve(testDir, '../../../docs/screenshots');
    mkdirSync(out, { recursive: true });
    return out;
}

/**
 * Boot one shot page (`/?shot=<id>`), wait for its ready predicate and canvas, run the
 * caller's settle step, and return collected page errors.
 */
export async function bootShot(
    page: Page,
    shot: ShotLike,
    ready: () => unknown,
    settle: (page: Page) => Promise<void>,
): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize(shot.viewport ?? { width: 1600, height: 1000 });
    await page.goto(`/?shot=${shot.id}`);
    await page.waitForFunction(ready);
    await expect(page.locator('#canvas canvas').first()).toBeVisible({ timeout: 10_000 });
    await settle(page);
    return errors;
}

/** Screenshot the booted shot page to `<out>/<shot.file>` (creating parent dirs). */
export async function captureShot(page: Page, shot: ShotLike, out: string): Promise<void> {
    const file = resolve(out, shot.file);
    mkdirSync(dirname(file), { recursive: true });
    await page.screenshot({ path: file, animations: 'disabled' });
}
