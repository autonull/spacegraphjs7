import { expect, test } from '@playwright/test';
import { bootConsole, call } from './boot';

const ANSWER = 'd:1:entry:1-answer';

test('transcript boots as home with per-line progressive disclosure', async ({ page }) => {
    const errors = await bootConsole(page);
    expect(await call<string>(page, 'viewName')).toBe('transcript');

    const line = page.locator(`#canvas [data-node-id="${ANSWER}"]`);
    await expect(line.locator('.tg-fold-btn')).toBeVisible();
    await expect(line.locator('.tg-drag-handle')).toHaveAttribute('data-drag-line', ANSWER);
    expect(await call<boolean>(page, 'isLineExpanded', ANSWER)).toBe(false);

    await line.locator('.tg-fold-btn').click();
    await expect.poll(() => call<boolean>(page, 'isLineExpanded', ANSWER)).toBe(true);

    // Fold state persists across sessions.
    await page.reload();
    await page.waitForFunction(
        () => (window as { __durable?: { ready?: () => boolean } }).__durable?.ready?.() === true,
    );
    await expect
        .poll(() => call<boolean>(page, 'isLineExpanded', ANSWER), { timeout: 10_000 })
        .toBe(true);
    await call(page, 'setView', 'transcript');

    // `g` pins an overlay without leaving the transcript; Esc clears it.
    await page.locator('#canvas').click({ position: { x: 80, y: 80 } });
    await page.keyboard.press('g');
    await expect
        .poll(() => call<readonly string[]>(page, 'overlayPins'))
        .toEqual(expect.arrayContaining(['graph']));
    expect(await call<string>(page, 'viewName')).toBe('transcript');
    await page.keyboard.press('Escape');
    await expect.poll(() => call<readonly string[]>(page, 'overlayPins')).toEqual([]);
    expect(errors).toEqual([]);
});

test('overlay band cards keep the full label in the hover tooltip when the card clips it', async ({ page }) => {
    const errors = await bootConsole(page);
    await call(page, 'toggleOverlayPin', 'tasks');
    await expect.poll(() => call<readonly string[]>(page, 'overlayPins')).toEqual(['tasks']);

    const cards = page.locator('#canvas .durable-card.band-card');
    await expect(cards.first()).toBeAttached();
    const pairs = await cards.evaluateAll((nodes) =>
        nodes.map((node) => ({
            text: (node.textContent ?? '').trim(),
            tip: (node as HTMLElement).dataset['tip'],
        })),
    );
    expect(pairs.length).toBeGreaterThan(0);
    for (const { text, tip } of pairs) {
        expect(text.length).toBeGreaterThan(0);
        expect(tip).toBe(text);
    }
    await expect(
        page.locator('#canvas .durable-card.band-card[data-status]').first(),
    ).toBeAttached();
    expect(errors).toEqual([]);
});
