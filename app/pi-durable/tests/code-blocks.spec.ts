import { expect, test } from '@playwright/test';
import { bootConsole, call } from './boot';

const CODE = 'const note = "read";';

test('a committed code block renders with a working copy control', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors = await bootConsole(page, '?shot=code-mode');
    const lines = (
        await call<{ readonly lines: readonly { readonly id: string; readonly text: string }[] }>(
            page,
            'consoleView',
        )
    ).lines;
    const answer = lines.find((line) => line.text.includes('```ts'));
    expect(answer).toBeDefined();

    await call(page, 'setConsoleDetailMode', 'popup');
    await call(page, 'toggleConsoleDetail', answer!.id);
    const detail = page.locator('.sg-terminal-line[data-expanded] .tg-node-detail');
    await expect(detail.locator('pre code.language-ts')).toHaveText(CODE);
    const copy = detail.locator('[data-code-copy]');
    await expect(copy).toBeVisible();
    await copy.dispatchEvent('click');
    await expect(page.locator('#announcer')).toContainText(
        /Code block copied|Could not copy|Clipboard unavailable/,
    );
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CODE);
    expect(errors).toEqual([]);
});
