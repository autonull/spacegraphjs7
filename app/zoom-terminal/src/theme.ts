import { DEFAULT_THEME } from '@spacegraphjs/renderer';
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
 * HtmlNode chrome never fall back to the sans default.
 */

const DARK_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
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
    },
};
const LIGHT_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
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
    },
};
/**
 * Graph-node surface colours, derived from the active token set: card/line/text
 * are the tokens themselves; panel and note are the one-step-up surfaces the
 * tokens do not name. The CSS vars in index.html mirror the same palettes.
 */
const TOKENS = LIGHT_SCHEME ? LIGHT_TOKENS : DARK_TOKENS;

export const SURFACE = {
    card: TOKENS.colors.card,
    panel: LIGHT_SCHEME ? '#ffffff' : '#1b1f24',
    note: LIGHT_SCHEME ? '#ffffff' : '#1a1e24',
    line: TOKENS.colors.border,
    text: TOKENS.colors.foreground,
    accent: TOKENS.colors.selection,
};

export const THEME = themeFromDesignTokens(TOKENS, {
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

/** The one chrome palette both native frame heads and docked plates share. */
export const CHROME: ChromeColors = {
    panel: SURFACE.panel,
    line: SURFACE.line,
    accent: THEME.accent,
    muted: THEME.textMuted,
    text: SURFACE.text,
};

/** The minimap canvas backdrop: the space's own background, as 0xRRGGBB. */
export const MINIMAP_BG = Number.parseInt(TOKENS.colors.background.slice(1), 16);
