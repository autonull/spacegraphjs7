import { bootAt, expect, menuClick, reload, test, typeIn, zt } from './support';

test('save as profile survives reload and launches a fresh window', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await zt(page, 'setFocused', 'shell');
    await menuClick(page, 'save-profile');
    await expect(page.locator('#status')).toContainText('saved profile shell');

    await reload(page);
    const before = (await zt(page, 'defs')).length;
    await menuClick(page, 'new-profile');
    const bar = page.locator('#profilebar');
    await expect(bar).toBeVisible();
    const option = page.locator('#profile-list button').first();
    await expect(option).toHaveText('shell');
    await option.click();

    await expect(bar).toBeHidden();
    await expect.poll(async () => (await zt(page, 'defs')).length).toBe(before + 1);
    const created = (await zt(page, 'defs')).find((def) => def.key === 'term-5');
    expect(created?.title).toBe('shell');
    expect(await zt(page, 'focused')).toBe('term-5');
});

test('restart replaces the focused session in place and keeps its shape', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await typeIn(page, 'shell', 'echo ZT_BEFORE_RESTART');
    await expect
        .poll(() => zt(page, 'text', 'shell'), { timeout: 5000 })
        .toContain('ZT_BEFORE_RESTART');
    await zt(page, 'setFocused', 'shell');
    const before = (await zt(page, 'defs')).find((def) => def.key === 'shell');

    await menuClick(page, 'restart-terminal');
    await expect
        .poll(() => zt(page, 'text', 'shell'), { timeout: 5000 })
        .not.toContain('ZT_BEFORE_RESTART');
    expect(await zt(page, 'text', 'shell')).toContain('zoom-shell — shell');

    const after = (await zt(page, 'defs')).find((def) => def.key === 'shell');
    expect(after?.columns).toBe(before?.columns);
    expect(after?.rows).toBe(before?.rows);
    expect(after?.scale).toBe(before?.scale);
    expect(after?.offset).toEqual(before?.offset);
});
