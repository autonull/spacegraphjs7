import { pointFromKey, pointKey } from './internal';
import type { ReadingNode } from '../reading';
import type { TerminalGap, TerminalLayout } from './layout';
import {
    terminalFlatten,
    terminalIndexOfPoint,
    terminalOrder,
    terminalPointAtIndex,
    terminalRange,
    terminalRangeIDs,
    terminalSelect,
} from './query';
import type {
    TerminalFlatText,
    TerminalPresentation,
    TerminalSelection,
    TerminalSelector,
    TerminalSpan,
} from './query';
import { lineGlyph, lineHTML } from './render';
import { terminalGrid } from './text';
import type { TerminalGrid } from './text';
import { terminalRangeFromKey, terminalRangeKey } from './types';
import type {
    TerminalLine,
    TerminalOverlay,
    TerminalPoint,
    TerminalRange,
    TerminalWindow,
} from './types';
import { CommandRegistry } from '../commands';
import type { Command } from '../commands';
import { innerConnectors, innerPlacements, innerTree } from '../inspect/inner-topology';
import type {
    InnerChip,
    InnerConnector,
    InnerLayout,
    InnerPlacement,
    InnerSourceEdge,
    InnerSourceNode,
} from '../inspect/inner-topology';
import { clamp } from '../utils/math';
import { viewStateCodec } from '../view-state';

export type TerminalConsoleCommandGates = {
    readonly selection?: boolean;
    readonly lines?: boolean;
    readonly fork?: boolean;
};

/** One catalog for the prompt, palette, context menu, keys, help and tests. */
export const terminalConsoleCommands = (
    gates: TerminalConsoleCommandGates = {},
): CommandRegistry => {
    const gate = (allowed: boolean | undefined, reason: string): string | undefined =>
        allowed === false ? reason : undefined;
    const entry = (
        id: string,
        label: string,
        hint: string,
        keywords: readonly string[] = [],
        disabledReason?: string,
    ): Command => ({
        id,
        label,
        group: 'console',
        hint,
        keywords,
        ...(disabledReason ? { disabledReason } : {}),
    });
    return new CommandRegistry([
        entry('copy', 'copy', '/copy', ['clipboard'], gate(gates.selection, 'Select lines first')),
        entry(
            'export',
            'export',
            '/export [markdown|json]',
            ['save'],
            gate(gates.lines, 'No console lines'),
        ),
        entry('search', 'search', '/search <text>', ['find']),
        entry('filter', 'filter', '/filter <facets>', ['scope']),
        entry('read', 'read', '/read [line]', ['document'], gate(gates.lines, 'No console lines')),
        entry('zoom', 'zoom', '/zoom <landmark>', ['scale']),
        entry('pin.live', 'pin live', '/pin live', ['follow']),
        entry('pin.snapshot', 'pin snapshot', '/pin snapshot', ['freeze']),
        entry('pin.matches', 'pin matches', '/pin matches', ['snapshot', 'find']),
        entry(
            'fidelity',
            'fidelity',
            '/fidelity <logs|presentation|high-contrast|big-text|fractal|documents>',
            ['theme'],
        ),
        entry('asOf', 'as of', '/as of <seq>', ['asof', 'history']),
        entry('fork', 'fork', '/fork [line]', ['branch'], gate(gates.fork, 'Nothing to fork')),
        entry('conversation', 'conversation', '/conversation <tab|fork|diff|replay> [arg]', [
            'tabs',
            'branch',
            'diff',
            'replay',
        ]),
        entry('why', 'why', '/why', ['provenance']),
        entry('monitor', 'monitor', '/monitor', ['sidecar', 'logtail']),
        entry('lod', 'lod', '/lod <dot|glyph|card|detail|auto>', ['fidelity', 'density']),
        entry('graph', 'graph', '/graph [on|off]', ['edges', 'frames']),
        entry('grow', 'grow', '/grow [line]', ['graph', 'subgraph', 'expand']),
        entry('embed', 'embed', '/embed [on|off]', ['node', 'graph', 'console']),
        entry('autoZoom', 'auto zoom', '/auto zoom', ['regions', 'flyTo']),
        entry('regions', 'regions', '/regions [on|off]', ['bands']),
        entry('read.lens', 'read lens', '/read lens [scope]', ['document', 'reading']),
        entry('lens.focus', 'lens focus', '/lens focus <target>', ['bookmark', 'zoom']),
        entry('bookmark', 'bookmark', '/bookmark <0-9>', ['bm', 'recall']),
        entry('help', 'help', '/help', ['?']),
    ]);
};

export type TerminalMenuItem = {
    readonly id: string;
    readonly label: string;
    readonly group: string;
    readonly hint?: string;
    readonly disabled: boolean;
    readonly disabledReason?: string;
};

/** Menu data over the same catalog; the host supplies the focus-trapping overlay. */
export const terminalContextMenu = (
    range: TerminalRange | undefined,
    commands: readonly Command[],
): readonly TerminalMenuItem[] =>
    commands.map((command) => {
        const needsSelection = command.id === 'copy' || command.id === 'export';
        const reason =
            command.disabledReason ?? (needsSelection && !range ? 'Select lines first' : undefined);
        return {
            id: command.id,
            label: command.label,
            group: command.group,
            ...(command.hint ? { hint: command.hint } : {}),
            disabled: Boolean(reason),
            ...(reason ? { disabledReason: reason } : {}),
        };
    });

export type TerminalSearchOptions = {
    readonly regex?: boolean;
    readonly caseSensitive?: boolean;
    /** Restrict matches to lines addressed by an anchored range. */
    readonly scope?: TerminalRange;
};

/** Exact global spans over committed lines; invalid regular expressions match nothing. */
export const terminalSearch = (
    lines: readonly TerminalLine[],
    query: string,
    options: TerminalSearchOptions = {},
): readonly TerminalSpan[] => {
    if (!query) return [];
    const order = terminalOrder(lines);
    const scoped = options.scope ? terminalRangeIDs(options.scope, order) : undefined;
    const allowed = new Set(scoped ?? lines.map((line) => line.id));
    const flat = terminalFlatten(lines);
    const pattern = options.regex
        ? (() => {
              try {
                  return new RegExp(query, options.caseSensitive ? 'g' : 'gi');
              } catch {
                  return undefined;
              }
          })()
        : undefined;
    if (options.regex && !pattern) return [];
    const needle = options.caseSensitive ? query : query.toLowerCase();
    const matches: TerminalSpan[] = [];
    lines.forEach((line, index) => {
        if (!allowed.has(line.id)) return;
        const span = flat.spans[index]!;
        const text = options.caseSensitive ? line.text : line.text.toLowerCase();
        const hits: (readonly [number, number])[] = [];
        if (pattern) {
            pattern.lastIndex = 0;
            for (let found = pattern.exec(text); found; found = pattern.exec(text)) {
                hits.push([found.index, found[0].length]);
                if (!found[0].length) pattern.lastIndex++;
            }
        } else
            for (
                let at = text.indexOf(needle);
                at >= 0;
                at = text.indexOf(needle, at + needle.length)
            )
                hits.push([at, needle.length]);
        hits.forEach(([start, length]) =>
            matches.push({
                lineID: line.id,
                start: span.start + start,
                end: span.start + start + length,
            }),
        );
    });
    return matches;
};

/** Convert global match spans to line-relative ranges ready for `lineHTML`. */
export const terminalMatchFlags = (
    lines: readonly TerminalLine[],
    matches: readonly TerminalSpan[],
): ReadonlyMap<string, readonly (readonly [number, number])[]> => {
    const spans = new Map(terminalFlatten(lines).spans.map((span) => [span.lineID, span] as const));
    const grouped = new Map<string, (readonly [number, number])[]>();
    matches.forEach((match) => {
        const span = spans.get(match.lineID);
        if (!span) return;
        const ranges = grouped.get(match.lineID) ?? [];
        ranges.push([match.start - span.start, match.end - span.start]);
        grouped.set(match.lineID, ranges);
    });
    return grouped;
};

/** Recompute a derived read model from the committed fold; other modes stay live views. */
export const terminalDerived = (
    lines: readonly TerminalLine[],
    selector: TerminalSelector,
): TerminalSelection => terminalSelect(lines, { ...selector, mode: 'derived' });

export type TerminalLensTarget =
    | { readonly kind: 'line'; readonly id: string }
    | { readonly kind: 'column'; readonly id: string; readonly offset: number }
    | { readonly kind: 'range'; readonly range: TerminalRange }
    | { readonly kind: 'window'; readonly window: TerminalWindow }
    | { readonly kind: 'selection'; readonly ids: readonly string[] }
    | { readonly kind: 'region'; readonly ids: readonly string[] };

export type TerminalLensRect = {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
};

export const terminalLensKey = (target: TerminalLensTarget): string => {
    switch (target.kind) {
        case 'line':
            return `line:${target.id}`;
        case 'column':
            return `column:${pointKey({ nodeID: target.id, offset: target.offset })}`;
        case 'range':
            return `range:${terminalRangeKey(target.range)}`;
        case 'window':
            return `window:${target.window.start}~${target.window.end}`;
        case 'selection':
        case 'region':
            return `${target.kind}:${target.ids.join(',')}`;
    }
};

export const terminalLensFromKey = (key: string | undefined): TerminalLensTarget | undefined => {
    if (!key) return undefined;
    const separator = key.indexOf(':');
    const kind = key.slice(0, separator);
    const value = key.slice(separator + 1);
    if (kind === 'line' && value) return { kind, id: value };
    if (kind === 'column') {
        const point = pointFromKey(value);
        return point ? { kind, id: point.nodeID, offset: point.offset } : undefined;
    }
    if (kind === 'range') {
        const range = terminalRangeFromKey(value);
        return range ? { kind, range } : undefined;
    }
    if (kind === 'window') {
        const [start, end] = value.split('~');
        return start && end ? { kind, window: { start, end } } : undefined;
    }
    if (kind === 'selection' || kind === 'region')
        return { kind, ids: value.split(',').filter(Boolean) };
    return undefined;
};

/** Line ids addressed by a lens target, in console order. */
export const terminalLensIDs = (
    target: TerminalLensTarget,
    ids: readonly string[],
): readonly string[] => {
    switch (target.kind) {
        case 'line':
        case 'column':
            return [target.id];
        case 'range':
            return terminalRangeIDs(
                target.range,
                new Map(ids.map((id, index) => [id, index] as const)),
            );
        case 'window':
            return ids.slice(
                Math.max(0, ids.indexOf(target.window.start)),
                target.window.end ? ids.indexOf(target.window.end) + 1 : ids.length,
            );
        case 'selection':
        case 'region':
            return target.ids;
    }
};

/** Bounding rectangle of a lens target in the shared placement space; ids never become coordinates. */
export const terminalLensRect = (
    layout: TerminalLayout,
    target: TerminalLensTarget,
    lines?: readonly TerminalLine[],
    grid: TerminalGrid = terminalGrid(),
): TerminalLensRect | undefined => {
    const ids = lines?.map((line) => line.id) ?? [...layout.placements.keys()];
    const chosen = terminalLensIDs(target, ids);
    const rects = chosen.flatMap((id) => {
        const placement = layout.placements.get(id);
        return placement
            ? [
                  {
                      x: placement.position[0] - placement.size[0] / 2,
                      y: placement.position[1] - placement.size[1] / 2,
                      width: placement.size[0],
                      height: placement.size[1],
                  },
              ]
            : [];
    });
    if (!rects.length) return undefined;
    if (target.kind === 'column') {
        const rect = rects[0]!;
        const x = rect.x + clamp(target.offset, 0, rect.width / grid.charWidth) * grid.charWidth;
        return { x, y: rect.y, width: grid.charWidth, height: rect.height };
    }
    const x = Math.min(...rects.map((rect) => rect.x));
    const y = Math.min(...rects.map((rect) => rect.y));
    return {
        x,
        y,
        width: Math.max(...rects.map((rect) => rect.x + rect.width)) - x,
        height: Math.max(...rects.map((rect) => rect.y + rect.height)) - y,
    };
};

export type TerminalBookmark = {
    readonly key: string;
    readonly target: TerminalLensTarget;
};

const bookmarkCodec = viewStateCodec<TerminalBookmark>({
    format: 'compact',
    keys: ['key', 'target', 'version'],
    flatten: (bookmark) => ({ key: bookmark.key, target: terminalLensKey(bookmark.target) }),
    parse: (record) => {
        if (typeof record.key !== 'string' || typeof record.target !== 'string') return undefined;
        const target = terminalLensFromKey(record.target);
        return target ? { key: record.key, target } : undefined;
    },
});

/** Thin bookmark codec over view-state; no second URI format. */
export const terminalBookmark = {
    ...bookmarkCodec,
    key: (index: number): string =>
        `bm${Number.isFinite(index) ? clamp(Math.floor(index), 0, 9) : 0}`,
};

export type TerminalReadingScope = 'all' | 'selection' | 'current' | 'last' | 'filtered';

/** Convert a selector into safe reading nodes; text and meta stay committed host facts. */
export const terminalReadingLens = (
    lines: readonly TerminalLine[],
    selector: TerminalSelector = {},
    presentation: TerminalPresentation = {},
    scope: TerminalReadingScope = 'all',
): readonly ReadingNode[] => {
    const selection = terminalSelect(lines, selector);
    const matched = new Set(selection.matches.map((match) => match.lineID));
    const order = terminalOrder(lines);
    const chosen =
        scope === 'current'
            ? lines.slice(-1)
            : scope === 'last'
              ? lines.slice(-Math.max(1, selector.maxLines ?? 8))
              : scope === 'filtered'
                ? lines.filter((line) => matched.has(line.id))
                : scope === 'selection'
                  ? selection.lines
                  : lines;
    return chosen.map((line) => ({
        id: line.id,
        label: line.label || line.kind,
        text: line.text,
        format: presentation.reflow ? 'markdown' : 'text',
        meta: {
            kind: line.kind,
            status: line.status,
            ...(presentation.lineNumbers ? { line: String((order.get(line.id) ?? 0) + 1) } : {}),
            ...(presentation.sourceStamp && line.at !== undefined
                ? { at: new Date(line.at).toISOString() }
                : {}),
        },
    }));
};

export type TerminalProfile = {
    readonly id: string;
    readonly label: string;
    readonly palette: string;
    readonly grid: Partial<TerminalGrid>;
    readonly presentation: TerminalPresentation;
};

/** Named presets replace scattered host flags; the host still owns palette application. */
export const TERMINAL_PROFILES: readonly TerminalProfile[] = [
    {
        id: 'logs',
        label: 'Logs',
        palette: 'classic',
        grid: {},
        presentation: { lineNumbers: true },
    },
    {
        id: 'presentation',
        label: 'Presentation',
        palette: 'classic',
        grid: { charWidth: 9.6, lineHeight: 18 },
        presentation: { reflow: true, lineNumbers: true },
    },
    {
        id: 'high-contrast',
        label: 'High contrast',
        palette: 'amber',
        grid: {},
        presentation: { highlightMatches: true, sourceStamp: true, lineNumbers: true },
    },
    {
        id: 'big-text',
        label: 'Big text',
        palette: 'classic',
        grid: { charWidth: 11, lineHeight: 22 },
        presentation: { wrap: true },
    },
    {
        id: 'fractal',
        label: 'Fractal text',
        palette: 'classic',
        grid: {},
        presentation: { zoomLOD: true },
    },
    {
        id: 'documents',
        label: 'Documents',
        palette: 'classic',
        grid: {},
        presentation: {
            reflow: true,
            inlineTokens: true,
            markdownDetail: true,
            focusDimming: true,
        },
    },
];

export const terminalProfile = (id: string): TerminalProfile =>
    TERMINAL_PROFILES.find((profile) => profile.id === id) ?? TERMINAL_PROFILES[0]!;

export type TerminalRegion = {
    readonly id: string;
    readonly label: string;
    readonly kind: string;
    readonly startID: string;
    readonly endID: string;
    readonly lines: readonly string[];
};

/** Infer reading regions from kind/role runs, turn changes, gaps, gutter slots and layout distance. */
export const terminalRegions = (
    lines: readonly TerminalLine[],
    layout: TerminalLayout,
    gaps: readonly TerminalGap[] = [],
    overlays: readonly TerminalOverlay[] = [],
): readonly TerminalRegion[] => {
    const after = new Set(gaps.map((gap) => gap.after));
    const gutters = new Set(
        overlays.filter((overlay) => overlay.slot === 'gutter').map((overlay) => overlay.lineID),
    );
    const groups: TerminalLine[][] = [];
    let current: TerminalLine[] = [];
    lines.forEach((line, index) => {
        const previous = lines[index - 1];
        const before = previous ? layout.placements.get(previous.id) : undefined;
        const afterPlacement = layout.placements.get(line.id);
        const distant =
            before && afterPlacement
                ? Math.abs(afterPlacement.position[1] - before.position[1]) >
                  before.size[1] + afterPlacement.size[1]
                : false;
        const boundary =
            previous &&
            (previous.kind !== line.kind ||
                previous.role !== line.role ||
                (line.turn !== undefined && previous.turn !== line.turn) ||
                after.has(previous.id) ||
                gutters.has(previous.id) ||
                distant);
        if (boundary && current.length) {
            groups.push(current);
            current = [];
        }
        current.push(line);
    });
    if (current.length) groups.push(current);
    return groups.map((group) => {
        const first = group[0]!;
        return {
            id: `region-${first.id}`,
            label: first.role ?? first.kind,
            kind: first.kind,
            startID: first.id,
            endID: group.at(-1)!.id,
            lines: group.map((line) => line.id),
        };
    });
};

export type TerminalAutoZoomOptions = {
    readonly minLines?: number;
    readonly context?: number;
};

/** Rank regions by size near the tail and keep context lines around the chosen window. */
export const terminalAutoZoom = (
    lines: readonly TerminalLine[],
    regions: readonly TerminalRegion[],
    options: TerminalAutoZoomOptions = {},
): { readonly region: TerminalRegion; readonly target: TerminalLensTarget } | undefined => {
    const candidates = regions.filter((region) => region.lines.length >= (options.minLines ?? 2));
    if (!candidates.length || !lines.length) return undefined;
    const tail = lines.length - 1;
    const ranked = candidates
        .flatMap((region) => {
            const start = lines.findIndex((line) => line.id === region.startID);
            if (start < 0) return [];
            return [{ region, start, score: region.lines.length - Math.abs(start - tail) * 0.5 }];
        })
        .sort((a, b) => b.score - a.score)[0];
    if (!ranked) return undefined;
    const context = Math.max(0, options.context ?? 1);
    const start = Math.max(0, ranked.start - context);
    const end = Math.min(lines.length - 1, ranked.start + ranked.region.lines.length - 1 + context);
    return {
        region: ranked.region,
        target: {
            kind: 'window',
            window: { start: lines[start]!.id, end: lines[end]!.id },
        },
    };
};

export type TerminalGrowth = {
    readonly seed: string;
    readonly chips: readonly InnerChip[];
    readonly placements: readonly InnerPlacement[];
    readonly connectors: readonly InnerConnector[];
};

/** A bounded graph growing out of one terminal line; the host owns the markup and navigation. */
export const terminalGrow = (
    seed: string,
    nodes: readonly InnerSourceNode[],
    edges: readonly InnerSourceEdge[],
    options: {
        readonly depth?: number;
        readonly limit?: number;
        readonly layout?: InnerLayout;
    } = {},
): TerminalGrowth | undefined => {
    const chips = innerTree(seed, nodes, edges, options.depth ?? 2, options.limit ?? 6);
    if (!chips.length) return undefined;
    const placements = innerPlacements(chips, options.layout ?? 'radial');
    return { seed, chips, placements, connectors: innerConnectors(placements) };
};

export type TerminalExportFormat = 'markdown' | 'json';
export type TerminalExcerptOptions = { readonly exact?: boolean };

/** Lines addressed by a range, in linear order; an absent range exports the whole console. */
export const terminalExcerpt = (
    lines: readonly TerminalLine[],
    range?: TerminalRange,
    order: ReadonlyMap<string, number> = terminalOrder(lines),
    { exact = false }: TerminalExcerptOptions = {},
): readonly TerminalLine[] => {
    if (!range) return lines;
    const byID = new Map(lines.map((line) => [line.id, line] as const));
    const addressed = terminalRangeIDs(range, order)
        .map((id) => byID.get(id))
        .filter((line): line is TerminalLine => line !== undefined);
    if (!exact) return addressed;
    const normalized = terminalRange(range.anchor, range.focus, order);
    return addressed.map((line) => {
        const from =
            line.id === normalized.anchor.nodeID
                ? clamp(normalized.anchor.offset, 0, line.text.length)
                : 0;
        const to =
            line.id === normalized.focus.nodeID
                ? clamp(normalized.focus.offset, 0, line.text.length)
                : line.text.length;
        const text = line.text.slice(from, Math.max(from, to));
        return text === line.text ? line : { ...line, text };
    });
};

/** Shareable excerpt of a console range; ids and turn numbers stay stable across exports. */
export const terminalExport = (
    lines: readonly TerminalLine[],
    range: TerminalRange | undefined,
    format: TerminalExportFormat,
    order: ReadonlyMap<string, number> = terminalOrder(lines),
    options: TerminalExcerptOptions = {},
): string => {
    const excerpt = terminalExcerpt(lines, range, order, options);
    if (format === 'json') {
        const flat = terminalFlatten(excerpt);
        const spans = new Map(flat.spans.map((span) => [span.lineID, span] as const));
        return JSON.stringify(
            excerpt.map((line) => ({
                id: line.id,
                kind: line.kind,
                status: line.status,
                role: line.role,
                at: line.at,
                turn: line.turn,
                text: line.text,
                start: spans.get(line.id)!.start,
                end: spans.get(line.id)!.end,
            })),
        );
    }
    return excerpt.map((line) => `- ${lineGlyph(line)} ${line.text} \`${line.id}\``).join('\n');
};

export const terminalMoveLine = (
    point: TerminalPoint,
    ids: readonly string[],
    delta: number,
): TerminalPoint => {
    const index = ids.indexOf(point.nodeID);
    if (index < 0) return point;
    const next = clamp(index + delta, 0, ids.length - 1);
    return { nodeID: ids[next]!, offset: next === index ? point.offset : 0 };
};

/** Move a character point across flat text, using line boundaries at each separator. */
export const terminalMovePoint = (
    flat: TerminalFlatText,
    point: TerminalPoint,
    delta: number,
): TerminalPoint => {
    const at = terminalIndexOfPoint(flat, point);
    if (at === undefined) return point;
    const target = clamp(at + delta, 0, flat.text.length);
    return terminalPointAtIndex(flat, target) ?? point;
};
