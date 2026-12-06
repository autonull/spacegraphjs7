import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

type WeaveState = {
    readonly enabled: boolean;
    readonly mode: string;
    readonly selection: string;
    readonly query: string;
    readonly steps: readonly string[];
    readonly edges: readonly string[];
    readonly visible: readonly string[];
};

test('the opt-in weave panel folds committed kernel facts into shared modes', async ({ page }) => {
    const errors = await boot(page, '?shot=orchestration&labs=1');
    const panel = page.locator('#lab-weave');
    await expect(panel).toBeHidden();
    expect((await call<WeaveState>(page, 'weaveState')).enabled).toBe(false);

    await page.keyboard.press('w');
    await expect(panel).toBeVisible();
    await expect(page.locator('#announcer')).toContainText('Representation weave on');

    const state = await call<WeaveState>(page, 'weaveState');
    expect(state.enabled).toBe(true);
    expect(state.steps.length).toBeGreaterThan(0);
    expect(state.edges.length).toBeGreaterThan(0);
    expect(state.steps).toContain(state.selection);
    expect(state.visible).toEqual(state.steps);

    await panel.locator('[data-mode-button="step-ledger"]').click();
    expect((await call<WeaveState>(page, 'weaveState')).mode).toBe('step-ledger');
    await expect(page.locator('#lab-weave-status')).toContainText('step-ledger');
    await expect(page.locator('#lab-weave-surface [data-ledger-row]').first()).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    expect(errors).toEqual([]);
});

test('the rail affordance and keyboard drive the weave without a URL flag', async ({ page }) => {
    const errors = await boot(page, '?shot=orchestration');
    await page.locator('#toolbar-labs summary').click();
    const weaveButton = page.locator('#toolbar-labs [data-action="weave"]');
    await expect(weaveButton).toBeVisible();
    await weaveButton.click();
    await expect(page.locator('#lab-weave')).toBeVisible();
    await expect(weaveButton).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('2');
    expect((await call<WeaveState>(page, 'weaveState')).mode).toBe('node-portals');
    await page.keyboard.press(']');
    expect((await call<WeaveState>(page, 'weaveState')).mode).toBe('weave');

    const before = (await call<WeaveState>(page, 'weaveState')).selection;
    await page.keyboard.press('ArrowDown');
    const state = await call<WeaveState>(page, 'weaveState');
    expect(state.selection).not.toBe(before);
    expect(state.steps).toContain(state.selection);
    expect((await call<{ focus?: string }>(page, 'address')).focus).toBe(state.selection);
    expect(errors).toEqual([]);
});

test('weave mode and selection survive a permalink reload', async ({ page }) => {
    const errors = await boot(page, '?shot=orchestration&labs=1');
    await page.keyboard.press('w');
    await page.locator('#lab-weave [data-mode-button="swimlane"]').click();
    const target = await page
        .locator('#lab-weave-surface [data-lane-step]')
        .first()
        .getAttribute('data-lane-step');
    expect(target).toBeTruthy();
    await page.locator('#lab-weave-surface [data-lane-step]').first().click();
    const state = await call<WeaveState>(page, 'weaveState');
    expect(state.selection).toBe(target);

    const link = await call<string>(page, 'permalink');
    const params = new URL(link, 'http://local').searchParams;
    expect(params.get('weave')).toBe('swimlane');
    expect(params.get('wsel')).toBe(target);
    await page.goto(link);
    await page.waitForFunction(
        () => (window as { __durable?: { ready?: () => boolean } }).__durable?.ready?.() === true,
    );
    const restored = await call<WeaveState>(page, 'weaveState');
    expect(restored.mode).toBe('swimlane');
    expect(restored.selection).toBe(target);
    expect(errors).toEqual([]);
});
