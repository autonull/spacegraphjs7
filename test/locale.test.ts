import { describe, expect, it } from 'vitest';
import {
    formatCost,
    formatCount,
    formatDuration,
    formatTime,
    FALLBACK_LOCALE,
    resolveLocale,
} from '../src/a11y/locale';
import { formatUsage, type UsageSummary } from '../src/a11y/usage';

const summary: UsageSummary = {
    requests: 2,
    input: 200,
    output: 60,
    totalTokens: 260,
    cost: 0.0015,
    lastDurationMs: 450,
};

describe('locale resolution', () => {
    it('falls back to en for an absent or unsupported value', () => {
        expect(resolveLocale(undefined)).toBe(FALLBACK_LOCALE);
        expect(resolveLocale('')).toBe(FALLBACK_LOCALE);
        expect(resolveLocale('xx-YY')).toBe(FALLBACK_LOCALE);
    });

    it('keeps a supported tag and normalises underscores', () => {
        expect(resolveLocale('de_DE')).toBe('de-DE');
        expect(resolveLocale('de')).toBe('de');
        expect(resolveLocale('fr-FR')).toBe('fr-FR');
    });
});

describe('localised formatting', () => {
    it('groups counts and costs with the locale conventions', () => {
        expect(formatCount(1234, 'de')).toBe('1.234');
        expect(formatCount(1234, 'en-US')).toBe('1,234');
        expect(formatCost(0.0015, 'de')).toBe('0,0015\u00a0$');
        expect(formatCost(0.0015, 'en-US')).toBe('$0.0015');
        expect(formatDuration(450, 'de')).toBe('450 ms');
    });

    it('formats a committed instant as readable local text', () => {
        const epoch = Date.UTC(2026, 11, 1, 12, 0);
        for (const locale of ['en-US', 'de']) {
            const text = formatTime(epoch, locale);
            expect(text).toContain('2026');
            expect(text).toContain(':');
            expect(text).not.toMatch(/[TZ]/);
        }
    });

    it('formats usage with the locale and keeps the legacy text without one', () => {
        expect(formatUsage(summary)).toBe('2× · 260 tok · $0.0015 · 450ms');
        expect(formatUsage(summary, 'de')).toBe('2× · 260 tok · 0,0015\u00a0$ · 450 ms');
        expect(formatUsage(summary, 'en-US')).toBe('2× · 260 tok · $0.0015 · 450 ms');
    });
});
