import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

const SYMBOL = 'source:pi-durable:pi-durable:src/translator:translateTasks';
const PACKAGE = 'source:pi-durable:pi-durable';

test('a source symbol is a committed node with a why and a window', async ({ page }) => {
    const errors = await boot(page, '?scenario=source');
    const representation = await call<{ edgeKinds: readonly string[] }>(page, 'representation');
    expect(representation.edgeKinds).toEqual(
        expect.arrayContaining(['contains', 'imports', 'references', 'writes']),
    );

    expect(await call<string[]>(page, 'sourceAt', 'dot')).toContain(PACKAGE);
    expect(await call<string[]>(page, 'sourceAt', 'card')).toContain(SYMBOL);
    expect(await call<string>(page, 'sourceText', SYMBOL)).toContain('translateTasks');
    expect(await call<string>(page, 'sourceText', SYMBOL)).toContain('tasks.flatMap');
    const explain = await call<{ why: readonly string[]; containment: readonly string[] }>(
        page,
        'sourceExplain',
        SYMBOL,
    );
    expect(explain.containment).toContain('source:pi-durable:pi-durable:src/translator');
    expect(explain.why.length).toBeGreaterThan(0);

    await call(page, 'lens', 'source');
    await call(page, 'focus', SYMBOL);
    await call(page, 'lens', 'why');
    await expect(page.locator('#announcer')).toContainText('came from commit');

    await call(page, 'openHud');
    const body = page.locator('#lab-hud .gw-plan[data-hud-kind="source"]');
    await expect(body).toContainText('translateTasks');
    await expect(body).toContainText('Project durable task facts');
    await expect(body).toContainText('containment');

    const trace = page.locator('#lab-hud .gw-plan[data-hud-kind="ops"]');
    await expect(trace).toContainText('Event → op trace');
    await expect(trace).toContainText('DATA');
    await expect(trace.locator('.op-trace-row').first()).toContainText('pipeline-start');
    const domains = await call<{ domain: string; digest: string; events: number }[]>(
        page,
        'opTrace',
    );
    expect(domains.map((entry) => entry.domain)).toEqual([
        'data',
        'filesystem',
        'source',
        'workflow',
    ]);
    expect(domains.every((entry) => entry.events > 0 && entry.digest.length === 64)).toBe(true);

    const context = page.locator('#lab-hud .gw-plan[data-hud-kind="context"]');
    await expect(context).toContainText('Turn context');
    await expect(context.locator('.turn-context-row').first()).toBeVisible();
    const summary = await call<{ turnID: string; nodes: number; edges: number }>(
        page,
        'turnContext',
    );
    expect(summary.turnID.length).toBeGreaterThan(0);
    expect(summary.nodes).toBeGreaterThan(0);
    expect(summary.edges).toBeGreaterThanOrEqual(0);

    const replay = page.locator('#lab-hud .gw-plan[data-hud-kind="replay"]');
    await expect(replay).toContainText('Replay step / branch');
    await expect(replay.locator('.replay-row').first()).toContainText('step 2/');
    const projection = await call<{
        digest: string;
        steps: readonly unknown[];
        branch: { readonly at: number };
    }>(page, 'replayModel');
    expect(projection.digest).toHaveLength(64);
    expect(projection.steps.length).toBeGreaterThan(1);
    expect(projection.branch.at).toBe(2);

    await page.keyboard.press('Escape');
    expect(await call<boolean>(page, 'hudActive')).toBe(false);
    expect(await call<{ focus?: string }>(page, 'address')).toMatchObject({ focus: SYMBOL });
    expect(errors).toEqual([]);
});
