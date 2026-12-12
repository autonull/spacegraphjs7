import { beforeEach, describe, expect, test, vi } from 'vitest';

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

    test('friendly softens note cards and the border token', async () => {
        const theme = await load('friendly');
        expect(theme.SURFACE.noteRadius).toBe('10px');
        expect(theme.SURFACE.noteShadow).toContain('rgb');
        expect(theme.SURFACE.line).toBe('#3b4553');
    });

    test('applyTheme mutates the shared surfaces for a live switch', async () => {
        const theme = await load('minimal');
        const before = theme.CHROME.line;
        const next = theme.applyTheme('friendly');
        expect(theme.SURFACE.noteRadius).toBe('10px');
        expect(theme.CHROME.line).not.toBe(before);
        expect(theme.CHROME.line).toBe('#3b4553');
        expect(theme.THEME).toBe(next);

        theme.applyTheme('minimal');
        expect(theme.SURFACE.noteRadius).toBe('0');
    });
});
