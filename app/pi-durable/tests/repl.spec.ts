import { expect, test, type Page } from '@playwright/test';
import { bootConsole, call } from './boot';

const transcript = (page: Page): Promise<string> => call<string>(page, 'consoleText');

test('the plain REPL loop answers, appends and recalls prompts offline', async ({ page }) => {
    const errors = await bootConsole(page);
    const prompt = page.locator('#prompt-input');

    expect(await transcript(page)).toContain('Capital of France?');
    await prompt.fill('Capital of France?');
    await prompt.press('Enter');
    await expect(page.locator('#announcer')).toContainText('Local answer accepted');
    await expect.poll(() => transcript(page)).toContain('Paris.');
    const representation = await call<{ readonly nodeIDs: readonly string[] }>(page, 'representation');
    expect(representation.nodeIDs.some((id) => id.includes('live:answer'))).toBe(false);

    await prompt.press('ArrowUp');
    expect(await prompt.inputValue()).toBe('Capital of France?');

    const before = await transcript(page);
    await prompt.fill('Durable facts?');
    await prompt.press('Enter');
    await expect.poll(() => transcript(page)).not.toBe(before);
    expect(await transcript(page)).toContain('Durable facts, navigable as a graph.');
    expect(errors).toEqual([]);
});
