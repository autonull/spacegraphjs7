import { bootAt, expect, frameLabelOf, menuClick, test, typeIn, zt } from './support';
import { cellCenter } from '../scripts/harness';

const CAPABILITIES = [
    'pty',
    'focus',
    'broadcast',
    'chords',
    'paste',
    'ime',
    'selection',
    'copy',
    'wheel',
    'mouse-report',
    'move',
    'grid-resize',
    'font-resize',
    'dive',
    'fit',
    'tile',
    'snap',
    'undo',
    'redo',
    'back',
    'notes',
    'frames',
    'metaframes',
    'unread',
    'busy',
    'idle',
    'scroll',
    'size',
    'scale',
    'layout',
    'cwd',
    'close',
    'exit',
    'commands',
    'api',
    'zoom',
    'pan',
    'matrix',
    'panel',
    'duplicate',
    'rename',
    'links',
    'scrollback-find',
    'help',
    'disconnect',
    'raise',
    'parking',
    'persistence',
    'keyboard',
    'themes',
    'notes-readonly',
    'menus',
];

test('boots four framed shells in one space', async ({ page }) => {
    expect((await zt(page, 'defs')).map((def) => def.key)).toEqual([
        'build',
        'shell',
        'logs',
        'notes',
    ]);
    await expect.poll(() => frameLabelOf(page, 'build')).toBe('build');
    expect(await zt(page, 'mode')).toBe('pty');
    expect((await zt(page, 'defs')).every((def) => def.kind === 'pty')).toBe(true);
});

test('the mode chip re-enables the system shell', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    expect(await zt(page, 'mode')).toBe('sim');
    await page.locator('#mode').click();
    await expect.poll(() => zt(page, 'mode')).toBe('pty');
    await zt(page, 'addTerminal');
    await expect
        .poll(async () => (await zt(page, 'defs')).find((def) => def.key.startsWith('term-'))?.kind)
        .toBe('pty');
});

test('capabilities are a superset of today, so no workstream can drop one', async ({ page }) => {
    const capabilities = await page.evaluate(() => window.__zt.capabilities());
    expect(capabilities).toEqual(expect.arrayContaining(CAPABILITIES));
    expect(capabilities).toContain('motion');
    expect(new Set(capabilities).size).toBe(capabilities.length);
});

test('the friendly theme applies live and persists', async ({ page }) => {
    await menuClick(page, 'theme-friendly');
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('friendly');
    await expect(page.locator('#theme-friendly')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#theme-minimal')).toHaveAttribute('aria-checked', 'false');
    expect(
        await page.evaluate(
            () => getComputedStyle(document.querySelector('header')!).backgroundImage,
        ),
    ).toContain('linear-gradient');
    expect(await page.evaluate(() => localStorage.getItem('zoom-terminal:theme'))).toBe('friendly');

    // The base returns in place, without a reload.
    await menuClick(page, 'theme-minimal');
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('minimal');
    await expect(page.locator('#theme-minimal')).toHaveAttribute('aria-checked', 'true');
    expect(
        await page.evaluate(
            () => getComputedStyle(document.querySelector('header')!).backgroundImage,
        ),
    ).toBe('none');
});

test('the menubar pulldowns open one at a time and close on Escape', async ({ page }) => {
    const terminal = page.locator('[data-menu-trigger="terminal"]');
    const theme = page.locator('[data-menu-trigger="theme"]');
    await terminal.click();
    await expect(terminal).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('[data-menu-pop="terminal"]')).toBeVisible();

    await theme.click();
    await expect(terminal).toHaveAttribute('aria-expanded', 'false');
    await expect(theme).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('[data-menu-pop="theme"]')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(theme).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('[data-menu-pop="theme"]')).toBeHidden();
});

test('simulated shells keep the virtual shell working', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    expect(await zt(page, 'mode')).toBe('sim');
    await typeIn(page, 'shell', 'ls');
    await page.waitForTimeout(500);
    expect(await zt(page, 'text', 'shell')).toContain('README.md');
    expect(await zt(page, 'text', 'shell')).toContain('zoom-shell');

    // Paths resolve against the cwd, `..` included; grep scans a file.
    await typeIn(page, 'shell', 'cd src');
    await page.waitForTimeout(400);
    await typeIn(page, 'shell', 'cat ../README.md');
    await page.waitForTimeout(400);
    expect(await zt(page, 'text', 'shell')).toContain('Every shell is a window');
    await typeIn(page, 'shell', 'grep window ../README.md');
    await page.waitForTimeout(400);
    expect(await zt(page, 'text', 'shell')).toContain('Every shell is a window');
    await typeIn(page, 'shell', 'cd ..');
    await page.waitForTimeout(400);
    await typeIn(page, 'shell', 'pwd');
    await page.waitForTimeout(400);
    expect(await zt(page, 'text', 'shell')).toContain('/home/dev');

    // Simulated shells keep scrollback too, so the wheel behaves the same.
    await typeIn(page, 'shell', 'seq 1 60');
    await page.waitForTimeout(600);
    const row = await cellCenter(page, 'shell', 0, 4);
    await page.mouse.move(row.x, row.y);
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(400);
    expect((await zt(page, 'status', 'shell')).scroll!.offset).toBeGreaterThan(0);
});

test('the boot status keeps its transport report beside the camera hint', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    // The camera hint used to overwrite the transport report before it painted.
    await expect(page.locator('#status')).toContainText('simulated shells (?mode=sim)');
    await expect(page.locator('#status')).toContainText('click a terminal to type');
});

test('the simulated shell guards its filesystem and clears the view', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await typeIn(page, 'shell', 'mkdir drafts');
    await typeIn(page, 'shell', 'mkdir drafts');
    await typeIn(page, 'shell', 'touch missing/file');
    await typeIn(page, 'shell', 'cat src');
    await typeIn(page, 'shell', 'echo ZT_CLEAR_ME');
    await expect
        .poll(async () => await zt(page, 'text', 'shell'), { timeout: 5000 })
        .toContain('ZT_CLEAR_ME');
    const text = await zt(page, 'text', 'shell');
    expect(text).toContain('mkdir: drafts: already exists');
    expect(text).toContain('touch: no such directory: missing/file');
    expect(text).toContain('cat: src: is a directory');
    expect(text).toContain('ZT_CLEAR_ME');
    await typeIn(page, 'shell', 'clear');
    await expect
        .poll(async () => await zt(page, 'text', 'shell'), { timeout: 5000 })
        .not.toContain('ZT_CLEAR_ME');
});
