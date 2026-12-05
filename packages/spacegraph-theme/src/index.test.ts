/**
 * Tests for @spacegraphjs/spacegraph-theme
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    ThemeTokens,
    defaultLightTokens,
    defaultDarkTokens,
    highContrastTokens,
    createThemeManager,
    generateCSSVariables,
    resolveRendererTheme,
    getPresetTheme,
    getSystemThemeMode,
    onSystemThemeChange,
    ThemeMode,
    ThemeConfig,
    ThemeChangeEvent,
    ThemeManager,
    RENDERER_TOKEN_MAP,
} from './index.js';

// Mock DOM for testing - use vi.stubGlobal
const mockDocument = {
    head: {
        appendChild: vi.fn(),
        querySelector: vi.fn(),
    },
    createElement: vi.fn(() => ({
        id: '',
        textContent: '',
        remove: vi.fn(),
    })),
};

const mockWindow = {
    matchMedia: vi.fn(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    })),
};

// Setup globals
vi.stubGlobal('document', {
    head: {
        appendChild: vi.fn(),
        querySelector: vi.fn(),
    },
    createElement: vi.fn(() => ({
        id: '',
        textContent: '',
        remove: vi.fn(),
    })),
});

vi.stubGlobal('window', {
    matchMedia: vi.fn(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    })),
});

describe('Theme Tokens', () => {
    it('should have default light tokens', () => {
        expect(defaultLightTokens).toBeDefined();
        expect(defaultLightTokens.color.background).toBe('hsl(0 0% 100%)');
        expect(defaultLightTokens.color.primary).toBe('hsl(221 83% 53%)');
        expect(defaultLightTokens.space.md).toBe(16);
        expect(defaultLightTokens.fontSize.base).toBe(13);
    });

    it('should have default dark tokens', () => {
        expect(defaultDarkTokens).toBeDefined();
        expect(defaultDarkTokens.color.background).toBe('hsl(222 84% 5%)');
        expect(defaultDarkTokens.color.primary).toBe('hsl(217 91% 60%)');
    });

    it('should have high contrast tokens', () => {
        expect(highContrastTokens).toBeDefined();
        expect(highContrastTokens.color.background).toBe('hsl(0 0% 0%)');
        expect(highContrastTokens.color.border).toBe('hsl(0 0% 100%)');
    });

    it('should have graph-specific color tokens', () => {
        expect(defaultLightTokens.color.graph.nodeDefault).toBeDefined();
        expect(defaultLightTokens.color.graph.nodeSelected).toBeDefined();
        expect(defaultLightTokens.color.graph.edgeDefault).toBeDefined();
    });

    it('should have all required token categories', () => {
        const tokens: ThemeTokens = defaultLightTokens;
        expect(tokens.color).toBeDefined();
        expect(tokens.space).toBeDefined();
        expect(tokens.fontFamily).toBeDefined();
        expect(tokens.fontSize).toBeDefined();
        expect(tokens.fontWeight).toBeDefined();
        expect(tokens.lineHeight).toBeDefined();
        expect(tokens.radius).toBeDefined();
        expect(tokens.shadow).toBeDefined();
        expect(tokens.transition).toBeDefined();
        expect(tokens.zIndex).toBeDefined();
    });
});

describe('Preset Themes', () => {
    it('should get light preset', () => {
        const theme = getPresetTheme('light');
        expect(theme).toBeDefined();
        expect(theme?.color.background).toBe('hsl(0 0% 100%)');
    });

    it('should get dark preset', () => {
        const theme = getPresetTheme('dark');
        expect(theme).toBeDefined();
        expect(theme?.color.background).toBe('hsl(222 84% 5%)');
    });

    it('should get high-contrast preset', () => {
        const theme = getPresetTheme('high-contrast');
        expect(theme).toBeDefined();
        expect(theme?.color.background).toBe('hsl(0 0% 0%)');
    });

    it('should return undefined for unknown preset', () => {
        const theme = getPresetTheme('unknown');
        expect(theme).toBeUndefined();
    });
});

describe('CSS Variable Generation', () => {
    it('should generate CSS variables from tokens', () => {
        const css = generateCSSVariables(defaultLightTokens, 'sg');
        expect(css).toContain(':root {');
        expect(css).toContain('--sg-color-background: hsl(0 0% 100%);');
        expect(css).toContain('--sg-space-md: 16;');
        expect(css).toContain('--sg-fontSize-base: 13;');
    });

    it('should use custom prefix', () => {
        const css = generateCSSVariables(defaultLightTokens, 'custom');
        expect(css).toContain('--custom-color-background:');
    });

    it('should handle nested objects', () => {
        const css = generateCSSVariables(defaultLightTokens, 'sg');
        expect(css).toContain('--sg-color-graph-nodeDefault:');
    });
});

describe('Renderer Theme Resolution', () => {
    it('should resolve renderer theme from tokens', () => {
        const theme = resolveRendererTheme(defaultLightTokens);
        expect(theme.background).toBe('hsl(0 0% 100%)');
        expect(theme.accent).toBe('hsl(221 83% 53%)');
        expect(theme.fontSize).toBe(13);
    });

    it('should map all renderer roles', () => {
        const theme = resolveRendererTheme(defaultLightTokens);
        // Check that all required roles are present
        expect(theme.background).toBeDefined();
        expect(theme.surface).toBeDefined();
        expect(theme.text).toBeDefined();
        expect(theme.border).toBeDefined();
        expect(theme.accent).toBeDefined();
        expect(theme.success).toBeDefined();
        expect(theme.warning).toBeDefined();
        expect(theme.error).toBeDefined();
        expect(theme.edge).toBeDefined();
        expect(theme.selection).toBeDefined();
        expect(theme.focus).toBeDefined();
        expect(theme.fontFamily).toBeDefined();
        expect(theme.fontSize).toBeDefined();
    });

    it('should use RENDERER_TOKEN_MAP for mapping', () => {
        expect(RENDERER_TOKEN_MAP.background).toBe('color.background');
        expect(RENDERER_TOKEN_MAP.accent).toBe('color.primary');
        expect(RENDERER_TOKEN_MAP.selection).toBe('color.graph.nodeSelected');
    });
});

describe('Theme Manager', () => {
    let manager: ThemeManager;

    beforeEach(() => {
        vi.clearAllMocks();
        manager = createThemeManager({ mode: 'light', syncToCSS: false });
    });

    it('should create a theme manager with default config', () => {
        const m = createThemeManager();
        expect(m.mode).toBe('auto');
        expect(m.tokens).toBeDefined();
        expect(m.syncToCSS).toBe(true);
    });

    it('should create a theme manager with custom config', () => {
        const m = createThemeManager({ mode: 'dark', syncToCSS: false });
        expect(m.mode).toBe('dark');
        expect(m.syncToCSS).toBe(false);
    });

    it('should set theme mode', () => {
        manager.setMode('dark');
        expect(manager.mode).toBe('dark');
        expect(manager.tokens.color.background).toBe('hsl(222 84% 5%)');
    });

    it('should update token overrides', () => {
        manager.updateOverrides({
            color: {
                ...defaultLightTokens.color,
                primary: 'hsl(300 100% 50%)',
            },
        });
        expect(manager.tokens.color.primary).toBe('hsl(300 100% 50%)');
    });

    it('should subscribe to theme changes', () => {
        const events: ThemeChangeEvent[] = [];
        const unsub = manager.subscribe((e) => events.push(e));

        manager.setMode('dark');

        expect(events).toHaveLength(1);
        expect(events[0].mode).toBe('dark');

        unsub();
        manager.setMode('light');
        expect(events).toHaveLength(1); // Should not increase after unsubscribe
    });

    it('should get CSS variables', () => {
        const css = manager.getCSSVariables();
        expect(css).toContain(':root {');
        expect(css).toContain('--sg-color-background:');
    });

    it('should enable/disable CSS sync', () => {
        const m = createThemeManager({ syncToCSS: false });
        expect(m.syncToCSS).toBe(false);

        m.setCSSSync(true);
        expect(m.syncToCSS).toBe(true);

        m.setCSSSync(false);
        expect(m.syncToCSS).toBe(false);
    });

    it('should apply theme to element', () => {
        const element = { style: { setProperty: vi.fn() } };
        manager.applyToElement(element as any);
        expect(element.style.setProperty).toHaveBeenCalled();
    });
});

describe('System Theme Detection', () => {
    it('should get system theme mode', () => {
        // Mock window.matchMedia
        const originalMatchMedia = window.matchMedia;
        window.matchMedia = vi.fn(() => ({ matches: true }));
        const mode = getSystemThemeMode();
        expect(mode).toBe('dark');

        window.matchMedia = vi.fn(() => ({ matches: false }));
        const mode2 = getSystemThemeMode();
        expect(mode2).toBe('light');

        window.matchMedia = originalMatchMedia;
    });

    it('should listen for system theme changes', () => {
        const callback = vi.fn();
        const unsub = onSystemThemeChange(callback);

        expect(typeof unsub).toBe('function');
        unsub();
    });
});

describe('Theme Config', () => {
    it('should accept partial config', () => {
        const config: Partial<ThemeConfig> = {
            mode: 'dark',
            cssPrefix: 'custom',
        };

        const m = createThemeManager(config);
        expect(m.mode).toBe('dark');
        expect(m.getCSSVariables()).toContain('--custom-');
    });

    it('should handle overrides in config', () => {
        const config: ThemeConfig = {
            mode: 'light',
            overrides: {
                color: {
                    ...defaultLightTokens.color,
                    primary: 'hsl(300 100% 50%)',
                },
            },
        };

        const m = createThemeManager(config);
        expect(m.tokens.color.primary).toBe('hsl(300 100% 50%)');
    });
});

describe('Token Structure', () => {
    it('should have correct color token structure', () => {
        const color: ThemeTokens['color'] = defaultLightTokens.color;
        expect(color.background).toBeDefined();
        expect(color.surface).toBeDefined();
        expect(color.text).toBeDefined();
        expect(color.primary).toBeDefined();
        expect(color.graph.nodeDefault).toBeDefined();
    });

    it('should have correct spacing tokens', () => {
        const space: ThemeTokens['space'] = defaultLightTokens.space;
        expect(space.none).toBe(0);
        expect(space.xs).toBe(4);
        expect(space.sm).toBe(8);
        expect(space.md).toBe(16);
        expect(space.lg).toBe(24);
        expect(space.xl).toBe(32);
    });

    it('should have correct typography tokens', () => {
        expect(defaultLightTokens.fontFamily.sans).toContain('system-ui');
        expect(defaultLightTokens.fontSize.base).toBe(13);
        expect(defaultLightTokens.fontWeight.normal).toBe(400);
        expect(defaultLightTokens.lineHeight.normal).toBe(1.5);
    });

    it('should have correct radius tokens', () => {
        expect(defaultLightTokens.radius.none).toBe(0);
        expect(defaultLightTokens.radius.md).toBe(8);
        expect(defaultLightTokens.radius.full).toBe(9999);
    });

    it('should have correct shadow tokens', () => {
        expect(defaultLightTokens.shadow.none).toBe('none');
        expect(defaultLightTokens.shadow.sm).toContain('rgb');
    });

    it('should have correct transition tokens', () => {
        expect(defaultLightTokens.transition.fast).toBe('100ms ease');
        expect(defaultLightTokens.transition.normal).toBe('200ms ease');
    });

    it('should have correct z-index tokens', () => {
        expect(defaultLightTokens.zIndex.hide).toBe(-1);
        expect(defaultLightTokens.zIndex.modal).toBe(1300);
        expect(defaultLightTokens.zIndex.tooltip).toBe(1500);
    });
});