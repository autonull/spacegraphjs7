import { expect, test, type Page } from '@playwright/test';
import { demoPath } from '../../app/demo/src/registry.js';

type Probe = {
    readonly mode: () => string;
    readonly selection: () => string;
    readonly query: () => string;
    readonly modes: () => readonly string[];
    readonly lines: () => readonly string[];
    readonly edges: () => readonly string[];
    readonly links: () => readonly { readonly id: string; readonly kind: string }[];
    readonly visible: () => readonly string[];
    readonly branches: () => readonly string[];
    readonly setMode: (mode: string) => void;
    readonly select: (id: string) => void;
    readonly setQuery: (query: string) => void;
};

const call = <T>(page: Page, name: keyof Probe, ...args: unknown[]): Promise<T> =>
    page.evaluate(
        ({ name, args }) => (window as unknown as { __weave: Record<string, (...values: unknown[]) => unknown> }).__weave[name]!(...args) as T,
        { name, args },
    );

const boot = async (page: Page): Promise<string[]> => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(demoPath('terminal-weave'));
    await expect(page.locator('#surface')).toHaveAttribute('data-mode', 'line-rails');
    return errors;
};

test('weave modes keep one selection and derive rails and portals from recorded edges', async ({ page }) => {
    const errors = await boot(page);
    expect(await call<readonly string[]>(page, 'modes')).toEqual([
        'line-rails', 'node-portals', 'weave', 'step-lanes',
        'step-ledger', 'swimlane', 'branch-tree', 'notebook',
        'circuit', 'crew', 'query',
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
    await expect(page.locator('#surface')).toHaveAttribute('data-mode', 'node-portals');
    await expect(page.locator('[data-node="r1"] .strip-line').first()).toBeVisible();
    await page.locator('[data-strip-id="e1"]').first().click();
    expect(await call<string>(page, 'selection')).toBe('e1');

    await page.keyboard.press('3');
    await page.locator('[data-node="g1"]').click();
    await expect(page.locator('[data-line="g1"]')).toHaveAttribute('aria-selected', 'true');
    expect((await call<readonly { id: string }[]>(page, 'links')).map((link) => link.id)).toContain('w1');

    await page.keyboard.press('4');
    await expect(page.locator('.step-row')).toHaveCount(9);
    await expect(page.locator('.step-row .step-icon[data-tone="error"]').first()).toBeVisible();
    expect(errors).toEqual([]);
});

test('ledger, swimlane, branch tree and notebook read the same committed steps', async ({ page }) => {
    const errors = await boot(page);
    await page.keyboard.press('5');
    await expect(page.locator('[data-ledger-row]')).toHaveCount(9);
    await page.locator('[data-sort="tokens"]').click();
    await expect(page.locator('[data-ledger-row]').first()).toHaveAttribute('data-ledger-row', 'a2');
    await page.locator('[data-ledger-row="e1"]').click();
    expect(await call<string>(page, 'selection')).toBe('e1');

    await page.keyboard.press('6');
    await expect(page.locator('.lane')).toHaveCount(4);
    await expect(page.locator('[data-lane-step="g1"]')).toContainText('deadline');

    await page.keyboard.press('7');
    expect(await call<readonly string[]>(page, 'branches')).toEqual(['main', 'retry']);
    await page.locator('[data-branch-step="r1"]').click();
    expect(await call<string>(page, 'selection')).toBe('r1');
    await expect(page.locator('.tree-prefix')).toHaveAttribute('data-prefix', '8');

    await page.keyboard.press('8');
    await expect(page.locator('.cell')).toHaveCount(9);
    await expect(page.locator('[data-cell-io="w1"]')).toContainText('write src/auth/session.ts');
    await page.locator('[data-cell-link="e1"]').first().click();
    expect(await call<string>(page, 'selection')).toBe('e1');
    expect(errors).toEqual([]);
});

test('circuit, crew and query share one vocabulary and one selection', async ({ page }) => {
    const errors = await boot(page);
    await page.keyboard.press('9');
    await expect(page.locator('.circuit svg line[data-wire="retry"]')).toHaveCount(1);
    await expect(page.locator('.circuit-node.switch')).toHaveCount(1);

    await call(page, 'select', 'd1');
    await page.keyboard.press('0');
    await expect(page.locator('.crew-card')).toHaveCount(4);
    await page.locator('[data-steer="d1"]').click();
    expect(await call<string>(page, 'selection')).toBe('d1');

    await page.keyboard.press('-');
    await page.locator('#query-input').fill('failed');
    expect(await call<readonly string[]>(page, 'visible')).toEqual(['e1']);
    await expect(page.locator('.query-hit')).toHaveCount(1);
    await page.locator('[data-saved-query="owner:worker"]').click();
    expect(await call<readonly string[]>(page, 'visible')).toHaveLength(5);
    await page.locator('[data-query-node="t1"]').click();
    expect(await call<string>(page, 'selection')).toBe('t1');

    await page.keyboard.press('[');
    expect(await call<string>(page, 'mode')).toBe('crew');
    await page.keyboard.press(']');
    expect(await call<string>(page, 'mode')).toBe('query');
    await page.locator('#direction').click();
    await expect(page.locator('body')).toHaveAttribute('dir', 'rtl');
    await page.keyboard.press('1');
    await page.keyboard.press('Escape');
    expect(await call<string>(page, 'selection')).toBe('u1');
    expect(errors).toEqual([]);
});
