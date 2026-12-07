import { expect, test } from '@playwright/test';
import { bootEntry } from './demo-harness.js';
import { demoEntry } from '../../app/demo/src/registry.js';

test('agent team forks, diffs and replays a conversation branch without a pointer', async ({
    page,
}) => {
    const errors = await bootEntry(page, demoEntry('agent-team')!);
    const panel = page.locator('#tabs-hud .tab-panel');
    await expect(panel.locator('[role="tab"]')).toHaveCount(1);

    const edges = () =>
        page.evaluate(
            () =>
                (
                    window as unknown as {
                        __sgDemo: { sg: { graph: { edges: Map<string, unknown> } } };
                    }
                ).__sgDemo.sg.graph.edges.size,
        );
    const before = await edges();
    await page.keyboard.press('f');
    await expect(panel.locator('[role="tab"]')).toHaveCount(2);
    expect(await edges()).toBeGreaterThan(before + 1);
    await expect(page.locator('#announcer')).toContainText('Forked');

    await page.keyboard.press('v');
    await expect(panel.locator('[data-tab-diff]')).toBeVisible();
    await expect(panel.locator('[data-tab-diff]')).toContainText('removed');

    await panel.locator('input[data-tab-action="replay"]').evaluate((input: HTMLInputElement) => {
        input.value = '1';
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(panel.locator('[data-tab-step]')).toHaveText('1/2');

    await page.keyboard.press('l');
    await expect(page.locator('#team-stats')).toContainText('5 agents');
    await page.keyboard.press('Escape');
    await expect(page.locator('#team-stats')).toContainText('no scope');
    expect(errors).toEqual([]);
});
