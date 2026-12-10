import { DEFAULT_THEME } from '@spacegraphjs/renderer';
import { defaultTokens, themeFromDesignTokens, type DesignTokens } from '@spacegraphjs/shared/tokens';
import { FONT_FAMILY } from '../../pi-repl/src/tui-render';
import { LIGHT_SCHEME } from './util';

/**
 * The SpaceGraph theme for this host: dark or light token sets keyed to
 * the system scheme, mirroring SURFACE in util.ts and the :root vars in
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
export const THEME = themeFromDesignTokens(LIGHT_SCHEME ? LIGHT_TOKENS : DARK_TOKENS, {
    defaults: { ...DEFAULT_THEME, fontSize: 13 },
    // Terminals are monospace: the theme carries the mono stack so core
    // labels and HtmlNode chrome never fall back to the sans default.
    fontFamily: FONT_FAMILY,
});
