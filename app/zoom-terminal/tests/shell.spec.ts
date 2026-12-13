import type { Page } from '@playwright/test';
import { bootAt, menuClick, reload, expect, test, zt } from './support';

type ShellManifest = {
    readonly name: string;
    readonly display: string;
    readonly start_url: string;
    readonly icons: readonly { readonly src: string; readonly purpose: string }[];
    readonly shortcuts: readonly { readonly url: string }[];
    readonly protocol_handlers: readonly { readonly protocol: string; readonly url: string }[];
};

const manifestOf = (page: Page): Promise<ShellManifest | undefined> =>
    page.evaluate(async () => {
        const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
        if (!link) return undefined;
        const response = await fetch(link.href);
        return (await response.json()) as ShellManifest;
    });

/** Wait until the service worker controls this page (it claims on activate). */
const controlled = async (page: Page): Promise<void> => {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
        .toBe(true);
};

test('the page links an installable shell manifest', async ({ page }) => {
    const manifest = await manifestOf(page);
    if (!manifest) throw new Error('no manifest link');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.icons.map((icon) => icon.purpose)).toEqual(['any', 'any', 'maskable']);
    expect(manifest.shortcuts.map((shortcut) => shortcut.url)).toEqual([
        './?palette=%3E',
        './?palette=%40',
        './?palette=%3F',
    ]);
    expect(manifest.protocol_handlers).toEqual([{ protocol: 'web+zt', url: './?palette=%s' }]);
    const statuses = await page.evaluate(
        (sources) =>
            Promise.all(
                sources.map(async (src) => (await fetch(new URL(src, location.href))).status),
            ),
        manifest.icons.map((icon) => icon.src),
    );
    expect(statuses).toEqual([200, 200, 200]);
    const theme = await page.evaluate(
        () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content,
    );
    expect(theme).toBe('#0e1013');
    expect(await zt(page, 'capabilities')).toEqual(
        expect.arrayContaining(['install', 'summon']),
    );
});

test('a shell shortcut summons the palette, once', async ({ page }) => {
    await bootAt(page, '/?mode=sim&palette=%40');
    await expect(page.locator('#palette')).toBeVisible();
    expect(await page.locator('#palette-input').inputValue()).toBe('@');
    await expect(page.locator('#palette-list')).toContainText('build');
    // The launch is spent: the URL drops it, and a reload does not re-summon.
    expect(await page.evaluate(() => location.search)).toBe('?mode=sim');
    await page.keyboard.press('Escape');
    await expect(page.locator('#palette')).toBeHidden();
    await reload(page);
    await expect(page.locator('#palette')).toBeHidden();
});

test('the install affordance reports the browser instead of failing', async ({ page }) => {
    await expect(page.locator('#install-toggle')).toHaveAttribute('aria-checked', 'false');
    await menuClick(page, 'install-toggle');
    await expect(page.locator('#status')).toContainText(
        /cannot install|installed already|installing/,
    );
});

test('the shell caches its wall and boots offline', async ({ page, context }) => {
    await controlled(page);
    // A controlled load fills the cache; the network still answers first.
    await bootAt(page, '/?mode=sim');
    const cached = await page.evaluate(async () => {
        const names = await caches.keys();
        const counts = await Promise.all(
            names.map(async (name) => (await (await caches.open(name)).keys()).length),
        );
        return counts.reduce((sum, count) => sum + count, 0);
    });
    expect(cached).toBeGreaterThan(50);
    await context.setOffline(true);
    await reload(page);
    expect(await zt(page, 'mode')).toBe('sim');
    await expect(page.locator('#status')).toContainText('simulated shells');
});
