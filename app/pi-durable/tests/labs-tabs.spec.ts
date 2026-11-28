import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

type TabState = {
    readonly active: string;
    readonly tabs: readonly {
        readonly id: string;
        readonly entries: readonly unknown[];
        readonly parentID?: string;
    }[];
};

test('labs conversation branches fork, diff and replay from committed tabs', async ({ page }) => {
    const errors = await boot(page, '?shot=fork-tabs&labs=1');
    await page.keyboard.press('b');
    const panel = page.locator('#lab-tabs .tab-panel');
    await expect(panel).toBeVisible();
    await expect(panel.locator('[role="tab"]')).toHaveCount(2);

    const children = async () =>
        (await call<TabState>(page, 'tabState')).tabs.filter((tab) => tab.parentID).length;
    const before = await children();
    await panel.locator('[data-tab-action="fork"]').click();
    await expect.poll(async () => (await call<string[]>(page, 'sessions')).length).toBe(3);
    expect(await children()).toBeGreaterThan(before);
    await expect(page.locator('#announcer')).toContainText('Forked');

    await panel.locator('[data-tab-action="diff"]').click();
    await expect(panel.locator('[data-tab-diff]')).toBeVisible();
    expect((await call(page, 'tabDiff')) as object).toHaveProperty('added');

    await panel.locator('input[data-tab-action="replay"]').evaluate((input: HTMLInputElement) => {
        input.value = '1';
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect
        .poll(async () => (await call<{ readonly asOf?: number }>(page, 'address')).asOf)
        .toBe(1);

    const commands = await call<readonly { readonly id: string }[]>(page, 'consoleCommands');
    expect(commands.map((command) => command.id)).toContain('conversation');
    await page.keyboard.press('Escape');
    await expect(page.locator('#lab-tabs')).toBeHidden();
    expect(errors).toEqual([]);
});

test('labs tab state derives from the registry without a separate store', async ({ page }) => {
    const errors = await boot(page, '?shot=fork-tabs&labs=1');
    await page.keyboard.press('b');
    const state = await call<TabState>(page, 'tabState');
    expect(state.tabs).toHaveLength(2);
    expect(state.tabs.every((tab) => tab.entries.length > 0)).toBe(true);
    expect(state.tabs.some((tab) => tab.id !== state.active)).toBe(true);
    expect(errors).toEqual([]);
});
