import { expect, test } from '@playwright/test';
import { boot, bootConsole, call } from './boot';

type Line = {
    readonly id: string;
    readonly kind: string;
    readonly label: string;
    readonly text: string;
};

const lines = async (page: Parameters<typeof call>[0]): Promise<readonly Line[]> =>
    (await call<{ lines: readonly Line[] }>(page, 'consoleView')).lines;

const openDetail = async (page: Parameters<typeof call>[0], id: string): Promise<void> => {
    await call(page, 'setConsoleDetailMode', 'popup');
    await call(page, 'toggleConsoleDetail', id);
};

test('a tool line carries its committed name and sequence in the detail card', async ({ page }) => {
    const errors = await bootConsole(page);
    const tool = (await lines(page)).find((line) => line.kind === 'action');
    expect(tool).toBeDefined();
    await openDetail(page, tool!.id);

    const detail = page.locator('.sg-terminal-line[data-expanded] .tg-node-detail').first();
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('tool');
    await expect(detail).toContainText(tool!.label);
    await expect(detail).toContainText('commit');
    expect(errors).toEqual([]);
});

test('a typed error is visible in the transcript with its recovery text', async ({ page }) => {
    const errors = await boot(page, '?scenario=typed-errors');
    await call(page, 'setView', 'transcript');
    const error = (await lines(page)).find((line) => line.text.includes('turn_limit'));
    expect(error).toBeDefined();
    await openDetail(page, error!.id);

    const detail = page.locator('.sg-terminal-line[data-expanded] .tg-node-detail').first();
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('error');
    await expect(detail).toContainText('turn_limit');
    await expect(detail).toContainText('raise maxTurns and retry');
    expect(errors).toEqual([]);
});
