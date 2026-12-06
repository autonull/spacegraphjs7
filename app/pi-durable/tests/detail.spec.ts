import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

test('cards and inspector expose committed detail, not just kind labels', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await expect(page.locator('[data-kind="message"]').first()).toContainText('Capital of France?');
    await expect(page.locator('[data-kind="task"]').first()).toContainText('signal: approve');
    await expect(page.locator('[data-kind="task"]').first()).toContainText('wakes');
    await expect(page.locator('#legend .row')).not.toHaveCount(0);
    await expect(page.locator('#legend')).toContainText('sleeps on');

    await call(page, 'reveal', 'd:1:task:2');
    await expect(page.locator('#inspector')).toContainText('d:1:task:2');
    await expect(page.locator('#inspector')).toContainText('sleeps on');

    const representation = await call<{ laneLabels: string[]; edgeLabels: string[] }>(
        page,
        'representation',
    );
    expect(representation.laneLabels).toContain('facts');
    expect(representation.edgeLabels.length).toBeGreaterThan(0);
    expect(representation.edgeLabels.some((label) => label.includes('sleeps'))).toBe(true);
    expect(representation.edgeLabels.some((label) => label.includes('order'))).toBe(false);
    expect(representation.edgeLabels.some((label) => /^\S+\s/.test(label))).toBe(true);
    await expect(page.locator('#canvas .card-glyph').first()).toBeVisible();
    await expect(page.locator('#canvas [data-lane]').first()).toBeVisible();
    const heroLabel = page.locator('#canvas .durable-card.hero .card-label').first();
    await expect
        .poll(() => heroLabel.evaluate((node) => parseFloat(getComputedStyle(node).fontSize) || 0))
        .toBeGreaterThanOrEqual(18);

    const cards = page.locator('#canvas .durable-card');
    const tiers = await cards.evaluateAll((nodes) => [
        ...new Set(nodes.map((node) => (node as HTMLElement).dataset['importance'])),
    ]);
    expect(tiers).toEqual(expect.arrayContaining(['hero', 'medium', 'compact']));
    const widths = await cards.evaluateAll((nodes) => [
        ...new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().width))),
    ]);
    expect(widths.length).toBeGreaterThanOrEqual(3);
    expect(errors).toEqual([]);
});

test('recorded edges form subgraphs and rungs change caption detail', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    const frames = page.locator('#canvas .durable-band');
    await expect(frames).toHaveCount(2);
    await expect(page.locator('.durable-band[data-group="d:1:conversation"]')).toContainText(
        'Conversation 1',
    );
    await expect(page.locator('.durable-band[data-group="d:1:conversation"]')).toHaveAttribute(
        'data-group-kind',
        'thread',
    );
    await expect(page.locator('.durable-band[data-group="d:1:task:2"]')).toContainText(
        'Approval task 2',
    );
    await expect(page.locator('.durable-band[data-group="d:1:task:2"]')).toHaveAttribute(
        'data-group-kind',
        'signal',
    );
    await expect(page.locator('#canvas .card-detail').first()).toContainText('×');

    await call(page, 'setRung', 'passage');
    await expect(page.locator('#canvas .card-detail').first()).toContainText('step');

    await call(page, 'setRung', 'cosmos');
    await expect(page.locator('#canvas .card-detail')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('territory counts recorded tasks and forks on subgraph frames', async ({ page }) => {
    const errors = await boot(page, '?shot=fork-tabs');
    await call(page, 'setRung', 'territory');
    const captions = await page.locator('#canvas .durable-band').allTextContents();
    expect(captions.join(' | ')).toMatch(/(task|fork) \d+/);
    expect(errors).toEqual([]);
});
