import { expect, test, type Page } from '@playwright/test';
import { demoPath } from '../../app/demo/src/registry.js';

const watchErrors = (page: Page): string[] => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
    });
    return errors;
};

test('console margins moves focus by keyboard and snaps under reduced motion', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(demoPath('console-margins'));
    const lines = page.locator('#lines [data-line-id]');
    await expect(lines.first()).toBeVisible();
    const focused = () => page.locator('#lines [data-line-id][data-focused="true"]');
    const before = await focused().getAttribute('data-line-id');
    await page.locator('#lines').focus();
    await page.keyboard.press('ArrowDown');
    expect(await focused().getAttribute('data-line-id')).not.toBe(before);
    await expect(page.locator('#status')).toHaveAttribute('aria-live', 'polite');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const duration = await lines
        .first()
        .evaluate((element) => getComputedStyle(element).transitionDuration);
    expect(duration).toBe('0s');
    expect(errors).toEqual([]);
});

test('facet monitor filters and toggles reduced motion from the keyboard', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(demoPath('facet-monitor'));
    await expect(page.locator('#facets [data-facet]').first()).toBeVisible();
    await page.keyboard.press('1');
    await expect(page.locator('#facets [data-facet][aria-pressed="true"]')).toHaveCount(1);
    await expect(page.locator('#status')).toHaveAttribute('aria-live', 'polite');
    expect(await page.locator('#status').innerText()).toContain('filter');

    await page.keyboard.press('r');
    await expect(page.locator('#reduced')).toBeChecked();
    await expect(page.locator('#status')).toContainText('reduced motion on');
    await page.keyboard.press('s');
    await expect(page.locator('#status')).toContainText('replay stopped');
    expect(errors).toEqual([]);
});

test('diff console selects and clears changes by keyboard', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(demoPath('diff-console'));
    await expect(page.locator('#diff [data-id]').first()).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#diff [data-id][data-active="true"]')).toHaveCount(1);
    await expect(page.locator('#diff [data-id][aria-selected="true"]')).toHaveCount(1);
    await expect(page.locator('#status')).toHaveAttribute('aria-live', 'polite');

    await page.keyboard.press('Escape');
    await expect(page.locator('#diff [data-id][data-active="true"]')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('fold-unfold toggles the focused cluster by keyboard', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(demoPath('fold-unfold'));
    await expect(page.locator('#fold-panel .foldable-node')).toBeVisible();
    await expect(page.locator('#state')).toHaveAttribute('aria-live', 'polite');
    await page.keyboard.press('f');
    await expect(page.locator('#state')).toContainText('1 unfolded');
    await page.keyboard.press('f');
    await expect(page.locator('#state')).toContainText('all folded');
    expect(errors).toEqual([]);
});
