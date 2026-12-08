import { expect, test } from '@playwright/test';

test('live terminal node rides the hybrid spine', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() =>
        localStorage.setItem('pi-repl:hybrid-features', JSON.stringify({ 'terminal-node': true })),
    );
    await page.goto('/hybrid.html');
    await page.waitForFunction(
        () =>
            (
                window as unknown as {
                    __piHybrid?: { ready?: () => boolean };
                }
            ).__piHybrid?.ready?.() === true,
    );
    await expect
        .poll(() => page.locator('[data-node-id^="session-term:"]').count())
        .toBeGreaterThan(4);

    const termText = () =>
        page.evaluate(() =>
            [...document.querySelectorAll('[data-node-id^="session-term:"]')]
                .map((node) => node.textContent ?? '')
                .join('\n'),
        );
    await expect.poll(termText).toContain('session terminal');

    const box = await page.locator('[data-node-id="session-term:15"]').boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.keyboard.type('hybrid hello');
    await page.keyboard.press('Enter');
    await expect.poll(termText).toContain('hybrid hello');

    await page.keyboard.type('/checkpoint mine');
    await page.keyboard.press('Enter');
    await expect.poll(termText).toContain('saved: mine');

    await page.screenshot({ path: 'proof/gallery-hybrid-terminal.png' });
    expect(errors).toEqual([]);
});
