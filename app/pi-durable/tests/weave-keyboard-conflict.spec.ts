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

const getWeaveState = async (page: import('@playwright/test').Page): Promise<WeaveState> =>
    page.evaluate((): WeaveState => {
        const api = (window as unknown as { __durable?: { weaveState: () => WeaveState } })
            .__durable!;
        return api.weaveState();
    });

test('weave mode captures ArrowUp/ArrowDown on canvas, steps selection', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn&labs=1');
    await call(page, 'enableLabs');
    await call(page, 'toggleWeave', true);
    expect(await call<boolean>(page, 'weaveEnabled')).toBe(true);

    page.on('console', (msg) => console.log('Browser console:', msg.type(), msg.text()));
    page.on('pageerror', (err) => console.log('Page error:', err.message));

    // Check weave state before
    const weaveStateBefore = await getWeaveState(page);
    console.log('Weave state before:', JSON.stringify(weaveStateBefore));

    // Focus the body to ensure keyboard events go to document
    await page.locator('body').click();
    await page.waitForTimeout(100);

    await page.keyboard.press('ArrowDown');

    // Wait longer for any async operations
    await page.waitForTimeout(3000);

    // Check weave state after
    const weaveStateAfter = await getWeaveState(page);
    console.log('Weave state after:', JSON.stringify(weaveStateAfter));
    // Weave should step the selection
    expect(weaveStateAfter.selection).not.toBe(weaveStateBefore.selection);

    expect(errors).toEqual([]);
});

test('weave mode does not capture ArrowUp/ArrowDown in prompt input', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn&labs=1');
    await call(page, 'enableLabs');
    await call(page, 'toggleWeave', true);
    expect(await call<boolean>(page, 'weaveEnabled')).toBe(true);

    // Focus prompt input
    await page.fill('#prompt-input', 'test');
    const weaveStateBefore = await getWeaveState(page);
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(500);
    const weaveStateAfter = await getWeaveState(page);
    // Weave mode and selection should not change when pressing ArrowUp in prompt input
    expect(weaveStateAfter.mode).toBe(weaveStateBefore.mode);
    expect(weaveStateAfter.selection).toBe(weaveStateBefore.selection);

    expect(errors).toEqual([]);
});

test('Ctrl+W does not close conversation when weave mode is active and not typing', async ({
    page,
}) => {
    const errors = await boot(page, '?shot=basic-turn&labs=1');
    await call(page, 'enableLabs');
    await call(page, 'toggleWeave', true);
    expect(await call<boolean>(page, 'weaveEnabled')).toBe(true);

    // Focus body (not typing)
    await page.locator('body').click();
    await page.waitForTimeout(100);
    const sessionsBefore = await call<string[]>(page, 'sessions');
    await page.keyboard.press('Control+w');
    await page.waitForTimeout(500);
    const sessionsAfter = await call<string[]>(page, 'sessions');
    // Should not close because whileTyping: true and we're not typing
    expect(sessionsAfter).toEqual(sessionsBefore);

    expect(errors).toEqual([]);
});

test('Ctrl+W closes conversation when weave mode is active and typing in prompt', async ({
    page,
}) => {
    const errors = await boot(page, '?shot=basic-turn&labs=1');
    await call(page, 'enableLabs');
    await call(page, 'toggleWeave', true);
    expect(await call<boolean>(page, 'weaveEnabled')).toBe(true);

    // Create a second conversation so we can close one
    await call(page, 'newConversation');
    expect(await call<string[]>(page, 'sessions')).toHaveLength(2);

    // Focus prompt input and type something
    await page.fill('#prompt-input', 'draft message');
    const sessionsBefore = await call<string[]>(page, 'sessions');
    await page.keyboard.press('Control+w');
    await page.waitForTimeout(500);
    // First press should warn about unsent prompt
    await expect(page.locator('#announcer')).toContainText('press Ctrl+W again');
    const sessionsAfterFirst = await call<string[]>(page, 'sessions');
    expect(sessionsAfterFirst).toEqual(sessionsBefore);

    // Second press should close
    await page.keyboard.press('Control+w');
    await page.waitForTimeout(500);
    const sessionsAfterSecond = await call<string[]>(page, 'sessions');
    expect(sessionsAfterSecond).toHaveLength(1);

    expect(errors).toEqual([]);
});

test('Tab switching [ / ] is captured by weave mode when weave is active', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn&labs=1');
    await call(page, 'enableLabs');
    await call(page, 'toggleWeave', true);
    expect(await call<boolean>(page, 'weaveEnabled')).toBe(true);

    // Create second conversation
    await call(page, 'newConversation');
    const sessions = await call<string[]>(page, 'sessions');
    const first = sessions[0]!;
    const second = sessions[1]!;
    expect(await call<string>(page, 'activeTab')).toBe(second);

    // Focus body for keyboard events
    await page.locator('body').click();
    await page.waitForTimeout(100);

    // Press [ - should cycle weave, not switch tabs
    const weaveStateBefore = await getWeaveState(page);
    await page.keyboard.press('[');
    await page.waitForTimeout(500);
    const weaveStateAfter = await getWeaveState(page);
    // Weave mode should change (cycleWeave)
    expect(weaveStateAfter.mode).not.toBe(weaveStateBefore.mode);
    // Active tab should remain the same
    expect(await call<string>(page, 'activeTab')).toBe(second);

    // Press ] - should cycle weave back
    await page.keyboard.press(']');
    await page.waitForTimeout(500);
    const weaveStateAfter2 = await getWeaveState(page);
    expect(weaveStateAfter2.mode).toBe(weaveStateBefore.mode);
    expect(await call<string>(page, 'activeTab')).toBe(second);

    expect(errors).toEqual([]);
});

test('Tab switching [ / ] works when weave mode is inactive', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    // Weave is not enabled
    expect(await call<boolean>(page, 'weaveEnabled')).toBe(false);

    // Create second conversation
    await call(page, 'newConversation');
    const sessions = await call<string[]>(page, 'sessions');
    const first = sessions[0]!;
    const second = sessions[1]!;
    expect(await call<string>(page, 'activeTab')).toBe(second);

    // Focus body for keyboard events
    await page.locator('body').click();
    await page.waitForTimeout(100);

    // Press [ to go back
    await page.keyboard.press('[');
    await page.waitForTimeout(200);
    expect(await call<string>(page, 'activeTab')).toBe(first);

    // Press ] to go forward
    await page.keyboard.press(']');
    await page.waitForTimeout(200);
    expect(await call<string>(page, 'activeTab')).toBe(second);

    expect(errors).toEqual([]);
});
