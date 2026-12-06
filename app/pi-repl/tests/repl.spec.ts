import { expect, test } from '@playwright/test';

const boot = async (page: import('@playwright/test').Page, query = ''): Promise<string[]> => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/${query}`);
    await page.waitForFunction(
        () => (window as { __piRepl?: { ready?: () => boolean } }).__piRepl?.ready?.() === true,
    );
    return errors;
};

test('boots into the transcript spine and appends a prompt answer inline', async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator('.line[data-node-id="d:1:entry:1-user"]')).toContainText(
        'Capital of France?',
    );
    await page.fill('#prompt-input', 'Reply with exactly: ready.');
    await page.click('#send');
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-assistant"]')).toContainText(
        'ready.',
    );
    expect(errors).toEqual([]);
});

test('foldable lines expand attached facts and the graph lens pins neighbours', async ({
    page,
}) => {
    const errors = await boot(page);
    const answer = page.locator('.line[data-node-id="d:1:entry:1-answer"]');
    await answer.locator('.fold-btn').click();
    await expect(answer.locator('.expansion .chip').first()).toBeVisible();
    await answer.click();
    await page.keyboard.press('e');
    await expect(page.locator('#lens canvas')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#lens')).toBeHidden();
    expect(errors).toEqual([]);
});

test('fork creates a tab, approve settles a sleeping task, slider rewinds lines', async ({
    page,
}) => {
    const errors = await boot(page, '?shot=sleeping-approval');
    await expect(page.locator('#tasks')).toContainText('sleeping');
    await page.locator('#tasks button').click();
    await expect(page.locator('#tasks')).toBeHidden();

    await page.locator('.line[data-node-id="d:1:entry:1-user"]').click();
    await page.locator('#fork-button').click();
    await expect(page.locator('#tabs button[aria-selected="true"]')).toHaveText('Conversation 2');

    await page.locator('#tabs button', { hasText: 'Conversation 1' }).click();
    const total = await page.locator('.line').count();
    await page.locator('#asof').fill('1');
    await expect(page.locator('#asof-badge')).toContainText('read-only');
    expect(await page.locator('.line').count()).toBeLessThan(total);
    expect(errors).toEqual([]);
});

test('chapter chips jump to their opening line', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    const chips = page.locator('#chapters button');
    await expect(chips.first()).toBeVisible();
    expect(await chips.count()).toBeGreaterThan(1);
    await chips.last().click();
    await expect(page.locator('.line[data-selected="true"]')).toHaveCount(1);
    expect(errors).toEqual([]);
});

test('conversations persist across reload; find and arrow-key navigation work', async ({
    page,
}) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.fill('#prompt-input', 'Persisted question');
    await page.click('#send');
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-user"]')).toContainText(
        'Persisted question',
    );

    await page.reload();
    await page.waitForFunction(
        () => (window as { __piRepl?: { ready?: () => boolean } }).__piRepl?.ready?.() === true,
    );
    // A bare reload carries the permalink (tab/line), so the offline state above is restored
    // from durable local ops, not rebuilt from the fixture.
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-user"]')).toContainText(
        'Persisted question',
    );

    await page.keyboard.press('Control+f');
    await page.fill('#find-input', 'Persisted');
    await expect(page.locator('mark.find-hit.current')).toHaveText('Persisted');
    await page.keyboard.press('Escape');

    await page.keyboard.press('ArrowUp');
    await expect(page.locator('.line[data-selected="true"]')).toContainText('Persisted question');
    expect(errors).toEqual([]);
});
