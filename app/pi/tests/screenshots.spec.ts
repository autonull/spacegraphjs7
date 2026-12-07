import { expect, test, type Page } from '@playwright/test';
import { SHOTS, type Shot } from '../src/shots';
import { bootShot, captureShot, shotOutDir, shotsFromEnv } from '../../../script/shot-spec';

const OUT = shotOutDir(process.env.SG_PI_SHOTS, import.meta.dirname);
const shots: readonly Shot[] = shotsFromEnv(SHOTS, process.env.SG_PI_SHOT);

const settleCamera = async (page: Page): Promise<void> => {
    await expect
        .poll(() => page.evaluate(() => (window as any).__pi.simulation().settled), {
            timeout: 10_000,
        })
        .toBe(true);
    await page.waitForFunction(
        () => {
            const pi = (window as any).__pi;
            if (!pi?.shotReady?.()) return false;
            const viewport = pi.viewport();
            const key = `${viewport.zoom.toFixed(3)}:${viewport.center.map((value: number) => value.toFixed(2)).join(',')}`;
            const state = window as unknown as { sgKey?: string; sgStable?: number };
            if (state.sgKey === key) state.sgStable = (state.sgStable ?? 0) + 1;
            else {
                state.sgKey = key;
                state.sgStable = 1;
            }
            return state.sgStable >= 3;
        },
        undefined,
        { timeout: 8_000, polling: 120 },
    );
};

const boot = async (page: Page, shot: Shot): Promise<string[]> =>
    bootShot(
        page,
        shot,
        () => (window as any).__pi?.ready === true,
        async (readyPage) => {
            await readyPage.evaluate(() => (window as any).__pi.settle());
            await settleCamera(readyPage);
            await readyPage.mouse.move(800, 500);
        },
    );

for (const shot of shots) {
    test(`shot: ${shot.id} — ${shot.title}`, async ({ page }) => {
        test.skip(!process.env.SG_PI_SHOTS, 'capture-only: use pnpm --filter pi shot');
        const errors = await boot(page, shot);
        await captureShot(page, shot, OUT);
        expect(errors).toEqual([]);
    });
}

test('shot: policy provenance comes from the preset', async ({ page }) => {
    const shot = SHOTS.find((entry) => entry.id === 'policy')!;
    const errors = await boot(page, shot);
    const source = await page.evaluate(
        () => (window as any).__pi.policy().provenance['camera.verbMs'],
    );
    expect(source).toBe('preset');
    expect(errors).toEqual([]);
});

test('shot: motion preset provenance comes from the preset', async ({ page }) => {
    const shot = SHOTS.find((entry) => entry.id === 'living-graph')!;
    const errors = await boot(page, shot);
    const provenance = await page.evaluate(() => {
        const resolved = (window as any).__pi.policy();
        return Object.fromEntries(
            ['salience.decayRate', 'ladder.blendMs', 'camera.verbMs', 'camera.traceMs'].map(
                (id) => [id, resolved.provenance[id]],
            ),
        );
    });
    expect(provenance).toEqual({
        'salience.decayRate': 'preset',
        'ladder.blendMs': 'preset',
        'camera.verbMs': 'preset',
        'camera.traceMs': 'preset',
    });
    expect(errors).toEqual([]);
});
