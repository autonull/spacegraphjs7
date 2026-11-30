import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

type Line = { readonly role?: string; readonly text: string };

test('undo turn records a fork, refills the prompt and redo returns', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    const lines = await call<readonly Line[]>(page, 'replLines');
    const prompt = lines.filter((line) => line.role === 'user').at(-1)!.text;
    const original = await call<string>(page, 'activeTab');

    const rewind = page.locator('#prompt-rewind');
    await expect(rewind).toBeEnabled();
    await rewind.click();

    const forked = await call<string>(page, 'activeTab');
    expect(forked).not.toBe(original);
    await expect(page.locator('#prompt-input')).toHaveValue(prompt);
    await expect(page.locator('#status-outcomes')).toContainText('fork at');

    const redo = page.locator('#prompt-redo');
    await expect(redo).toBeEnabled();
    await redo.click();
    expect(await call<string>(page, 'activeTab')).toBe(original);
    await expect(redo).toBeDisabled();
    expect(errors).toEqual([]);
});
