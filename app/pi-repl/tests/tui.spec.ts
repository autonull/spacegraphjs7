import { expect, test } from '@playwright/test';

type PiTuiWindow = {
    __piTui?: {
        snapshot(): { columns: number; lines: readonly { text: string }[] };
    };
};

const screenText = (page: import('@playwright/test').Page): Promise<string> =>
    page.evaluate(() =>
        ((window as unknown as PiTuiWindow).__piTui?.snapshot().lines ?? [])
            .map((line) => line.text)
            .join('\n'),
    );

test('projects a tui screen into space nodes and drives it by keyboard', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as unknown as PiTuiWindow).__piTui !== undefined);

    await expect.poll(() => screenText(page)).toContain('pi-repl · tui in a space');
    await expect.poll(() => screenText(page)).toContain('/model');
    await expect.poll(() => screenText(page)).toContain('Hybrid spine');

    await page.click('#focus-toggle');
    await page.keyboard.type('hello from the e2e test');
    await page.keyboard.press('Enter');
    await expect.poll(() => screenText(page)).toContain('hello from the e2e test');

    // Tab reaches the command list; Enter picks the highlighted command.
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect.poll(() => screenText(page)).toContain('picked /compact');
    await expect.poll(() => screenText(page)).toContain('picked from the command list');

    await page.screenshot({ path: 'proof/tui-space.png' });

    await page.selectOption('#shape', '64x24');
    await expect
        .poll(() =>
            page.evaluate(() => (window as unknown as PiTuiWindow).__piTui?.snapshot().columns),
        )
        .toBe(64);

    expect(errors).toEqual([]);
});

test('ctrl+f finds and marks terminal text', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as { __piTui?: unknown }).__piTui !== undefined);
    await page.click('#focus-toggle');
    await page.keyboard.type('findme turn');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+f');
    await page.keyboard.type('findme');
    await expect(page.locator('#find-count')).toContainText('1/1');
    await expect(page.locator('.tg-tui-match')).toContainText('findme');
    expect(errors).toEqual([]);
});

test('semantic zoom collapses rows to glyphs when far out', async ({ page }) => {
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as { __piTui?: unknown }).__piTui !== undefined);
    await page.check('#lod');
    await page.evaluate(() => {
        const renderer = (
            window as unknown as {
                __piTuiRenderer: {
                    getViewport(): { zoom: number; center: [number, number, number] };
                    setViewport(v: { zoom: number; center: [number, number, number] }): void;
                };
            }
        ).__piTuiRenderer;
        renderer.setViewport({ ...renderer.getViewport(), zoom: 0.12 });
    });
    await expect.poll(() => page.locator('.tg-glyph-only').count()).toBeGreaterThan(4);
    await page.screenshot({ path: 'proof/gallery-lod.png' });
    await page.click('#fit');
    await expect.poll(() => page.locator('.tg-glyph-only').count()).toBe(0);
});

test('recently changed rows are highlighted', async ({ page }) => {
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as { __piTui?: unknown }).__piTui !== undefined);
    await page.click('#focus-toggle');
    await page.keyboard.type('highlight me');
    await expect.poll(() => page.locator('.tg-tui-changed').count()).toBeGreaterThan(0);
});
