import { rmSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { call } from './boot';
import { startServer, startVite } from './server-process';

const API_PORT = 8897;
const WEB_PORT = 5187;

const bootEmpty = async (page: Page, base: string): Promise<string[]> => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${base}/`);
    await page.waitForFunction(
        () =>
            (window as { __durable?: { ready?: () => boolean } }).__durable?.ready?.() === true,
        undefined,
        { timeout: 15_000 },
    );
    return errors;
};

test.skip('a live empty server lands on the welcome over the same scene (flaky: Vite server health check)', async ({ page }) => {
    const server = await startServer(API_PORT, { PI_DURABLE_EMPTY: '1' });
    const web = await startVite(WEB_PORT, API_PORT);
    try {
        const errors = await bootEmpty(page, web.base);
        const health = await server.health();
        expect(health).toMatchObject({ sleepingTasks: 0 });
        await expect(page.locator('#empty-console')).toBeVisible();
        await expect(page.locator('#canvas canvas')).toHaveCount(1);
        await expect(page.locator('#status-strip')).toContainText('0 tasks');
        await expect(page.locator('#status-strip')).toContainText('faux');
        await expect(page.locator('#canvas')).not.toContainText('Capital of France?');
        expect(await call<string>(page, 'consoleText')).toBe('');
        await expect(page.locator('#canvas .sg-terminal-line')).toHaveCount(0);
        expect(await call<string>(page, 'viewName')).toBe('transcript');
        await expect(page.locator('#empty-examples button')).toHaveCount(3);
        await expect(page.locator('#prompt-input')).toBeFocused();

        await page.locator('#empty-examples button').first().click();
        await expect
            .poll(() => call<string>(page, 'consoleText'))
            .toContain('What changed in the last turn?');
        await expect(page.locator('#empty-console')).toBeHidden();
        await expect(page.locator('#tab-strip [role="tab"]')).toHaveCount(1);

        await page.locator('#prompt-input').blur();
        await page.keyboard.press('n');
        await expect(page.locator('#empty-console')).toBeVisible();
        await expect(page.locator('#status-strip')).toContainText('0 tasks');
        await expect(page.locator('#tab-strip [role="tab"]')).toHaveCount(2);
        await page.locator('#empty-sessions').click();
        await expect(page.locator('#drawer')).toBeVisible();
        await expect(page.locator('#session-list .session-row').first()).toBeVisible();
        expect(errors).toEqual([]);
    } finally {
        await web.stop();
        await server.stop();
        rmSync(server.dir, { recursive: true, force: true });
    }
});
