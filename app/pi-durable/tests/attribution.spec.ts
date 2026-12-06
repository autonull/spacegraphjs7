import { expect, test } from '@playwright/test';
import { bootConsole, call } from './boot';

test('child attribution is inspectable from the committed transcript', async ({ page }) => {
    const errors = await bootConsole(page, '?scenario=subagent-report');
    const rows = await call<{
        readonly lines: readonly { readonly id: string; readonly text: string }[];
    }>(page, 'consoleView');
    const answer = rows.lines.find((line) => line.text === 'Reported.');
    expect(answer).toBeDefined();

    await call(page, 'setConsoleDetailMode', 'popup');
    await call(page, 'toggleConsoleDetail', answer!.id);
    const fields = page.locator(
        '.sg-terminal-line[data-expanded] .tg-node-detail .tg-detail-fields',
    );
    await expect(fields).toContainText('child Task 3');
    await expect(fields).toContainText('owner Task 2');
    expect(errors).toEqual([]);
});
