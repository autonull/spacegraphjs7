import { expect, test } from '@playwright/test';
import { HERO_SHOTS, type Shot } from '../src/shots';
import { call, settle } from './boot';
import { bootShot, captureShot, shotOutDir, shotsFromEnv } from '../../../script/shot-spec';

const OUT = shotOutDir(process.env.SG_DURABLE_SHOTS, import.meta.dirname);
const shots: readonly Shot[] = shotsFromEnv(HERO_SHOTS, process.env.SG_DURABLE_SHOT);

for (const shot of shots) {
    test(`shot: ${shot.id} — ${shot.title}`, async ({ page }) => {
        test.skip(!process.env.SG_DURABLE_SHOTS, 'capture-only: use pnpm --filter pi-durable shot');
        const errors = await bootShot(
            page,
            shot,
            () =>
                (window as { __durable?: { ready?: () => boolean } }).__durable?.ready?.() === true,
            settle,
        );
        await captureShot(page, shot, OUT);
        const vision = await call<{ score: number; canvas: boolean }>(page, 'vision');
        expect(vision.canvas).toBe(true);
        expect(vision.score).toBeGreaterThan(0.5);
        expect(errors).toEqual([]);
    });
}
