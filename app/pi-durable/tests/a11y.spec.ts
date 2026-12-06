import { expect, test } from '@playwright/test';
import { boot, call, openPanel } from './boot';

test('tablist exposes selection, roving focus and RTL arrows', async ({ page }) => {
    await boot(page, '?shot=fork-tabs');
    const tabs = page.locator('#tab-strip [role="tab"]');
    await expect(tabs).toHaveCount(2);
    await expect(page.locator('#tab-strip')).toHaveAttribute('role', 'tablist');
    const active = await call<string>(page, 'activeTab');
    const other = active === '1' ? '2' : '1';
    await expect(page.locator(`[data-tab="${active}"]`)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator(`[data-tab="${active}"]`)).toHaveAttribute('tabindex', '0');
    await expect(page.locator(`[data-tab="${other}"]`)).toHaveAttribute('tabindex', '-1');

    await page.locator(`[data-tab="${active}"]`).focus();
    await page.keyboard.press('ArrowRight');
    expect(await call<string>(page, 'activeTab')).toBe(other);
    await expect(page.locator(`[data-tab="${other}"]`)).toBeFocused();

    await page.evaluate(() => document.documentElement.setAttribute('dir', 'rtl'));
    await page.keyboard.press('ArrowRight');
    expect(await call<string>(page, 'activeTab')).toBe(active);
});

test('chrome announces every outcome and has no dead control offline', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    const announcer = page.locator('#announcer');
    await expect(
        page.locator('#status-strip [data-status-key="usage"] .status-message'),
    ).toContainText('tok');
    await expect(
        page.locator('#status-strip [data-status-key="usage"] .status-count'),
    ).toBeHidden();
    expect((await call<{ totalTokens: number }>(page, 'usage')).totalTokens).toBeGreaterThan(0);
    await openPanel(page);

    await page.evaluate(() => {
        const region = document.querySelector('#announcer')!;
        (window as any).__announcerMutations = [] as string[];
        new MutationObserver(() => {
            (window as any).__announcerMutations.push(region.textContent ?? '');
        }).observe(region, { childList: true, characterData: true, subtree: true });
    });
    await page.click('#view-switch [data-view="timeline"]');
    await page.click('#view-switch [data-view="tasks"]');
    await expect(announcer).toContainText('tasks view');
    await page.click('#view-switch [data-view="timeline"]');
    await page.click('#view-switch [data-view="tasks"]');
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    ((window as any).__announcerMutations as string[]).filter(
                        (text) => text === 'tasks view',
                    ).length,
            ),
        )
        .toBeGreaterThanOrEqual(2);
    await expect(
        page.locator('#status-strip [data-status-key="tasks view"] .status-count'),
    ).toHaveText('×2');
    await page.click('#approve-button');
    await expect(announcer).toContainText('Approved');
    await page.click('#fork-button');
    await expect(announcer).toContainText('Forked');
    await page.click('#new-button');
    await expect(announcer).toContainText('New conversation');
    await page.click('#catalog-button');
    await expect(page.locator('#catalog')).toBeVisible();
    await expect(page.locator('#scenario-list button').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#catalog')).toBeHidden();
    await page.click('#permalink-button');
    await expect(announcer).toContainText(/Permalink copied|Could not copy permalink/);
    await page.selectOption('#export-format', 'md');
    await expect(page.locator('#export-button')).toBeVisible();
    await page.click('#export-button');
    await expect(announcer).toContainText('Exporting md');

    const views = page.locator('#view-switch button');
    for (let index = 0; index < (await views.count()); index++) {
        await views.nth(index).click();
        await expect(announcer).toContainText('view');
    }
    expect(errors).toEqual([]);
});

test('the status strip keeps outcomes in place and runs their actions', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.evaluate(() => {
        (window as any).__statusAction = '';
        (window as any).__durable.announce('Event stream interrupted — reconnecting', {
            tone: 'error',
            actions: [
                {
                    label: 'Retry',
                    run: () => {
                        (window as any).__statusAction = 'retry';
                    },
                },
            ],
        });
        (window as any).__durable.announce('Sending prompt', {
            key: 'prompt',
            actions: [
                {
                    label: 'Cancel',
                    run: () => {
                        (window as any).__statusAction = 'cancel';
                    },
                },
            ],
        });
    });
    const failure = page.locator(
        '#status-strip [data-status-key="Event stream interrupted — reconnecting"]',
    );
    await expect(failure).toHaveAttribute('data-tone', 'error');
    await expect(failure.locator('[data-status-action="retry"]')).toBeVisible();
    await expect(
        page.locator('#status-strip [data-status-key="prompt"] [data-status-action="cancel"]'),
    ).toBeVisible();
    await failure.locator('[data-status-action="retry"]').click();
    expect(await page.evaluate(() => (window as any).__statusAction)).toBe('retry');
    await expect(failure).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('prompt mode names its busy behavior', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    const mode = page.locator('#prompt-mode');
    await expect(mode).toHaveAttribute('title', /Interrupt replaces it; Queue waits behind it/);
    await expect(mode.locator('option')).toHaveText(['Interrupt', 'Queue']);
    expect(errors).toEqual([]);
});

test('toolbar keeps every control named, tabbable and off hover only', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    const errors = await boot(page, '?shot=basic-turn');
    const buttons = page.locator('#toolbar .toolbar-btn');
    expect(await buttons.count()).toBeGreaterThanOrEqual(4);
    for (let index = 0; index < (await buttons.count()); index++) {
        const button = buttons.nth(index);
        await expect(button).toHaveAttribute('aria-label', /\S/);
        await expect(button).toHaveAttribute('title', /\S/);
        await button.focus();
        await expect(button).toBeFocused();
    }
    const stage = await page
        .locator('#stage')
        .evaluate((node) => node.getBoundingClientRect().width);
    expect(stage / 1600).toBeGreaterThanOrEqual(0.7);
    expect(errors).toEqual([]);
});

test('shortcut overlay lists the real bindings behind every control', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.keyboard.press('?');
    await expect(page.locator('#help')).toBeVisible();
    const text = await page.locator('#help-shortcuts').innerText();
    const bindings = [
        '1–0 · - = _ · [ ] · ↑↓',
        'Ctrl/⌘ K',
        'Ctrl/⌘ F',
        'F3 / Shift+F3',
        'Esc',
        'Alt+← / →',
        '/',
        '?',
        'Shift+F',
        'g',
        't',
        'a',
        'i',
        'd',
        'b',
        'w',
        'v',
        'f',
        'h',
        '0',
        'm',
        'Shift+M',
        'e',
        'x',
        'Ctrl+Enter',
        'Shift+R',
        'n',
        '[ / ]',
    ];
    for (const binding of bindings) expect(text).toContain(binding);
    await page.locator('#help-close').click();
    await expect(page.locator('#help')).toBeHidden();
    expect(errors).toEqual([]);
});

test('presentation mode hides chrome, keeps the view and exits by keyboard', async ({ page }) => {
    await boot(page, '?shot=basic-turn&rung=passage');
    await call(page, 'lens', 'view trace');
    const before = await call<string>(page, 'permalink');
    await page.keyboard.press('Shift+F');
    await expect(page.locator('#app')).toHaveAttribute('data-present', 'true');
    await expect(page.locator('#app > header')).toBeHidden();
    await expect(page.locator('#canvas canvas').first()).toBeVisible();
    await expect(page.locator('#present-exit')).toBeVisible();
    expect(await call<string>(page, 'permalink')).toBe(before);
    await page.locator('#present-exit').focus();
    await page.keyboard.press('Shift+F');
    await expect(page.locator('#app')).toHaveAttribute('data-present', 'false');
    await expect(page.locator('#app > header')).toBeVisible();
    expect(await call<string>(page, 'permalink')).toBe(before);
});

test('dot-band cards expose the committed summary and raise on keyboard focus', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    const errors = await boot(page, '?shot=basic-turn&rung=grain');
    const dots = page.locator('#canvas .durable-card.band-dot');
    expect(await dots.count()).toBeGreaterThan(0);
    const dot = dots.first();
    const title = await dot.getAttribute('title');
    expect(title).toBeTruthy();
    const id = await dot.evaluate(
        (node) => (node.closest('[data-node-id]') as HTMLElement).dataset['nodeId']!,
    );
    await dot.focus();
    await expect(page.locator(`[data-node-id="${id}"] .durable-card`)).toHaveAttribute(
        'data-band',
        'card',
    );
    await expect(page.locator('#inspector')).toContainText(
        title!.split(' — ').at(-1)!.slice(0, 12),
    );
    expect(errors).toEqual([]);
});

test('skip links, roving cards and visible profile replace a giant tab order', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    const skipLinks = page.locator('.skip-link');
    await expect(skipLinks).toHaveCount(2);
    await expect(skipLinks.nth(0)).toHaveAttribute('href', '#canvas');
    await expect(skipLinks.nth(1)).toHaveAttribute('href', '#prompt-input');
    const cards = page.locator('.durable-card');
    expect(await cards.count()).toBeGreaterThan(0);
    const tabbable = page.locator('.durable-card[tabindex="0"]');
    await expect.poll(() => tabbable.count()).toBe(1);
    await expect(page.locator('#profile-badge')).toBeVisible();
    await expect(page.locator('#profile-badge')).toContainText('profile:');
    expect(errors).toEqual([]);
});

test('orchestration facts are visible in the drawer', async ({ page }) => {
    const errors = await boot(page, '?scenario=orchestration');
    await openPanel(page);
    await expect(page.locator('#orchestration-section')).toBeVisible();
    await expect(page.locator('#orchestration-body')).toContainText('gates:');
    await expect(page.locator('#orchestration-body')).toContainText('retries:');
    await expect(page.locator('[data-orchestration="approve"]')).toHaveCSS('min-height', '44px');
    expect(errors).toEqual([]);
});

test('lab panels mirror their physical offsets under RTL', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn&labs=1');
    await page.evaluate(() => document.documentElement.setAttribute('dir', 'rtl'));
    await page.keyboard.press('t');
    await expect(page.locator('#lab-team')).toBeVisible();
    await expect(page.locator('#lab-team')).toHaveCSS('inset-inline-end', '12px');
    await page.keyboard.press('Escape');
    await page.keyboard.press('a');
    await expect(page.locator('#lab-atlas')).toHaveCSS('inset-inline-start', '12px');
    expect(errors).toEqual([]);
});

test('narrow viewport keeps controls at touch-target size', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.setViewportSize({ width: 375, height: 812 });
    await openPanel(page);
    for (const selector of [
        '#drawer-close',
        '#view-switch button',
        '#rung-switch button',
        '#trail button',
        '.action',
        '.filter-chip',
        '#route-prev',
        '#compare-pin',
        '#thread-follow',
        '#lens-input',
        '#toolbar-controls summary',
        '#toolbar-help summary',
    ]) {
        const control = page.locator(selector).first();
        if (await control.count()) await expect(control).toHaveCSS('min-height', '44px');
    }
    expect(errors).toEqual([]);
});

test('narrow viewport keeps controls and graph reachable', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const errors = await boot(page, '?shot=basic-turn');
    await expect(page.locator('#canvas canvas').first()).toBeVisible();
    await expect(page.locator('#prompt-submit')).toBeInViewport();
    await expect(page.locator('#prompt-submit')).toHaveCSS('min-height', '44px');
    await expect(page.locator('#prompt-cancel')).toHaveCSS('min-height', '44px');
    await openPanel(page, 'views');
    await expect(page.locator('#view-switch')).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(page.locator('#drawer')).toBeHidden();
    await expect(page.locator('#toolbar-panels summary')).toBeFocused();
    const stage = await page
        .locator('#stage')
        .evaluate((node) => node.getBoundingClientRect().width);
    expect(stage / 375).toBeGreaterThanOrEqual(0.7);
    expect(errors).toEqual([]);
});
