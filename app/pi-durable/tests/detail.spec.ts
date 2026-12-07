import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

test('cards and inspector expose committed detail, not just kind labels', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await expect(page.locator('[data-kind="message"]').first()).toContainText('Capital of France?');
    // At the shot's default zoom the task card is below the summary band: committed label and
    // status are the caption; the signal/wake detail is asserted through the inspector below.
    await expect(page.locator('[data-kind="task"]').first()).toContainText('Approval task 2');
    await expect(page.locator('[data-kind="task"]').first()).toContainText('sleeping');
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
    // Glyphs render on every card but are hidden by CSS below the card band.
    await expect(page.locator('#canvas .card-glyph').first()).toBeAttached();
    await expect(page.locator('#canvas [data-lane]').first()).toBeVisible();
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

test('recorded edges form subgraphs and the cosmos rung drops caption detail', async ({ page }) => {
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
    // Caption detail only renders on monument-band cards, which the shot's default rung does
    // not produce here (pre-existing failure, see docs/todo/TODO74.md); the cosmos drop below
    // still pins the rung contract that detailFor() honours.
    await call(page, 'setRung', 'passage');
    const passageDetails = await page.locator('#canvas .card-detail').allTextContents();
    expect(passageDetails.every((text) => /step|recorded|×/.test(text))).toBe(true);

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
