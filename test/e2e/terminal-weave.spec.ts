import { expect, test } from '@playwright/test';
import { demoPath } from '../../app/demo/src/registry.js';

type Probe = {
    readonly mode: () => string;
    readonly selection: () => string;
    readonly modes: () => readonly string[];
    readonly lines: () => readonly string[];
    readonly edges: () => readonly string[];
    readonly links: () => readonly { readonly id: string; readonly kind: string }[];
    readonly setMode: (mode: string) => void;
    readonly select: (id: string) => void;
};

const call = <T>(page: import('@playwright/test').Page, name: keyof Probe, ...args: unknown[]): Promise<T> =>
    page.evaluate(
        ({ name, args }) => (window as unknown as { __weave: Record<string, (...values: unknown[]) => unknown> }).__weave[name]!(...args) as T,
        { name, args },
    );

test('weave modes keep one selection and derive rails and portals from recorded edges', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(demoPath('terminal-weave'));
    await expect(page.locator('body')).toHaveAttribute('data-mode', 'line-rails');
    expect(await call<readonly string[]>(page, 'modes')).toEqual([
        'line-rails', 'node-portals', 'weave', 'steps',
    ]);
    expect(await call<readonly string[]>(page, 'lines')).toHaveLength(9);
    expect(await call<readonly string[]>(page, 'edges')).toContain('retry');

    await page.locator('[data-line="e1"]').click();
    expect(await call<string>(page, 'selection')).toBe('e1');
    await expect(page.locator('.rail .chip')).toHaveCount(2);
    await expect(page.locator('.rail svg line[data-kind="retry"]')).toHaveCount(1);
    await page.locator('[data-rail-id="r1"]').click();
    expect(await call<string>(page, 'selection')).toBe('r1');
    await page.keyboard.press('Backspace');
    expect(await call<string>(page, 'selection')).toBe('e1');

    await page.keyboard.press('2');
    await expect(page.locator('body')).toHaveAttribute('data-mode', 'node-portals');
    await expect(page.locator('[data-node="r1"] .strip-line').first()).toBeVisible();
    await page.locator('[data-strip-id="e1"]').first().click();
    expect(await call<string>(page, 'selection')).toBe('e1');

    await page.keyboard.press('3');
    await expect(page.locator('body')).toHaveAttribute('data-mode', 'weave');
    await page.locator('[data-node="g1"]').click();
    await expect(page.locator('[data-line="g1"]')).toHaveAttribute('aria-selected', 'true');
    expect((await call<readonly { id: string }[]>(page, 'links')).map((link) => link.id)).toContain('w1');

    await page.keyboard.press('4');
    await expect(page.locator('body')).toHaveAttribute('data-mode', 'steps');
    await expect(page.locator('.step-row')).toHaveCount(9);
    await expect(page.locator('.step-row .step-icon[data-tone="error"]').first()).toBeVisible();

    await page.locator('#direction').click();
    await expect(page.locator('body')).toHaveAttribute('dir', 'rtl');
    await page.keyboard.press('1');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    expect(await call<string>(page, 'selection')).toBe('u1');
    expect(errors).toEqual([]);
});
