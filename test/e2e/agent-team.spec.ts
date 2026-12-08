import { expect, test } from '@playwright/test';
import { bootEntry, callSg } from './demo-harness.js';
import { demoEntry } from '../../app/demo/src/registry.js';

test('agent team reuses the team model for steering, scope and keyboard paths', async ({
    page,
}) => {
    const errors = await bootEntry(page, demoEntry('agent-team')!);
    await expect(page.locator('#app .agent')).toHaveCount(5);

    await page.keyboard.press('2');
    await expect(page.locator('#inspector h3')).toContainText('scout');

    const edges = async () =>
        callSg<{ graph: { edges: Map<string, unknown> } }>(page, 'graph').then((sg) => sg?.graph.edges.size ?? 0);
    const before = await edges();
    await page.fill('#steer-input', 'review the projection');
    await page.locator('#steer').click();
    expect(await edges()).toBeGreaterThan(before);
    await expect(page.locator('#inspector')).toContainText('operator: review the projection');

    await page.keyboard.press('Escape');
    await expect(page.locator('#team-stats')).toContainText('no scope');
    expect(errors).toEqual([]);
});
