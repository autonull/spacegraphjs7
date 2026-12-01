/** The locale used when a host asks for localised output but names none. */
export const FALLBACK_LOCALE = 'en';

const isSupported = (candidate: string): boolean => {
    try {
        return Intl.NumberFormat.supportedLocalesOf([candidate]).length > 0;
    } catch {
        return false;
    }
};

/** Resolve an untrusted host value to a supported BCP 47 tag, falling back to `en`. */
export const resolveLocale = (candidate?: string): string => {
    const value = candidate?.trim().replace(/_/g, '-');
    return value && isSupported(value) ? value : FALLBACK_LOCALE;
};

export const formatCount = (value: number, locale = FALLBACK_LOCALE): string =>
    new Intl.NumberFormat(locale).format(value);

export const formatCost = (value: number, locale = FALLBACK_LOCALE): string =>
    new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 4,
        maximumFractionDigits: 4,
    }).format(value);

export const formatDuration = (milliseconds: number, locale = FALLBACK_LOCALE): string =>
    new Intl.NumberFormat(locale, {
        style: 'unit',
        unit: 'millisecond',
        unitDisplay: 'short',
    }).format(milliseconds);

export const formatTime = (epochMs: number, locale = FALLBACK_LOCALE): string =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(epochMs);
