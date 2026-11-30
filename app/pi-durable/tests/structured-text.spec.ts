import { expect, test } from '@playwright/test';
import { bootConsole, call } from './boot';

test('documents profile expands a safe node detail and keeps flags shareable', async ({ page }) => {
    const errors = await bootConsole(page);
    expect(await call<string>(page, 'consoleProfile', 'documents')).toBe('documents');
    await page.locator('#canvas [data-node-id]').nth(1).click();
    const detail = page.locator('.sg-terminal-line[data-expanded] .tg-node-detail');
    await expect(detail.first()).toBeVisible();
    expect(await page.locator('#canvas a[href^="javascript"]').count()).toBe(0);

    const link = await call<string>(page, 'permalink');
    expect(link).toContain('pres=');
    await call(page, 'consolePresentation', {
        inlineTokens: false,
        focusDimming: false,
        markdownDetail: false,
    });
    await call(page, 'applyPermalink', link);
    await expect(detail.first()).toBeVisible();
    expect(errors).toEqual([]);
});
