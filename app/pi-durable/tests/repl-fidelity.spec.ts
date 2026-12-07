import { expect, test } from '@playwright/test';
import { boot, bootConsole, call } from './boot';

type Line = { readonly id: string; readonly text: string };

const lines = async (page: Parameters<typeof call>[0]): Promise<readonly Line[]> =>
    (await call<{ readonly lines: readonly Line[] }>(page, 'consoleView')).lines;

const openDetail = async (page: Parameters<typeof call>[0], id: string): Promise<void> => {
    await call(page, 'setConsoleDetailMode', 'popup');
    await call(page, 'toggleConsoleDetail', id);
};

test('thinking and tool details are inspectable from the committed transcript', async ({
    page,
}) => {
    const errors = await bootConsole(page, '?scenario=tool-call');
    const rows = await lines(page);
    const answer = rows.find((line) => line.text === 'Read.');
    const tool = rows.find((line) => line.id.includes(':tool:1-tool'));
    expect(answer).toBeDefined();
    expect(tool).toBeDefined();

    await openDetail(page, answer!.id);
    const thinking = page.locator('.sg-terminal-line[data-expanded] .tg-node-detail .tg-thinking');
    await expect(thinking).toContainText('Thinking');
    await expect(thinking).toContainText('Check the file, then answer briefly.');

    await openDetail(page, tool!.id);
    const detail = page.locator('.sg-terminal-line[data-expanded] .tg-node-detail');
    await expect(detail).toContainText('docs/PLAN/INDEX.md');
    await expect(detail).toContainText('File read.');
    await expect(detail).toContainText('12ms');
    await expect(detail.locator('pre.tg-diff')).toHaveText('- old line\n+ new line');
    expect(errors).toEqual([]);
});

test('the status strip shows model and effort and one keyed run outcome', async ({ page }) => {
    const errors = await boot(page, '?scenario=tool-call');
    // The badge shows the model name with its effort in parens, no "model:"/"effort:" prefixes.
    await expect(page.locator('#status-badges')).toContainText('faux-repl (medium)');

    await page.fill('#prompt-input', 'Keep going');
    await page.click('#prompt-submit');
    const run = page.locator('#status-outcomes [data-status-key="run"]');
    await expect(run).toContainText(/Local answer accepted ui-local-|Prompt accepted ui-/);
    await expect(run).toContainText('ms');
    expect(errors).toEqual([]);
});
