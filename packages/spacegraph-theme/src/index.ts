/**
 * `@spacegraphjs/spacegraph-theme` — Design token system with CSS variable synchronization.
 *
 * Provides semantic design tokens (colors, spacing, typography, etc.) that map to CSS custom properties.
 * Supports light/dark/high-contrast modes, hot-reload, and integration with the renderer contract.
 */

import type { RenderTheme } from '@spacegraphjs/renderer';
import type { BaseNodeData, BaseEdgeData } from '@spacegraphjs/spacegraph-model';

// ============================================================================
// Token Types
// ============================================================================

/** Semantic color roles for the theme. */
export interface ColorTokens {
    // Base semantic roles
    background: string;
    surface: string;
    surfaceHover: string;
    surfaceActive: string;
    border: string;
    borderFocus: string;
    text: string;
    textMuted: string;
    textInverse: string;
    primary: string;
    primaryHover: string;
    success: string;
    warning: string;
    error: string;
    info: string;

    // Graph-specific namespace
    graph: {
        nodeDefault: string;
        nodeSelected: string;
        nodeHover: string;
        edgeDefault: string;
        edgeSelected: string;
        edgeHighlight: string;
        grid: string;
        axis: string;
        minimap: string;
    };
}

/** Spacing tokens (in pixels). */
export interface SpacingTokens {
    none: number;
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    '2xl': number;
    '3xl': number;
}

/** Border radius tokens (in pixels). */
export interface RadiusTokens {
    none: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    full: number;
}

/** Shadow tokens. */
export interface ShadowTokens {
    none: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
}

/** Transition tokens. */
export interface TransitionTokens {
    fast: string;
    normal: string;
    slow: string;
}

/** Font family tokens. */
export interface FontFamilyTokens {
    sans: string;
    mono: string;
    ui: string;
}

/** Font size tokens (in pixels). */
export interface FontSizeTokens {
    xs: number;
    sm: number;
    base: number;
    lg: number;
    xl: number;
    '2xl': number;
    '3xl': number;
}

/** Font weight tokens. */
export interface FontWeightTokens {
    normal: number;
    medium: number;
    semibold: number;
    bold: number;
}

/** Line height tokens. */
export interface LineHeightTokens {
    tight: number;
    normal: number;
    relaxed: number;
    compact: number;
}

/** Z-index tokens. */
export interface ZIndexTokens {
    hide: number;
    base: number;
    dropdown: number;
    sticky: number;
    modal: number;
    popover: number;
    tooltip: number;
}

/** Complete theme token set. */
export interface ThemeTokens {
    color: ColorTokens;
    space: SpacingTokens;
    fontFamily: FontFamilyTokens;
    fontSize: FontSizeTokens;
    fontWeight: FontWeightTokens;
    lineHeight: LineHeightTokens;
    radius: RadiusTokens;
    shadow: ShadowTokens;
    transition: TransitionTokens;
    zIndex: ZIndexTokens;
}

/** Theme mode. */
export type ThemeMode = 'light' | 'dark' | 'high-contrast' | 'auto';

/** Theme configuration options. */
export interface ThemeConfig {
    /** The theme mode. */
    mode: ThemeMode;
    /** Custom token overrides. */
    overrides?: Partial<ThemeTokens>;
    /** Whether to sync tokens to CSS custom properties. */
    syncToCSS?: boolean;
    /** CSS variable prefix. */
    cssPrefix?: string;
    /** Media query for auto mode. */
    autoMediaQuery?: string;
}

// ============================================================================
// Default Tokens
// ============================================================================

/** Default light theme tokens. */
export const defaultLightTokens: ThemeTokens = {
    color: {
        background: 'hsl(0 0% 100%)',
        surface: 'hsl(210 40% 98%)',
        surfaceHover: 'hsl(210 40% 96%)',
        surfaceActive: 'hsl(210 40% 94%)',
        border: 'hsl(214 32% 91%)',
        borderFocus: 'hsl(221 83% 53%)',
        text: 'hsl(222 84% 5%)',
        textMuted: 'hsl(215 16% 47%)',
        textInverse: 'hsl(210 40% 98%)',
        primary: 'hsl(221 83% 53%)',
        primaryHover: 'hsl(221 83% 48%)',
        success: 'hsl(142 76% 36%)',
        warning: 'hsl(32 95% 44%)',
        error: 'hsl(0 84% 60%)',
        info: 'hsl(199 89% 48%)',
        graph: {
            nodeDefault: 'hsl(210 40% 98%)',
            nodeSelected: 'hsl(221 83% 53%)',
            nodeHover: 'hsl(221 83% 48%)',
            edgeDefault: 'hsl(215 16% 47%)',
            edgeSelected: 'hsl(221 83% 53%)',
            edgeHighlight: 'hsl(142 76% 36%)',
            grid: 'hsl(214 32% 91%)',
            axis: 'hsl(215 16% 47%)',
            minimap: 'hsl(214 32% 91%)',
        },
    },
    space: {
        none: 0,
        xs: 4,
        sm: 8,
        md: 16,
        lg: 24,
        xl: 32,
        '2xl': 48,
        '3xl': 64,
    },
    fontFamily: {
        sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        mono: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace',
        ui: 'system-ui, sans-serif',
    },
    fontSize: {
        xs: 11,
        sm: 12,
        base: 13,
        lg: 14,
        xl: 16,
        '2xl': 18,
        '3xl': 20,
    },
    fontWeight: {
        normal: 400,
        medium: 500,
        semibold: 600,
        bold: 700,
    },
    lineHeight: {
        tight: 1.25,
        normal: 1.5,
        relaxed: 1.75,
        compact: 1.3,
    },
    radius: {
        none: 0,
        sm: 4,
        md: 8,
        lg: 12,
        xl: 16,
        full: 9999,
    },
    shadow: {
        none: 'none',
        sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
        lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
        xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
    },
    transition: {
        fast: '100ms ease',
        normal: '200ms ease',
        slow: '300ms ease',
    },
    zIndex: {
        hide: -1,
        base: 0,
        dropdown: 1000,
        sticky: 1100,
        modal: 1300,
        popover: 1400,
        tooltip: 1500,
    },
};

/** Default dark theme tokens. */
export const defaultDarkTokens: ThemeTokens = {
    ...defaultLightTokens,
    color: {
        background: 'hsl(222 84% 5%)',
        surface: 'hsl(217 33% 18%)',
        surfaceHover: 'hsl(217 33% 20%)',
        surfaceActive: 'hsl(217 33% 22%)',
        border: 'hsl(217 33% 18%)',
        borderFocus: 'hsl(217 91% 60%)',
        text: 'hsl(210 40% 98%)',
        textMuted: 'hsl(215 20% 65%)',
        textInverse: 'hsl(222 84% 5%)',
        primary: 'hsl(217 91% 60%)',
        primaryHover: 'hsl(217 91% 55%)',
        success: 'hsl(142 71% 45%)',
        warning: 'hsl(32 95% 44%)',
        error: 'hsl(0 63% 31%)',
        info: 'hsl(199 89% 48%)',
        graph: {
            nodeDefault: 'hsl(217 33% 18%)',
            nodeSelected: 'hsl(224 76% 48%)',
            nodeHover: 'hsl(224 76% 43%)',
            edgeDefault: 'hsl(215 20% 65%)',
            edgeSelected: 'hsl(224 76% 48%)',
            edgeHighlight: 'hsl(142 71% 45%)',
            grid: 'hsl(217 33% 18%)',
            axis: 'hsl(215 20% 65%)',
            minimap: 'hsl(217 33% 18%)',
        },
    },
};

/** High contrast theme tokens. */
export const highContrastTokens: ThemeTokens = {
    ...defaultLightTokens,
    color: {
        background: 'hsl(0 0% 0%)',
        surface: 'hsl(0 0% 10%)',
        surfaceHover: 'hsl(0 0% 15%)',
        surfaceActive: 'hsl(0 0% 20%)',
        border: 'hsl(0 0% 100%)',
        borderFocus: 'hsl(60 100% 50%)',
        text: 'hsl(0 0% 100%)',
        textMuted: 'hsl(0 0% 80%)',
        textInverse: 'hsl(0 0% 0%)',
        primary: 'hsl(60 100% 50%)',
        primaryHover: 'hsl(60 100% 60%)',
        success: 'hsl(120 100% 40%)',
        warning: 'hsl(60 100% 50%)',
        error: 'hsl(0 100% 60%)',
        info: 'hsl(200 100% 60%)',
        graph: {
            nodeDefault: 'hsl(0 0% 10%)',
            nodeSelected: 'hsl(60 100% 50%)',
            nodeHover: 'hsl(60 100% 60%)',
            edgeDefault: 'hsl(0 0% 80%)',
            edgeSelected: 'hsl(60 100% 50%)',
            edgeHighlight: 'hsl(120 100% 40%)',
            grid: 'hsl(0 0% 30%)',
            axis: 'hsl(0 0% 80%)',
            minimap: 'hsl(0 0% 30%)',
        },
    },
};

// ============================================================================
// Theme Manager
// ============================================================================

/** Event emitted when theme changes. */
export interface ThemeChangeEvent {
    /** The new theme mode. */
    mode: ThemeMode;
    /** The resolved tokens. */
    tokens: ThemeTokens;
    /** The previous theme mode. */
    previousMode?: ThemeMode;
}

/** Theme manager interface. */
export interface ThemeManager {
    /** Current theme mode. */
    readonly mode: ThemeMode;
    /** Current resolved tokens. */
    readonly tokens: ThemeTokens;
    /** Whether CSS sync is enabled. */
    readonly syncToCSS: boolean;

    /** Set the theme mode. */
    setMode(mode: ThemeMode): void;
    /** Toggle between light and dark mode. */
    toggleMode(): void;
    /** Update token overrides. */
    updateOverrides(overrides: Partial<ThemeTokens>): void;
    /** Enable/disable CSS sync. */
    setCSSSync(enabled: boolean): void;
    /** Get CSS custom property declarations. */
    getCSSVariables(): string;
    /** Apply theme to a target element. */
    applyToElement(element: HTMLElement): void;
    /** Subscribe to theme changes. */
    subscribe(listener: (event: ThemeChangeEvent) => void): () => void;
}

/** Create a theme manager. */
export function createThemeManager(config: Partial<ThemeConfig> = {}): ThemeManager {
    const {
        mode = 'auto',
        overrides = {},
        syncToCSS = true,
        cssPrefix = 'sg',
        autoMediaQuery = '(prefers-color-scheme: dark)',
    } = config;

    let currentMode = mode;
    let currentOverrides = overrides;
    let currentSyncToCSS = syncToCSS;
    const listeners = new Set<(event: ThemeChangeEvent) => void>();
    let styleElement: HTMLStyleElement | null = null;

    // Resolve tokens for a given mode
    const resolveTokens = (resolvedMode: ThemeMode): ThemeTokens => {
        let baseTokens: ThemeTokens;
        switch (resolvedMode) {
            case 'dark':
                baseTokens = defaultDarkTokens;
                break;
            case 'high-contrast':
                baseTokens = highContrastTokens;
                break;
            case 'light':
            default:
                baseTokens = defaultLightTokens;
        }

        // Deep merge overrides
        return deepMerge(baseTokens, currentOverrides);
    };

    let tokens = resolveTokens(currentMode);

    const emit = (event: ThemeChangeEvent) => {
        listeners.forEach((l) => l(event));
    };

    const updateCSSVariables = () => {
        if (!currentSyncToCSS || typeof document === 'undefined') return;

        if (!styleElement) {
            styleElement = document.createElement('style');
            styleElement.id = `${cssPrefix}-theme-variables`;
            document.head.appendChild(styleElement);
        }

        styleElement.textContent = generateCSSVariables(tokens, cssPrefix);
    };

    const applyToElement = (element: HTMLElement) => {
        const vars = generateCSSVariables(tokens, cssPrefix);
        // Parse and apply each variable
        const lines = vars.split('\n');
        for (const line of lines) {
            const trimmed = line.trim();
            const match = trimmed.match(/^--([^:]+):\s*(.+);/);
            if (match) {
                element.style.setProperty(`--${match[1]}`, match[2]);
            }
        }
    };

    return {
        get mode() { return currentMode; },
        get tokens() { return tokens; },
        get syncToCSS() { return currentSyncToCSS; },

        setMode: (mode: ThemeMode) => {
            const previousMode = currentMode;
            currentMode = mode;
            const newTokens = resolveTokens(mode);
            Object.assign(tokens, newTokens);
            updateCSSVariables();
            emit({ mode, tokens: newTokens, previousMode });
        },

        toggleMode: () => {
            const newMode = currentMode === 'dark' ? 'light' : 'dark';
            currentMode = newMode;
        },

        updateOverrides: (overrides: Partial<ThemeTokens>) => {
            currentOverrides = deepMerge(currentOverrides, overrides);
            const newTokens = resolveTokens(currentMode);
            Object.assign(tokens, newTokens);
            updateCSSVariables();
            emit({ mode: currentMode, tokens: newTokens });
        },

        setCSSSync: (enabled: boolean) => {
            currentSyncToCSS = enabled;
            if (enabled) {
                updateCSSVariables();
            } else if (styleElement) {
                styleElement.remove();
                styleElement = null;
            }
        },

        getCSSVariables: () => generateCSSVariables(tokens, cssPrefix),

        applyToElement,

        subscribe: (listener: (event: ThemeChangeEvent) => void) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

// ============================================================================
// CSS Variable Generation
// ============================================================================

/** Flatten tokens object to CSS custom properties. */
export function generateCSSVariables(tokens: ThemeTokens, prefix = 'sg'): string {
    const lines: string[] = [];
    const flatten = (obj: Record<string, unknown>, path = ''): void => {
        for (const [key, value] of Object.entries(obj)) {
            const newPath = path ? `${path}-${key}` : key;
            if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
                flatten(value as Record<string, unknown>, newPath);
            } else {
                lines.push(`  --${prefix}-${newPath}: ${value};`);
            }
        }
    };
    flatten(tokens as unknown as Record<string, unknown>);
    return `:root {\n${lines.join('\n')}\n}`;
}

/** Inject theme CSS variables into the document. */
export function injectThemeCSS(tokens: ThemeTokens, prefix = 'sg', target?: HTMLElement): HTMLStyleElement {
    const css = generateCSSVariables(tokens, prefix);
    const style = document.createElement('style');
    style.id = `${prefix}-theme`;
    style.textContent = css;
    (target ?? document.head).appendChild(style);
    return style;
}

/** Remove injected theme CSS. */
export function removeThemeCSS(prefix = 'sg', target?: HTMLElement): void {
    const existing = (target ?? document.head).querySelector(`#${prefix}-theme`);
    existing?.remove();
}

// ============================================================================
// Renderer Theme Bridge
// ============================================================================

/** Map renderer theme roles to design token paths. */
export const RENDERER_TOKEN_MAP: Record<keyof RenderTheme, string> = {
    background: 'color.background',
    surface: 'color.surface',
    surfaceMuted: 'color.surface',
    text: 'color.text',
    textMuted: 'color.textMuted',
    border: 'color.border',
    accent: 'color.primary',
    success: 'color.success',
    warning: 'color.warning',
    error: 'color.error',
    edge: 'color.graph.edgeDefault',
    edgeMuted: 'color.graph.edgeDefault',
    selection: 'color.graph.nodeSelected',
    focus: 'color.borderFocus',
    fontFamily: 'fontFamily.ui',
    fontSize: 'fontSize.base',
    direction: 'direction',
};

/** Resolve a renderer theme from design tokens. */
export function resolveRendererTheme(tokens: ThemeTokens): RenderTheme {
    const theme: Partial<RenderTheme> = {};

    for (const [role, tokenPath] of Object.entries(RENDERER_TOKEN_MAP)) {
        const value = getTokenValue(tokens, tokenPath);
        if (value !== undefined) {
            (theme as Record<string, unknown>)[role] = value;
        }
    }

    // Provide defaults for any missing roles
    return {
        background: theme.background ?? '#101014',
        surface: theme.surface ?? '#1b1b22',
        surfaceMuted: theme.surfaceMuted ?? '#2a2a33',
        text: theme.text ?? '#f5f5f7',
        textMuted: theme.textMuted ?? '#a0a0aa',
        border: theme.border ?? '#3a3a44',
        accent: theme.accent ?? '#3b82f6',
        success: theme.success ?? '#22c55e',
        warning: theme.warning ?? '#f59e0b',
        error: theme.error ?? '#ef4444',
        edge: theme.edge ?? '#6b7280',
        edgeMuted: theme.edgeMuted ?? '#a0a0aa',
        selection: theme.selection ?? '#60a5fa',
        focus: theme.focus ?? '#93c5fd',
        fontFamily: theme.fontFamily ?? 'system-ui, sans-serif',
        fontSize: theme.fontSize ?? 13,
        direction: theme.direction ?? 'ltr',
    };
}

/** Get a nested token value by dot-notation path. */
function getTokenValue(obj: ThemeTokens, path: string): unknown {
    return path.split('.').reduce((current: unknown, key: string) => {
        return current && typeof current === 'object' ? (current as Record<string, unknown>)[key] : undefined;
    }, obj);
}

// ============================================================================
// Utility Functions
// ============================================================================

/** Deep merge two objects. */
function deepMerge<T extends Record<string, unknown>>(target: T, source: Partial<T>): T {
    const result = { ...target };
    for (const [key, value] of Object.entries(source)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            const targetValue = result[key];
            if (targetValue && typeof targetValue === 'object' && !Array.isArray(targetValue)) {
                (result as Record<string, unknown>)[key] = deepMerge(
                    targetValue as Record<string, unknown>,
                    value as Record<string, unknown>
                );
            } else {
                (result as Record<string, unknown>)[key] = value;
            }
        } else {
            (result as Record<string, unknown>)[key] = value;
        }
    }
    return result;
}

/** Create a theme from a CSS custom property object. */
export function createThemeFromCSS(variables: Record<string, string>, prefix = 'sg'): ThemeTokens {
    const tokens: Partial<ThemeTokens> = {};
    const unflatten = (obj: Record<string, unknown>, path: string, value: string): void => {
        const parts = path.split('-');
        let current = obj;
        for (let i = 0; i < parts.length - 1; i++) {
            const part = parts[i];
            if (!(part in current)) {
                current[part] = {};
            }
            current = current[part] as Record<string, unknown>;
        }
        current[parts[parts.length - 1]] = parseTokenValue(value);
    };

    for (const [key, value] of Object.entries(variables)) {
        if (key.startsWith(`--${prefix}-`)) {
            const path = key.slice(prefix.length + 2);
            unflatten(tokens as Record<string, unknown>, path, value);
        }
    }

    return tokens as ThemeTokens;
}

/** Parse a token value string to its appropriate type. */
function parseTokenValue(value: string): string | number {
    // Try to parse as number
    const num = Number(value);
    if (!isNaN(num) && value.trim() !== '') {
        return num;
    }
    return value;
}

/** Get the current system theme mode. */
export function getSystemThemeMode(): 'light' | 'dark' {
    if (typeof window === 'undefined') return 'light';
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Listen for system theme changes. */
export function onSystemThemeChange(callback: (mode: 'light' | 'dark') => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => callback(e.matches ? 'dark' : 'light');
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
}

// ============================================================================
// Preset Themes
// ============================================================================

/** Preset theme configurations. */
export const presetThemes: Record<string, ThemeTokens> = {
    light: defaultLightTokens,
    dark: defaultDarkTokens,
    'high-contrast': highContrastTokens,
};

/** Get a preset theme by name. */
export function getPresetTheme(name: string): ThemeTokens | undefined {
    return presetThemes[name];
}

// ============================================================================
// Export Types (avoid duplicates)
// ============================================================================

// Types are already exported via their declarations above