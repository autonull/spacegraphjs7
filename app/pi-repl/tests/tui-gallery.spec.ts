import { expect, test, type Page } from '@playwright/test';

type PiTuiWindow = {
    __piTui?: { snapshot(): { lines: readonly { text: string }[] } };
    __piTuiScene?: string;
};

const screenText = (page: Page): Promise<string> =>
    page.evaluate(() =>
        ((window as unknown as PiTuiWindow).__piTui?.snapshot().lines ?? [])
            .map((line) => line.text)
            .join('\n'),
    );

const showScene = async (page: Page, id: string, marker: string): Promise<void> => {
    await page.selectOption('#scene', id);
    await expect
        .poll(() => page.evaluate(() => (window as unknown as PiTuiWindow).__piTuiScene))
        .toBe(id);
    await expect.poll(() => screenText(page)).toContain(marker);
};

const focus = async (page: Page): Promise<void> => {
    await page.click('#focus-toggle');
};

test.beforeEach(async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/tui.html');
    await page.waitForFunction(() => (window as unknown as PiTuiWindow).__piTui !== undefined);
    expect(errors).toEqual([]);
});

test('gallery: console', async ({ page }) => {
    await showScene(page, 'console', 'pi-repl · tui in a space');
    await focus(page);
    await page.keyboard.type('shot from the gallery');
    await page.keyboard.press('Enter');
    await expect.poll(() => screenText(page)).toContain('shot from the gallery');
    await page.screenshot({ path: 'proof/gallery-console.png' });
});

test('gallery: controls with dialog', async ({ page }) => {
    await showScene(page, 'controls', 'Controls gallery');
    await focus(page);
    await page.keyboard.press('Tab');
    await page.keyboard.press(' ');
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => screenText(page)).toContain('large=true');
    await page.screenshot({ path: 'proof/gallery-controls.png' });
});

test('gallery: staged prompts reach the confirm dialog', async ({ page }) => {
    await showScene(page, 'prompts', 'What should this space be called?');
    await focus(page);
    await page.keyboard.type('gallery-space');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.press(' ');
    await page.keyboard.press('Enter');
    await expect.poll(() => screenText(page)).toContain('Deploy?');
    await page.screenshot({ path: 'proof/gallery-prompts.png' });
});

test('gallery: data tree, table and chart', async ({ page }) => {
    await showScene(page, 'data', 'dpl_1000');
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'proof/gallery-data.png' });
});

test('gallery: markdown document scrolled', async ({ page }) => {
    await showScene(page, 'markdown', 'A space, in markdown');
    await focus(page);
    await page.keyboard.press('PageDown');
    await page.keyboard.press('PageDown');
    await expect.poll(() => screenText(page)).toContain('Turns');
    await page.screenshot({ path: 'proof/gallery-markdown.png' });
});

test('gallery: 20k log filter', async ({ page }) => {
    await showScene(page, 'logs', 'matches');
    await focus(page);
    await page.keyboard.type('ERROR');
    await expect.poll(() => screenText(page)).toContain('ERROR');
    await page.screenshot({ path: 'proof/gallery-logs.png' });
});

test('gallery: animated graphics', async ({ page }) => {
    await showScene(page, 'graphics', 'braille wave');
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'proof/gallery-graphics.png' });
});

test('gallery: held-key game flight', async ({ page }) => {
    await showScene(page, 'game', 'embers');
    await focus(page);
    await page.keyboard.down('d');
    await page.waitForTimeout(700);
    await page.keyboard.up('d');
    await page.screenshot({ path: 'proof/gallery-game.png' });
});

test('gallery: kitty-graphics image overlay', async ({ page }) => {
    await showScene(page, 'image', 'Mandelbrot');
    await expect
        .poll(() => page.evaluate(() => document.querySelectorAll('.tg-tui-graphic').length > 0))
        .toBe(true);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'proof/gallery-image.png' });
});

test('gallery: spring motion', async ({ page }) => {
    await showScene(page, 'motion', 'spring');
    await focus(page);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    for (let step = 0; step < 6; step++) await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'proof/gallery-motion.png' });
});

test('gallery: stress 200k filter at 180x54', async ({ page }) => {
    await showScene(page, 'stress', 'matches');
    await focus(page);
    await page.keyboard.type('ERROR');
    await expect.poll(() => screenText(page)).toContain('ERROR');
    await expect.poll(() => screenText(page)).toContain('180×54');
    await page.screenshot({ path: 'proof/gallery-stress.png' });
});

test('gallery: controls stack narrow at 48x20', async ({ page }) => {
    await page.selectOption('#shape', '48x20');
    await showScene(page, 'controls', 'Large text');
    await expect.poll(() => screenText(page)).toContain('mode=');
    await expect.poll(() => screenText(page)).not.toContain('Add-ons');
    await page.screenshot({ path: 'proof/gallery-controls-narrow.png' });
});
