import { groupBy } from './internal';
import { terminalSearch } from './console';
import type { TerminalSearchOptions } from './console';

import type { TerminalLine, TerminalPoint, TerminalRange, TerminalWindow } from './types';
import { clamp } from '../utils/math';

export type TerminalSpan = {
    readonly lineID: string;
    /** Inclusive global index in the flattened console text. */
    readonly start: number;
    /** Exclusive global index; the separator that follows this line is not part of the span. */
    readonly end: number;
};

export type TerminalFlatText = {
    /** Committed line text joined by newlines, so global indices match copied ranges. */
    readonly text: string;
    readonly spans: readonly TerminalSpan[];
};

export const terminalFlatten = (lines: readonly TerminalLine[]): TerminalFlatText => {
    const spans: TerminalSpan[] = [];
    let text = '';
    lines.forEach((line, index) => {
        const start = text.length;
        text += line.text;
        spans.push({ lineID: line.id, start, end: text.length });
        if (index < lines.length - 1) text += '\n';
    });
    return { text, spans };
};

export const terminalPointAtIndex = (
    flat: TerminalFlatText,
    index: number,
): TerminalPoint | undefined => {
    if (!flat.spans.length) return undefined;
    const at = clamp(Math.floor(index), 0, flat.text.length);
    const span =
        flat.spans.find((entry) => at >= entry.start && at < entry.end) ??
        flat.spans.find((entry) => at === entry.end) ??
        flat.spans.at(-1)!;
    return { nodeID: span.lineID, offset: at - span.start };
};

export const terminalIndexOfPoint = (
    flat: TerminalFlatText,
    point: TerminalPoint,
): number | undefined => {
    const span = flat.spans.find((entry) => entry.lineID === point.nodeID);
    if (!span) return undefined;
    return span.start + clamp(Math.floor(point.offset), 0, span.end - span.start);
};

export const terminalRangeFromIndices = (
    flat: TerminalFlatText,
    start: number,
    end: number,
): TerminalRange | undefined => {
    const anchor = terminalPointAtIndex(flat, start);
    const focus = terminalPointAtIndex(flat, end);
    return anchor && focus ? { anchor, focus } : undefined;
};

export const terminalOrder = (lines: readonly TerminalLine[]): ReadonlyMap<string, number> =>
    new Map(lines.map((line, index) => [line.id, index] as const));

export const terminalCompare = (
    order: ReadonlyMap<string, number>,
    a: TerminalPoint,
    b: TerminalPoint,
): number =>
    (order.get(a.nodeID) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(b.nodeID) ?? Number.MAX_SAFE_INTEGER) || a.offset - b.offset;

export const terminalRange = (
    a: TerminalPoint,
    b: TerminalPoint,
    order: ReadonlyMap<string, number>,
): TerminalRange =>
    terminalCompare(order, a, b) <= 0 ? { anchor: a, focus: b } : { anchor: b, focus: a };

export const terminalRangeIDs = (
    range: TerminalRange,
    order: ReadonlyMap<string, number>,
): readonly string[] => {
    const anchor = order.get(range.anchor.nodeID);
    const focus = order.get(range.focus.nodeID);
    if (anchor === undefined || focus === undefined) return [];
    const lo = Math.min(anchor, focus);
    const hi = Math.max(anchor, focus);
    return [...order.entries()]
        .sort((a, b) => a[1] - b[1])
        .filter(([, index]) => index >= lo && index <= hi)
        .map(([id]) => id);
};

export const terminalRangeText = (
    range: TerminalRange,
    lines: readonly TerminalLine[],
    order: ReadonlyMap<string, number> = terminalOrder(lines),
    flat: TerminalFlatText = terminalFlatten(lines),
): string => {
    const normalized = terminalRange(range.anchor, range.focus, order);
    const from = terminalIndexOfPoint(flat, normalized.anchor);
    const to = terminalIndexOfPoint(flat, normalized.focus);
    return from === undefined || to === undefined ? '' : flat.text.slice(from, Math.max(from, to));
};

/** Emphasis weights for focus, selection and matches; suitable for `applyModelEmphasis`. */
export const terminalFocusWeights = (
    lines: readonly TerminalLine[],
    focusID: string | undefined,
    selectedIDs: ReadonlySet<string> = new Set(),
    matchIDs: ReadonlySet<string> = new Set(),
): ReadonlyMap<string, number> => {
    const order = terminalOrder(lines);
    const focus = focusID === undefined ? undefined : order.get(focusID);
    return new Map(
        lines.map((line, index) => {
            const weight =
                matchIDs.has(line.id) || selectedIDs.has(line.id)
                    ? 1
                    : focus === undefined
                      ? 1
                      : clamp(1 - Math.abs(index - focus) * 0.25, 0.2, 1);
            return [line.id, weight] as const;
        }),
    );
};

export const TERMINAL_MODES = ['live', 'follow', 'snapshot', 'derived'] as const;
export type TerminalMode = (typeof TERMINAL_MODES)[number];

/** One declarative read model: window, filter, search, budget and view mode. */
export type TerminalSelector = {
    readonly rows?: TerminalWindow;
    readonly columns?: number;
    readonly filter?: (line: TerminalLine) => boolean;
    /** Committed-field facets applied before search and windowing. */
    readonly facet?: string | readonly string[];
    readonly search?: string;
    readonly searchOptions?: TerminalSearchOptions;
    readonly maxLines?: number;
    readonly follow?: boolean;
    readonly mode?: TerminalMode;
};

export const TERMINAL_FACET_KEYS = ['kind', 'status', 'role', 'turn', 'at'] as const;
export type TerminalFacetKey = (typeof TERMINAL_FACET_KEYS)[number];
export type TerminalFacetExpr = readonly [TerminalFacetKey, string];

const facetValue = (line: TerminalLine, key: TerminalFacetKey): string | undefined => {
    const value = line[key];
    return value === undefined || value === '' ? undefined : String(value);
};

/** Committed-field counts such as `kind:tool` or `status:failed`, over the supplied lines. */
export const terminalFacets = (lines: readonly TerminalLine[]): ReadonlyMap<string, number> => {
    const counts = new Map<string, number>();
    lines.forEach((line) =>
        TERMINAL_FACET_KEYS.forEach((key) => {
            const value = facetValue(line, key);
            if (value === undefined) return;
            const token = `${key}:${value}`;
            counts.set(token, (counts.get(token) ?? 0) + 1);
        }),
    );
    return counts;
};

/** Parse `kind:tool status:failed`; a bare token defaults to the `kind` facet. */
export const terminalFacetExprs = (
    facet: string | readonly string[],
): readonly TerminalFacetExpr[] =>
    (typeof facet === 'string' ? facet.split(/\s+/) : facet)
        .map((token) => token.trim())
        .filter(Boolean)
        .map((token) => {
            const separator = token.indexOf(':');
            return separator < 0
                ? (['kind', token] as const)
                : ([token.slice(0, separator), token.slice(separator + 1)] as const);
        })
        .filter(
            (entry): entry is TerminalFacetExpr =>
                TERMINAL_FACET_KEYS.includes(entry[0] as TerminalFacetKey) && Boolean(entry[1]),
        );

/** OR within one facet key, AND across keys. */
export const terminalFacetMatch = (
    line: TerminalLine,
    exprs: readonly TerminalFacetExpr[],
): boolean => {
    if (!exprs.length) return true;
    return [...groupBy(exprs, ([key]) => key)].every(([key, values]) =>
        values.some(([, value]) => facetValue(line, key) === value),
    );
};

export type TerminalPresentation = {
    readonly wrap?: boolean;
    readonly reflow?: boolean;
    readonly lineNumbers?: boolean;
    readonly sourceStamp?: boolean;
    readonly highlightMatches?: boolean;
    /** Collapse lines to accessible glyphs at far zoom bands. */
    readonly zoomLOD?: boolean;
    readonly inlineTokens?: boolean;
    readonly focusDimming?: boolean;
    readonly markdownDetail?: boolean;
    /** Project structural edges and a group frame over the visible console window. */
    readonly graphEdges?: boolean;
    readonly continuousFidelity?: boolean;
};

const PRESENTATION_FLAGS = [
    ['wrap', 'w'],
    ['reflow', 'r'],
    ['lineNumbers', 'n'],
    ['sourceStamp', 's'],
    ['highlightMatches', 'h'],
    ['zoomLOD', 'z'],
    ['inlineTokens', 't'],
    ['focusDimming', 'f'],
    ['markdownDetail', 'm'],
    ['graphEdges', 'g'],
    ['continuousFidelity', 'v'],
] as const satisfies readonly (readonly [keyof TerminalPresentation, string])[];

/** Canonical compact key for addressable presentation flags, e.g. `nsw`. */
export const terminalPresentationKey = (presentation: TerminalPresentation): string =>
    PRESENTATION_FLAGS.filter(([flag]) => presentation[flag])
        .map(([, code]) => code)
        .join('');

export const terminalPresentationFromKey = (
    key: string | undefined,
): TerminalPresentation | undefined => {
    if (key === undefined) return undefined;
    const codes = new Set(key);
    const parsed = Object.fromEntries(
        PRESENTATION_FLAGS.filter(([, code]) => codes.has(code)).map(([flag]) => [flag, true]),
    ) as TerminalPresentation;
    return key === terminalPresentationKey(parsed) ? parsed : undefined;
};

export type TerminalSelection = {
    readonly lines: readonly TerminalLine[];
    readonly matches: readonly TerminalSpan[];
    readonly hidden: readonly TerminalLine[];
};

/** Resolve a selector against committed lines; match spans use flattened global indices. */
export const terminalSelect = (
    lines: readonly TerminalLine[],
    selector: TerminalSelector = {},
): TerminalSelection => {
    const filter = selector.filter;
    const exprs = selector.facet ? terminalFacetExprs(selector.facet) : [];
    const allowed = (filter ? lines.filter((line) => filter(line)) : lines).filter((line) =>
        terminalFacetMatch(line, exprs),
    );
    const query = selector.search?.trim() ?? '';
    const allowedIDs = new Set(allowed.map((line) => line.id));
    const matches = terminalSearch(lines, query, selector.searchOptions).filter((match) =>
        allowedIDs.has(match.lineID),
    );
    const matched = new Set(matches.map((match) => match.lineID));
    let selected =
        query && selector.mode === 'derived'
            ? allowed.filter((line) => matched.has(line.id))
            : allowed;
    const { start, end } = selector.rows ?? {};
    if (start || end) {
        const from = start ? selected.findIndex((line) => line.id === start) : 0;
        const to = end ? selected.findIndex((line) => line.id === end) : selected.length - 1;
        if (from >= 0 || to >= 0) {
            const lo = from < 0 ? 0 : from;
            const hi = to < 0 ? selected.length - 1 : Math.max(lo, to);
            selected = selected.slice(lo, hi + 1);
        }
    }
    const budget = selector.maxLines;
    if (budget !== undefined && budget >= 0 && selected.length > budget)
        selected =
            selector.follow === false
                ? selected.slice(0, budget)
                : selected.slice(selected.length - budget);
    const kept = new Set(selected.map((line) => line.id));
    return {
        lines: selected,
        matches: matches.filter((match) => kept.has(match.lineID)),
        hidden: lines.filter((line) => !kept.has(line.id)),
    };
};

/** Materialize a selector result that stays fixed as committed lines grow. */
export const terminalSnapshot = (
    lines: readonly TerminalLine[],
    selector?: TerminalSelector,
): TerminalSelection => {
    const selection = terminalSelect(lines, selector);
    const freezeLines = (values: readonly TerminalLine[]): readonly TerminalLine[] =>
        Object.freeze(values.map((value) => Object.freeze({ ...value })));
    return Object.freeze({
        lines: freezeLines(selection.lines),
        matches: Object.freeze(selection.matches.map((match) => Object.freeze({ ...match }))),
        hidden: freezeLines(selection.hidden),
    });
};
