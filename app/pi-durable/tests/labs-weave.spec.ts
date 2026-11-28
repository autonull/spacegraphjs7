import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

type WeaveState = {
    readonly enabled: boolean;
    readonly mode: string;
    readonly selection: string;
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
