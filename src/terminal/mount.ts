import type { EdgeSpec, GraphSpec, NodeSpec } from '../types';
import { terminalLensIDs, terminalLensKey } from './console';
import type { TerminalLensTarget } from './console';
import { terminalGaps, terminalLayout, terminalWindow } from './layout';
import type { TerminalGap, TerminalLayout, TerminalWindowConfig } from './layout';
import {
    terminalFlatten,
    terminalOrder,
    terminalRangeIDs,
    terminalRangeText,
    terminalSelect,
} from './query';
import type {
    TerminalFlatText,
    TerminalMode,
    TerminalPresentation,
    TerminalSelection,
    TerminalSelector,
    TerminalSpan,
} from './query';
import { TERMINAL_PALETTES, terminalLineHTML, terminalPalette } from './render';
import type { TerminalGlyphs, TerminalPalette } from './render';
import { terminalGrid } from './text';
import type { TerminalGrid } from './text';
import { terminalRangeKey } from './types';
import type { TerminalLine, TerminalOverlay, TerminalRange, TerminalWindow } from './types';
import { groupFrame } from '../layout/group-frame';
import type { TranscriptLaneOptions } from '../layout/transcript';
import { DEFAULT_RUNG_IDS } from '../representations/ladder';

export type TerminalRevealState = {
    readonly band?: string;
    readonly hovered?: string;
    readonly selected?: ReadonlySet<string>;
};

export const terminalVisible = (
    overlay: TerminalOverlay,
    state: TerminalRevealState = {},
    ladder: readonly string[] = DEFAULT_RUNG_IDS,
): boolean => {
    switch (overlay.reveal) {
        case 'always':
            return true;
        case 'hover':
            return state.hovered === overlay.lineID;
        case 'select':
            return state.selected?.has(overlay.lineID) ?? false;
        case 'zoom': {
            if (!state.band) return false;
            const at = overlay.band ? ladder.indexOf(overlay.band) : 0;
            const now = ladder.indexOf(state.band);
            return at >= 0 && now >= at;
        }
    }
};

export const terminalOverlays = (
    overlays: readonly TerminalOverlay[],
    state: TerminalRevealState = {},
    ladder: readonly string[] = DEFAULT_RUNG_IDS,
): readonly TerminalOverlay[] =>
    overlays.filter((overlay) => terminalVisible(overlay, state, ladder));

/** Structural spine/parent/overlay edges, deduped and restricted to visible endpoints. */
export const terminalEdges = (
    lines: readonly TerminalLine[],
    visible: readonly TerminalLine[],
    layout: TerminalLayout,
    overlays: readonly TerminalOverlay[] = [],
): readonly EdgeSpec[] => {
    const visibleIDs = new Set(visible.map((line) => line.id));
    const edges = new Map<string, EdgeSpec>();
    const add = (edge: EdgeSpec): void => {
        if (!edges.has(edge.id)) edges.set(edge.id, edge);
    };
    layout.spine.forEach((id, index) => {
        const previous = layout.spine[index - 1];
        if (previous && visibleIDs.has(previous) && visibleIDs.has(id))
            add({ id: `${previous}->${id}`, source: previous, target: id, type: 'CurvedEdge' });
    });
    lines.forEach((line) => {
        if (line.parent && visibleIDs.has(line.parent) && visibleIDs.has(line.id))
            add({
                id: `${line.parent}->${line.id}`,
                source: line.parent,
                target: line.id,
                type: line.octave === -1 ? 'DottedEdge' : 'Edge',
            });
    });
    overlays.forEach((overlay) => {
        if (overlay.edge && visibleIDs.has(overlay.lineID)) add(overlay.edge);
    });
    return [...edges.values()];
};

/** A structural group frame around the line nodes addressed by a lens target. */
export type TerminalGroupNode = {
    readonly id: string;
    readonly position: readonly [number, number, number];
    readonly size?: readonly [number, number, number];
};

export type TerminalGroup = {
    readonly id: string;
    readonly members: readonly string[];
    readonly position: readonly [number, number, number];
    readonly size: readonly [number, number];
};

export const terminalGroup = (
    target: TerminalLensTarget,
    nodes: readonly TerminalGroupNode[],
): TerminalGroup | undefined => {
    const ids = new Set(
        terminalLensIDs(
            target,
            nodes.map((node) => node.id),
        ),
    );
    const members = nodes.filter((node) => ids.has(node.id));
    if (!members.length) return undefined;
    const frame = groupFrame(
        members,
        members.map((node) => node.id),
        {
            id: `group:${terminalLensKey(target)}`,
            padding: [24, 12],
        },
    );
    return frame ? { ...frame, members: frame.members } : undefined;
};

export type TerminalSpecOptions = {
    readonly grid?: TerminalGrid;
    readonly lane?: TranscriptLaneOptions;
    readonly window?: TerminalWindowConfig;
    /** Explicit bounds; wins over the hysteresis-based window derived from `focusID`. */
    readonly range?: TerminalWindow;
    readonly gaps?: readonly TerminalGap[];
    readonly overlays?: readonly TerminalOverlay[];
    readonly reveal?: TerminalRevealState;
    readonly focusID?: string;
    readonly previous?: TerminalWindow;
    readonly glyphs?: TerminalGlyphs;
    /** Active zoom ladder band; far bands render glyph-only lines. */
    readonly band?: string;
    readonly render?: (line: TerminalLine) => string;
    /** Explicit selector result; wins over the window slice when provided. */
    readonly selection?: TerminalSelection;
    /** A layout already computed for these lines (one per projection). */
    readonly layout?: TerminalLayout;
};

export const terminalSpec = (
    lines: readonly TerminalLine[],
    options: TerminalSpecOptions = {},
): {
    readonly spec: GraphSpec;
    readonly window: TerminalWindow;
    readonly layout: TerminalLayout;
} => {
    const grid = options.grid ?? terminalGrid();
    const layout = options.layout ?? terminalLayout(lines, grid, options.lane);
    const ids = lines.map((line) => line.id);
    const window =
        options.range ??
        terminalWindow(ids, options.focusID ?? ids.at(-1) ?? '', options.window, options.previous);
    const offsets = terminalGaps(ids, options.gaps ?? [], grid.lineHeight);
    const render =
        options.render ??
        ((line: TerminalLine) =>
            terminalLineHTML(line, options.glyphs, {
                ...(options.band !== undefined ? { band: options.band } : {}),
            }));
    const selected = options.selection?.lines;
    const selectedIDs = selected ? new Set(selected.map((line) => line.id)) : undefined;
    const startIndex = ids.indexOf(window.start);
    const endIndex = ids.indexOf(window.end);
    const visible = selectedIDs
        ? lines.filter((line) => selectedIDs.has(line.id))
        : lines.filter((_, index) => index >= startIndex && index <= endIndex);
    const visibleIDs = new Set(visible.map((line) => line.id));
    const nodes: NodeSpec[] = visible.map((line) => {
        const placement = layout.placements.get(line.id)!;
        const [width, height] = placement.size;
        return {
            id: line.id,
            type: 'HtmlNode',
            label: line.label,
            position: [
                placement.position[0],
                placement.position[1] + (offsets.get(line.id) ?? 0),
                placement.position[2],
            ],
            data: {
                html: render(line),
                useRawHtml: true,
                showControls: false,
                pointerEvents: 'auto',
                width,
                height,
                minWidth: 32,
                minHeight: 6,
                // Terminal rows are one flush surface, not a stack of cards.
                style: { borderRadius: '0' },
            },
        };
    });
    const revealed = terminalOverlays(options.overlays ?? [], options.reveal ?? {});
    revealed.forEach((overlay) => {
        if (visibleIDs.has(overlay.lineID) && overlay.node) nodes.push(overlay.node);
    });
    const edges = [...terminalEdges(lines, visible, layout, revealed)];
    return { spec: { nodes, edges }, window, layout };
};

/** The small graph surface the controller needs; a SpaceGraph adapter satisfies it at runtime. */
export type TerminalGraph = {
    addNode(spec: NodeSpec): unknown;
    addEdge(spec: EdgeSpec): unknown;
    removeNode(id: string): void;
    removeEdge(id: string): void;
    setPositions(positions: Record<string, [number, number, number]>): unknown;
    show(id: string, visible?: boolean): unknown;
    select(target: string | readonly string[] | null): unknown;
    onNodeClick(callback: (id: string) => void): () => void;
    onZoomBand(callback: (band: string) => void): () => void;
};

/** Cumulative window activity; hosts use it to tune mount/unmount hysteresis. */
export type TerminalChurn = {
    readonly mounted: number;
    readonly unmounted: number;
    readonly slides: number;
};

/** A host-owned model sink. `project` may return any model the host can render. */
export type TerminalSink<Model = GraphSpec> = {
    render(model: Model): void;
    show(id: string, visible: boolean): void;
    select(target: string | readonly string[] | null): void;
    onNodeClick(callback: (id: string) => void): () => void;
    onZoomBand(callback: (band: string) => void): () => void;
    /** Reports per-render node diffs when the sink performs incremental diffing. */
    readonly onChurn?: (
        listener: (stats: { readonly mounted: number; readonly unmounted: number }) => void,
    ) => () => void;
    destroy?(): void;
};

export type TerminalProjectionContext = {
    readonly lines: readonly TerminalLine[];
    readonly visible: readonly TerminalLine[];
    readonly order: readonly string[];
    /** Cached id-to-index map; hosts use it instead of rebuilding `terminalOrder`. */
    readonly index: ReadonlyMap<string, number>;
    readonly window: TerminalWindow;
    readonly gaps: readonly TerminalGap[];
    readonly overlays: readonly TerminalOverlay[];
    readonly band: string;
    readonly layout: TerminalLayout;
    readonly selector?: TerminalSelector;
    readonly selection?: TerminalSelection;
    readonly matches?: readonly TerminalSpan[];
    readonly presentation?: TerminalPresentation;
};

export type TerminalHooks<Model = GraphSpec> = {
    /** Host projection; defaults to `terminalSpec` driven by the controller's state. */
    readonly project?: (context: TerminalProjectionContext) => Model;
    /** Host visibility predicate, re-evaluated by `refresh()`. */
    readonly filter?: (line: TerminalLine) => boolean;
    readonly grid?: TerminalGrid;
    readonly lane?: TranscriptLaneOptions;
    readonly windowConfig?: TerminalWindowConfig;
    readonly gaps?: readonly TerminalGap[];
    readonly overlays?: readonly TerminalOverlay[];
    /** Initial declarative read model; live/follow/snapshot/derived are its modes. */
    readonly selector?: TerminalSelector;
    readonly presentation?: TerminalPresentation;
    /** Initial palette id or explicit palette; supplies glyphs for the default line markup. */
    readonly palette?: string | TerminalPalette;
    readonly onReveal?: (id: string) => void;
    readonly onFocus?: (id: string) => void;
    readonly onCopy?: (text: string) => void;
    readonly onCamera?: (state: {
        band: string;
        window: TerminalWindow;
        following: boolean;
        churn: TerminalChurn;
    }) => void;
    readonly announce?: (message: string) => void;
};

export type TerminalController = {
    append(lines: readonly TerminalLine[]): void;
    /** Replace the whole line set and re-anchor the window at the tail. */
    setLines(lines: readonly TerminalLine[]): void;
    setWindow(startID: string, endID: string): void;
    select(range?: TerminalRange): void;
    selection(): TerminalRange | undefined;
    /** Currently focused or followed line id. */
    tail(): string | undefined;
    /** Committed line text joined by newlines; indices match `terminalPointAtIndex`. */
    text(): string;
    lines(): readonly TerminalLine[];
    /** Active palette id; hosts can map its token names onto their CSS. */
    palette(): string;
    setPalette(id: string): void;
    following(): boolean;
    /** Cumulative mount/unmount and window-slide counts. */
    churn(): TerminalChurn;
    copy(): string;
    setOverlays(overlays: readonly TerminalOverlay[]): void;
    followTail(enabled: boolean): void;
    focusLine(id: string): void;
    setSelector(selector: TerminalSelector): void;
    selector(): TerminalSelector;
    setMode(mode: TerminalMode): void;
    /** Resolved selector result for the current committed lines and window. */
    view(): TerminalSelection;
    /** Active zoom ladder band, mapped by the host from its renderer band. */
    band(): string;
    refresh(): void;
    destroy(): void;
};

/** Drives a windowed line projection through a host-owned model sink. */
export const mountTerminalSink = <Model = GraphSpec>(
    sink: TerminalSink<Model>,
    hooks: TerminalHooks<Model> = {},
): TerminalController => {
    let lines: TerminalLine[] = [];
    let windowState: TerminalWindow = { start: '', end: '' };
    let focusID = '';
    let range: TerminalRange | undefined;
    let overlays: readonly TerminalOverlay[] = hooks.overlays ?? [];
    let selector: TerminalSelector = hooks.selector ?? {};
    const gaps = hooks.gaps ?? [];
    let band: string = DEFAULT_RUNG_IDS[0]!;
    let following = true;
    let palette: TerminalPalette =
        typeof hooks.palette === 'string'
            ? terminalPalette(hooks.palette)
            : (hooks.palette ?? TERMINAL_PALETTES[0]!);
    let ids: readonly string[] = [];
    let index: ReadonlyMap<string, number> = new Map();
    let flat: TerminalFlatText = { text: '', spans: [] };
    let churn: TerminalChurn = { mounted: 0, unmounted: 0, slides: 0 };
    let dirty = true;
    const unsubscribeChurn = sink.onChurn?.((stats) => {
        churn = {
            mounted: churn.mounted + stats.mounted,
            unmounted: churn.unmounted + stats.unmounted,
            slides: churn.slides,
        };
    });
    const cacheIndices = (): void => {
        ids = lines.map((line) => line.id);
        index = terminalOrder(lines);
        flat = terminalFlatten(lines);
    };
    const grid = (): TerminalGrid => {
        const base = hooks.grid ?? terminalGrid();
        return selector.columns
            ? {
                  ...base,
                  maxWidth: Math.max(
                      base.minWidth,
                      Math.floor(selector.columns * base.charWidth + base.gutter),
                  ),
              }
            : base;
    };
    const layout = (): TerminalLayout => terminalLayout(lines, grid(), hooks.lane);
    const view = (): TerminalSelection =>
        terminalSelect(lines, { ...selector, rows: selector.rows ?? windowState });
    const selectedIDs = (): readonly string[] => (range ? terminalRangeIDs(range, index) : []);
    const rangeKey = (value: TerminalRange | undefined): string =>
        value ? terminalRangeKey(value) : '';

    const project = (): Model => {
        const selection = view();
        const projected = layout();
        const context: TerminalProjectionContext = {
            lines,
            visible: selection.lines,
            order: ids,
            index,
            window: windowState,
            gaps,
            overlays,
            band,
            layout: projected,
            selector,
            selection,
            matches: selection.matches,
            ...(hooks.presentation !== undefined ? { presentation: hooks.presentation } : {}),
        };
        if (hooks.project) return hooks.project(context);
        return terminalSpec(lines, {
            grid: grid(),
            ...(hooks.lane !== undefined ? { lane: hooks.lane } : {}),
            ...(hooks.windowConfig !== undefined ? { window: hooks.windowConfig } : {}),
            range: windowState,
            gaps,
            overlays: terminalOverlays(overlays, { band, selected: new Set(selectedIDs()) }),
            glyphs: palette.glyphs,
            band,
            selection,
            layout: projected,
        }).spec as Model;
    };

    const apply = (): void => {
        if (dirty) {
            sink.render(project());
            const filter = hooks.filter;
            if (filter) lines.forEach((entry) => sink.show(entry.id, filter(entry)));
            const selected = selectedIDs();
            sink.select(selected.length ? selected : focusID || null);
            dirty = false;
        }
        hooks.onCamera?.({ band, window: windowState, following, churn });
    };

    const moveWindow = (id: string): void => {
        const next = terminalWindow(ids, id, hooks.windowConfig);
        if (next.start !== windowState.start || next.end !== windowState.end)
            churn = { ...churn, slides: churn.slides + 1 };
        windowState = next;
    };
    const commit = (next: readonly TerminalLine[], focus?: string): void => {
        lines = [...next];
        cacheIndices();
        focusID = focus ?? lines.at(-1)?.id ?? '';
        if (following) moveWindow(focusID);
        dirty = true;
        apply();
    };

    const unsubscribeNode = sink.onNodeClick((id) => {
        if (focusID !== id) dirty = true;
        focusID = id;
        sink.select(id);
        hooks.onReveal?.(id);
    });
    const unsubscribeBand = sink.onZoomBand((next) => {
        if (next === band) return;
        band = next;
        dirty = true;
        apply();
    });

    return {
        setLines: (next) => {
            range = undefined;
            commit(next);
        },
        append: (added) => {
            const incoming = new Set(added.map((entry) => entry.id));
            commit(
                [...lines.filter((entry) => !incoming.has(entry.id)), ...added],
                added.at(-1)?.id ?? focusID,
            );
        },
        setWindow: (startID, endID) => {
            if (startID !== windowState.start || endID !== windowState.end) {
                churn = { ...churn, slides: churn.slides + 1 };
                dirty = true;
            }
            windowState = { start: startID, end: endID };
            following = false;
            apply();
        },
        select: (next) => {
            if (rangeKey(next) !== rangeKey(range)) dirty = true;
            range = next;
            apply();
            const count = selectedIDs().length;
            if (count) hooks.announce?.(`Selected ${count} lines`);
        },
        selection: () => range,
        tail: () => focusID || undefined,
        text: () => flat.text,
        lines: () => lines,
        palette: () => palette.id,
        setPalette: (id) => {
            if (palette.id !== id) dirty = true;
            palette = terminalPalette(id);
            apply();
        },
        following: () => following,
        churn: () => churn,
        copy: () => {
            const text = range
                ? terminalRangeText(range, lines, index, flat)
                : (lines.find((entry) => entry.id === focusID)?.text ?? '');
            hooks.onCopy?.(text);
            return text;
        },
        setOverlays: (next) => {
            if (next !== overlays) dirty = true;
            overlays = next;
            apply();
        },
        followTail: (enabled) => {
            if (following !== enabled) dirty = true;
            following = enabled;
            if (enabled) commit(lines);
            else apply();
        },
        focusLine: (id) => {
            if (!lines.some((entry) => entry.id === id) || focusID === id) return;
            focusID = id;
            if (following) moveWindow(id);
            hooks.onFocus?.(id);
            apply();
        },
        setSelector: (next) => {
            if (next !== selector) dirty = true;
            selector = next;
            apply();
        },
        selector: () => selector,
        setMode: (mode) => {
            if (selector.mode !== mode) dirty = true;
            selector = { ...selector, mode };
            apply();
        },
        view,
        band: () => band,
        refresh: () => {
            dirty = true;
            apply();
        },
        destroy: () => {
            unsubscribeNode();
            unsubscribeBand();
            unsubscribeChurn?.();
            sink.destroy?.();
            lines = [];
        },
    };
};

/** Adapts SpaceGraph-style methods into a sink with incremental node and edge diffing. */
export const mountTerminal = (
    graph: TerminalGraph,
    hooks: TerminalHooks<GraphSpec> = {},
): TerminalController => {
    let nodeIDs: readonly string[] = [];
    let edgeIDs: readonly string[] = [];
    const churnListeners: ((stats: {
        readonly mounted: number;
        readonly unmounted: number;
    }) => void)[] = [];
    const sink: TerminalSink<GraphSpec> = {
        render: (spec) => {
            const nodes = spec.nodes ?? [];
            const edges = spec.edges ?? [];
            const previousNodes = new Set(nodeIDs);
            const nextNodes = new Set(nodes.map((node) => node.id));
            const nextEdges = new Set(edges.map((edge) => edge.id));
            const removed = nodeIDs.filter((id) => !nextNodes.has(id));
            const mounted = nodes.filter((node) => !previousNodes.has(node.id)).length;
            removed.forEach((id) => graph.removeNode(id));
            edgeIDs.filter((id) => !nextEdges.has(id)).forEach((id) => graph.removeEdge(id));
            nodes.forEach((node) => graph.addNode(node));
            edges.forEach((edge) => graph.addEdge(edge));
            const positions = Object.fromEntries(
                nodes.filter((node) => node.position).map((node) => [node.id, node.position!]),
            );
            if (Object.keys(positions).length) graph.setPositions(positions);
            if (churnListeners.length && (mounted || removed.length))
                churnListeners.forEach((listener) =>
                    listener({ mounted, unmounted: removed.length }),
                );
            nodeIDs = [...nextNodes];
            edgeIDs = [...nextEdges];
        },
        show: (id, visible) => {
            graph.show(id, visible);
        },
        select: (target) => {
            graph.select(target);
        },
        onNodeClick: graph.onNodeClick,
        onZoomBand: graph.onZoomBand,
        onChurn: (listener) => {
            churnListeners.push(listener);
            return () => {
                const index = churnListeners.indexOf(listener);
                if (index >= 0) churnListeners.splice(index, 1);
            };
        },
        destroy: () => {
            nodeIDs.forEach((id) => graph.removeNode(id));
            edgeIDs.forEach((id) => graph.removeEdge(id));
        },
    };
    return mountTerminalSink(sink, hooks);
};
