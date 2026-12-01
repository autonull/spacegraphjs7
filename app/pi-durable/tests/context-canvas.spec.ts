import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

test('context canvas opens, zooms and reveals a committed node', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    expect(await call<boolean>(page, 'toggleContextCanvas', true)).toBe(true);
    await expect(page.locator('#context-canvas')).toBeVisible();
    const items = page.locator('#context-canvas .canvas-item');
    await expect(items.first()).toBeVisible();
    const summary = await call<{ nodes: number; open: boolean }>(page, 'contextCanvasSummary');
    expect(summary.open).toBe(true);
    expect(summary.nodes).toBeGreaterThan(0);
    await expect(page.locator('#context-canvas .canvas-band').first()).toBeVisible();

    const zoom = page.locator('#context-canvas .canvas-head .zoom');
    const before = await zoom.textContent();
    await page.locator('#context-canvas .canvas-viewport').focus();
    await page.keyboard.press('+');
    await expect.poll(() => zoom.textContent()).not.toBe(before);

    const first = items.first();
    const id = await first.getAttribute('data-id');
    await first.focus();
    await expect(page.locator('#context-canvas .canvas-detail')).toBeVisible();
    await page.keyboard.press('Enter');
    expect(await call<string | undefined>(page, 'contextCanvasActive')).toBe(id);

    await page.keyboard.press('m');
    const muted = await call<{ filter: { kinds: string[] } }>(page, 'filters');
    expect(muted.filter.kinds).toHaveLength(1);
    await page.keyboard.press('r');
    const reset = await call<{ filter: { kinds: string[] } }>(page, 'filters');
    expect(reset.filter.kinds).toEqual([]);

    expect(await call<boolean>(page, 'toggleContextCanvas', false)).toBe(false);
    await expect(page.locator('#context-canvas')).toBeHidden();
    expect(errors).toEqual([]);
});
