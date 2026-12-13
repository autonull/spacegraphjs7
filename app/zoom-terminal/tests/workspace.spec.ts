import type { Page } from '@playwright/test';
import { allowClipboard, bootAt, expect, menuClick, reload, test, viewportOf, zt } from './support';

const ready = (page: Page): Promise<unknown> =>
    page.waitForFunction(() => window.__zt?.ready === true);

/** A document operation reloads: wait for that navigation, then the host. */
const navigated = async (page: Page, op: Promise<unknown>): Promise<void> => {
    const loaded = page.waitForEvent('framenavigated');
    await op.catch(() => undefined);
    await loaded;
    await ready(page);
};

test('save-as, switch and a URL boot onto the saved wall', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await zt(page, 'rename', 'shell', 'kept');
    await page.waitForTimeout(300);

    await navigated(page, zt(page, 'saveWorkspaceAs', 'Two'));
    expect(await zt(page, 'workspace')).toMatchObject({ name: 'Two', slug: 'two' });
    // The copy starts from its source, then walks its own way.
    expect((await zt(page, 'defs')).find((def) => def.key === 'shell')?.title).toBe('kept');
    await zt(page, 'rename', 'shell', 'two-title');
    await page.waitForTimeout(300);

    // The copy is one wall: a reload lands on it without a URL.
    await reload(page);
    expect(await zt(page, 'workspace')).toMatchObject({ slug: 'two' });
    expect((await zt(page, 'defs')).find((def) => def.key === 'shell')?.title).toBe('two-title');

    // The URL selects the first wall again, and it kept its own title.
    await bootAt(page, '/?mode=sim&workspace=Welcome');
    expect(await zt(page, 'workspace')).toMatchObject({ slug: 'welcome' });
    expect(await zt(page, 'workspace')).toMatchObject({ workspaces: ['welcome', 'two'] });
    expect((await zt(page, 'defs')).find((def) => def.key === 'shell')?.title).toBe('kept');
});

test('each window pins its own wall and a new window takes the last used', async ({
    page,
    context,
}) => {
    await bootAt(page, '/?mode=sim');
    const second = await context.newPage();
    await second.goto('/?mode=sim');
    await ready(second);
    expect(await zt(second, 'workspace')).toMatchObject({ slug: 'welcome' });

    // This window saves a copy and reloads onto it; the other window stays.
    await navigated(page, zt(page, 'saveWorkspaceAs', 'Two'));
    expect(await zt(page, 'workspace')).toMatchObject({ slug: 'two' });
    await reload(page);
    expect(await zt(page, 'workspace')).toMatchObject({ slug: 'two' });

    // The other window kept Welcome, across its own reload, with no
    // conflict notice: the two windows show different walls.
    expect(await zt(second, 'workspace')).toMatchObject({ slug: 'welcome' });
    await second.reload();
    await ready(second);
    expect(await zt(second, 'workspace')).toMatchObject({ slug: 'welcome' });
    await expect(second.locator('#status')).not.toContainText('changed in another tab');

    // A new window takes the last used wall, not the other window's pin.
    const third = await context.newPage();
    await third.goto('/?mode=sim');
    await ready(third);
    expect(await zt(third, 'workspace')).toMatchObject({ slug: 'two' });
    await third.close();
    await second.close();
});

test('Open in a new window opens this wall in a window of its own', async ({ page, context }) => {
    await bootAt(page, '/?mode=sim');
    const opened = context.waitForEvent('page');
    await menuClick(page, 'workspace-new-window');
    const popup = await opened;
    await ready(popup);
    expect(await zt(popup, 'workspace')).toMatchObject({ slug: 'welcome' });
    // The wall boot named itself: the new window's URL keeps the launch mode.
    expect(await popup.evaluate(() => location.search)).toBe('?mode=sim');
    await popup.close();
});

test('a permalink replays the wall, the camera and the card', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await allowClipboard(page);
    await zt(page, 'setFocused', 'logs');
    await page.evaluate(() =>
        window.__zt.renderer.setViewport({ zoom: 0.8, center: [120, -40, 0] }),
    );
    const view = await viewportOf(page);
    if (!view) throw new Error('no viewport');

    await menuClick(page, 'workspace-permalink');
    await expect(page.locator('#status')).toContainText('link copied');
    const link = await page.evaluate(() => navigator.clipboard.readText());

    await page.goto(link);
    await ready(page);
    expect(await zt(page, 'workspace')).toMatchObject({ slug: 'welcome' });
    expect(await zt(page, 'focused')).toBe('logs');
    const replayed = await viewportOf(page);
    expect(replayed?.zoom).toBeCloseTo(view.zoom, 5);
    expect(replayed?.center[0]).toBeCloseTo(view.center[0], 5);
    expect(replayed?.center[1]).toBeCloseTo(view.center[1], 5);
});

test('a wall switch drops the permalink from the URL', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await allowClipboard(page);
    await menuClick(page, 'workspace-permalink');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    await page.goto(link);
    await ready(page);
    expect(await page.evaluate(() => location.search)).toContain('at=');

    await navigated(page, zt(page, 'saveWorkspaceAs', 'Two'));
    expect(await page.evaluate(() => location.search)).not.toContain('at=');
    expect(await zt(page, 'workspace')).toMatchObject({ slug: 'two' });
});

test('an export round trip imports a new wall', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await zt(page, 'rename', 'shell', 'exported');
    await page.waitForTimeout(300);

    const text = await zt(page, 'exportWorkspace');
    const doc = JSON.parse(text);
    expect(doc).toMatchObject({ name: 'Welcome', sessions: {} });
    doc.name = 'Imported';
    doc.terms[0].title = 'imported';

    await navigated(page, zt(page, 'importWorkspace', JSON.stringify(doc)));
    expect(await zt(page, 'workspace')).toMatchObject({ name: 'Imported', slug: 'imported' });
    expect((await zt(page, 'defs'))[0]?.title).toBe('imported');
});

test('a wall restores its camera across reloads', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    const centre = await page.evaluate(() => {
        const viewport = window.__zt.renderer.getViewport();
        const center: [number, number, number] = [
            viewport.center[0] + 160,
            viewport.center[1] - 90,
            0,
        ];
        window.__zt.renderer.setViewport({ zoom: viewport.zoom, center });
        return center;
    });
    // The camera settles into the document after the gesture.
    await page.waitForTimeout(450);
    await reload(page);
    const after = await page.evaluate(() => window.__zt.renderer.getViewport().center);
    expect(after[0]).toBeCloseTo(centre[0], 0);
    expect(after[1]).toBeCloseTo(centre[1], 0);
});

test('a second tab writes the wall and this tab reports it', async ({ page, context }) => {
    await bootAt(page, '/?mode=sim');
    const other = await context.newPage();
    try {
        await other.goto('/?mode=sim');
        await ready(other);
        await zt(other, 'rename', 'shell', 'other-tab');
        await expect(page.locator('#status')).toContainText('another tab');
        await page.waitForTimeout(300);
    } finally {
        await other.close();
    }
    // Last write wins: a reload of this tab shows the other tab's wall.
    await reload(page);
    expect((await zt(page, 'defs')).find((def) => def.key === 'shell')?.title).toBe('other-tab');
});

test('reset replaces the current wall with the seed Welcome one', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await zt(page, 'rename', 'shell', 'gone');
    await page.waitForTimeout(300);

    await navigated(page, zt(page, 'resetWorkspace'));
    expect(await zt(page, 'workspace')).toMatchObject({ slug: 'welcome' });
    expect((await zt(page, 'defs')).map((def) => def.key)).toEqual([
        'build',
        'shell',
        'logs',
        'notes',
    ]);
    expect((await zt(page, 'defs')).find((def) => def.key === 'shell')?.title).toBe('shell');
});
