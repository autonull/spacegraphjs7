import { expect, test } from '@playwright/test';
import { boot } from './helpers';

test('boots into the transcript spine and appends a prompt answer inline', async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator('.line[data-node-id="d:1:entry:1-user"]')).toContainText(
        'Capital of France?',
    );
    // The initial bottom-anchored scroll must not half-cut the first visible line...
    await expect
        .poll(() =>
            page.evaluate(() => {
                const spine = document.querySelector<HTMLElement>('#spine')!;
                const viewTop = spine.getBoundingClientRect().top;
                for (const el of spine.querySelectorAll<HTMLElement>('.line')) {
                    const rect = el.getBoundingClientRect();
                    if (rect.bottom <= viewTop) continue;
                    return rect.top >= viewTop - 1;
                }
                return true;
            }),
        )
        .toBe(true);
    // ...and snapping that line whole must not cut the selected (last) line at the bottom.
    await expect
        .poll(() =>
            page.evaluate(() => {
                const spine = document.querySelector<HTMLElement>('#spine')!;
                const selected = spine.querySelector<HTMLElement>('[data-selected="true"]');
                if (!selected) return true;
                const srect = spine.getBoundingClientRect();
                const rrect = selected.getBoundingClientRect();
                return rrect.top >= srect.top - 1 && rrect.bottom <= srect.bottom + 1;
            }),
        )
        .toBe(true);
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
    await expect(page.locator('#lens canvas:not([data-sg-affordance-overlay])')).toBeVisible();
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (window as { __piRepl?: { lensNodes?: () => string[] } }).__piRepl?.lensNodes?.()
                        .length ?? 0,
            ),
        )
        .toBeGreaterThan(2);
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

test('status line shows model and tokens; slash menu runs fork', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await expect(page.locator('#statusbar')).toContainText('faux-1');
    await expect(page.locator('#statusbar')).toContainText('tokens 8');

    await page.fill('#prompt-input', '/fo');
    await expect(page.locator('#slash-menu button[data-active="true"]')).toContainText('/fork');
    await page.keyboard.press('Enter');
    await expect(page.locator('#tabs button[aria-selected="true"]')).toHaveText('Conversation 2');
    expect(errors).toEqual([]);
});

test('undo restores the prompt text and redo brings the turn back', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.fill('#prompt-input', 'Undo me please');
    await page.click('#send');
    const userLine = page.locator('.line[data-node-id="d:1:entry:local-1-user"]');
    await expect(userLine).toBeVisible();

    await userLine.click();
    await page.keyboard.press('Shift+Z');
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-user"]')).toHaveCount(0);
    expect(await page.locator('#prompt-input').inputValue()).toBe('Undo me please');

    await page.locator('.line').first().click();
    await page.keyboard.press('Shift+Y');
    await expect(userLine).toBeVisible();
    expect(errors).toEqual([]);
});

test('named checkpoints rewind to their op point', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.fill('#prompt-input', '/checkpoint before-test');
    await page.click('#send');
    await expect(page.locator('#checkpoints')).toContainText('before-test');

    await page.fill('#prompt-input', 'After checkpoint');
    await page.click('#send');
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-user"]')).toBeVisible();

    await page.locator('.checkpoint-row .label').click();
    await expect(page.locator('#asof-badge')).toContainText('read-only');
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-user"]')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('@ mentions insert committed doc references; palette runs commands', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.fill('#prompt-input', '@pi.usage');
    await expect(page.locator('#mention-menu button[data-active="true"]')).toContainText(
        '@pi.usage',
    );
    await page.keyboard.press('Enter');
    expect(await page.locator('#prompt-input').inputValue()).toContain('@pi.usage');

    await page.keyboard.press('Control+p');
    await page.fill('#palette-input', 'fork');
    await expect(page.locator('#palette-list button[data-active="true"]')).toContainText('/fork');
    await page.keyboard.press('Enter');
    await expect(page.locator('#tabs button[aria-selected="true"]')).toHaveText('Conversation 2');
    expect(errors).toEqual([]);
});

test('read-only mode blocks prompts; plan mode auto-checkpoints first', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.selectOption('#perm-mode', 'readonly');
    await page.fill('#prompt-input', 'Should not send');
    await page.click('#send');
    await expect(page.locator('#status')).toContainText('Read-only');
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-user"]')).toHaveCount(0);

    await page.selectOption('#perm-mode', 'plan');
    await page.fill('#prompt-input', 'Plan this change');
    await page.click('#send');
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-user"]')).toContainText(
        'Plan this change',
    );
    await expect(page.locator('#checkpoints')).toContainText('auto · before plan turn');
    expect(errors).toEqual([]);
});

test('context panel estimates tokens and tasks panel lists committed tasks', async ({ page }) => {
    const errors = await boot(page, '?shot=sleeping-approval');
    await expect(page.locator('#context-panel')).toContainText('Messages');
    await expect(page.locator('#context-panel')).toContainText('Provider-reported usage');
    await expect(page.locator('#task-list')).toContainText('sleeping');
    expect(errors).toEqual([]);
});

test('/recap summarizes the conversation in one line', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.fill('#prompt-input', '/recap');
    await page.click('#send');
    await expect(page.locator('#status')).toContainText('Asked: Capital of France?');
    await expect(page.locator('#status')).toContainText('Answered:');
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
