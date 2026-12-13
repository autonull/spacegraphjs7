import { bootAt, expect, reload, test, typeIn, zt } from './support';

test('ctrl+shift+z relaunches the last closed sim terminal with its scrollback', async ({
    page,
}) => {
    await bootAt(page, '/?mode=sim');
    await typeIn(page, 'shell', 'echo ZT_REOPEN_ME');
    await page.waitForTimeout(600);
    expect(await zt(page, 'text', 'shell')).toContain('ZT_REOPEN_ME');

    await zt(page, 'setFocused', 'shell');
    await page.keyboard.press('Control+Shift+KeyW');
    await page.waitForTimeout(400);
    expect((await zt(page, 'defs')).map((def) => def.key)).not.toContain('shell');
    expect(await zt(page, 'closedCount')).toBe(1);

    await page.keyboard.press('Control+Shift+KeyZ');
    await page.waitForTimeout(600);
    expect((await zt(page, 'defs')).map((def) => def.key)).toContain('shell');
    // Sim scrollback restore is on (TODO7 §1 step 3): the echoed line is back.
    const text = await zt(page, 'text', 'shell');
    expect(text).toContain('zoom-shell — main shell');
    expect(text).toContain('ZT_REOPEN_ME');
    expect(await zt(page, 'focused')).toBe('shell');
});

test('a failed PTY spawn closes only its window', async ({ page }) => {
    await bootAt(page, '/?mode=pty&program=/definitely/not/a/program');
    // The host answers the failed spawn instead of crashing the socket: the
    // bad window reports and closes, and its neighbours keep running.
    await expect
        .poll(async () => (await zt(page, 'defs')).some((def) => def.key === 'build'), {
            timeout: 8000,
        })
        .toBe(false);
    expect((await zt(page, 'defs')).map((def) => def.key)).toEqual(['shell', 'logs', 'notes']);
});

test('a detached PTY window keeps its screen, then closes and reopens', async ({ page }) => {
    await zt(page, 'severPty', 'shell');
    await page.waitForTimeout(900);
    // The release is not an exit: the window keeps its last screen and says
    // the shell still runs, instead of vanishing from the space.
    expect((await zt(page, 'defs')).map((def) => def.key)).toContain('shell');
    expect(await zt(page, 'text', 'shell')).toContain('[pty detached');
    await expect(page.locator('#status')).toContainText('detached');
    expect(await zt(page, 'closedCount')).toBe(0);

    // Closing it deliberately captures it; reopen relaunches in its cwd.
    await zt(page, 'setFocused', 'shell');
    await page.keyboard.press('Control+Shift+KeyW');
    await page.waitForTimeout(400);
    expect(await zt(page, 'closedCount')).toBe(1);
    await page.keyboard.press('Control+Shift+KeyZ');
    await page.waitForTimeout(1500);
    expect((await zt(page, 'defs')).map((def) => def.key)).toContain('shell');
    expect(await zt(page, 'focused')).toBe('shell');
});

test('boot migrates a legacy pre-v2 layout value into the first workspace', async ({ page }) => {
    // The fixture already booted this page: seed the v2 keys only once, then
    // clear the v3 document so the next boot has something to migrate.
    await page.addInitScript(() => {
        if (localStorage.getItem('zt-legacy')) return;
        localStorage.clear();
        localStorage.setItem('zt-init', '1');
        localStorage.setItem('zt-legacy', '1');
        localStorage.setItem(
            'zoom-terminal:layout-v2',
            JSON.stringify([
                {
                    key: 'old',
                    title: 'old',
                    columns: 60,
                    rows: 15,
                    scale: 1,
                    offset: [100, 200],
                    center: [100, 200],
                    width: 480,
                    deadField: true,
                },
                { key: 'broken', title: 'broken' },
            ]),
        );
    });
    await bootAt(page, '/?mode=sim');
    const defs = await zt(page, 'defs');
    // Layout restore is on: the one valid legacy entry boots, the broken
    // one is dropped, dead fields stripped — and it lives in Welcome now.
    expect(defs.map((def) => def.key)).toEqual(['old']);
    expect(await zt(page, 'workspace')).toMatchObject({ name: 'Welcome', slug: 'welcome' });
    expect(defs[0]).toMatchObject({ title: 'old', columns: 60, rows: 15, scale: 1 });
    expect(defs.every((def) => def.columns >= 12 && def.rows >= 4 && def.scale > 0)).toBe(true);
    expect(
        defs.every((def) => Number.isFinite(def.offset[0]) && Number.isFinite(def.offset[1])),
    ).toBe(true);
});

test('layout persists across reload: added window, rename and grid come back', async ({ page }) => {
    await zt(page, 'addTerminal', { columns: 72, rows: 21 });
    await page.waitForTimeout(400);
    const added = (await zt(page, 'defs')).find((def) => def.key.startsWith('term-'));
    expect(added).toBeTruthy();
    await page.evaluate((key) => window.__zt.rename(key, 'persisted'), added!.key);
    await page.waitForTimeout(300);

    await reload(page);
    await page.waitForTimeout(600);
    const restored = (await zt(page, 'defs')).find((def) => def.key === added!.key);
    expect(restored).toMatchObject({ title: 'persisted', columns: 72, rows: 21, scale: 1 });
});

test('sim scrollback survives reload with the layout', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await typeIn(page, 'shell', 'echo ZT_SCROLLBACK_MARKER');
    await page.waitForTimeout(600);
    // Any layout mutation snapshots the sim scrollback into localStorage.
    await zt(page, 'addTerminal');
    await page.waitForTimeout(300);

    await reload(page);
    await page.waitForTimeout(600);
    const text = await zt(page, 'text', 'shell');
    expect(text).toContain('zoom-shell — main shell');
    expect(text).toContain('ZT_SCROLLBACK_MARKER');
    // The seeded log worker restarts from the saved layout, not just its text.
    expect((await zt(page, 'status', 'logs')).busy).toBe(true);
});

test('a custom program survives duplicate and reload', async ({ page }) => {
    await bootAt(
        page,
        `/?mode=pty&program=/usr/bin/python3&args=${encodeURIComponent(JSON.stringify(['-u']))}`,
    );
    await page.waitForTimeout(1000);
    expect(await zt(page, 'text', 'build')).toContain('>>>');

    await zt(page, 'duplicate', 'build');
    await page.waitForTimeout(1000);
    const copy = (await zt(page, 'defs')).find((def) => def.title === 'build copy');
    expect(copy).toBeTruthy();
    expect(await zt(page, 'text', copy!.key)).toContain('>>>');

    await reload(page);
    await page.waitForTimeout(1200);
    const restored = (await zt(page, 'defs')).find((def) => def.key === copy!.key);
    expect(restored?.title).toBe('build copy');
    // The copy still runs python3 after reload: its command persisted.
    expect(await zt(page, 'text', copy!.key)).toContain('>>>');
});
