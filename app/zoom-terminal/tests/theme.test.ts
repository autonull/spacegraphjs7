import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { THEME_HINT } from '../src/workspace';

/** Load the token module after choosing the theme it reads at import time. */
const load = async (theme: 'minimal' | 'friendly') => {
    vi.resetModules();
    document.documentElement.dataset['theme'] = theme;
    return import('../src/theme');
};

describe('chrome themes', () => {
    beforeEach(() => {
        delete document.documentElement.dataset['theme'];
    });

    test('minimal keeps square notes and no note shadow', async () => {
        const theme = await load('minimal');
        expect(theme.SURFACE.noteRadius).toBe('0');
        expect(theme.SURFACE.noteShadow).toBe('none');
    });

    test('friendly warms the borders but keeps square notes', async () => {
        const theme = await load('friendly');
        expect(theme.SURFACE.noteRadius).toBe('0');
        expect(theme.SURFACE.noteShadow).toContain('rgb');
        expect(theme.SURFACE.line).toBe('#3b4553');
    });

    test('applyTheme mutates the shared surfaces for a live switch', async () => {
        const theme = await load('minimal');
        const before = theme.CHROME.line;
        const next = theme.applyTheme('friendly');
        expect(theme.SURFACE.noteRadius).toBe('0');
        expect(theme.CHROME.line).not.toBe(before);
        expect(theme.CHROME.line).toBe('#3b4553');
        expect(theme.THEME).toBe(next);

        theme.applyTheme('minimal');
        expect(theme.SURFACE.noteRadius).toBe('0');
    });

    test('a live theme swap moves the minimap backdrop and notifies once', async () => {
        const theme = await load('minimal');
        const before = theme.minimapBackground();
        const seen: number[] = [];
        const off = theme.onThemeChange(() => seen.push(theme.minimapBackground()));
        theme.applyTheme('friendly');
        expect(seen).toHaveLength(1);
        expect(seen[0]).not.toBe(before);
        theme.applyTheme('minimal');
        expect(seen).toHaveLength(2);
        expect(seen[1]).toBe(before);
        off();
    });

    test('the inline boot script reads the one theme key before a paint', async () => {
        const html = await readFile(resolve(import.meta.dirname, '../index.html'), 'utf8');
        const boot = html.slice(0, html.indexOf('<style>'));
        const keys = [...boot.matchAll(/localStorage\.(?:get|set)Item\('([^']+)'/g)];
        // Two reads of the one key: the saved theme, then the URL's choice.
        expect(keys.map((match) => match[1])).toEqual([THEME_HINT, THEME_HINT]);
    });
});
