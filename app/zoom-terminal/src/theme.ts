import { DEFAULT_THEME, type RenderTheme } from '@spacegraphjs/renderer';
import {
    defaultTokens,
    themeFromDesignTokens,
    type DesignTokens,
} from '@spacegraphjs/shared/tokens';
import { TERMINAL_FONT_FAMILY } from 'spacegraphjs/terminal';

/** True under a light system scheme (guarded for non-DOM runtimes). */
const LIGHT_SCHEME =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-color-scheme: light)').matches;

/**
 * The SpaceGraph theme for this host: dark or light token sets keyed to
 * the system scheme, mirroring SURFACE below and the :root vars in
 * index.html. Terminals carry the monospace stack so core labels and
 * HtmlNode chrome never fall back to the sans default. `applyTheme`
 * mutates the shared surface objects in place, so a live switch updates
 * every host that holds a reference.
 */

/** A token set carrying the host's own colours over the shared defaults. */
const tokensOf = (colors: Partial<DesignTokens['colors']>): DesignTokens => ({
    ...defaultTokens,
    colors: { ...defaultTokens.colors, ...colors },
});

const DARK_TOKENS = tokensOf({
    background: '#0e1013',
    card: '#16191d',
    muted: '#14171b',
    foreground: '#c7cdd5',
    mutedForeground: '#8b949e',
    border: '#30353c',
    accent: '#9aa4b2',
    success: '#8fae93',
    warning: '#b6a276',
    destructive: '#c17d7d',
    edge: '#606a75',
    selection: '#7cc4ff',
    ring: '#7cc4ff',
    canvasText: '#c7cdd5',
});
const LIGHT_TOKENS = tokensOf({
    background: '#f3f4f6',
    card: '#ffffff',
    muted: '#eceff3',
    foreground: '#20262e',
    mutedForeground: '#5f6b78',
    border: '#d9dee6',
    accent: '#5b6770',
    success: '#4d7a57',
    warning: '#8a6d2f',
    destructive: '#b35454',
    edge: '#9aa5b1',
    selection: '#1f6feb',
    ring: '#1f6feb',
    canvasText: '#20262e',
});
/** The friendly variation: warmer surfaces and softer separation, not louder. */
const FRIENDLY_DARK_TOKENS = tokensOf({
    background: '#101319',
    card: '#191e26',
    muted: '#151a21',
    foreground: '#d5dbe3',
    mutedForeground: '#959da8',
    border: '#3b4553',
    accent: '#aeb8c6',
    success: '#9dbb9f',
    warning: '#c0a873',
    destructive: '#cc8b8b',
    edge: '#6d7986',
    selection: '#8fcbff',
    ring: '#8fcbff',
    canvasText: '#d5dbe3',
});
const FRIENDLY_LIGHT_TOKENS = tokensOf({
    background: '#f6f2ec',
    card: '#fffdfa',
    muted: '#f1ece4',
    foreground: '#2a2f36',
    mutedForeground: '#6b7077',
    border: '#ded7cb',
    accent: '#726759',
    success: '#5b7f64',
    warning: '#94763a',
    destructive: '#bb6868',
    edge: '#a7a094',
    selection: '#3a6fb0',
    ring: '#3a6fb0',
    canvasText: '#2a2f36',
});

export type ChromeTheme = 'minimal' | 'friendly';

/** The theme saved in the document, defaulting to the minimal base. */
export const chromeTheme = (): ChromeTheme =>
    document.documentElement.dataset['theme'] === 'friendly' ? 'friendly' : 'minimal';

const tokensFor = (friendly: boolean): DesignTokens =>
    friendly
        ? LIGHT_SCHEME
            ? FRIENDLY_LIGHT_TOKENS
            : FRIENDLY_DARK_TOKENS
        : LIGHT_SCHEME
          ? LIGHT_TOKENS
          : DARK_TOKENS;

type Surface = {
    readonly card: string;
    readonly panel: string;
    readonly note: string;
    readonly line: string;
    readonly text: string;
    readonly accent: string;
    readonly noteRadius: string;
    readonly noteShadow: string;
};

/** The light or dark value for the scheme this page loaded with. */
const pick = <T>(light: T, dark: T): T => (LIGHT_SCHEME ? light : dark);

const surfaceOf = (tokens: DesignTokens, friendly: boolean): Surface => ({
    card: tokens.colors.card,
    panel: friendly ? pick('#fffdfa', '#1b2029') : pick('#ffffff', '#1b1f24'),
    note: friendly ? pick('#fffdf9', '#1a2029') : pick('#ffffff', '#1a1e24'),
    line: tokens.colors.border,
    text: tokens.colors.foreground,
    accent: tokens.colors.selection,
    noteRadius: friendly ? '10px' : '0',
    noteShadow: friendly
        ? pick('0 10px 28px rgb(0 0 0 / 10%)', '0 12px 34px rgb(0 0 0 / 22%)')
        : 'none',
});

const themeOf = (tokens: DesignTokens): RenderTheme =>
    themeFromDesignTokens(tokens, {
        defaults: { ...DEFAULT_THEME, fontSize: 13 },
        // Terminals are monospace: the theme carries the mono stack so core
        // labels and HtmlNode chrome never fall back to the sans default.
        fontFamily: TERMINAL_FONT_FAMILY,
    });

/** The chrome colours handed to native plates and frame heads. */
export type ChromeColors = {
    readonly panel: string;
    readonly line: string;
    readonly accent: string;
    readonly muted: string;
    readonly text: string;
};

const chromeOf = (surface: Surface, theme: RenderTheme): ChromeColors => ({
    panel: surface.panel,
    line: surface.line,
    accent: theme.accent,
    muted: theme.textMuted,
    text: surface.text,
});

const INITIAL_FRIENDLY = chromeTheme() === 'friendly';
const INITIAL_TOKENS = tokensFor(INITIAL_FRIENDLY);

export const SURFACE = surfaceOf(INITIAL_TOKENS, INITIAL_FRIENDLY);
export let THEME = themeOf(INITIAL_TOKENS);
export const CHROME = chromeOf(SURFACE, THEME);

/** The minimap canvas backdrop: the space's own background, as 0xRRGGBB. */
export const minimapBackground = (): number => Number.parseInt(THEME.background.slice(1), 16);

/** Consumers that follow a live theme swap (the minimap's backdrop). */
const themeHandlers = new Set<() => void>();

/** Run `handler` after every `applyTheme`; the returned call unsubscribes. */
export const onThemeChange = (handler: () => void): (() => void) => {
    themeHandlers.add(handler);
    return () => themeHandlers.delete(handler);
};

/**
 * Apply a theme in place and return the renderer theme for `setTheme`.
 * SURFACE and CHROME are shared by reference, so every host module picks
 * the new palette up on its next projection or chrome sync.
 */
export const applyTheme = (name: ChromeTheme): RenderTheme => {
    const friendly = name === 'friendly';
    const tokens = tokensFor(friendly);
    const theme = themeOf(tokens);
    const surface = surfaceOf(tokens, friendly);
    Object.assign(SURFACE, surface);
    Object.assign(CHROME, chromeOf(surface, theme));
    THEME = theme;
    for (const handler of themeHandlers) handler();
    return theme;
};
