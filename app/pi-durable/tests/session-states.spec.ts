import { expect, test } from '@playwright/test';
import { boot, call, openPanel } from './boot';

test('the session browser states loading, empty and no-match conditions', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await openPanel(page, 'Sessions');
    const state = page.locator('#session-state');
    const list = page.locator('#session-list');
    await expect(state).toContainText('No recovered conversations yet');

    await call(page, 'setSessionBrowserLoading', true);
    await expect(state).toContainText('Loading recovered conversations');
    await expect(list).toHaveAttribute('aria-busy', 'true');

    await call(page, 'setSessionBrowser', [{
        id: 'test-session', status: 'idle', agent: null, name: 'Test session',
        preview: '', content: '', recap: 'No committed messages', messages: 0,
        updatedAt: 0, watched: true, parentID: undefined,
    }]);
    await expect(state).toBeHidden();
    await expect(list).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('#session-list .session-row')).toHaveCount(1);

    await page.fill('#session-search', 'missing-xyz');
    await expect(state).toContainText('No conversations match');
    expect(errors).toEqual([]);
});

test('a visible rail control opens keyboard help and restores focus', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    const button = page.getByRole('button', { name: 'Keyboard help' });
    await expect(button).toBeVisible();
    await button.click();
    await expect(page.locator('#help')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#help')).toBeHidden();
    await expect(button).toBeFocused();
    expect(errors).toEqual([]);
});
