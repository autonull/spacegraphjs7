import { bootAt, expect, menuClick, test, zt } from './support';

test('the live region mirrors the menubar and announces unread output', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    const live = page.locator('#a11y-live');
    await expect(live).toHaveAttribute('aria-live', 'polite');
    await expect(live).toHaveAttribute('aria-atomic', 'true');

    await zt(page, 'setFocused', 'build');
    await expect(live).toContainText('typing in build');

    // A window printing while another one is focused is announced, but it
    // must not rewrite the menubar hint (the live region carries it).
    // The new window focuses itself; focus returns before its greeting.
    await page.evaluate(() => {
        window.__zt.addTerminal();
        window.__zt.setFocused('build');
    });
    await expect(live).toContainText('has new output');
    await expect(page.locator('#status')).toContainText('typing in build');
});

test('the palette exposes listbox semantics and closes its expanded state', async ({ page }) => {
    const input = page.locator('#palette-input');
    await page.keyboard.press('Control+Shift+Space');
    await expect(page.locator('#palette')).toHaveAttribute('role', 'dialog');
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(input).toHaveAttribute('aria-controls', 'palette-list');
    await expect(page.locator('#palette-list')).toHaveAttribute('role', 'listbox');
    const first = page.locator('#palette-list [role=option]').first();
    await expect(first).toHaveAttribute('aria-selected', 'true');
    const active = await input.getAttribute('aria-activedescendant');
    expect(active).toBe('palette-opt-0');
    await expect(page.locator(`#${active}`)).toContainText('new terminal');

    await page.keyboard.press('ArrowDown');
    await expect(input).toHaveAttribute('aria-activedescendant', 'palette-opt-1');
    await expect(first).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('Escape');
    await expect(page.locator('#palette')).toBeHidden();
    await expect(input).toHaveAttribute('aria-expanded', 'false');
});

test('hidden-tab notices ask once and post one unread notice', async ({ page }) => {
    await page.addInitScript(() => {
        const state = window as unknown as {
            __ztAsks: number;
            __ztNotices: { title: string; body?: string }[];
            Notification: unknown;
        };
        state.__ztAsks = 0;
        state.__ztNotices = [];
        class TestNotification {
            static permission = 'default';
            static requestPermission = () => {
                state.__ztAsks += 1;
                TestNotification.permission = 'granted';
                return Promise.resolve('granted');
            };
            onclick: (() => void) | null = null;
            constructor(
                readonly title: string,
                options?: { body?: string },
            ) {
                state.__ztNotices.push({ title, body: options?.body });
            }
            close(): void {}
        }
        state.Notification = TestNotification;
    });
    await bootAt(page, '/?mode=sim');

    const toggle = page.locator('#notifications-toggle');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await menuClick(page, 'notifications-toggle');
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => (window as unknown as { __ztAsks: number }).__ztAsks)).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem('zoom-terminal:notify'))).toBe('true');

    // Visible output never posts: the first new window is quiet.
    await zt(page, 'addTerminal');
    await page.waitForTimeout(500);
    expect(
        await page.evaluate(
            () => (window as unknown as { __ztNotices: unknown[] }).__ztNotices.length,
        ),
    ).toBe(0);

    await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    });
    await zt(page, 'addTerminal');
    await expect
        .poll(() =>
            page.evaluate(
                () => (window as unknown as { __ztNotices: unknown[] }).__ztNotices.length,
            ),
        )
        .toBeGreaterThan(0);
    const notices = await page.evaluate(
        () =>
            (window as unknown as { __ztNotices: { title: string; body?: string }[] }).__ztNotices,
    );
    expect(notices.at(-1)?.body).toMatch(/\d+ unread/);
});
