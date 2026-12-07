import { agentDomain } from '@spacegraphjs/agent';
import {
    VocabularyAdapter,
    type AdapterEdge,
    type AdapterModel,
    type AdapterNode,
    type AdapterPosition,
    type BandTemplate,
} from '@spacegraphjs/adapter';
import {
    addEdge,
    addNode,
    applyNodeBudget,
    diffKernels,
    Kernel,
    SessionKernel,
    SpatialIndex2D,
} from '@spacegraphjs/kernel';
import {
    createRenderClock,
    DEFAULT_THEME,
    type RenderEdge,
    type RenderModel,
    type RenderNode,
    type RenderTheme,
} from '@spacegraphjs/renderer';
import { rankedSearch } from '@spacegraphjs/search';
import {
    AccessibilityLayer,
    bindA11yFocus,
    createAnnouncer,
    createStatusStrip,
    formatTime,
    formatUsage,
    resolveLocale,
    usageFromNodes,
    type StatusOutcome,
    type UsageSummary,
} from 'spacegraphjs/a11y';
import { CommandRegistry, matchCommand, type Command } from 'spacegraphjs/commands';
import type { GraphViewData } from '@spacegraphjs/shared';
import {
    defaultTokens,
    themeFromDesignTokens,
    type DesignTokens,
} from '@spacegraphjs/shared/tokens';
import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { ScopeSimulation, solveNodeAreaDensity, type ScopeSpec } from 'spacegraphjs/layout';
import {
    edgePath,
    kindDescent,
    Navigation,
    Trail,
    type MinimapProjection,
} from 'spacegraphjs/navigation';
import { EventEmitter, type NodeSpec, type SpaceGraphEvents } from 'spacegraphjs';
import { HtmlNode } from 'spacegraphjs/nodes';
import { ScopedOverlay } from 'spacegraphjs/overlays';
import {
    graphWindowAction,
    graphWindowHTML,
    graphWindowTaskbarHTML,
    reduceGraphWindow,
    type GraphWindowBand,
    type GraphWindowState,
} from '../../../packages/window-manager/src/graph-window';
import {
    reduceTeam,
    teamPanelHTML,
    teamScopeStats,
    TEAM_EDGE_KINDS,
    type TeamAgent,
    type TeamLink,
    type TeamModel,
    type TeamState,
} from '../../../packages/domain/agent/src/team';
import {
    atlasModel,
    atlasStats,
    atlasTravel,
    reduceAtlas,
    sessionAtlasHTML,
    type AtlasEvent,
    type AtlasState,
} from '../../../packages/domain/agent/src/atlas';
import {
    tabPanelHTML,
    type ConversationTab,
    type TabModel,
} from '../../../packages/domain/agent/src/tabs';
import {
    foldableNodeHTML,
    innerWidgetEdgeID,
    innerWidgetNodeID,
    innerWidgetStats,
    reduceInnerWidgets,
    type InnerWidgetItem,
    type InnerWidgetModel,
    type InnerWidgetState,
} from '../../../packages/domain/agent/src/inner-widget';
import {
    densityPanelHTML,
    gatherLayout,
    internalEdgeCount,
    lassoFrame,
    lassoScope,
    lensScope,
    morphTarget,
    reduceDensity,
    type DensityEdge,
    type DensityNode,
    type DensityState,
    type DensityTool,
} from '../../../packages/domain/agent/src/density';
import {
    MODES as WEAVE_MODES,
    mountWeave,
    weaveFactsFrom,
    type Mode,
    type Weave,
} from '@spacegraphjs/weave';
import { innerPlacements } from 'spacegraphjs/inspect';
import { isEditableTarget } from 'spacegraphjs/utils';
import { createInstrumentKit, type InstrumentData, type InstrumentKit } from 'spacegraphjs/widgets';
import {
    mountReading,
    readingOrder,
    type ReadingController,
    type ReadingNode,
} from 'spacegraphjs/reading';
import { playRepresentationChanges } from 'spacegraphjs/representations';
import { checkQuality, type QualityReport } from 'spacegraphjs/quality';
import { DEFAULT_RUNG_IDS, representationChanges } from 'spacegraphjs/representations';
import { applyModelEmphasis, mappingFor } from 'spacegraphjs/salience';
import {
    mountTerminalA11y,
    mountTerminalCamera,
    mountTerminalPrompt,
    mountTerminalSink,
    playTerminalReplay,
    TERMINAL_LOD_BANDS,
    TERMINAL_MODES,
    TERMINAL_PALETTES,
    TERMINAL_PROFILES,
    terminalChapters,
    terminalDetailHTML,
    terminalDetailSize,
    terminalFidelity,
    terminalFidelityChange,
    playTerminalFidelity,
    terminalDiff,
    terminalExport,
    terminalGrid,
    terminalLink,
    terminalConsoleCommands,
    terminalContextMenu,
    terminalPalette,
    terminalRangeFromKey,
    terminalRangeKey,
    terminalAutoZoom,
    terminalBookmark,
    terminalDerived,
    terminalRegions,
    terminalLensFromKey,
    terminalLensIDs,
    terminalLensKey,
    terminalLODFor,
    terminalPresentationFromKey,
    terminalPresentationKey,
    terminalGrow,
    type TerminalGrowth,
    terminalLensRect,
    terminalLineHTML,
    terminalOrder,
    terminalPlace,
    terminalRangeIDs,
    terminalProfile,
    terminalReadingLens,
    terminalReplaySteps,
    terminalVisibleAt,
    type TerminalBookmark,
    type TerminalLensRect,
    type TerminalGrid,
    type TerminalLensTarget,
    type TerminalReadingScope,
    type TerminalSpan,
    type TerminalReplayHandle,
    type TerminalCameraController,
    type TerminalController,
    type TerminalDetail,
    type TerminalLine,
    type TerminalLineDiff,
    type TerminalMode,
    type TerminalOverlay,
    type TerminalPresentation,
    type TerminalPromptController,
    type TerminalRange,
    type TerminalSelector,
    type TerminalSink,
} from 'spacegraphjs/terminal';
import { parseDocument } from 'spacegraphjs/documents';
import { type ScaleSample } from 'spacegraphjs/zoom';
import {
    decodeAddress,
    detailKey,
    encodeAddress,
    isModuleList,
    isPolicyID,
    isProfileID,
    parseDetailKey,
    type Address,
    type ConsoleDetailMode,
} from './address';
import { agentIdentity } from './agent-status';
import { consoleModel } from './console-model';
import { exportURL, type SessionInfo } from './api';
import { edgeStyleForKind, type EdgeStyleSpec } from './edge-style';
import { attentionWeights, createScaleDomain, sampleForRung } from './attention';
import { calloutsFor, type Callout } from './callouts';
import { chapterCaptions, chapterFrames } from './chapters';
import { digestKernels, type Digest } from './digest';
import { focusDistances, focusLens, focusRingLens } from './focus';
import { filterCounts, matchesFilter, type MuteFilter } from './filters';
import { HistoryTracker } from './history';
import { instrumentsFor, tally, type Instruments } from './instruments';
import {
    LAYOUT_NAMES,
    LENS_COMMANDS,
    lensCompletions,
    LENS_HELP,
    parseLens,
    type LayoutName,
} from './lens';
import {
    COLUMN_NODE_THRESHOLD,
    FOCUS_DEPTHS,
    heuristicMode,
    MODE_SCOPES,
    MODE_SCOPE_LABELS,
    PORTAL_DEPTH,
    VIEW_MODES,
    type ModeContext,
    type ViewMode,
} from './modes';
import { bandForOctave, octaveFor, octaveSizeFor, sizeForOctave, type OctaveBand } from './octaves';
import { planDiff, planExplanation, planView } from './plan';
import {
    profileByID,
    PROFILES,
    scaleAt,
    supports,
    type Band,
    type Capabilities,
    type Profile as SurfaceProfile,
    type ProfileID,
} from 'pi-kit/durable';
import { provenanceFor } from './provenance';
import { sessionBrowser, type SessionSort } from './session-browser';
import { turnContext } from './context-model';
import {
    mountContextCanvas,
    type ContextCanvasHandle,
    type ContextCanvasSource,
} from './context-canvas';
import type { Health } from './api';
import { doctorModel } from './doctor';
import { opSummary, opTrace } from './op-trace';
import { sourceAt, sourceExplain, sourceText, sourceView } from 'pi-kit/durable';
import {
    button,
    buildScopes,
    createViewportController,
    dataText,
    DEFAULT_FIT_OPTIONS,
    downloadBlob,
    el,
    escapeHTML,
    row,
    TabRegistry,
    tabKernel,
    toneOf,
    type HudGeometry,
    type KernelOp,
    type ScopeEdge,
    type ScopeNode,
    type ViewState,
} from 'pi-kit';
import type { Feed } from 'pi-kit/durable';
import { localFeed } from 'pi-kit/durable';
import { replayFeed } from './replay';
import { isRung, RUNGS, rungEmphasis, type Rung, type RungSpec } from 'pi-kit/durable';
import { scenarioByID, scenarioOps, VIEW_NAMES, type ViewName } from 'pi-kit/durable';
import { buildScopeForest } from './scopes';

interface TrailEntry {
    id: string;
    label: string;
    view: ViewName;
}
import { shotById } from './shots';
import { storyByID, type Story } from './stories';
import { threadFrom, type ThreadStep } from './thread';
import { asOfFeed, replayModel, snapshotsOf } from './time-travel';

/** Zoom is a free camera control, independent of the explicit rung presets. */
const FREE_ZOOM = { min: 0.001, max: 1000 } as const;
/** Core layout hint: how much of the surface the node boxes should cover. */
const NODES_AREA_DENSITY = 0.34;
const DENSITY_STOPS = [
    { id: 'radial', at: 0 },
    { id: 'grid', at: 0.34 },
    { id: 'timeline', at: 0.7 },
] as const;
const MAX_NODE_SIZE = 512;
/** Eased reveal delay per band; reduced motion bypasses the morph entirely. */
const BAND_DELAY: Readonly<Record<string, number>> = {
    dot: 0,
    chip: 0.04,
    card: 0.08,
    panel: 0.12,
    monument: 0.16,
};
const scaledSize = (octave: number, scale: number): readonly [number, number] => {
    const [width, height] = sizeForOctave(octave);
    return [
        Math.min(MAX_NODE_SIZE, Math.round(width * scale)),
        Math.min(MAX_NODE_SIZE, Math.round(height * scale)),
    ];
};

type FlowNode = {
    readonly id: string;
    readonly kind: string;
    readonly width: number;
    readonly height: number;
    readonly turn?: string;
};
type FlowPack = 'rows' | 'column' | 'lanes';
const FLOW_RANK: Readonly<Record<string, number>> = {
    conversation: 0,
    run: 1,
    task: 2,
    boundary: 3,
    message: 4,
    action: 5,
    artifact: 6,
    state: 7,
    config: 8,
    pending: 9,
};
const flowRank = (node: FlowNode): number => FLOW_RANK[node.kind] ?? 10;

/** Flow along recorded edges; the pack chooses rows, one column or one lane per turn. */
const flowPositions = (
    nodes: readonly FlowNode[],
    edges: readonly { readonly source: string; readonly target: string }[],
    pack: FlowPack = 'rows',
): ReadonlyMap<string, { readonly x: number; readonly y: number; readonly z: number }> => {
    const byID = new Map(nodes.map((node) => [node.id, node] as const));
    const next = new Map<string, string[]>();
    for (const edge of edges) {
        const targets = next.get(edge.source) ?? [];
        if (!targets.includes(edge.target)) targets.push(edge.target);
        next.set(edge.source, targets);
    }
    const order: FlowNode[] = [];
    const seen = new Set<string>();
    const visit = (id: string): void => {
        if (seen.has(id)) return;
        seen.add(id);
        const node = byID.get(id);
        if (node) order.push(node);
        for (const target of next.get(id) ?? []) visit(target);
    };
    for (const node of [...nodes].sort((a, b) => flowRank(a) - flowRank(b))) visit(node.id);
    const gapX = 56;
    const gapY = 112;
    const positions = new Map<string, { x: number; y: number; z: number }>();
    if (pack === 'column') {
        let y = 0;
        for (const node of order) {
            positions.set(node.id, { x: 0, y: y + node.height / 2, z: 0 });
            y += node.height + gapY;
        }
    } else if (pack === 'lanes') {
        const lanes = [...new Set(order.map((node) => node.turn ?? node.id))];
        const laneWidth = Math.max(256, ...nodes.map((node) => node.width + gapX));
        const cursors = new Map<string, number>();
        for (const node of order) {
            const lane = node.turn ?? node.id;
            const y = cursors.get(lane) ?? 0;
            positions.set(node.id, {
                x: lanes.indexOf(lane) * laneWidth + node.width / 2,
                y: y + node.height / 2,
                z: 0,
            });
            cursors.set(lane, y + node.height + gapY);
        }
    } else {
        const rowWidth = Math.max(1600, ...nodes.map((node) => node.width * 1.4));
        let cursor = 0;
        let rowTop = 0;
        let rowHeight = 0;
        let forward = true;
        for (const node of order) {
            if (cursor > 0 && cursor + node.width > rowWidth) {
                cursor = 0;
                rowTop += rowHeight + gapY;
                rowHeight = 0;
                forward = !forward;
            }
            const left = forward ? cursor : rowWidth - cursor - node.width;
            positions.set(node.id, { x: left + node.width / 2, y: rowTop + node.height / 2, z: 0 });
            cursor += node.width + gapX;
            rowHeight = Math.max(rowHeight, node.height);
        }
    }
    const xs = [...positions.values()].map((point) => point.x);
    const ys = [...positions.values()].map((point) => point.y);
    const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
    return new Map(
        [...positions].map(
            ([id, point]) => [id, { x: point.x - centerX, y: point.y - centerY, z: 0 }] as const,
        ),
    );
};

const DURABLE_TOKENS: DesignTokens = {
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
        edgeMuted: '#31363d',
        selection: '#7cc4ff',
        ring: '#7cc4ff',
        canvasText: '#c7cdd5',
    },
};

const THEME: RenderTheme = themeFromDesignTokens(DURABLE_TOKENS, {
    defaults: { ...DEFAULT_THEME, fontSize: 15 },
});
const LIGHT_TOKENS: DesignTokens = {
    ...DURABLE_TOKENS,
    colors: {
        ...DURABLE_TOKENS.colors,
        background: '#f7f8fa',
        card: '#ffffff',
        muted: '#eef1f4',
        foreground: '#1c2128',
        mutedForeground: '#57606a',
        border: '#d0d7de',
        accent: '#0969da',
        success: '#1a7f37',
        warning: '#9a6700',
        destructive: '#cf222e',
        edge: '#8c959f',
        edgeMuted: '#d0d7de',
        selection: '#8250df',
        ring: '#8250df',
        canvasText: '#1c2128',
    },
};
const THEMES = {
    dark: THEME,
    light: themeFromDesignTokens(LIGHT_TOKENS, {
        defaults: { ...DEFAULT_THEME, fontSize: 15 },
    }),
} as const;
type ThemeMode = keyof typeof THEMES;
const TONE_ROLE: Readonly<Record<EdgeStyleSpec['tone'], keyof RenderTheme>> = {
    muted: 'edgeMuted',
    ink: 'edge',
    warning: 'warning',
    accent: 'accent',
    error: 'error',
    success: 'success',
};
const toneColor = (tone: EdgeStyleSpec['tone'], theme: RenderTheme): string =>
    String(theme[TONE_ROLE[tone]]);

/** Derived monitors follow failed committed lines, not a literal word in their text. */
const CONSOLE_MONITOR_FACET = 'status:failed';

const CONSOLE_GRID = terminalGrid({
    charWidth: 7.4,
    lineHeight: 18,
    gutter: 0,
    minWidth: 260,
    maxWidth: 720,
});

/** Renderer bands name scale, the terminal ladder names fidelity; map once at the sink boundary. */
const CONSOLE_BAND: Readonly<Record<string, string>> = {
    overview: 'dot',
    execution: 'card',
    detail: 'detail',
};

let motionPreference: 'auto' | 'on' | 'off' = 'auto';
const reducedMotion = (): boolean =>
    motionPreference === 'off' ||
    (motionPreference === 'auto' &&
        (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false));

type Importance = 'hero' | 'medium' | 'compact';

type DurableNode = AdapterNode & {
    readonly role?: string;
    readonly importance: Importance;
    readonly octave: number;
    readonly band: OctaveBand;
    readonly data?: Readonly<Record<string, unknown>>;
};

/** A compact line projection of a committed node set; host view state, not a fact. */
type LineView = {
    readonly id: string;
    readonly nodes: readonly string[];
    readonly label: string;
};

const VIEW_LABELS: Readonly<Record<ViewName, string>> = {
    graph: 'facts',
    tasks: 'owners',
    timeline: 'order',
    diff: 'delta',
    trace: 'spans',
    docs: 'documents',
    transcript: 'console',
    spine: 'spine',
};

const ATTENTION_MAPPING = mappingFor(['opacity', 'size', 'labelDensity'], {
    opacity: [0.78, 1],
    size: [1, 1.12],
    labelDensity: [0.6, 1],
});

const FACT_SAMPLE = sampleForRung(createScaleDomain(), 'fact');

const LAYOUT_STRATEGIES: Readonly<Record<LayoutName, NonNullable<ScopeSpec['strategy']>>> = {
    grid: 'grid',
    radial: 'force',
    timeline: 'tree',
    column: 'grid',
    lanes: 'tree',
};

const BUDGET_WEIGHTS: Readonly<Record<string, number>> = {
    conversation: 1000,
    run: 900,
    task: 700,
    boundary: 500,
    message: 300,
    action: 100,
    artifact: 50,
    state: 20,
    config: 10,
    pending: 10,
};

const sizeForNode = (node: DurableNode): readonly [number, number] => {
    const size = node.data?.['size'];
    if (
        Array.isArray(size) &&
        size.length === 2 &&
        typeof size[0] === 'number' &&
        typeof size[1] === 'number'
    )
        return [size[0], size[1]];
    return octaveSizeFor(node, FACT_SAMPLE);
};

const GLOSSARY: Readonly<Record<string, string>> = {
    conversation: 'A durable conversation: one owner of its transcript and documents.',
    entry: 'An immutable transcript event committed to storage.',
    commit: 'One atomic durable write; every node here comes from a commit.',
    doc: 'A built-in document such as pi.live, pi.inbox or pi.usage.',
    task: 'A durable state machine that can be asleep, waiting or running.',
    fork: 'A new conversation starting at an existing entry.',
    signal: 'A typed value delivered to a sleeping task to wake it.',
};

const TASK_KINDS = new Set(['conversation', 'run', 'task', 'pending']);
const TIMELINE_KINDS = new Set(['conversation', 'run', 'message', 'boundary', 'state', 'action']);
const TRANSCRIPT_KINDS = new Set(['message', 'boundary', 'state', 'action']);
/** Only recorded hierarchy forms a subgraph; order and signal edges never become groups. */
const HIERARCHY = new Set(['contains', 'owns', 'delegates', 'fork', 'forkedFrom']);
const GROUP_KIND: Readonly<Record<string, string>> = {
    contains: 'owner',
    owns: 'owner',
    delegates: 'delegate',
    fork: 'fork',
    forkedFrom: 'fork',
    'sleeps-on': 'signal',
    'waiting.on': 'signal',
};

type DurableGroup = {
    readonly id: string;
    readonly members: readonly string[];
    readonly counts: Readonly<Record<string, number>>;
    readonly kind: string;
};

/** One caption authority for subgraph frames and their member detail at territory. */
const groupDetail = (group: DurableGroup): string =>
    ['task', 'fork']
        .filter((kind) => group.counts[kind]! > 0)
        .map((kind) => `${kind} ${group.counts[kind]}`)
        .join(' · ');

/** Build a filter that keeps only the last user message, last assistant message, and tools between them. */
const makeFocusFilter = (lines: readonly TerminalLine[]): ((line: TerminalLine) => boolean) => {
    const userIDs: string[] = [];
    const assistantIDs: string[] = [];
    for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (line.role === 'user' && userIDs.length === 0) userIDs.push(line.id);
        if (line.role === 'assistant' && assistantIDs.length === 0) assistantIDs.push(line.id);
        if (userIDs.length && assistantIDs.length) break;
    }
    const lastUserID = userIDs[0];
    const lastAssistantID = assistantIDs[0];
    if (!lastUserID || !lastAssistantID) return () => true;
    const startIdx = Math.min(
        lines.findIndex((l) => l.id === lastUserID),
        lines.findIndex((l) => l.id === lastAssistantID),
    );
    const endIdx = Math.max(
        lines.findIndex((l) => l.id === lastUserID),
        lines.findIndex((l) => l.id === lastAssistantID),
    );
    const allowedIDs = new Set(
        lines
            .slice(startIdx, endIdx + 1)
            .filter(
                (l) =>
                    l.role === 'user' ||
                    l.role === 'assistant' ||
                    l.kind === 'tool' ||
                    l.kind === 'boundary',
            )
            .map((l) => l.id),
    );
    return (line: TerminalLine) => allowedIDs.has(line.id);
};

/** Emits recorded subgraphs as frames; the adapter still owns member parenting and counts. */
class DurableAdapter extends VocabularyAdapter<DurableNode> {
    readonly #groups: () => readonly DurableGroup[];
    readonly #active: () => ReadonlySet<string>;

    constructor(
        vocabulary: ConstructorParameters<typeof VocabularyAdapter<DurableNode>>[0],
        config: ConstructorParameters<typeof VocabularyAdapter<DurableNode>>[1],
        groups: () => readonly DurableGroup[],
        active: () => ReadonlySet<string>,
    ) {
        super(vocabulary, config);
        this.#groups = groups;
        this.#active = active;
    }

    override buildBands(
        model: AdapterModel<DurableNode, AdapterEdge>,
        _level: string,
        positions: ReadonlyMap<string, AdapterPosition>,
        renderBand: BandTemplate<DurableNode>,
        visible: ReadonlySet<string>,
    ): RenderNode[] {
        const byID = new Map(model.nodes.map((node) => [node.id, node]));
        const active = this.#active();
        return this.#groups()
            .filter((group) => active.has(group.id))
            .flatMap((group) => {
                const box = this.bandBox(model, group.members, positions, visible);
                const source = byID.get(group.id);
                if (!box || !source) return [];
                const width = Math.round(box.max.x - box.min.x);
                const height = Math.round(box.max.y - box.min.y);
                const frame: DurableNode = {
                    id: `band:${group.id}`,
                    kind: 'band',
                    label: source.label,
                    status: '',
                    importance: 'compact',
                    octave: 0,
                    band: 'chip',
                    data: { members: group.members, counts: groupDetail(group), kind: group.kind },
                };
                return [
                    {
                        id: frame.id,
                        kind: 'band',
                        label: frame.label,
                        shape: 'group',
                        position: [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, 0],
                        size: [width, height, 0],
                        data: {
                            members: [...group.members],
                            cluster: group.id,
                            counts: groupDetail(group),
                            kind: group.kind,
                        },
                        html: renderBand(frame, group.members.length, box),
                    },
                ];
            });
    }
}

const NODE_LABELS: Readonly<Record<string, string>> = {
    'pi.usage': 'Usage',
    'pi.agent': 'Agent',
    'pi.provider': 'Provider',
    'pi.live': 'Live state',
    'pi.settings': 'Settings',
    'pi.env': 'Environment',
    'pi.extension': 'Extension',
    'pi.instructions': 'Instructions',
    'pi.error': 'Error',
    'pi.trace': 'Agent events',
    'app.todos': 'Host todos',
};

const EDGE_LABELS: Readonly<Record<string, string>> = {
    orders: 'order',
    owns: 'owns',
    contains: 'contains',
    writes: 'writes',
    references: 'references',
    'waiting.on': 'waits on',
    'sleeps-on': 'sleeps on',
    delegates: 'delegates',
    retry: 'retry',
    checkpoint: 'checkpoint',
    fork: 'fork',
    forkedFrom: 'forked from',
};

const short = (value: string, max = 96): string =>
    value.length > max ? `${value.slice(0, max)}…` : value;

type LabelledNode = {
    readonly kind: string;
    readonly label: string;
    readonly status?: string;
    readonly data?: Readonly<Record<string, unknown>>;
};
const labelForNode = (node: LabelledNode): string => {
    if (node.kind === 'task' && node.data?.['kind'] === 'durable.approval')
        return `Approval task ${String(node.data['taskId'] ?? '')}`.trim();
    if (node.kind === 'message' || node.kind === 'action') {
        const tool = node.data?.['toolName'];
        const committed = dataText(node) || (typeof tool === 'string' ? `${tool}()` : '');
        if (committed) return short(committed, 48);
    }
    const known =
        NODE_LABELS[node.label] ??
        Object.entries(NODE_LABELS).find(([key]) => node.label.startsWith(key))?.[1];
    return known ?? node.label;
};

const summaryForNode = (node: DurableNode, locale?: string): string => {
    const parts: string[] = [];
    const text = dataText(node);
    if (text) parts.push(short(text));
    const diff = node.data?.['diff'];
    if (typeof diff === 'string') parts.push(diff);
    const trace = node.data?.['trace'];
    if (typeof trace === 'string') parts.push(`span ${short(trace, 64)}`);
    const role = node.data?.['role'];
    if (typeof role === 'string' && role !== node.kind) parts.push(role);
    if (node.status) parts.push(node.status);
    const signals = node.data?.['signals'];
    if (typeof signals === 'string' && signals) parts.push(`signal: ${signals}`);
    const until = node.data?.['until'];
    if (typeof until === 'number') parts.push(`wakes ${formatTime(until, locale)}`);
    const toolName = node.data?.['toolName'];
    if (typeof toolName === 'string') parts.push(`tool ${toolName}`);
    if (node.data?.['head'] !== undefined) parts.push(`head ${String(node.data['head'])}`);
    if (node.data?.['deferred'] === true) parts.push('deferred');
    const error = node.data?.['error'];
    if (typeof error === 'string') parts.push(`error ${error}`);
    const recovery = node.data?.['recovery'];
    if (typeof recovery === 'string') parts.push(`recovery ${short(recovery, 56)}`);
    const workshop = node.data?.['workshop'];
    if (typeof workshop === 'string') parts.push(workshop);
    return parts.join(' · ');
};

const NODE_GLYPHS: Readonly<Record<string, string>> = {
    conversation: '▤',
    run: '⟳',
    message: '✎',
    action: '⚒',
    task: '◫',
    boundary: '⌁',
    pending: '⋯',
    artifact: '▧',
    config: '⚙',
    state: '◌',
    band: '▭',
};

const cardTemplate = (
    node: DurableNode,
    locale?: string,
    relations?: ReadonlyMap<string, number>,
): string => {
    const detail = typeof node.data?.['detail'] === 'string' ? String(node.data['detail']) : '';
    const summary = summaryForNode(node, locale);
    const status = node.status ? `<span class="card-status">${escapeHTML(node.status)}</span>` : '';
    const diff = typeof node.data?.['diff'] === 'string' ? String(node.data['diff']) : '';
    const encoded = node.data?.['image'];
    const image =
        typeof encoded === 'string' && /^[A-Za-z0-9+/=]+$/.test(encoded)
            ? `<img class="card-image" alt="committed image artifact" src="data:image/png;base64,${encoded}" />`
            : '';
    const attention =
        typeof node.data?.['attention'] === 'number' ? node.data['attention'].toFixed(2) : '0.50';
    const workshop = typeof node.data?.['workshop'] === 'string' ? node.data['workshop'] : '';
    const label = labelForNode(node);
    const shortLabel = label.split(/\s+/)[0] ?? label;
    const glyph = NODE_GLYPHS[node.kind] ?? '·';
    const current = node.data?.['current'] === true;
    const relationText = relations
        ? [...relations]
              .sort((left, right) => right[1] - left[1])
              .map(([kind, count]) => `${EDGE_LABELS[kind] ?? kind} ×${count}`)
              .join(' · ')
        : '';
    const dot = node.status
        ? `<span class="card-status-dot" data-tone="${toneOf(node.kind, node.status)}" aria-hidden="true"></span>`
        : '';
    const name = `${label}${summary ? ` — ${summary}` : ''}${current ? ' · current' : ''}`;
    const band = node.band;
    // Show more info at each band level
    const showSummary = band !== 'dot' && band !== 'chip';
    const showRelations = band === 'panel' || band === 'monument';
    const showDetail = band === 'monument' && detail;
    return `<div class="durable-card ${node.importance} band-${band}" tabindex="-1" data-kind="${escapeHTML(node.kind)}" data-status="${escapeHTML(node.status)}" data-importance="${node.importance}" data-attention="${attention}" data-octave="${node.octave.toFixed(2)}" data-band="${band}" data-current="${current}"${node.data?.['muted'] ? ' data-muted="true"' : ''}${node.data?.['pulse'] ? ' data-pulse="true"' : ''} aria-label="${escapeHTML(name)}" title="${escapeHTML(name)}"${workshop ? ` data-workshop="${escapeHTML(workshop)}"` : ''}${diff ? ` data-diff="${diff}"` : ''}>${dot}${workshop ? `<span class="card-workshop">[${escapeHTML(workshop)}]</span>` : ''}<span class="card-short" aria-hidden="true">${escapeHTML(shortLabel)}</span>${current ? '<span class="card-current" aria-hidden="true">here</span>' : ''}<span class="card-label"><span class="card-glyph" aria-hidden="true">${glyph}</span>${escapeHTML(label)}${status}</span>${showSummary && summary ? `<span class="card-summary">${escapeHTML(summary)}</span>` : ''}${showRelations && relationText ? `<span class="card-relations">${escapeHTML(relationText)}</span>` : ''}${showDetail && detail ? `<span class="card-detail">${escapeHTML(detail)}</span>` : ''}${image}</div>`;
};

/** One committed kernel, different captions per landmark: zoom changes detail, never facts. */
const detailFor = (
    rung: Rung,
    node: ScopeNode,
    counts: ReadonlyMap<string, number>,
    step: number,
    steps: number,
    group: DurableGroup | undefined,
): string => {
    if (rung === 'cosmos') return '';
    if (rung === 'territory') {
        if (!group) return '';
        const detail = groupDetail(group);
        return `in ${group.id.split(':').pop()} · ${group.members.length}${detail ? ` · ${detail}` : ''}`;
    }
    if (rung === 'passage') return step >= 0 ? `step ${step + 1}/${steps}` : '';
    if (rung === 'grain') {
        const data = node.data ?? {};
        return ['doc', 'source', 'head', 'deferred', 'durationMs']
            .filter((key) => data[key] !== undefined)
            .map((key) => `${key} ${String(data[key])}`)
            .join(' · ');
    }
    const members = group?.members.length;
    const kinds = [...counts]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([kind, count]) => `${kind} ×${count}`);
    return [members ? `${members} recorded facts` : '', ...kinds].filter(Boolean).join(' · ');
};

export class DurableHost {
    readonly renderer = new SpaceGraphRenderer();
    readonly viewOps = createViewportController(this.renderer, FREE_ZOOM);
    readonly registry: TabRegistry;
    /** Set by the client so a verb aimed at the hidden graph leaves the fractal view first. */
    onFractalExit?: () => void;
    readonly #announcer = createAnnouncer(el('announcer'));
    readonly #assertiveAnnouncer = createAnnouncer(el('assertive-announcer'));
    #assertiveRegion: HTMLElement | undefined;
    readonly #statusStrip = createStatusStrip(el('status-outcomes'));
    #groups: readonly DurableGroup[] = [];
    readonly #adapter = new DurableAdapter(
        {
            cardRoles: [
                'run',
                'message',
                'user',
                'assistant',
                'action',
                'conversation',
                'task',
                'boundary',
                'pending',
                'artifact',
                'config',
                'state',
            ],
            structuralKinds: ['conversation', 'run'],
            roleOf: (node) => node.role ?? node.kind,
            statusMap: {
                pending: 'warning',
                sleeping: 'warning',
                waiting: 'warning',
                active: 'running',
                streaming: 'running',
                running: 'running',
                failed: 'error',
                aborted: 'error',
                complete: 'success',
                settled: 'success',
                done: 'success',
            },
            extraNodeData: (node) => ({
                text: dataText(node),
                duration: node.data?.['durationMs'] ?? null,
                importance: node.importance,
                band: node.band,
                muted: node.data?.['muted'] === true,
                style: {
                    width: `${sizeForNode(node)[0]}px`,
                    height: `${sizeForNode(node)[1]}px`,
                },
            }),
            extraEdgeData: (edge) => {
                const style = edgeStyleForKind(edge.kind);
                const theme = THEMES[this.#theme];
                const color = style.tone === 'muted' ? theme.edge : toneColor(style.tone, theme);
                return {
                    label: style.caption
                        ? `${style.directed ? '→ ' : ''}${style.glyph} ${EDGE_LABELS[edge.kind] ?? edge.kind}`
                        : undefined,
                    style: style.style,
                    confidence: style.confidence,
                    directed: style.directed,
                    emphasis: style.emphasis,
                    data: {
                        edgeTone: style.tone,
                        color,
                        ...(style.directed
                            ? {
                                  arrowhead: 'target',
                                  arrowheadInset: 200,
                                  arrowheadSize: 10,
                                  arrowheadColor: color,
                              }
                            : {}),
                    },
                };
            },
        },
        {
            bands: true,
            nodeSizeFn: sizeForNode,
            renderCardTemplate: (node) =>
                cardTemplate(node, this.#locale, this.#relations.get(node.id)),
            renderBandTemplate: (node, count) => {
                const counts = node.data?.['counts'];
                const detail = typeof counts === 'string' && counts ? ` · ${counts}` : '';
                const kind = node.data?.['kind'];
                const groupKind = typeof kind === 'string' ? kind : 'thread';
                return `<div class="durable-band" data-group="${escapeHTML(node.id.slice(5))}" data-group-kind="${escapeHTML(groupKind)}"><span>${escapeHTML(node.label)} · ${count}${escapeHTML(detail)}</span></div>`;
            },
        },
        () => this.#groups,
        () => this.#activeGroups,
    );
    #status: {
        readonly provider: string;
        readonly storage: string;
        readonly tasks: number;
        readonly contextWindow?: number;
    } = {
        provider: 'local feed',
        storage: 'fixture',
        tasks: 0,
        contextWindow: undefined,
    };
    #viewName: ViewName = 'transcript';
    #profile: SurfaceProfile = profileByID('studio');
    #modules: readonly string[] = [];
    #consolePolicyID = 'logs';
    #capabilities: Capabilities = {};
    #theme: ThemeMode = 'dark';
    #rung: Rung = 'fact';
    #layoutName: LayoutName = 'grid';
    #asOf: number | undefined;
    readonly #scale = createScaleDomain();
    readonly #consoleScale = createScaleDomain();
    get #sample(): ScaleSample {
        return sampleForRung(this.#scale, this.#rung);
    }
    #attention: ReadonlyMap<string, number> = new Map();
    #baseModel: RenderModel | undefined;
    #model: RenderModel | undefined;
    #motionToken = 0;
    #ready = false;
    #offline = false;
    #fitted = false;
    #shot: string | undefined;
    #story: Story | undefined;
    #feedID = '';
    readonly #history = new HistoryTracker();
    #trailState: readonly TrailEntry[] = [];
    #trailForwardState: readonly TrailEntry[] = [];
    #threadHead: string | undefined;
    #thread: readonly ThreadStep[] = [];
    #threadPrior: Address | undefined;
    #focusNeighbours: ReadonlySet<string> | undefined;
    #focusPrior: string | undefined;
    #focusDepth = 0;
    #scope: 'all' | 'turn' | 'group' | 'focus' = 'all';
    #modeIndex = 0;
    #focusInspectorOn = true;
    #pinnedID: string | undefined;
    #comparePrior: ViewName | undefined;
    #chapter = -1;
    #filter: MuteFilter = { kinds: [], statuses: [] };
    #pulseID: string | undefined;
    #ticker: readonly string[] = [];
    #callouts: readonly Callout[] = [];
    #seed: string;
    #presented: { readonly nodes: readonly ScopeNode[]; readonly edges: readonly ScopeEdge[] } = {
        nodes: [],
        edges: [],
    };
    #positions: ReadonlyMap<
        string,
        { readonly x: number; readonly y: number; readonly z: number }
    > = new Map();
    #relations: ReadonlyMap<string, ReadonlyMap<string, number>> = new Map();
    #overviewProjection: MinimapProjection | undefined;
    #omitted = 0;
    #density: { readonly scale: number; readonly measured: number; readonly target: number } = {
        scale: 1,
        measured: 0,
        target: NODES_AREA_DENSITY,
    };
    #readerController: ReadingController | undefined;
    #consoleReadingController: ReadingController | undefined;
    #terminalController: TerminalController | undefined;
    #terminalCamera: TerminalCameraController | undefined;
    #replay: TerminalReplayHandle | undefined;
    #replayPending = false;
    #consoleCompare = false;
    #diffControllers: readonly TerminalController[] | undefined;
    #consoleFramed = false;
    #consoleFramedZoom: number | undefined;
    #emptyFocused = false;
    #detailMode: 'inline' | 'popup' | 'rail' = 'inline';
    #consoleSelector: TerminalSelector = {};
    #consolePresentation: TerminalPresentation = {};
    #expandedLine: string | undefined;
    #focusMode = false;
    #contextCanvas: ContextCanvasHandle | undefined;
    #health: Health | undefined;
    #doctorTrigger: HTMLElement | undefined;
    #doctorOpen = false;
    #locale: string | undefined;
    #growChipClick = false;
    readonly #overlays = new Map<'menu' | 'reading' | 'help' | 'modes' | 'lens', ScopedOverlay>();
    #overlayPins = new Set<'graph' | 'tasks' | 'timeline' | 'diff' | 'trace' | 'docs' | 'spine'>();
    #commandValue = '';
    #terminalPrompt: TerminalPromptController | undefined;
    #matchIndex = 0;
    #monitorEnabled = false;
    #consoleKit: InstrumentKit | undefined;
    #lensTrail = new Trail({ maxDepth: 20 });
    #bookmarks = new Map<string, TerminalBookmark>();
    #consoleGrid: TerminalGrid = CONSOLE_GRID;
    #regionsEnabled = false;
    #consoleLOD = 'card';
    #lodOverride: string | undefined;
    #growth: TerminalGrowth | undefined;
    #views = new Map<string, LineView>();
    #lensAutoOpen = false;
    #labs: boolean;
    #windowState = new Map<string, GraphWindowState>();
    #windowMax = false;
    #hudTrigger: HTMLElement | undefined;
    #contextCanvasTrigger: HTMLElement | undefined;
    readonly #changeListeners = new Set<() => void>();
    readonly #selectionListeners = new Set<(id: string) => void>();
    #innerFolded = new Map<string, boolean>();
    #expandedLines = new Set<string>();
    #focusLensLine: string | undefined;
    #teamEnabled = false;
    #teamState: TeamState = { active: '', scope: [], log: [] };
    #teamAgentTabs = new Map<string, string>();
    #densityState: DensityState = {
        tool: 'off',
        pinned: false,
        selection: [],
        zoom: 1,
        layout: 'grid',
    };
    #atlasEnabled = false;
    #atlasState: AtlasState = { total: 1, prefix: 1, playing: false };
    #atlasHandle: TerminalReplayHandle | undefined;
    #atlasEventsCache: readonly AtlasEvent[] = [];
    #atlasScrubbing = false;
    #tabsEnabled = false;
    #weaveEnabled = false;
    #weaveHandle: Weave | undefined;
    #weaveInit: { readonly mode?: Mode; readonly selection?: string; readonly query?: string } = {};
    #mixedEnabled = false;
    #mixedRenderer: SpaceGraphRenderer | undefined;
    #mixedViewport: { zoom: number; center: [number, number, number] } | undefined;
    #tabPanelModel: TabModel = { tabs: [], active: '' };
    #tabDiffOpen = false;
    #tabPrefix = new Map<string, number>();
    #consoleFloor: string | undefined;
    #consoleModel: RenderModel = { nodes: [], edges: [] };
    #a11yLayer: AccessibilityLayer | undefined;
    #a11yEvents = new EventEmitter<SpaceGraphEvents>();
    #unbindA11yFocus: (() => void) | undefined;
    #mutedEdges = 0;
    #activeGroups = new Set<string>();
    #scopeKey = '';
    #scopes: ReturnType<typeof buildScopes> | undefined;
    #laneNames: readonly string[] = [];
    #axisNames: readonly string[] = [];
    #edgeLabels: readonly string[] = [];
    readonly #simulation = new ScopeSimulation({
        instant: true,
        layout: { seed: 7, strategy: 'grid', gap: 100, depthStep: 90, nodePadding: 8 },
    });

    onFork: (() => Promise<boolean>) | undefined;
    onAbort: (() => Promise<boolean>) | undefined;
    onNew: (() => Promise<boolean>) | undefined;
    onOpenSession: ((id: string) => Promise<boolean>) | undefined;
    onRenameSession: ((id: string, name: string) => Promise<boolean>) | undefined;
    onArchiveSession: ((id: string, archive: boolean) => Promise<boolean>) | undefined;
    onDeleteSession: ((id: string) => Promise<boolean>) | undefined;
    onToggleWatched: ((id: string, watched: boolean) => Promise<boolean>) | undefined;
    onCloseTab: ((id: string) => boolean) | undefined;
    onScrub: ((seq?: number) => void) | undefined;
    #sessions: readonly SessionInfo[] = [];
    #sessionsLoading = false;
    #sessionQuery = '';
    #sessionSort: SessionSort = 'recent';
    #sessionWatchedOnly = false;
    lensHistorySource: (() => readonly string[]) | undefined;

    constructor(
        registry: TabRegistry,
        offline = false,
        shot?: string,
        seed = 'fixed',
        rung?: Rung,
        labs = false,
    ) {
        this.registry = registry;
        this.#offline = offline;
        this.#shot = shot;
        this.#seed = seed;
        this.#rung = rung && isRung(rung) ? rung : this.#rung;
        this.#labs = labs;
        this.#theme = document.documentElement.dataset['theme'] === 'light' ? 'light' : 'dark';
        try {
            const saved: unknown = JSON.parse(
                localStorage.getItem('pi-durable:expanded-lines') ?? '[]',
            );
            if (Array.isArray(saved))
                this.#expandedLines = new Set(saved.filter((id) => typeof id === 'string'));
        } catch {
            this.#expandedLines = new Set();
        }
    }

    #persistExpandedLines(): void {
        try {
            localStorage.setItem(
                'pi-durable:expanded-lines',
                JSON.stringify([...this.#expandedLines]),
            );
        } catch {
            // Persistence is a convenience; the fold still applies for this session.
        }
    }

    #isLineExpanded(lineId: string): boolean {
        return this.#expandedLines.has(lineId) || this.#expandedLine === lineId;
    }

    async mount(container: HTMLElement): Promise<void> {
        await this.renderer.mount(container, { theme: THEMES[this.#theme], projection: '2d' });
        el('stage').dataset['loading'] = 'true';
        this.renderProfileBadge();
        this.#consoleLOD = terminalLODFor(
            this.#scale.normalizedAt(this.renderer.getViewport().zoom),
        );
        this.renderer.on('nodeClick', ({ id }) => {
            if (id.startsWith('grow-')) return;
            if (this.#viewName !== 'transcript') this.focus(id);
        });
        this.renderer.on('nodeDoubleClick', ({ id }) => this.toggleFocusLens(id));
        this.renderer.on('viewportChange', ({ zoom, center }) => {
            this.patchView({ camera: { zoom, center } });
            // LOD is now manual; auto-mode is opt-in via consoleLOD('auto')
            if (this.#viewName === 'transcript') {
                this.#applyConsoleFidelity();
            }
            this.regrade();
            this.renderOverview();
            if (this.hudActive()) this.#placeHud();
            this.#syncFocusChrome();
        });
        this.renderer.on('bandChange', ({ band }) => this.patchView({ band }));
        this.#bindTouchGestures();
        for (const type of ['pointerdown', 'pointerup', 'click'] as const)
            el('canvas').addEventListener(
                type,
                (event) => {
                    const target = event.target as HTMLElement;
                    const chip = target.closest<HTMLElement>('[data-grow-id]');
                    const close = target.closest('.sg-grow-close');
                    if (!chip?.dataset['growId'] && !close) return;
                    event.stopPropagation();
                    if (type !== 'pointerdown') return;
                    this.#growChipClick = true;
                    setTimeout(() => {
                        this.#growChipClick = false;
                    }, 0);
                    if (chip?.dataset['growId']) {
                        this.setView('graph');
                        this.reveal(chip.dataset['growId']);
                    } else this.consoleGrow();
                },
                true,
            );
        el('canvas').addEventListener(
            'pointerdown',
            (event) => {
                const action = (event.target as HTMLElement).closest<HTMLElement>(
                    '[data-view-action="unfold"]',
                );
                if (!action?.dataset['viewId']) return;
                event.preventDefault();
                event.stopPropagation();
                this.unview(action.dataset['viewId']);
            },
            true,
        );
        el('canvas').addEventListener('pointerdown', (event) => {
            const target = event.target as HTMLElement;
            const action = target.closest<HTMLElement>('[data-gw-action]');
            if (action?.dataset['gwAction']) {
                event.stopPropagation();
                this.#windowAction(action.dataset['gwAction'], action.dataset['gwWindow'] ?? '');
                return;
            }
            const inner = target.closest<HTMLElement>('[data-inner-action]');
            if (inner?.dataset['innerAction']) {
                event.stopPropagation();
                this.#innerAction(inner.dataset['innerAction']);
                return;
            }
        });
        el('canvas').addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            const target = event.target as HTMLElement;
            const windowAction = target.closest<HTMLElement>('[data-gw-action]');
            if (windowAction?.dataset['gwAction']) {
                event.preventDefault();
                const windowID =
                    windowAction.dataset['gwWindow'] ??
                    windowAction.closest<HTMLElement>('[data-node-id]')?.dataset['nodeId'] ??
                    '';
                this.#windowAction(windowAction.dataset['gwAction'], windowID);
                return;
            }
            const growChip = target.closest<HTMLElement>('[data-grow-id]');
            if (growChip?.dataset['growId']) {
                event.preventDefault();
                this.setView('graph');
                this.reveal(growChip.dataset['growId']);
                return;
            }
            if (target.closest('.sg-grow-close')) {
                event.preventDefault();
                this.consoleGrow();
                return;
            }
            const inner = target.closest<HTMLElement>('[data-inner-action]');
            if (inner?.dataset['innerAction']) {
                event.preventDefault();
                this.#innerAction(inner.dataset['innerAction']);
            }
        });
        el('canvas').addEventListener('keydown', (event) => {
            if (event.key !== 'f') return;
            const target = event.target as HTMLElement;
            if (target.closest('input, textarea, [contenteditable]')) return;
            event.preventDefault();
            this.toggleFocusMode();
        });
        if (this.#labs) {
            this.#mountLabTaskbar();
            this.#mountLabTeam();
            this.#mountLabAtlas();
            this.#mountLabTabs();
            this.#mountLabWeave();
        }
        this.renderGlossary();
        this.renderLegend();
        this.renderRungs();
        this.bindChrome();
        // #ready will be set to true by the client after its bindChrome() completes
        if (this.#pendingTheme !== null) {
            this.renderer.setTheme(THEMES[this.#pendingTheme]);
            this.#pendingTheme = null;
        }
        this.refresh();
        this.#recordHistory();
        this.viewOps.fit(undefined, DEFAULT_FIT_OPTIONS);
        this.#recordTrail('rung:' + this.#rung, this.#rung, this.#viewName);
        this.#recordTrail('layout:' + this.#layoutName, this.#layoutName, this.#viewName);
    }

    ready(): boolean {
        return this.#ready;
    }

    /** Called by the client after its bindChrome() completes. */
    markReady(): void {
        this.#ready = true;
        if (this.#pendingTheme !== null) {
            this.renderer.setTheme(THEMES[this.#pendingTheme]);
            this.#pendingTheme = null;
        }
        this.refresh();
        this.#recordHistory();
        this.viewOps.fit(undefined, DEFAULT_FIT_OPTIONS);
    }

    onKernelChange(listener: () => void): () => void {
        this.#changeListeners.add(listener);
        return () => this.#changeListeners.delete(listener);
    }

    onSelection(listener: (id: string) => void): () => void {
        this.#selectionListeners.add(listener);
        return () => this.#selectionListeners.delete(listener);
    }

    enableLabs(): boolean {
        if (this.#labs) return false;
        this.#labs = true;
        if (this.#ready) {
            if (!document.getElementById('lab-taskbar')) this.#mountLabTaskbar();
            if (!document.getElementById('lab-team')) this.#mountLabTeam();
            if (!document.getElementById('lab-atlas')) this.#mountLabAtlas();
            if (!document.getElementById('lab-tabs')) this.#mountLabTabs();
            if (!document.getElementById('lab-weave')) this.#mountLabWeave();
            this.refresh();
        }
        this.announce('Labs on');
        return true;
    }

    setCapabilities(next: Capabilities): void {
        this.#capabilities = next;
        if (!this.#supportsProfile(this.#profile, next)) {
            const missing = [
                ...new Set(this.#profile.modules.flatMap((module) => module.capabilities)),
            ].filter((capability) => next[capability] !== true);
            this.setProfile('chat');
            this.announce(`Profile lowered to chat — ${missing.join(', ')} unavailable`, {
                tone: 'warn',
            });
        }
        this.renderProfileBadge();
    }

    #supportsProfile(profile: SurfaceProfile, capabilities: Capabilities): boolean {
        return (
            Object.keys(capabilities).length === 0 ||
            profile.modules.every((module) => supports(module, capabilities))
        );
    }

    capabilities(): Capabilities {
        return this.#capabilities;
    }

    theme(): ThemeMode {
        return this.#theme;
    }

    #pendingTheme: ThemeMode | null = null;

    toggleTheme(): ThemeMode {
        this.#theme = this.#theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset['theme'] = this.#theme;
        localStorage.setItem('theme', this.#theme);
        if (this.#ready) {
            this.renderer.setTheme(THEMES[this.#theme]);
        } else {
            this.#pendingTheme = this.#theme;
        }
        this.announce(`${this.#theme} theme`);
        return this.#theme;
    }

    #surveyEnabled = true;

    setPreference(key: string, value: string, announce = true): void {
        if (key === 'density') {
            if (['comfortable', 'compact', 'dense'].includes(value))
                el('app').dataset['density'] = value === 'comfortable' ? '' : value;
        } else if (key === 'rung' && isRung(value)) {
            this.setRung(value);
        } else if (key === 'tail') {
            this.patchView({ hudFollow: value !== 'off' });
        } else if (key === 'motion' && ['auto', 'on', 'off'].includes(value)) {
            motionPreference = value as 'auto' | 'on' | 'off';
            document.documentElement.dataset['motion'] = value === 'off' ? 'reduce' : 'auto';
        } else if (key === 'lens') {
            this.#lensAutoOpen = value === 'on';
        } else if (key === 'survey') {
            this.#surveyEnabled = value === 'on';
            el('survey').hidden = !this.#surveyEnabled;
            if (this.#surveyEnabled) this.renderOverview();
        }
        if (announce) this.announce(`Preference ${key}: ${value}`, { key: 'preference' });
    }

    preferences(): Record<string, string> {
        return {
            theme: this.#theme,
            density: el('app').dataset['density'] || 'comfortable',
            rung: this.#rung,
            tail: this.registry.active()?.view.hudFollow === false ? 'off' : 'on',
            motion: motionPreference,
            lens: this.#lensAutoOpen ? 'on' : 'off',
            survey: this.#surveyEnabled ? 'on' : 'off',
        };
    }

    offline(): boolean {
        return this.#offline;
    }

    setStatus(status: {
        readonly provider: string;
        readonly storage: string;
        readonly tasks: number;
        readonly contextWindow?: number;
    }): void {
        this.#status = status;
        this.renderStatus();
    }

    loadFeed(feed: Feed): void {
        for (const entry of feed.tabs) this.registry.add(entry.id, entry.ops);
        this.registry.setActive(feed.active);
        this.refresh();
    }

    consume(conversationID: string, op: KernelOp): void {
        const isNew = !this.registry.get(conversationID);
        this.registry.append(conversationID, op, Date.now());
        if (op.op === 'add-node') {
            this.#pulseID = op.node.id;
            this.#ticker = [`${op.node.kind} · ${op.node.label}`, ...this.#ticker].slice(0, 6);
        }
        if (isNew) this.renderTabs();
        if (this.registry.activeID() === conversationID) this.refresh();
        this.#changeListeners.forEach((listener) => listener());
    }

    setTab(id: string): boolean {
        if (!this.registry.setActive(id)) return false;
        const view = this.registry.active()?.view;
        if (view?.camera) {
            this.renderer.setViewport({
                zoom: view.camera.zoom,
                center: [...view.camera.center] as [number, number, number],
            });
        } else {
            requestAnimationFrame(() => this.viewOps.fit(undefined, DEFAULT_FIT_OPTIONS));
        }
        if (view?.selection) this.renderer.setSelection([view.selection]);
        this.refresh();
        this.#syncFocusChrome();
        this.#changeListeners.forEach((listener) => listener());
        this.announce(`Switched to conversation ${id}`);
        this.#recordHistory();
        return true;
    }

    closeTab(id = this.registry.activeID()): boolean {
        if (!this.registry.close(id)) {
            this.announce(`Conversation ${id} is not open`, { tone: 'warn' });
            return false;
        }
        this.#views.delete(id);
        this.renderTabs();
        this.refresh();
        this.#syncFocusChrome();
        this.announce(`Closed conversation ${id}`);
        this.#changeListeners.forEach((listener) => listener());
        return true;
    }

    #bindTouchGestures(): void {
        const canvas = el('canvas');
        let lastTouchTime = 0;
        let touchStartX = 0;
        let touchStartY = 0;
        let isDragging = false;

        canvas.addEventListener(
            'touchstart',
            (event) => {
                if (event.touches.length === 1) {
                    touchStartX = event.touches[0].clientX;
                    touchStartY = event.touches[0].clientY;
                    isDragging = false;
                }
            },
            { passive: true },
        );

        canvas.addEventListener(
            'touchmove',
            (event) => {
                if (event.touches.length === 1 && !isDragging) {
                    const dx = event.touches[0].clientX - touchStartX;
                    const dy = event.touches[0].clientY - touchStartY;
                    if (Math.hypot(dx, dy) > 8) {
                        isDragging = true;
                        const target = document.elementFromPoint(touchStartX, touchStartY);
                        const card = target?.closest('[data-node-id]');
                        if (!card) {
                            const viewport = this.renderer.getViewport?.();
                            if (viewport) {
                                const scale = 1 / viewport.zoom;
                                this.renderer.setViewport({
                                    zoom: viewport.zoom,
                                    center: [
                                        viewport.center[0] - dx * scale,
                                        viewport.center[1] - dy * scale,
                                        viewport.center[2],
                                    ],
                                });
                            }
                        }
                    }
                }
            },
            { passive: false },
        );

        canvas.addEventListener(
            'touchend',
            (event) => {
                const now = Date.now();
                if (!isDragging && event.changedTouches.length === 1 && now - lastTouchTime < 350) {
                    const target = document.elementFromPoint(touchStartX, touchStartY);
                    const card = target?.closest('[data-node-id]');
                    if (!card) {
                        event.preventDefault();
                        this.viewOps.fit(undefined, { padding: 40 });
                    }
                }
                lastTouchTime = now;
                isDragging = false;
            },
            { passive: false },
        );
    }

    select(id: string): void {
        if (this.#focusNeighbours && !this.#focusNeighbours.has(id)) {
            this.exitFocusLens();
        }
        this.renderer.setSelection([id]);
        this.patchView({ selection: id, focus: id });
        const tab = this.registry.active()!;
        const kernel = tabKernel(tab);
        const node = kernel.nodes.find((candidate) => candidate.id === id);
        if (!node) {
            el('inspector').innerHTML = 'Select a node to inspect its committed facts.';
            el('focus-inspector').innerHTML = '';
            return;
        }
        if (this.#labs && this.#weaveHandle) this.#weaveHandle.setSelection(id);
        this.#selectionListeners.forEach((listener) => listener(id));
        const durable: DurableNode = {
            id: node.id,
            kind: node.kind,
            label: node.label,
            status: String(node.data?.['status'] ?? ''),
            role: String(node.data?.['role'] ?? node.kind),
            importance: 'medium',
            octave: 0,
            band: 'card',
            data: node.data,
        };
        const links = kernel.edges
            .filter((edge) => edge.source === id || edge.target === id)
            .map((edge) => EDGE_LABELS[edge.kind] ?? edge.kind);
        const plan = planExplanation(planView(kernel), id);
        const planNote = `<br>plan: why ${plan.why.answerIds.size} · upstream ${plan.upstream.answerIds.size} · downstream ${plan.downstream.answerIds.size}`;
        const provenance = provenanceFor(tab, id);
        const why = provenance
            ? `<br><br>why is this here?<br>commit ${provenance.sequence} · source ${escapeHTML(provenance.source)}${provenance.at ? ` · at ${new Date(provenance.at).toISOString().slice(0, 16)}Z` : ''}${provenance.predecessor ? `<br>after ${escapeHTML(provenance.predecessor)}` : ''}${provenance.successor ? `<br>before ${escapeHTML(provenance.successor)}` : ''}<br>facet ${escapeHTML(provenance.facets.join(', '))}<br>edges ${escapeHTML(provenance.edgeKinds.join(', '))}`
            : '';
        const label = labelForNode(durable);
        const summary = summaryForNode(durable, this.#locale);
        const status = String(node.data?.['status'] ?? 'committed');
        const inspectorHTML = (scope: 'rail' | 'focus'): string => {
            const prefix = scope === 'focus' ? 'focus-' : '';
            return `<strong>${escapeHTML(label)}</strong><br>${escapeHTML(node.kind)} · ${escapeHTML(status)}${summary ? `<br>${escapeHTML(summary)}` : ''}<br><code>${escapeHTML(node.id)}</code>${links.length ? `<br>links: ${escapeHTML([...new Set(links)].join(', '))}` : ''}${planNote}${why}${provenance ? `<br><button type="button" class="action" id="${prefix}fork-here" data-inspector-action="fork" title="Fork at this committed entry (Shift+R)">Fork here</button>` : ''}${TRANSCRIPT_KINDS.has(node.kind) ? `<br><button type="button" class="action" id="${prefix}read-in-transcript" data-inspector-action="read" title="Read this passage in the transcript">Read in transcript</button>` : ''}`;
        };
        el('inspector').innerHTML = inspectorHTML('rail');
        el('focus-inspector').innerHTML = inspectorHTML('focus');
        if (this.hudActive()) {
            this.#renderHud();
            this.#placeHud();
        }
        this.renderOverview();
        this.#syncFocusChrome();
    }

    #appendInspector(html: string): void {
        el('inspector').insertAdjacentHTML('beforeend', html);
        el('focus-inspector').insertAdjacentHTML('beforeend', html);
    }

    #syncFocusChrome(): void {
        const overlay = el('focus-overlay');
        const card = el('focus-inspector');
        const connector = el('focus-connector');
        const focus = this.#viewName === 'docs' ? undefined : this.registry.active()?.view.focus;
        if (!focus) {
            overlay.hidden = true;
            card.hidden = true;
            connector.toggleAttribute('hidden', true);
            return;
        }
        el('focus-label').textContent =
            `FOCUS · ${this.#presented.nodes.find((node) => node.id === focus)?.label ?? focus}`;
        overlay.hidden = false;
        const point = this.#focusInspectorOn
            ? this.renderer.getNodeScreenPosition?.(focus)
            : undefined;
        if (!point) {
            card.hidden = true;
            connector.toggleAttribute('hidden', true);
            return;
        }
        card.hidden = false;
        const stage = el('stage');
        const canvas = el('canvas');
        const margin = 12;
        const width = Math.min(card.offsetWidth, stage.clientWidth - margin * 2);
        const height = card.offsetHeight;
        const nodeRect = canvas
            .querySelector<HTMLElement>(`[data-node-id="${focus}"]`)
            ?.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();
        const node = nodeRect
            ? {
                  left: nodeRect.left - canvasRect.left,
                  right: nodeRect.right - canvasRect.left,
                  top: nodeRect.top - canvasRect.top,
                  bottom: nodeRect.bottom - canvasRect.top,
              }
            : {
                  left: point.x - 100,
                  right: point.x + 100,
                  top: point.y - 50,
                  bottom: point.y + 50,
              };
        const centerX = (node.left + node.right) / 2;
        const centerY = (node.top + node.bottom) / 2;
        const spots = [
            { x: node.right + margin, y: centerY - height / 2 },
            { x: node.left - width - margin, y: centerY - height / 2 },
            { x: centerX - width / 2, y: node.bottom + margin },
            { x: centerX - width / 2, y: node.top - height - margin },
        ];
        const fits = ({ x, y }: { x: number; y: number }): boolean =>
            x >= margin &&
            y >= margin &&
            x + width <= stage.clientWidth - margin &&
            y + height <= stage.clientHeight - margin;
        const limit = (value: number, max: number): number =>
            Math.min(Math.max(margin, value), Math.max(margin, max));
        const spot = spots.find(fits) ?? spots[0]!;
        const x = limit(spot.x, stage.clientWidth - width - margin);
        const y = limit(spot.y, stage.clientHeight - height - margin);
        const rtl = getComputedStyle(stage).direction === 'rtl';
        card.style.insetInlineStart = `${Math.round(rtl ? stage.clientWidth - x - width : x)}px`;
        card.style.top = `${Math.round(y)}px`;
        const line = connector.querySelector('line')!;
        const horizontal =
            Math.abs(point.x - (x + width / 2)) / Math.max(width / 2, 1) >
            Math.abs(point.y - (y + height / 2)) / Math.max(height / 2, 1);
        line.setAttribute('x1', String(Math.round(point.x)));
        line.setAttribute('y1', String(Math.round(point.y)));
        line.setAttribute(
            'x2',
            String(
                Math.round(
                    horizontal
                        ? point.x < x + width / 2
                            ? x
                            : x + width
                        : Math.min(Math.max(point.x, x), x + width),
                ),
            ),
        );
        line.setAttribute(
            'y2',
            String(
                Math.round(
                    horizontal
                        ? Math.min(Math.max(point.y, y), y + height)
                        : point.y < y + height / 2
                          ? y
                          : y + height,
                ),
            ),
        );
        connector.toggleAttribute('hidden', false);
    }

    toggleFocusInspector(): boolean {
        this.#focusInspectorOn = !this.#focusInspectorOn;
        el<HTMLButtonElement>('focus-inspect-toggle').setAttribute(
            'aria-pressed',
            String(this.#focusInspectorOn),
        );
        this.#syncFocusChrome();
        this.announce(`Node inspector ${this.#focusInspectorOn ? 'on' : 'off'}`, { key: 'focus' });
        return this.#focusInspectorOn;
    }

    reveal(id: string): void {
        if (id.startsWith('view:')) {
            const view = this.#views.get(id);
            if (!view) return;
            this.unview(id);
            if (view.nodes[0]) this.reveal(view.nodes[0]);
            return;
        }
        this.select(id);
        this.refresh();
        if (this.#viewName === 'docs') this.#readerController?.reveal(id);
        else if (this.#viewName === 'transcript') this.#terminalController?.focusLine(id);
        else this.renderer.focus(id);
        const label = this.#presented.nodes.find((node) => node.id === id)?.label ?? id;
        this.announce(`Revealed ${label}`);
        this.#recordTrail(id, label, this.#viewName);
    }

    readInTranscript(id?: string): void {
        const target = id ?? this.registry.active()?.view.focus;
        this.setView('transcript');
        if (target) this.#terminalController?.focusLine(target);
        const label = this.#presented.nodes.find((node) => node.id === target)?.label ?? target;
        this.announce(label ? `Reading passage ${label}` : 'Select a committed entry to read it');
    }

    focus(id: string): void {
        this.select(id);
        this.refresh();
        this.renderer.focus(id);
        if (this.#lensAutoOpen && !this.#focusNeighbours) this.toggleFocusLens(id);
    }

    patchView(patch: Partial<ViewState>): void {
        const tab = this.registry.active();
        if (tab) this.registry.setView(tab.id, { ...tab.view, ...patch });
    }

    refresh(): void {
        const tab = this.registry.active();
        if (!tab) {
            this.#syncEmpty(true);
            return;
        }
        const rung = rungEmphasis(this.#rung);
        const full = tabKernel(tab);
        const kernel =
            full.nodes.length > 160
                ? applyNodeBudget(full, {
                      maxNodes: 160,
                      weights: BUDGET_WEIGHTS,
                      protectedIds: tab.view.focus ? [tab.view.focus] : [],
                  })
                : full;
        this.#omitted = full.nodes.length - kernel.nodes.length;
        this.#groups = this.#groupFrom(kernel);
        const presented = this.#presentation(agentDomain.build(kernel), kernel, tab.view.focus);
        const edgeCounts = new Map<string, Map<string, number>>();
        for (const edge of kernel.edges) {
            for (const id of [edge.source, edge.target]) {
                const counts = edgeCounts.get(id) ?? new Map<string, number>();
                counts.set(edge.kind, (counts.get(edge.kind) ?? 0) + 1);
                edgeCounts.set(id, counts);
            }
        }
        this.#relations = edgeCounts;
        const orderIDs = kernel.edges
            .filter((edge) => edge.kind === 'orders')
            .map((edge) => edge.target);
        const groupOf = new Map<string, DurableGroup>();
        for (const group of this.#groups) {
            for (const member of group.members) {
                const current = groupOf.get(member);
                if (!current || group.members.length < current.members.length)
                    groupOf.set(member, group);
            }
        }
        const focus = tab.view.focus;
        const density = solveNodeAreaDensity({
            nodes: presented.nodes.map((node) => {
                const [width, height] = octaveSizeFor(node, this.#sample, focus);
                return { width, height };
            }),
            viewport: {
                width: el('stage').clientWidth || 1600,
                height: el('stage').clientHeight || 900,
            },
            nodesAreaDensity: NODES_AREA_DENSITY,
            maxScale: 16,
        });
        this.#density = {
            scale: density.scale,
            measured: density.measured,
            target: NODES_AREA_DENSITY,
        };
        const positions = this.#layout(presented.nodes, presented.edges);
        const labels = this.#labels(presented, positions);
        this.#presented = presented;
        this.#laneNames = labels.laneLabels.map((lane) => lane.label);
        this.#axisNames = labels.axisLabels.map((axis) => axis.label);
        this.#positions = positions;
        const { weights, octaves, lensed } = this.#attentionFor(focus);
        this.#attention = weights;
        this.#callouts = calloutsFor(
            presented.nodes.map((node) => ({
                kind: node.kind,
                status: String(node.data?.['status'] ?? ''),
                data: node.data,
            })),
        );
        const model = this.#adapter.build(
            {
                nodes: presented.nodes.map((node): DurableNode => {
                    const durable: DurableNode = {
                        id: node.id,
                        kind: node.kind,
                        label: node.label ?? node.id,
                        status: String(node.data?.['status'] ?? ''),
                        role: String(node.data?.['role'] ?? node.kind),
                        importance: this.#importanceOf(node),
                        octave: 0,
                        band: 'card',
                        data: {
                            ...node.data,
                            attention: weights.get(node.id) ?? 0,
                            detail: detailFor(
                                this.#rung,
                                node,
                                edgeCounts.get(node.id) ?? new Map(),
                                orderIDs.indexOf(node.id),
                                orderIDs.length,
                                groupOf.get(node.id),
                            ),
                        },
                    };
                    const octave =
                        lensed?.octaves.get(node.id) ??
                        octaves.get(node.id) ??
                        octaveFor(durable, this.#sample, tab.view.focus);
                    const status = String(node.data?.['status'] ?? '');
                    const muted =
                        Boolean(lensed?.muted.has(node.id)) ||
                        rung.mutedNode(node.kind) ||
                        !matchesFilter({ kind: node.kind, status }, this.#filter);
                    const sized: DurableNode = {
                        ...durable,
                        octave,
                        band: bandForOctave(octave),
                        data: {
                            ...durable.data,
                            octave,
                            size: scaledSize(octave, this.#density.scale),
                            muted,
                            pulse: node.id === this.#pulseID,
                            current: node.id === (tab.view.focus ?? tab.view.selection),
                        },
                    };
                    return {
                        ...sized,
                        label: labelForNode(sized),
                        summary: summaryForNode(sized, this.#locale),
                    };
                }),
                edges: presented.edges.map((edge) => ({
                    id: edge.id,
                    source: edge.source,
                    target: edge.target,
                    kind: edge.kind,
                })),
            },
            {
                level: 'execution',
                positions,
                focus: tab.view.focus,
                cardBudget: 30,
                bands: true,
                ...labels,
            },
        );
        const viewed = this.#foldViews(model);
        const labModel = this.#labs ? this.#embedLabWindow(viewed, kernel, tab.id) : viewed;
        this.#baseModel = labModel;
        const consoleDiff = this.#viewName === 'diff' && this.#consoleCompare;
        const isSpine = this.#viewName === 'spine';
        const hasOverlayPins = this.#viewName === 'transcript' && this.#overlayPins.size > 0;

        // Determine what to render
        if (hasOverlayPins) {
            // Render transcript with overlay pins
            this.#renderTranscriptWithOverlays(kernel, labModel);
        } else if (this.#viewName !== 'transcript' && !consoleDiff && !isSpine) {
            this.#setModel(this.#emphasised(labModel));
        }
        this.#edgeLabels = model.edges.flatMap((edge) => (edge.label ? [edge.label] : []));
        if (!this.#fitted && presented.nodes.length) {
            this.#fitted = true;
            requestAnimationFrame(() => this.viewOps.fit(undefined, DEFAULT_FIT_OPTIONS));
        }
        this.renderTabs();
        this.renderStatus();
        this.renderModeBadge();
        this.renderInsights();
        this.renderTasks(kernel.nodes);
        this.renderTimeline(kernel.nodes, kernel.edges);
        this.renderView();
        this.renderReader(full);
        if (isSpine) this.#renderSpine(kernel);
        if (this.#labs) {
            this.#renderLabTaskbar(tab.id);
            this.#renderTeam();
            this.#renderAtlas();
            this.#renderLabTabs();
            this.#renderWeave(full);
        }
        if (this.#mixedEnabled) {
            this.#renderMixedViewport(full);
        }
        if (consoleDiff) this.#renderConsoleDiff(full);
        this.renderOrchestration(full);
        this.opsCount = kernel.nodes.length + kernel.edges.length;
        this.#contextCanvas?.render();
        this.#syncFocusChrome();
    }

    renderProfileBadge(): void {
        const badge = el('profile-badge');
        const missing = Object.entries(this.#capabilities)
            .filter(([, enabled]) => enabled !== true)
            .map(([capability]) => capability);
        const modules = this.#modules.length ? ` · modules: ${this.#modules.join(', ')}` : '';
        badge.textContent = `profile: ${this.#profile.label}${missing.length ? ` · caps missing: ${missing.join(', ')}` : ''}${modules}`;
        badge.hidden = false;
    }

    setWorkspaceIndicator(path: string): void {
        const indicator = el('workspace-indicator');
        const name = path.split('/').pop() || path;
        indicator.textContent = name;
        indicator.title = path;
    }

    /** One derived card: only committed task and signal facts, never a second orchestration store. */
    renderOrchestration(kernel: Kernel): void {
        const dataOf = (node: Kernel['nodes'][number]): Readonly<Record<string, unknown>> =>
            (node.data ?? {}) as Readonly<Record<string, unknown>>;
        const tasks = kernel.nodes.filter((node) => node.kind === 'task');
        const gates = tasks.filter((node) => String(dataOf(node)['kind'] ?? '').endsWith('.gate'));
        const workers = tasks.filter((node) =>
            String(dataOf(node)['kind'] ?? '').endsWith('.worker'),
        );
        const retries = tasks.filter((node) => dataOf(node)['retryOf'] !== undefined);
        const signals = kernel.nodes.filter((node) => {
            const signal = dataOf(node)['signal'];
            return signal === 'durable.approval' || signal === 'durable.steer';
        });

        // Task state breakdown
        const running = tasks.filter((node) => dataOf(node)['status'] === 'running').length;
        const sleeping = tasks.filter((node) => dataOf(node)['status'] === 'sleeping').length;
        const waiting = tasks.filter((node) => dataOf(node)['status'] === 'waiting').length;
        const terminal = tasks.filter((node) => dataOf(node)['status'] === 'terminal').length;
        const completed = tasks.filter(
            (node) =>
                dataOf(node)['status'] === 'terminal' && dataOf(node)['outcome'] === 'completed',
        ).length;
        const failed = tasks.filter(
            (node) => dataOf(node)['status'] === 'terminal' && dataOf(node)['outcome'] === 'failed',
        ).length;

        // Policy breakdown for waiting tasks
        const waitingTasks = tasks.filter((node) => dataOf(node)['status'] === 'waiting');
        const policies = new Map<string, number>();
        for (const task of waitingTasks) {
            const policy = String(dataOf(task)['policy'] ?? 'none');
            policies.set(policy, (policies.get(policy) ?? 0) + 1);
        }
        const policySummary =
            [...policies.entries()].map(([policy, count]) => `${policy}:${count}`).join(', ') ||
            'none';

        // Background / retry summary
        const background = tasks.filter((node) => dataOf(node)['background'] === true).length;
        const retryCount = retries.length;

        // Plan/todo progress from committed app.todos doc
        const todosNode = kernel.nodes.find((node) => dataOf(node)['doc'] === 'app.todos');
        let planLine = '';
        if (todosNode) {
            const json = String(dataOf(todosNode)['json'] ?? '');
            try {
                const parsed = JSON.parse(json);
                const items = Array.isArray(parsed?.items) ? parsed.items : [];
                const total = items.length;
                const done = items.filter(
                    (it: unknown) =>
                        it &&
                        typeof it === 'object' &&
                        'done' in it &&
                        (it as { done: boolean }).done,
                ).length;
                const nextItem = items.find(
                    (it: unknown) =>
                        it &&
                        typeof it === 'object' &&
                        'done' in it &&
                        !(it as { done: boolean }).done,
                );
                const nextText =
                    nextItem && typeof nextItem === 'object' && 'text' in nextItem
                        ? String(nextItem.text)
                        : '';
                planLine = `plan: ${done}/${total} done${nextText ? ` · next: ${nextText}` : ''}`;
            } catch {
                // ignore malformed json
            }
        }

        const lines = [
            `gates: ${gates.length}`,
            `workers: ${workers.length}`,
            `retries: ${retryCount}`,
            `signals: ${signals.map((node) => String(dataOf(node)['signal'])).join(', ') || 'none'}`,
            `running: ${running} · sleeping: ${sleeping} · waiting: ${waiting} · terminal: ${terminal} (ok:${completed} err:${failed})`,
            `waiting policy: ${policySummary}`,
            background ? `background: ${background}` : '',
            planLine,
        ].filter(Boolean);

        el('orchestration-body').replaceChildren(
            ...lines.map((line) => {
                const paragraph = document.createElement('p');
                paragraph.textContent = line;
                return paragraph;
            }),
        );
        el('orchestration-section').hidden =
            gates.length + workers.length + retries.length + signals.length === 0;
    }

    opsCount = 0;

    cycleView(): void {
        if (this.#viewName === 'transcript') {
            this.cycleOverlayPin();
        } else {
            this.setView(VIEW_NAMES[(VIEW_NAMES.indexOf(this.#viewName) + 1) % VIEW_NAMES.length]!);
        }
    }

    private cycleOverlayPin(): void {
        const pins: Array<'graph' | 'tasks' | 'timeline' | 'diff' | 'trace' | 'docs' | 'spine'> = [
            'graph',
            'tasks',
            'timeline',
            'diff',
            'trace',
            'docs',
            'spine',
        ];
        const active = [...this.#overlayPins];
        if (active.length === 0) {
            this.#overlayPins.add('graph');
            this.announce('Overlay: graph');
        } else if (active.length === 1) {
            const current = active[0];
            const idx = pins.indexOf(current);
            const next = pins[(idx + 1) % pins.length];
            this.#overlayPins.clear();
            this.#overlayPins.add(next);
            this.announce(`Overlay: ${next}`);
        } else {
            this.clearOverlayPins();
        }
        this.refresh();
    }

    clearOverlayPins(): void {
        if (this.#overlayPins.size > 0) {
            this.#overlayPins.clear();
            this.announce('Cleared overlays');
            this.refresh();
        }
    }

    setProfile(id: ProfileID | string): boolean {
        const profile = profileByID(id);
        if (!this.#supportsProfile(profile, this.#capabilities)) {
            this.announce(
                `${profile.label} profile needs capabilities not installed on this server`,
            );
            return false;
        }
        if (profile.id === this.#profile.id) return false;
        this.#profile = profile;
        this.renderProfileBadge();
        this.setRung(profile.rung);
        this.setLayout(profile.layout);
        this.refresh();
        this.announce(`${profile.label} profile`);
        this.#recordHistory();
        return true;
    }

    setModules(ids: readonly string[]): boolean {
        const next = [...new Set(ids)];
        if (next.some((id) => !isModuleList(id))) return false;
        if (next.join(',') === this.#modules.join(',')) return false;
        this.#modules = next;
        this.renderProfileBadge();
        this.refresh();
        this.announce(next.length ? `Modules: ${next.join(', ')}` : 'Modules: profile default');
        this.#recordHistory();
        return true;
    }

    /** Module ids narrowed by the shareable override; an empty override means profile default. */
    activeModules(): readonly string[] {
        return this.#modules.length
            ? this.#modules
            : this.#profile.modules.map((module) => module.id);
    }

    currentView(): ViewName {
        return this.#viewName;
    }

    setView(name: ViewName): void {
        this.onFractalExit?.();
        if (name === this.#viewName) {
            if (this.#overlayPins.size > 0) {
                this.#overlayPins.clear();
                this.refresh();
                this.announce('Cleared overlays');
            }
            return;
        }
        if (name !== 'transcript') this.#replay?.cancel();
        if (this.#viewName === 'transcript') this.#consoleFramed = false;
        this.#overlayPins.clear();
        const wasSpine = this.#viewName === 'spine';
        const isSpine = name === 'spine';
        this.#viewName = name;
        this.refresh();
        requestAnimationFrame(() => {
            if (this.#viewName === 'transcript') this.#frameConsole();
            else this.viewOps.fit(undefined, DEFAULT_FIT_OPTIONS);
        });
        this.announce(`${name} view`);
        if (!isSpine && !wasSpine) {
            this.#recordHistory();
        }
        this.#recordTrail('view:' + name, name, name);
    }

    toggleOverlayPin(name: Exclude<ViewName, 'transcript'>): void {
        if (this.#overlayPins.has(name)) {
            this.#overlayPins.delete(name);
            this.announce(`Overlay removed: ${name}`);
        } else {
            this.#overlayPins.add(name);
            this.announce(`Overlay: ${name}`);
        }
        this.refresh();
    }

    hasOverlayPin(name: Exclude<ViewName, 'transcript'>): boolean {
        return this.#overlayPins.has(name);
    }

    getOverlayPins(): readonly ViewName[] {
        return [...this.#overlayPins];
    }

    /** Zoom the console to the visible stage and keep its first line at the top-left. */
    #frameConsole(): void {
        this.renderer.fit(undefined, {
            padding: 12,
            minScale: 1,
            insets: {
                left: 0,
                top: 0,
                right: 48,
                bottom: 48,
            },
        });
        this.#consoleFramedZoom = this.renderer.getViewport().zoom;
        this.#consoleFramed = true;
    }

    /** The turn band begins when the console reveals chapter headers over the line band. */
    #turnBand(): boolean {
        return this.#consoleLOD === 'card' || this.#consoleLOD === 'detail';
    }

    consoleBandZoomed(): boolean {
        return this.#viewName === 'transcript' && this.#turnBand() && !this.#lodOverride;
    }

    /** Escape from the turn band returns to the framed line band, keeping the focused line. */
    consoleBandBack(): boolean {
        if (!this.consoleBandZoomed()) return false;
        const viewport = this.renderer.getViewport();
        const zoom = this.#consoleFramedZoom ?? viewport.zoom;
        this.renderer.setViewport({ zoom, center: viewport.center });
        this.announce('Console line band');
        return true;
    }

    setRung(rung: Rung): boolean {
        if (!isRung(rung)) return false;
        if (rung === this.#rung) return false;
        this.#rung = rung;
        this.renderRungs();
        this.#recordHistory();
        if (!this.#ready) return true;
        const viewport = this.renderer.getViewport?.();
        if (viewport && !this.#offline) {
            const zoom = this.#scale.rawAt(
                RUNGS.findIndex((entry) => entry.id === rung) / (RUNGS.length - 1),
            );
            this.renderer.setViewport({ zoom, center: viewport.center });
        }
        this.refresh();
        this.renderOverview();
        this.announce(`${RUNGS.find((entry) => entry.id === rung)!.label} rung`);
        return true;
    }

    setLayout(name: LayoutName): void {
        this.#layoutName = name;
        this.refresh();
        requestAnimationFrame(() => this.viewOps.fit(undefined, DEFAULT_FIT_OPTIONS));
        this.announce(`Layout ${name}`);
        this.#recordHistory();
    }

    zoomBy(factor: number): void {
        this.viewOps.zoomBy(factor);
    }

    resetView(): void {
        this.setRung('fact');
        this.viewOps.fit(undefined, DEFAULT_FIT_OPTIONS);
        this.announce('View reset');
    }

    setFeedID(id: string): void {
        this.#feedID = id;
        this.renderTime();
    }

    #snapshot(): Address {
        const address = this.address();
        return {
            ...address,
            view: address.view ?? 'graph',
            rung: address.rung ?? 'fact',
            layout: address.layout ?? 'grid',
        };
    }

    #recordHistory(): void {
        this.#history.record(this.#snapshot());
    }

    history(): readonly Address[] {
        return this.#history.entries;
    }

    historyIndex(): number {
        return this.#history.index;
    }

    #stepHistory(delta: -1 | 1): boolean {
        const address = this.#history.step(delta);
        if (!address) return false;
        this.applyAddress(address);
        this.announce(`History ${this.#history.index + 1} of ${this.#history.entries.length}`);
        return true;
    }

    historyBack(): boolean {
        return this.#stepHistory(-1);
    }

    historyForward(): boolean {
        return this.#stepHistory(1);
    }

    #pushTrail(entry: TrailEntry, clearForward = true): void {
        const entries = [...this.#trailState];
        const isRungOrLayout = entry.id.startsWith('rung:') || entry.id.startsWith('layout:');
        if (isRungOrLayout) {
            const existing = entries.findIndex((e) => e.id === entry.id);
            if (existing >= 0) {
                entries.splice(existing, 1);
            }
        } else {
            const current = entries[entries.length - 1];
            if (current && current.id === entry.id && current.view === entry.view) return;
        }
        entries.push(entry);
        if (entries.length > 50) entries.shift();
        this.#trailState = entries;
        if (clearForward) this.#trailForwardState = [];
        this.renderTrail();
    }

    #recordTrail(id: string, label: string, view: ViewName): void {
        this.#pushTrail({ id, label, view });
    }

    trailState(): readonly TrailEntry[] {
        return this.#trailState;
    }

    trailBack(): boolean {
        if (this.#trailState.length < 2) return false;
        const entries = [...this.#trailState];
        const current = entries.pop()!;
        const prev = entries[entries.length - 1];
        this.#trailState = entries;
        this.#trailForwardState = [current, ...this.#trailForwardState];
        this.applyAddress({ view: prev.view, focus: prev.id });
        this.renderTrail();
        return true;
    }

    trailForward(): boolean {
        if (!this.#trailForwardState.length) return false;
        const next = this.#trailForwardState[0];
        this.#trailForwardState = this.#trailForwardState.slice(1);
        this.#pushTrail(next, false);
        this.applyAddress({ view: next.view, focus: next.id });
        return true;
    }

    threadActive(): boolean {
        return this.#thread.length > 0;
    }

    focusLensActive(): boolean {
        return this.#focusNeighbours !== undefined;
    }

    followThread(id: string): readonly ThreadStep[] {
        const tab = this.registry.active();
        const steps = tab ? threadFrom(tabKernel(tab), id) : [];
        this.#threadPrior = this.#snapshot();
        this.#threadHead = steps.length ? id : undefined;
        this.#thread = steps;
        if (steps.length) {
            this.focus(id);
            this.announce(`Following ${steps.length} committed steps`);
        } else this.announce('No recorded thread from this node');
        this.renderInsights();
        return steps;
    }

    nextThreadStep(): boolean {
        if (!this.#thread.length || !this.#threadHead) return false;
        const current = this.registry.active()?.view.focus ?? this.#threadHead;
        const index = this.#thread.findIndex((step) => step.id === current);
        const next = this.#thread[(index + 1) % this.#thread.length]!;
        this.focus(next.id);
        this.announce(`Thread step via ${next.kind}`);
        return true;
    }

    exitThread(): boolean {
        if (!this.#thread.length) return false;
        this.#thread = [];
        this.#threadHead = undefined;
        const prior = this.#threadPrior;
        this.#threadPrior = undefined;
        if (prior) this.applyAddress(prior);
        this.announce('Thread closed');
        this.renderInsights();
        return true;
    }

    toggleFocusLens(id?: string): boolean {
        const target =
            id ??
            this.registry.active()?.view.focus ??
            (this.#viewName === 'transcript' ? this.#terminalController?.tail() : undefined);
        if (!target) {
            this.announce('Select a node to focus its neighbourhood');
            return false;
        }
        if (this.#focusNeighbours?.has(target)) return this.exitFocusLens();
        const tab = this.registry.active();
        const kernel = tab ? tabKernel(tab) : new Kernel();
        const neighbours = new Set([target]);
        for (const edge of kernel.edges) {
            if (edge.source === target) neighbours.add(edge.target);
            if (edge.target === target) neighbours.add(edge.source);
        }
        this.#focusPrior = this.registry.active()?.view.focus;
        this.#focusNeighbours = neighbours;
        // In the transcript home, pin the contextual subgraph inline on that line.
        if (
            this.#viewName === 'transcript' &&
            kernel.nodes.some((node) => node.id === target && TRANSCRIPT_KINDS.has(node.kind))
        ) {
            if (!this.#expandedLines.has(target)) this.#focusLensLine = target;
            this.#expandedLines.add(target);
        }
        this.select(target);
        this.refresh();
        this.announce(`Focus lens: ${neighbours.size} related facts`);
        return true;
    }

    exitFocusLens(): boolean {
        if (!this.#focusNeighbours) return false;
        this.#focusNeighbours = undefined;
        if (this.#focusLensLine) {
            this.#expandedLines.delete(this.#focusLensLine);
            this.#focusLensLine = undefined;
        }
        this.patchView({ focus: this.#focusPrior });
        this.#focusPrior = undefined;
        this.refresh();
        this.announce('Focus restored');
        return true;
    }

    /** Lens command bar: focus the lens input. Called when Ctrl+K is pressed. */
    toggleLens(open?: boolean): boolean {
        const lensBar = document.getElementById('lens-bar');
        const input = document.getElementById('lens-input') as HTMLInputElement | null;
        const isOpen = lensBar && !lensBar.hidden;
        const next = open ?? !isOpen;

        if (next === isOpen) return false;

        if (next) {
            lensBar!.hidden = false;
            // Focus input directly without overlay for now
            requestAnimationFrame(() => input?.focus());
            this.announce('Lens command bar opened');
        } else {
            lensBar!.hidden = true;
            this.announce('Lens command bar closed');
        }
        return true;
    }

    filterCounts() {
        return filterCounts(
            this.#presented.nodes.map((node) => ({
                kind: node.kind,
                status: String(node.data?.['status'] ?? ''),
            })),
            this.#filter,
        );
    }

    setFilter(group: 'kind' | 'status', value: string): boolean {
        const key = group === 'kind' ? 'kinds' : 'statuses';
        const current = this.#filter[key];
        const next = current.includes(value)
            ? current.filter((item) => item !== value)
            : [...current, value];
        this.#filter = { ...this.#filter, [key]: next };
        this.refresh();
        this.announce(`${group} filter ${next.includes(value) ? 'set' : 'cleared'}: ${value}`);
        return true;
    }

    resetFilters(): boolean {
        if (!this.#filter.kinds.length && !this.#filter.statuses.length) return false;
        this.#filter = { kinds: [], statuses: [] };
        this.refresh();
        this.announce('Filters reset');
        return true;
    }

    pinCompare(id?: string): boolean {
        const tabs = this.registry.list();
        const target = id
            ? (this.registry.get(id)?.id ??
              tabs.find((tab) => tabKernel(tab).nodes.some((node) => node.id === id))?.id)
            : tabs.find((tab) => tab.id !== this.registry.activeID())?.id;
        if (!target) {
            this.announce('Open a second conversation to compare');
            return false;
        }
        this.#pinnedID = target;
        this.#comparePrior ??= this.#viewName;
        if (this.#viewName === 'diff') this.refresh();
        else this.setView('diff');
        this.announce(`Pinned ${target} for comparison`);
        return true;
    }

    clearCompare(): boolean {
        if (!this.#pinnedID) return false;
        this.#pinnedID = undefined;
        const prior = this.#comparePrior ?? 'graph';
        this.#comparePrior = undefined;
        if (this.#viewName === prior) this.refresh();
        else this.setView(prior);
        this.announce('Comparison cleared');
        return true;
    }

    routeStep(delta: number): boolean {
        const count = chapterFrames(this.#story?.id).length;
        if (!count) return false;
        const next = Math.max(
            0,
            Math.min(count - 1, (this.#chapter < 0 ? 0 : this.#chapter) + delta),
        );
        void this.scrub(next);
        return true;
    }

    scrubTo(seq?: number): boolean {
        if (!this.onScrub) return false;
        this.onScrub(seq);
        this.setAsOf(seq);
        this.announce(
            seq === undefined ? 'Returned to present' : `Read-only view as of entry ${seq}`,
        );
        return true;
    }

    digest(): Digest | undefined {
        const tab = this.registry.active();
        const scenario = scenarioByID(this.#feedID);
        if (!tab || !scenario) return undefined;
        const snapshots = snapshotsOf(scenario);
        const current = Math.min(this.#asOf ?? snapshots.length, snapshots.length);
        if (current <= 1) return undefined;
        const baseline = snapshots.find((snapshot) => snapshot.seq === current - 1)!;
        const before = new SessionKernel({
            entries: scenarioOps({ ...scenario, view: baseline.view }).map((op, index) => ({
                id: `base-${index}`,
                op,
            })),
        }).state();
        return digestKernels(before, tabKernel(tab), current - 1);
    }

    instruments(): Instruments {
        const focus = this.registry.active()?.view.focus;
        return instrumentsFor({
            bands: this.#presented.nodes.map((node) =>
                bandForOctave(octaveFor(node, this.#sample, focus)),
            ),
            weights: Object.fromEntries(this.#attention),
            edgeKinds: this.#presented.edges.map((edge) => edge.kind),
            omitted: this.#omitted,
        });
    }

    refreshInsights(): void {
        this.renderInsights();
    }

    private renderInsights(): void {
        this.renderTime();
        this.renderRoute();
        this.renderCompare();
        this.renderThread();
        if (el('app').dataset['drawerOpen'] !== 'insights') return;
        this.renderDigest();
        if (el('app').dataset['instruments'] === 'true') this.renderInstruments();
        this.renderCallouts();
        this.renderFilters();
        this.renderTicker();
    }

    private renderRoute(): void {
        const caption =
            this.#chapter >= 0 ? chapterCaptions(this.#story?.id)[this.#chapter] : undefined;
        el('route-caption').textContent = caption ?? '';
    }

    private renderCompare(): void {
        el('compare-status').textContent = this.#pinnedID
            ? `Reference: ${this.#pinnedID}`
            : 'No reference pinned';
    }

    private renderThread(): void {
        const steps = this.#thread;
        el('thread-status').textContent = steps.length
            ? `${this.#threadHead} → ${steps.length} steps · ${[...new Set(steps.map((step) => step.kind))].join(', ')}`
            : 'No active thread';
    }

    private renderCallouts(): void {
        el('callouts').replaceChildren(
            ...this.#callouts.map((callout) => {
                const element = button(
                    `${callout.count} ${callout.label}`,
                    () => {
                        this.setView(callout.view);
                        this.announce(`${callout.count} ${callout.label}`);
                    },
                    { className: 'action' },
                );
                element.setAttribute(
                    'aria-label',
                    `${callout.count} ${callout.label} — open ${callout.view}`,
                );
                return element;
            }),
        );
    }

    private renderFilters(): void {
        const groups = [
            ['kind', [...new Set(this.#presented.nodes.map((node) => node.kind))]] as const,
            [
                'status',
                [
                    ...new Set(
                        this.#presented.nodes.map((node) => String(node.data?.['status'] ?? '')),
                    ),
                ],
            ] as const,
        ];
        for (const [group, values] of groups) {
            const key = group === 'kind' ? 'kinds' : 'statuses';
            el(group === 'kind' ? 'filter-kinds' : 'filter-statuses').replaceChildren(
                ...values.filter(Boolean).map((value) => {
                    const element = button(value, () => this.setFilter(group, value), {
                        className: 'filter-chip',
                    });
                    element.setAttribute('aria-pressed', String(this.#filter[key].includes(value)));
                    return element;
                }),
            );
        }
        const counts = this.filterCounts();
        el('filter-count').textContent = `${counts.matching} / ${counts.total} in fold`;
    }

    private renderTicker(): void {
        el('commit-ticker').textContent = this.#ticker.length
            ? this.#ticker.join(' · ')
            : 'No new commits in this session';
    }

    private renderTime(): void {
        const scenario = scenarioByID(this.#feedID);
        const snapshots = scenario ? snapshotsOf(scenario) : [];
        const slider = el<HTMLInputElement>('time-scrub');
        slider.min = '1';
        slider.max = String(Math.max(1, snapshots.length));
        slider.value = String(
            Math.max(1, Math.min(this.#asOf ?? snapshots.length, snapshots.length)),
        );
        slider.disabled = snapshots.length === 0;
        const scrubReason = snapshots.length
            ? 'Scrub to an earlier committed entry'
            : 'No committed entries to scrub';
        slider.title = scrubReason;
        slider.setAttribute('aria-label', scrubReason);
        el('time-ticks').replaceChildren(
            ...snapshots.map((snapshot) => {
                const option = document.createElement('option');
                option.value = String(snapshot.seq);
                option.label = String(snapshot.seq);
                return option;
            }),
        );
        el('time-badge').textContent =
            this.#asOf === undefined ? 'present' : `as of ${this.#asOf} / ${snapshots.length}`;
    }

    private renderDigest(): void {
        const digest = this.digest();
        el('digest').textContent = digest?.summary ?? 'No committed history to compare.';
    }

    private renderInstruments(): void {
        const panel = this.instruments();
        const rows: readonly (readonly [string, string])[] = [
            ...Object.entries(panel.octaves).map(
                ([band, count]) => [`band ${band}`, String(count)] as const,
            ),
            ...Object.entries(panel.edgeKinds).map(
                ([kind, count]) => [`edge ${kind}`, String(count)] as const,
            ),
            ['omitted', String(panel.omitted)] as const,
            ...Object.entries(panel.weights).map(
                ([id, weight]) => [id, weight.toFixed(2)] as const,
            ),
        ];
        el('instruments').replaceChildren(...rows.map(([label, value]) => row(label, value)));
    }

    regrade(): void {
        if (
            !this.#baseModel ||
            this.#viewName === 'transcript' ||
            (this.#viewName === 'diff' && this.#consoleCompare)
        )
            return;
        this.#attention = this.#attentionFor(this.registry.active()?.view.focus).weights;
        this.#setModel(this.#emphasised(this.#baseModel), false);
    }
    /** One attention computation: focus, nearby boost and lens all use the same positions. */
    #attentionFor(focus: string | undefined): {
        weights: ReadonlyMap<string, number>;
        octaves: ReadonlyMap<string, number>;
        lensed: ReturnType<typeof focusLens> | undefined;
    } {
        const base = attentionWeights(this.#presented.nodes, this.#sample, focus);
        const anchor = focus ? this.#positions.get(focus) : undefined;
        const index = new SpatialIndex2D(
            [...this.#positions].map(([id, point]) => ({ id, x: point.x, y: point.y })),
        );
        const nearby = anchor ? new Set(index.near(anchor.x, anchor.y, 600)) : new Set<string>();
        const weights = new Map(
            [...base].map(
                ([id, weight]) =>
                    [id, nearby.has(id) ? Math.min(1, weight + 0.08) : weight] as const,
            ),
        );
        const octaves = new Map(
            this.#presented.nodes.map(
                (node) => [node.id, octaveFor(node, this.#sample, focus)] as const,
            ),
        );
        const lensed = this.#lensFor(focus, octaves, weights);
        return { weights: lensed?.weights ?? weights, octaves, lensed };
    }

    #lensFor(
        focus: string | undefined,
        octaves: ReadonlyMap<string, number>,
        weights: ReadonlyMap<string, number>,
    ): ReturnType<typeof focusLens> | undefined {
        if (this.#focusDepth > 0 && focus)
            return focusRingLens(
                octaves,
                weights,
                focusDistances(
                    this.#presented.nodes.map((node) => node.id),
                    this.#presented.edges,
                    focus,
                    this.#focusDepth,
                ),
                this.#focusDepth,
            );
        return this.#focusNeighbours
            ? focusLens(octaves, weights, this.#focusNeighbours)
            : undefined;
    }

    /** Attention and rung muting share one model pass; neither removes a node or an edge. */
    #emphasised(model: RenderModel): RenderModel {
        const emphasised = applyModelEmphasis(model, this.#attention, ATTENTION_MAPPING);
        const rung = rungEmphasis(this.#rung);
        const edges = emphasised.edges.map((edge: RenderEdge) => {
            const floor = edgeStyleForKind(edge.kind).confidence === 'explicit' ? 0.7 : 0.35;
            const louder = { ...edge, emphasis: Math.max(edge.emphasis ?? 0, floor) };
            return rung.mutedEdge(edge.kind)
                ? { ...louder, emphasis: 0, data: { ...louder.data, muted: true, opacity: 0.2 } }
                : louder;
        });
        this.#mutedEdges = edges.filter((edge: RenderEdge) => edge.data?.['muted'] === true).length;
        return { ...emphasised, edges };
    }

    /** Morph positions between placements; reduced motion and pure shots cut instantly. */
    #setModel(model: RenderModel, morph = true): void {
        const previous = this.#model;
        const token = ++this.#motionToken;
        this.#model = model;
        delete el('stage').dataset['loading'];
        const reduced = reducedMotion();
        const previousByID = new Map(previous?.nodes.map((node) => [node.id, node]) ?? []);
        const modelByID = new Map(model.nodes.map((node) => [node.id, node]));
        const moves =
            previous && morph && !reduced && !this.#offline
                ? model.nodes.flatMap((node) => {
                      const before = previousByID.get(node.id);
                      if (
                          !before ||
                          before.position.every((value, index) => value === node.position[index])
                      )
                          return [];
                      return [{ id: node.id, from: before.position, to: node.position }];
                  })
                : [];

        const applyModel = (m: RenderModel): void => {
            try {
                this.renderer.setModel(m);
            } catch (error) {
                this.handleRendererError(error, m);
            }
        };

        if (!moves.length) {
            applyModel(model);
            return;
        }
        const changes = representationChanges(
            new Map(previous!.nodes.map((node) => [node.id, String(node.emphasis ?? 0)])),
            new Map(model.nodes.map((node) => [node.id, String(node.emphasis ?? 0)])),
            this.#sample,
        );
        const delays = new Map(
            moves.map(
                (move) =>
                    [
                        move.id,
                        BAND_DELAY[String(modelByID.get(move.id)?.data?.['band'] ?? 'card')] ?? 0,
                    ] as const,
            ),
        );
        const maxDelay = Math.max(0, ...delays.values());
        const duration =
            Math.max(0.12, ...changes.map((change) => change.duration)) * (1 + maxDelay);
        const clocks = new Map(
            moves.map((move) => [move.id, createRenderClock(model, [move])] as const),
        );
        const indexByID = new Map(model.nodes.map((node, index) => [node.id, index] as const));
        const start = performance.now();
        const step = (now: number): void => {
            if (token !== this.#motionToken) return;
            const progress = Math.min(1, (now - start) / (duration * 1000));
            const staggered = model.nodes.map((node) => {
                const clock = clocks.get(node.id);
                if (!clock) return node;
                const delay = delays.get(node.id) ?? 0;
                const local = Math.max(0, Math.min(1, (progress - delay) / (1 - delay)));
                return clock.advance(local).nodes[indexByID.get(node.id) ?? -1] ?? node;
            });
            applyModel({ ...model, nodes: staggered });
            if (progress < 1) requestAnimationFrame(step);
            else applyModel(model);
        };
        requestAnimationFrame(step);
    }

    /** Handles renderer errors by falling back to transcript view with a report action. */
    handleRendererError(error: unknown, failedModel: RenderModel): void {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[Renderer error]', error);
        this.announce('Graph renderer failed — switched to transcript', {
            tone: 'error',
            actions: [
                {
                    label: 'Report issue',
                    run: () => {
                        const body = encodeURIComponent(
                            `Renderer error: ${message}\n\nModel nodes: ${failedModel.nodes.length}\nURL: ${location.href}`,
                        );
                        open(
                            `https://github.com/spacegraphjs/spacegraphjs/issues/new?body=${body}`,
                            '_blank',
                        );
                    },
                },
            ],
        });
        this.setView('transcript');
    }

    announce(message: string, outcome: StatusOutcome = {}): void {
        this.#announcer.announce(message);
        this.#statusStrip.outcome(message, outcome);
        if (outcome.tone === 'error' || outcome.tone === 'warn') {
            this.#assertiveAnnouncer.announce(message);
        }
    }

    clearStatus(key: string): void {
        this.#statusStrip.clear(key);
    }

    setSessionBrowser(records: readonly SessionInfo[]): void {
        this.#sessions = records;
        this.#sessionsLoading = false;
        this.renderSessionBrowser();
    }

    setSessionBrowserLoading(loading: boolean): void {
        this.#sessionsLoading = loading;
        this.renderSessionBrowser();
    }

    setSessionQuery(query: string): void {
        this.#sessionQuery = query;
        this.renderSessionBrowser();
    }

    setSessionSort(sort: string): void {
        this.#sessionSort = sort === 'size' ? 'size' : 'recent';
        this.renderSessionBrowser();
    }

    setSessionWatchedOnly(watchedOnly: boolean): void {
        this.#sessionWatchedOnly = watchedOnly;
        this.renderSessionBrowser();
    }

    sessionRows(): readonly ReturnType<typeof sessionBrowser>[number][] {
        return sessionBrowser(
            this.#sessions,
            this.#sessionQuery,
            this.#sessionSort,
            this.#sessionWatchedOnly,
        );
    }

    async openSession(id: string): Promise<boolean> {
        if (!this.onOpenSession) {
            this.announce('Sessions are read-only here', { key: 'session', tone: 'warn' });
            return false;
        }
        try {
            const ok = await this.onOpenSession(id);
            if (!ok)
                this.announce(`Could not open session ${id}`, { key: 'session', tone: 'error' });
            return ok;
        } catch (error) {
            this.announce(error instanceof Error ? error.message : String(error), {
                key: 'session',
                tone: 'error',
            });
            return false;
        }
    }

    async renameSession(id: string, name: string): Promise<boolean> {
        if (!this.onRenameSession) {
            this.announce('Sessions are read-only here', { key: 'session', tone: 'warn' });
            return false;
        }
        try {
            const ok = await this.onRenameSession(id, name);
            if (!ok)
                this.announce(`Could not rename session ${id}`, { key: 'session', tone: 'error' });
            return ok;
        } catch (error) {
            this.announce(error instanceof Error ? error.message : String(error), {
                key: 'session',
                tone: 'error',
            });
            return false;
        }
    }

    async archiveSession(id: string, archive: boolean): Promise<boolean> {
        if (!this.onArchiveSession) {
            this.announce('Sessions are read-only here', { key: 'session', tone: 'warn' });
            return false;
        }
        try {
            const ok = await this.onArchiveSession(id, archive);
            if (!ok)
                this.announce(`Could not ${archive ? 'archive' : 'unarchive'} session ${id}`, {
                    key: 'session',
                    tone: 'error',
                });
            return ok;
        } catch (error) {
            this.announce(error instanceof Error ? error.message : String(error), {
                key: 'session',
                tone: 'error',
            });
            return false;
        }
    }

    async deleteSession(id: string): Promise<boolean> {
        if (!this.onDeleteSession) {
            this.announce('Sessions are read-only here', { key: 'session', tone: 'warn' });
            return false;
        }
        try {
            const ok = await this.onDeleteSession(id);
            if (!ok)
                this.announce(`Could not delete session ${id}`, { key: 'session', tone: 'error' });
            return ok;
        } catch (error) {
            this.announce(error instanceof Error ? error.message : String(error), {
                key: 'session',
                tone: 'error',
            });
            return false;
        }
    }

    async toggleSessionWatched(id: string, watched: boolean): Promise<boolean> {
        if (!this.onToggleWatched) {
            this.announce('Sessions are read-only here', { key: 'session', tone: 'warn' });
            return false;
        }
        try {
            const ok = await this.onToggleWatched(id, watched);
            if (!ok)
                this.announce(`Could not ${watched ? 'watch' : 'unwatch'} session ${id}`, {
                    key: 'session',
                    tone: 'error',
                });
            return ok;
        } catch (error) {
            this.announce(error instanceof Error ? error.message : String(error), {
                key: 'session',
                tone: 'error',
            });
            return false;
        }
    }

    usage(): UsageSummary {
        const tab = this.registry.active();
        return usageFromNodes(tab ? tabKernel(tab).nodes : []);
    }

    setAsOf(seq?: number): void {
        this.#asOf = seq;
        const badge = el('asof-badge');
        if (seq === undefined) {
            el('app').removeAttribute('data-asof');
            badge.hidden = true;
        } else {
            el('app').dataset['asof'] = String(seq);
            badge.textContent = `as of ${seq}`;
            badge.hidden = false;
            el('readonly-message').textContent =
                `Viewing entry ${seq} (read-only) — prompt and actions are hidden. Return to present to use them.`;
        }
        this.renderInsights();
        // Record normally: under applyAddress the outer suppression makes this a no-op, while a
        // standalone as-of change becomes a history entry Back/Forward can restore.
        this.#recordHistory();
    }

    /** One command line steers view, landmark, time, tab, layout and node lookup. */
    #runVerb(value: string): boolean {
        const [verb, ...rest] = value.trim().split(/\s+/);
        const tab = this.registry.active();
        if (verb === 'window') {
            const action = rest[0] ?? 'open';
            return action === 'close'
                ? this.closeHud()
                : action === 'focus'
                  ? this.focusHud()
                  : this.openHud();
        }
        if (verb === 'plan' || verb === 'task') {
            this.setView('tasks');
            const root = tab ? planView(tabKernel(tab)).root : undefined;
            if (root) this.reveal(root);
            return true;
        }
        if (verb === 'retry') {
            const view = tab ? planView(tabKernel(tab)) : undefined;
            const retry = view?.nodes.find((node) => node.data?.['role'] === 'retry');
            if (retry) this.reveal(retry.id);
            return Boolean(retry);
        }
        if (verb === 'source') {
            this.setView('graph');
            const root = tab ? sourceView(tabKernel(tab)).root : undefined;
            if (root) this.reveal(root);
            return Boolean(root);
        }
        if (verb === 'agent') return this.toggleTeam();
        if (verb === 'ctx' || verb === 'context') {
            const action = rest[0];
            return action === 'close'
                ? this.toggleContextCanvas(false)
                : action === 'open'
                  ? this.toggleContextCanvas(true)
                  : this.toggleContextCanvas();
        }
        if (verb === 'steer') {
            this.#teamSteer(rest.join(' '));
            return true;
        }
        if (verb === 'approve') {
            document.getElementById('approve-button')?.click();
            return true;
        }
        return false;
    }

    lens(query: string): boolean {
        const command = parseLens(query);
        if (!command) {
            this.announce(`Unknown Lens command: ${query}`);
            return false;
        }
        if (command.kind === 'mode') return this.applyMode(command.value);
        if (command.kind === 'view') this.setView(command.value);
        if (command.kind === 'rung') this.setRung(command.value);
        if (command.kind === 'asOf') this.setAsOf(command.value);
        if (command.kind === 'tab') return this.setTab(command.value);
        if (command.kind === 'layout') this.setLayout(command.value);
        if (command.kind === 'focus') this.reveal(command.value);
        if (command.kind === 'why') {
            const tab = this.registry.active();
            const id = tab?.view.selection;
            const provenance = tab && id ? provenanceFor(tab, id) : undefined;
            const plan = id ? planExplanation(planView(tabKernel(tab!)), id) : undefined;
            const churn = this.#terminal()?.churn();
            const telemetry = churn
                ? ` · churn ${churn.mounted} mounted / ${churn.unmounted} unmounted / ${churn.slides} slides`
                : '';
            this.announce(
                provenance
                    ? `${id} came from commit ${provenance.sequence} via ${provenance.source} · plan answers ${plan?.why.answerIds.size ?? 0} node(s)${telemetry}`
                    : 'Select a node to ask why it is here',
            );
            return true;
        }
        if (command.kind === 'profile') return this.setProfile(command.value);
        if (command.kind === 'verb') return this.#runVerb(command.value);
        if (command.kind === 'help') this.toggleHelp(true);
        if (command.kind === 'find') {
            const model: GraphViewData = {
                nodes: this.#presented.nodes.map((node) => ({
                    id: node.id,
                    label: `${labelForNode({
                        kind: node.kind,
                        label: node.label ?? node.id,
                        status: String(node.data?.['status'] ?? ''),
                        data: node.data,
                    })} ${dataText(node)}`,
                    kind: node.kind,
                    status: String(node.data?.['status'] ?? ''),
                    data: node.data,
                })),
                edges: this.#presented.edges.map((edge) => ({
                    id: edge.id,
                    source: edge.source,
                    target: edge.target,
                    kind: edge.kind,
                })),
            };
            const matches = rankedSearch(model, command.value)
                .filter(
                    (node) =>
                        (!command.status ||
                            String(node.data?.['status'] ?? '') === command.status) &&
                        (!command.nodeKind || node.kind === command.nodeKind),
                )
                .sort((a, b) => a.id.localeCompare(b.id));
            const [hit] = matches;
            if (!hit) {
                this.announce(`No committed node matches ${command.value}`);
                return false;
            }
            this.reveal(hit.id);
        }
        this.announce(`Lens ${query}`);
        this.#recordHistory();
        return true;
    }

    applyShot(id: string): void {
        this.#shot = id;
        const rail = shotById(id)?.rail ?? 'graph';
        this.setView(VIEW_NAMES.includes(rail) ? rail : 'graph');
        this.announce(`Shot ${id}`);
    }

    loadShot(id: string, options?: { readonly replay?: boolean; readonly asOf?: number }): boolean {
        const feed = options?.replay
            ? replayFeed(id, this.#seed)
            : options?.asOf !== undefined
              ? asOfFeed(id, options.asOf)
              : localFeed(undefined, this.#seed, id);
        this.loadFeed(feed);
        this.setAsOf(options?.asOf);
        this.applyShot(id);
        return true;
    }

    setStory(id: string): boolean {
        const story = storyByID(id);
        if (!story) return false;
        this.#story = story;
        return true;
    }

    async scrub(index: number): Promise<boolean> {
        const frame = this.#story?.frames[index];
        if (!frame) return false;
        this.#replayPending = Boolean('replayId' in frame && frame.replayId);
        if ('shot' in frame) {
            if (frame.observer) {
                this.announce('Observer chapters need a read-only stream — open ?observer=1');
                return false;
            }
            this.loadShot(frame.shot, { replay: Boolean(frame.replayId), asOf: frame.asOf });
        } else if (frame.action === 'prompt') {
            const input = el<HTMLInputElement>('prompt-input');
            input.value = frame.value ?? '';
            el<HTMLFormElement>('prompt-form').requestSubmit();
        } else if (frame.action === 'approve') {
            el<HTMLButtonElement>('approve-button').click();
        } else if (frame.action === 'setView') {
            this.setView(frame.value as ViewName);
        } else if (frame.action === 'setTab') {
            this.setTab(frame.value ?? '');
        } else {
            this.reveal(frame.value ?? '');
        }
        this.#chapter = index;
        const caption = `Chapter ${index + 1}: ${frame.caption}`;
        this.#appendInspector(`<br>route: ${escapeHTML(caption)}`);
        this.renderRoute();
        this.announce(caption);
        return true;
    }

    permalink(): string {
        const tab = this.registry.active();
        const params = new URLSearchParams({ s: tab?.id ?? '' });
        if (this.#shot) params.set('shot', this.#shot);
        if (this.#viewName !== 'graph') params.set('view', this.#viewName);
        if (this.#rung !== 'fact') params.set('rung', this.#rung);
        if (this.#layoutName !== 'grid') params.set('layout', this.#layoutName);
        if (this.#profile.id !== 'studio') params.set('profile', this.#profile.id);
        if (this.#modules.length) params.set('modules', this.#modules.join(','));
        if (this.#consolePolicyID !== 'logs') params.set('policy', this.#consolePolicyID);
        if (this.#asOf !== undefined) params.set('asOf', String(this.#asOf));
        if (this.#seed !== 'fixed') params.set('seed', this.#seed);
        if (tab?.view.focus) params.set('focus', tab.view.focus);
        const selection = this.#terminalController?.selection();
        if (selection) params.set('sel', terminalRangeKey(selection));
        const tail = this.#terminalController?.tail();
        if (tail) params.set('tail', tail);
        const palette = this.#terminalController?.palette();
        if (palette && palette !== 'classic') params.set('pal', palette);
        const detail = this.#consoleDetailKey();
        if (detail) params.set('det', detail);
        if (this.#consoleSelector.search) params.set('q', this.#consoleSelector.search);
        const mode = this.#consoleSelector.mode;
        if (mode && mode !== 'live') params.set('mode', mode);
        const lens = this.#lensTrail.current?.id;
        if (lens) params.set('lens', lens);
        const bookmark = [...this.#bookmarks.values()].at(-1);
        if (bookmark) params.set('bm', terminalBookmark.encode(bookmark));
        if (this.#labs) params.set('wlabs', 'on');
        if (this.#labs && this.#weaveHandle) {
            params.set('weave', this.#weaveHandle.mode());
            params.set('wsel', this.#weaveHandle.selection());
            if (this.#weaveHandle.query()) params.set('wq', this.#weaveHandle.query());
        }
        if (this.#regionsEnabled) params.set('regions', 'on');
        if (this.#lodOverride) params.set('lod', this.#lodOverride);
        const pres = terminalPresentationKey(this.#consolePresentation);
        if (pres) params.set('pres', pres);
        const viewport = this.renderer.getViewport?.();
        if (viewport) params.set('zoom', viewport.zoom.toFixed(3));
        return `${location.pathname}?${params.toString()}`;
    }

    applyPermalink(value: string): boolean {
        const params = new URLSearchParams(value.includes('?') ? value.split('?')[1] : value);
        const view = params.get('view');
        const rung = params.get('rung');
        const layout = params.get('layout');
        const asOf = Number(params.get('asOf'));
        const zoom = Number(params.get('zoom'));
        const mode = params.get('mode');
        return this.applyAddress({
            s: params.get('s') ?? undefined,
            shot: params.get('shot') ?? undefined,
            view: view && VIEW_NAMES.includes(view as ViewName) ? (view as ViewName) : undefined,
            rung: rung && isRung(rung) ? rung : undefined,
            layout:
                layout && LAYOUT_NAMES.includes(layout as LayoutName)
                    ? (layout as LayoutName)
                    : undefined,
            asOf: params.has('asOf') && Number.isFinite(asOf) ? asOf : undefined,
            zoom: params.has('zoom') && Number.isFinite(zoom) ? zoom : undefined,
            focus: params.get('focus') ?? undefined,
            sel: params.get('sel') ?? undefined,
            tail: params.get('tail') ?? undefined,
            pal: params.get('pal') ?? undefined,
            det: params.get('det') ?? undefined,
            q: params.get('q') ?? undefined,
            mode:
                mode && TERMINAL_MODES.includes(mode as TerminalMode)
                    ? (mode as TerminalMode)
                    : undefined,
            lens: params.get('lens') ?? undefined,
            bm: params.get('bm') ?? undefined,
            regions: params.get('regions') ?? undefined,
            pres: params.get('pres') ?? undefined,
            wlabs: params.get('wlabs') ?? undefined,
            weave: params.get('weave') ?? undefined,
            wsel: params.get('wsel') ?? undefined,
            wq: params.get('wq') ?? undefined,
            profile: params.get('profile') ?? undefined,
            modules: params.get('modules') ?? undefined,
            policy: params.get('policy') ?? undefined,
        });
    }

    address(): Address {
        const viewport = this.renderer.getViewport?.();
        const inConsole = this.#viewName === 'transcript';
        const selection = inConsole ? this.#terminalController?.selection() : undefined;
        const tail = inConsole ? this.#terminalController?.tail() : undefined;
        const bookmark = inConsole ? [...this.#bookmarks.values()].at(-1) : undefined;
        return {
            s: this.registry.activeID() || undefined,
            shot: this.#shot,
            view: this.#viewName === 'graph' ? undefined : this.#viewName,
            rung: this.#rung === 'fact' ? undefined : this.#rung,
            layout: this.#layoutName === 'grid' ? undefined : this.#layoutName,
            asOf: this.#asOf,
            zoom: viewport?.zoom,
            focus: this.registry.active()?.view.focus,
            sel: selection ? terminalRangeKey(selection) : undefined,
            tail: tail || undefined,
            pal:
                inConsole && this.#terminalController?.palette() !== 'classic'
                    ? this.#terminalController?.palette()
                    : undefined,
            det: this.#consoleDetailKey(),
            q: inConsole ? this.#consoleSelector.search : undefined,
            mode: inConsole ? this.#consoleSelector.mode : undefined,
            lens: inConsole ? this.#lensTrail.current?.id : undefined,
            bm: bookmark ? terminalBookmark.encode(bookmark) : undefined,
            regions: inConsole && this.#regionsEnabled ? 'on' : undefined,
            lod: inConsole ? this.#lodOverride : undefined,
            pres: inConsole
                ? terminalPresentationKey(this.#consolePresentation) || undefined
                : undefined,
            wlabs: this.#labs ? 'on' : undefined,
            weave: this.#labs ? this.#weaveHandle?.mode() : undefined,
            wsel: this.#labs ? this.#weaveHandle?.selection() : undefined,
            wq: this.#labs && this.#weaveHandle?.query() ? this.#weaveHandle.query() : undefined,
            profile: this.#profile.id,
            modules: this.#modules.join(',') || undefined,
            policy: this.#consolePolicyID === 'logs' ? undefined : this.#consolePolicyID,
        };
    }

    #consoleDetailKey(): string | undefined {
        if (this.#viewName !== 'transcript') return undefined;
        return this.#detailMode !== 'inline' || this.#expandedLine
            ? detailKey(this.#detailMode, this.#expandedLine)
            : undefined;
    }

    #setConsoleDetail(mode: ConsoleDetailMode, expanded?: string): void {
        this.#detailMode = mode;
        this.#expandedLine = expanded;
        this.#consoleFramed = false;
        this.refresh();
    }

    consoleSelect(selector: TerminalSelector = {}): TerminalSelector {
        this.#consoleSelector = selector;
        Object.assign(this.#consolePresentation, { highlightMatches: Boolean(selector.search) });
        this.#terminalController?.setSelector(selector);
        this.#refreshConsoleSidecar();
        this.refresh();
        return selector;
    }

    /** Toggle focus/compact view: last user prompt, tool summary, final answer. */
    toggleFocusMode(): boolean {
        this.#focusMode = !this.#focusMode;
        if (this.#focusMode) {
            const lines = this.#terminalController?.view().lines ?? [];
            const filter = makeFocusFilter(lines);
            this.consoleSelect({ ...this.#consoleSelector, filter });
            this.announce('Focus view on');
        } else {
            this.consoleSelect({ ...this.#consoleSelector, filter: undefined });
            this.announce('Focus view off');
        }
        this.renderStatus();
        return this.#focusMode;
    }

    consoleMode(mode?: TerminalMode): TerminalMode {
        const next = mode ?? this.#consoleSelector.mode ?? 'live';
        this.consoleSelect({ ...this.#consoleSelector, mode: next });
        return next;
    }

    consolePresentation(presentation: TerminalPresentation): TerminalPresentation {
        Object.assign(this.#consolePresentation, presentation);
        this.refresh();
        if (this.#viewName === 'transcript') this.#applyConsoleFidelity();
        return this.#consolePresentation;
    }

    /** Opt in to structural console edges and a group frame over the current lens. */
    consoleGraph(enabled?: boolean): boolean {
        const next = enabled ?? !this.#consolePresentation.graphEdges;
        this.consolePresentation({ graphEdges: next });
        this.announce(`Console graph ${next ? 'on' : 'off'}`);
        return next;
    }

    /** Pin a fidelity band, or `auto` to follow camera zoom again. Any string is accepted for free scaling. */
    consoleLOD(band?: string): string {
        if (band === undefined) return this.#lodOverride ?? this.#consoleLOD;
        const previous = this.#lodOverride ?? this.#consoleLOD;
        if (band === 'auto') {
            this.#lodOverride = undefined;
            this.#consoleLOD = terminalLODFor(
                this.#scale.normalizedAt(this.renderer.getViewport().zoom),
            );
        } else {
            this.#lodOverride = band;
            this.#consoleLOD = band;
        }
        Object.assign(this.#consolePresentation, { zoomLOD: true });
        this.#terminalController?.refresh();
        this.#playConsoleFidelity(previous, this.#consoleLOD);
        this.announce(`Console fidelity: ${this.#consoleLOD}`);
        return this.#consoleLOD;
    }

    /** The compact line projection of any committed node set replaces its nodes in place. */
    viewLines(ids: readonly string[], label?: string): LineView | undefined {
        const tab = this.registry.active();
        if (!tab) return undefined;
        const kernel = tabKernel(tab);
        const known = new Set(kernel.nodes.map((node) => node.id));
        const order = terminalOrder(this.#consoleLines(kernel));
        const nodes = [...new Set(ids)]
            .filter((id) => known.has(id))
            .sort(
                (a, b) =>
                    (order.get(a) ?? Number.MAX_SAFE_INTEGER) -
                    (order.get(b) ?? Number.MAX_SAFE_INTEGER),
            );
        if (!nodes.length) return undefined;
        for (const view of [...this.#views.values()])
            if (view.nodes.some((id) => nodes.includes(id))) this.#views.delete(view.id);
        const view = {
            id: `view:${nodes[0]}`,
            nodes,
            label: label ?? `${nodes.length} lines`,
        };
        this.#views.set(view.id, view);
        this.refresh();
        this.announce(`Line view · ${view.label}`);
        return view;
    }

    viewRange(startID: string, endID: string): LineView | undefined {
        const tab = this.registry.active();
        if (!tab) return undefined;
        const lines = this.#consoleLines(tabKernel(tab));
        const order = terminalOrder(lines);
        const start = order.get(startID);
        const end = order.get(endID);
        if (start === undefined || end === undefined) return undefined;
        const ids = lines
            .slice(Math.min(start, end), Math.max(start, end) + 1)
            .map((line) => line.id);
        const chapter = terminalChapters(lines).find(
            (entry) => entry.startID === startID && entry.endID === endID,
        );
        return this.viewLines(ids, chapter?.label);
    }

    viewSelection(): LineView | undefined {
        const selection = this.#terminalController?.selection();
        if (selection) {
            const lines = this.#terminalController?.lines() ?? [];
            const view = this.viewLines(
                terminalRangeIDs(selection, terminalOrder(lines)),
                'Console selection',
            );
            if (view && this.#viewName === 'transcript') this.setView('graph');
            return view;
        }
        const focus = this.address().focus;
        if (!focus) return undefined;
        const group = this.#groups.find((entry) => entry.members.includes(focus));
        return this.viewLines(group?.members ?? [focus], group ? 'Group' : undefined);
    }

    unview(id: string): boolean {
        if (!this.#views.delete(id)) return false;
        this.refresh();
        this.announce('Line view unfolded');
        return true;
    }

    views(): readonly LineView[] {
        const tab = this.registry.active();
        if (!tab) return [];
        const known = new Set(tabKernel(tab).nodes.map((node) => node.id));
        return [...this.#views.values()].filter((view) => view.nodes.some((id) => known.has(id)));
    }

    viewModes(): readonly ViewMode[] {
        return VIEW_MODES;
    }

    modeState(): {
        readonly view: ViewName;
        readonly layout: LayoutName;
        readonly profile: string;
        readonly lod: string;
        readonly weave?: string;
        readonly scope?: 'turn' | 'group' | 'focus';
        readonly focus?: number;
        readonly parts: readonly string[];
    } {
        return {
            view: this.#viewName,
            layout: this.#layoutName,
            profile: this.#consolePolicyID,
            lod: this.#lodOverride ?? this.#consoleLOD,
            ...(this.#labs && this.#weaveHandle ? { weave: this.#weaveHandle.mode() } : {}),
            ...(this.#scope === 'all' ? {} : { scope: this.#scope }),
            ...(this.#focusDepth > 0 ? { focus: this.#focusDepth } : {}),
            parts: this.views().map((view) => view.id),
        };
    }

    heuristicMode(): string {
        const tab = this.registry.active();
        const focus = tab?.view.focus;
        const context: ModeContext = {
            view: this.#viewName,
            nodeCount: tab ? tabKernel(tab).nodes.length : 0,
            selection: Boolean(this.#terminalController?.selection() ?? tab?.view.selection),
            coveredFocus: Boolean(focus && this.views().some((view) => view.nodes.includes(focus))),
        };
        return heuristicMode(context);
    }

    applyMode(id: string): boolean {
        const mode = VIEW_MODES.find((entry) => entry.id === id);
        if (!mode) {
            this.announce(`Unknown view mode: ${id}`);
            return false;
        }
        const value = id.slice(id.indexOf(':') + 1);
        switch (mode.scope) {
            case 'view':
                this.setView(value as ViewName);
                break;
            case 'layout':
                this.setView('graph');
                this.setLayout(value as LayoutName);
                break;
            case 'part':
                this.#applyPartMode(value);
                break;
            case 'scope':
                if (!this.#applyScope(value)) return false;
                break;
            case 'focus': {
                const focus = this.registry.active()?.view.focus;
                if (!FOCUS_DEPTHS.includes(value as (typeof FOCUS_DEPTHS)[number]) || !focus) {
                    this.announce('Select a node before grading focus');
                    return false;
                }
                this.#focusDepth = Number(value);
                this.refresh();
                break;
            }
            case 'profile':
                this.setView('transcript');
                this.setConsoleProfile(value);
                break;
            case 'lod':
                this.setView('transcript');
                this.consoleLOD(value);
                break;
            case 'weave':
                this.enableLabs();
                this.toggleWeave(true);
                this.setWeaveMode(WEAVE_MODES.indexOf(value as (typeof WEAVE_MODES)[number]));
                break;
        }
        this.announce(`Mode ${id}`);
        this.#recordHistory();
        return true;
    }

    #applyPartMode(value: string): void {
        if (value === 'lines') {
            this.viewSelection();
            return;
        }
        const focus = this.registry.active()?.view.focus;
        const covering = this.views().find((view) => focus && view.nodes.includes(focus));
        if (covering) this.unview(covering.id);
    }

    #applyScope(value: string): boolean {
        if (value === 'all') {
            this.#scope = 'all';
            this.refresh();
            return true;
        }
        if (value !== 'turn' && value !== 'group' && value !== 'focus') return false;
        const tab = this.registry.active();
        const focus = tab?.view.focus;
        if (!tab || !focus) {
            this.announce('Select a node before scoping');
            return false;
        }
        if (value === 'turn' && !this.#turnIDs(tabKernel(tab), focus))
            this.announce('The focused node is not in a turn; scoped to it', { tone: 'warn' });
        if (value === 'group' && !this.#groups.some((group) => group.members.includes(focus)))
            this.announce('The focused node has no group; scoped to it', { tone: 'warn' });
        this.#scope = value;
        this.refresh();
        return true;
    }

    renderModeBadge(): void {
        const badge = el<HTMLButtonElement>('mode-badge');
        const state = this.modeState();
        const layers = [
            state.scope ? `scope: ${state.scope}` : '',
            state.focus ? `focus: ${state.focus}` : '',
        ].filter(Boolean);
        badge.textContent = layers.length ? `mode: ${layers.join(' · ')}` : 'mode: default';
        badge.dataset['tone'] = layers.length ? 'accent' : 'muted';
    }

    openModeGallery(): boolean {
        const gallery = el('mode-gallery');
        gallery.hidden = false;
        el<HTMLInputElement>('mode-filter').value = '';
        this.#renderModeGallery('');
        this.#openOverlay('modes', gallery, el<HTMLInputElement>('mode-filter'), () =>
            this.closeModeGallery(),
        );
        this.announce('Mode gallery');
        return true;
    }

    closeModeGallery(): void {
        this.#closeOverlay('modes', el('mode-gallery'));
    }

    filterModeGallery(query: string): void {
        this.#modeIndex = 0;
        this.#renderModeGallery(query);
    }

    stepModeGallery(delta: number): void {
        const options = this.#modeOptions();
        if (!options.length) return;
        this.#modeIndex = (this.#modeIndex + delta + options.length) % options.length;
        this.#markModeGallery();
    }

    chooseModeGallery(): boolean {
        const options = this.#modeOptions();
        const id = (options[this.#modeIndex] ?? options[0])?.dataset['modeId'];
        if (!id) return false;
        this.applyMode(id);
        this.closeModeGallery();
        return true;
    }

    #modeOptions(): readonly HTMLButtonElement[] {
        return [...el('mode-gallery-list').querySelectorAll<HTMLButtonElement>('.mode-option')];
    }

    #renderModeGallery(query: string): void {
        const near = query.trim().toLowerCase();
        const state = this.modeState();
        const groups = MODE_SCOPES.map((scope) => ({
            scope,
            modes: VIEW_MODES.filter(
                (mode) =>
                    mode.scope === scope &&
                    (!near || `${mode.id} ${mode.label}`.toLowerCase().includes(near)),
            ),
        })).filter((group) => group.modes.length);
        el('mode-gallery-list').replaceChildren(
            ...groups.flatMap(({ scope, modes }) => {
                const heading = document.createElement('h3');
                heading.className = 'mode-group';
                heading.textContent = MODE_SCOPE_LABELS[scope];
                return [
                    heading,
                    ...modes.map((mode) => {
                        const option = document.createElement('button');
                        option.type = 'button';
                        option.className = 'mode-option';
                        option.setAttribute('role', 'option');
                        option.id = `mode-option-${mode.id.replaceAll(':', '-')}`;
                        option.dataset['modeId'] = mode.id;
                        option.setAttribute(
                            'aria-selected',
                            String(this.#isModeApplied(mode, state)),
                        );
                        option.textContent = `${mode.label}${mode.experimental ? ' · experimental' : ''}`;
                        return option;
                    }),
                ];
            }),
        );
        const applied = [
            state.scope ? `scope ${state.scope}` : '',
            state.focus ? `focus ring ${state.focus}` : '',
        ].filter(Boolean);
        el('mode-gallery-applied').textContent = applied.length
            ? `Applied: ${applied.join(' · ')}`
            : 'Applied: default projection';
        this.#modeIndex = 0;
        this.#markModeGallery();
    }

    #markModeGallery(): void {
        const options = this.#modeOptions();
        options.forEach((option, index) => {
            option.dataset['active'] = String(index === this.#modeIndex);
            option.tabIndex = index === this.#modeIndex ? 0 : -1;
        });
        el<HTMLInputElement>('mode-filter').setAttribute(
            'aria-activedescendant',
            options[this.#modeIndex]?.id ?? '',
        );
        options[this.#modeIndex]?.scrollIntoView({ block: 'nearest' });
    }

    #isModeApplied(mode: ViewMode, state: ReturnType<DurableHost['modeState']>): boolean {
        switch (mode.scope) {
            case 'view':
                return mode.id === `view:${state.view}`;
            case 'layout':
                return state.view === 'graph' && mode.id === `layout:${state.layout}`;
            case 'part':
                return mode.id === 'part:lines' && state.parts.length > 0;
            case 'scope':
                return mode.id === `scope:${state.scope ?? 'all'}`;
            case 'focus':
                return mode.id === `focus:${state.focus}`;
            case 'profile':
                return state.view === 'transcript' && mode.id === `profile:${state.profile}`;
            case 'lod':
                return state.view === 'transcript' && mode.id === `lod:${state.lod}`;
            case 'weave':
                return mode.id === `weave:${state.weave}`;
        }
    }

    /** Replace every viewed node set with one compact, scrollable line card. */
    #foldViews(model: RenderModel): RenderModel {
        if (this.#viewName !== 'graph' || !this.#views.size) return model;
        const byID = new Map(model.nodes.map((node) => [node.id, node] as const));
        const memberOf = new Map<string, string>();
        const removed = new Set<string>();
        const views: RenderNode[] = [];
        for (const view of this.#views.values()) {
            const members = view.nodes.flatMap((id) => byID.get(id) ?? []);
            if (!members.length) continue;
            const xs = members.map((node) => [
                node.position[0] - (node.size?.[0] ?? 0) / 2,
                node.position[0] + (node.size?.[0] ?? 0) / 2,
            ]);
            const ys = members.map((node) => [
                node.position[1] - (node.size?.[1] ?? 0) / 2,
                node.position[1] + (node.size?.[1] ?? 0) / 2,
            ]);
            const minX = Math.min(...xs.map(([left]) => left));
            const maxX = Math.max(...xs.map(([, right]) => right));
            const minY = Math.min(...ys.map(([bottom]) => bottom));
            const maxY = Math.max(...ys.map(([, top]) => top));
            const width = Math.max(280, Math.min(380, maxX - minX + 32));
            const height = Math.max(140, Math.min(220, maxY - minY + 76));
            const lines = view.nodes
                .map((id) => this.#nodeLine(id))
                .filter((line): line is TerminalLine => line !== undefined);
            views.push({
                id: view.id,
                kind: 'line-view',
                label: `${view.label} · ${lines.length} lines`,
                shape: 'card',
                html: this.#lineViewHTML(view, lines),
                position: [(minX + maxX) / 2, (minY + maxY) / 2, 0],
                size: [width, height, 1],
                status: 'neutral',
                interactive: true,
                data: {
                    lineView: true,
                    view: view.id,
                    nodes: view.nodes,
                    useRawHtml: true,
                },
            });
            for (const member of members) {
                removed.add(member.id);
                memberOf.set(member.id, view.id);
            }
        }
        if (!views.length) return model;
        const nodes = model.nodes.filter((node) => !removed.has(node.id));
        const edges: RenderEdge[] = [];
        const seen = new Set<string>();
        for (const edge of model.edges) {
            const source = memberOf.get(edge.source) ?? edge.source;
            const target = memberOf.get(edge.target) ?? edge.target;
            if (source === target) continue;
            const key = `${source}->${target}:${edge.kind}`;
            if (seen.has(key)) continue;
            seen.add(key);
            edges.push({ ...edge, id: key, source, target });
        }
        return { ...model, nodes: [...nodes, ...views], edges };
    }

    #nodeLine(id: string): TerminalLine | undefined {
        const tab = this.registry.active();
        if (!tab) return undefined;
        const kernel = tabKernel(tab);
        const line = this.#consoleLines(kernel).find((entry) => entry.id === id);
        if (line) return line;
        const node = kernel.nodes.find((entry) => entry.id === id);
        if (!node) return undefined;
        return {
            id: node.id,
            kind: node.kind,
            status: String(node.data?.['status'] ?? 'complete'),
            label: node.label ?? node.id,
            text: dataText(node) || node.label || node.id,
            octave: 0,
        };
    }

    #lineViewHTML(view: LineView, lines: readonly TerminalLine[]): string {
        const glyphs = terminalPalette(this.#terminalController?.palette() ?? 'classic').glyphs;
        const rows = lines
            .map(
                (line) =>
                    `<div class="sg-line-view-row">${terminalLineHTML(line, glyphs, { band: 'detail' })}</div>`,
            )
            .join('');
        return `<div class="sg-line-view"><div class="sg-line-view-head"><strong>${escapeHTML(view.label)}</strong><span>${lines.length} lines</span><button type="button" class="sg-line-view-unfold" data-view-action="unfold" data-view-id="${escapeHTML(view.id)}">Unfold</button></div><div class="sg-line-view-body">${rows}</div></div>`;
    }

    #windowBand(): GraphWindowBand {
        const band = this.#consoleLOD;
        return band === 'dot' || band === 'glyph' || band === 'card' || band === 'detail'
            ? band
            : 'detail';
    }

    #innerModel(kernel: Kernel): InnerWidgetModel {
        const container =
            kernel.nodes.find((node) => node.kind === 'conversation')?.id ?? 'session';
        const widgets = kernel.nodes
            .filter(
                (node) =>
                    !node.id.startsWith('inner:') &&
                    (node.kind === 'artifact' ||
                        node.kind === 'config' ||
                        node.kind === 'state' ||
                        typeof node.data?.['path'] === 'string'),
            )
            .slice(0, 6);
        const items: InnerWidgetItem[] = innerPlacements(
            widgets.map((node) => ({
                id: node.id,
                label: node.label,
                kind: node.kind,
                role: node.kind,
                children: [],
            })),
            'grid',
        ).map(({ chip, left, top, width, height }) => ({
            id: chip.id,
            label: chip.label,
            kind: chip.kind,
            detail: chip.kind,
            x: left,
            y: top,
            width,
            height,
        }));
        return { container, items };
    }

    #innerState(kernel: Kernel, windowID: string): InnerWidgetState {
        const prefix = `inner:${this.#innerModel(kernel).container}:`;
        return {
            folded: this.#innerFolded.get(windowID) ?? false,
            detached: kernel.nodes
                .filter((node) => node.id.startsWith(prefix))
                .map((node) => node.id.slice(prefix.length)),
        };
    }

    #windowBody(tab: string, kernel: Kernel, title: string, windowID: string): string {
        const rows = (items: readonly string[]) =>
            items.map((item) => `<div class="gw-row">· ${escapeHTML(item)}</div>`).join('');
        if (tab === 'inner') {
            const model = this.#innerModel(kernel);
            const state = this.#innerState(kernel, windowID);
            return foldableNodeHTML({
                label: title,
                model,
                state,
                stats: innerWidgetStats(model, state),
            });
        }
        if (tab === 'facts')
            return rows(kernel.nodes.slice(0, 6).map((node) => `${node.kind} · ${node.label}`));
        if (tab === 'edges') {
            const counts = new Map<string, number>();
            for (const edge of kernel.edges)
                counts.set(edge.kind, (counts.get(edge.kind) ?? 0) + 1);
            return rows([...counts].map(([kind, count]) => `${kind} · ${count}`));
        }
        if (tab === 'actions')
            return `<div class="gw-actions">${[
                ['center', 'CENTER'],
                ['lens', 'LENS'],
                ['max', 'MAX'],
                ['close', 'CLOSE'],
            ]
                .map(([action, label]) => graphWindowAction(action, windowID, label))
                .join('')}</div>`;
        return `<div class="gw-row"><b>${escapeHTML(title)}</b><span class="gw-pill">${kernel.nodes.length} facts</span></div>${rows(
            kernel.nodes.slice(0, 3).map((node) => `${node.kind} · ${node.label}`),
        )}`;
    }

    #embedLabWindow(model: RenderModel, kernel: Kernel, tabID: string): RenderModel {
        const parent = model.nodes.find((node) => node.kind === 'conversation');
        if (!parent) return model;
        const id = `lab-window:${tabID}`;
        const state = this.#windowState.get(id) ?? {
            tab: 'detail',
            focused: false,
            hidden: false,
        };
        this.#windowState.set(id, state);
        if (state.hidden) return model;
        const node: RenderNode = {
            id,
            kind: 'lab-window',
            label: `Session — ${parent.label}`,
            shape: 'card',
            html: graphWindowHTML({
                id,
                title: parent.label,
                status: `${kernel.nodes.length} facts`,
                tabs: ['detail', 'facts', 'edges', 'inner', 'actions'],
                activeTab: state.tab,
                focused: state.focused,
                band: this.#windowBand(),
                body: (tab) => this.#windowBody(tab, kernel, parent.label, id),
            }),
            position: [parent.position[0] + 380, parent.position[1], parent.position[2]],
            size: this.#windowMax ? [520, 340, 1] : [340, 240, 1],
            status: 'neutral',
            interactive: true,
            data: { labWindow: true, useRawHtml: true },
        };
        return {
            ...model,
            nodes: [...model.nodes, node],
            edges: [
                ...model.edges,
                {
                    id: `${parent.id}->${id}`,
                    source: parent.id,
                    target: id,
                    kind: 'contains',
                    confidence: 'structural',
                    data: { arrowhead: 'target' },
                },
            ],
        };
    }

    #mountLabTaskbar(): void {
        const bar = document.createElement('div');
        bar.id = 'lab-taskbar';
        bar.className = 'gw-taskbar';
        el('stage').append(bar);
        bar.addEventListener('pointerdown', (event) => {
            const button = (event.target as HTMLElement).closest<HTMLElement>('[data-gw-focus]');
            if (!button?.dataset['gwFocus']) return;
            event.stopPropagation();
            this.#windowAction('focus', button.dataset['gwFocus']);
        });
        bar.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            const button = (event.target as HTMLElement).closest<HTMLElement>('[data-gw-focus]');
            if (!button?.dataset['gwFocus']) return;
            event.preventDefault();
            this.#windowAction('focus', button.dataset['gwFocus']);
        });
    }

    #renderLabTaskbar(tabID: string): void {
        const bar = document.getElementById('lab-taskbar');
        if (!bar) return;
        const id = `lab-window:${tabID}`;
        const state = this.#windowState.get(id);
        const title = this.#presented.nodes.find((node) => node.kind === 'conversation')?.label;
        bar.innerHTML = graphWindowTaskbarHTML([
            {
                id,
                title: `Session — ${title ?? tabID}`,
                focused: state?.focused ?? false,
                hidden: state?.hidden ?? false,
            },
        ]);
    }

    #windowAction(action: string, windowID: string): void {
        const id = windowID.startsWith('lab-window:') ? windowID : `lab-window:${windowID}`;
        const state = this.#windowState.get(id) ?? {
            tab: 'detail',
            focused: false,
            hidden: false,
        };
        const parentID = id.slice('lab-window:'.length);
        if (action.startsWith('tab:')) {
            const tab = action.slice(4);
            this.#windowState.set(id, reduceGraphWindow(state, { type: 'tab', tab }));
            this.announce(`Session window tab: ${tab}`);
        } else if (action === 'focus') {
            this.#windowState.set(id, reduceGraphWindow(state, { type: 'focus' }));
            this.focus(parentID);
            this.announce('Session window focused');
            return;
        } else if (action === 'max') {
            this.#windowMax = !this.#windowMax;
            this.announce(this.#windowMax ? 'Session window maximized' : 'Session window restored');
        } else if (action === 'close') {
            this.#windowState.set(id, reduceGraphWindow(state, { type: 'hide' }));
            this.announce('Session window closed');
        } else if (action === 'lens') {
            this.toggleFocusLens(parentID);
            return;
        } else {
            this.focus(parentID);
            return;
        }
        this.refresh();
    }

    openInnerTab(): boolean {
        if (!this.#labs) return false;
        const id = `lab-window:${this.registry.activeID()}`;
        const state = this.#windowState.get(id) ?? {
            tab: 'detail',
            focused: false,
            hidden: false,
        };
        const tab = state.tab === 'inner' ? 'detail' : 'inner';
        this.#windowState.set(id, reduceGraphWindow(state, { type: 'tab', tab }));
        this.announce(tab === 'inner' ? 'Inner widgets shown' : 'Inner widgets hidden');
        this.refresh();
        return tab === 'inner';
    }

    #innerAction(action: string): void {
        if (!this.#labs) return;
        const tab = this.registry.active();
        if (!tab) return;
        const separator = action.indexOf(':');
        const kind = separator < 0 ? action : action.slice(0, separator);
        const id = separator < 0 ? '' : action.slice(separator + 1);
        const kernel = tabKernel(tab);
        const model = this.#innerModel(kernel);
        const windowID = `lab-window:${tab.id}`;
        const state = this.#innerState(kernel, windowID);

        if (kind === 'fold' || kind === 'unfold' || kind === 'toggle') {
            const next = reduceInnerWidgets(state, { type: kind });
            this.#innerFolded.set(windowID, next.folded);
            this.announce(next.folded ? 'Inner widgets folded' : 'Inner widgets unfolded');
            this.refresh();
            return;
        }
        const item = model.items.find((entry) => entry.id === id);
        if (!item) return;
        const nodeID = innerWidgetNodeID(model.container, id);
        if (kind === 'detach' && !state.detached.includes(id)) {
            this.consume(
                tab.id,
                addNode(nodeID, 'state', item.label, {
                    role: 'widget',
                    detail: item.detail,
                    source: id,
                }),
            );
            this.consume(tab.id, addEdge('contains', model.container, nodeID));
            this.announce(`Detached ${item.label} into the graph`);
            return;
        }
        if (kind === 'reattach' && state.detached.includes(id)) {
            const ops: KernelOp[] = [
                { op: 'remove-edge', id: innerWidgetEdgeID(model.container, id) },
                { op: 'remove-node', id: nodeID },
            ];
            ops.forEach((op) => this.consume(tab.id, op));
            this.announce(`Reattached ${item.label}`);
        }
    }

    toggleTeam(trigger?: HTMLElement): boolean {
        if (!this.#labs) return false;
        const panel = document.getElementById('lab-team');
        if (!panel) return false;
        if (this.#teamEnabled) {
            panel.hidden = true;
            this.announce('Agent team view off');
            trigger?.focus();
            return false;
        }
        this.#teamEnabled = true;
        if (!this.#teamState.active) {
            const agents = this.#teamModel().agents;
            const active =
                [...this.#teamAgentTabs].find(
                    ([, tabID]) => tabID === this.registry.activeID(),
                )?.[0] ?? agents[0]?.id;
            if (active)
                this.#teamState = reduceTeam(this.#teamState, { type: 'select', agentID: active });
        }
        panel.hidden = false;
        this.announce('Agent team view on');
        this.#renderTeam();
        return true;
    }

    #mountLabTeam(): void {
        const panel = document.createElement('section');
        panel.id = 'lab-team';
        panel.hidden = true;
        panel.setAttribute('aria-label', 'Agent team');
        el('stage').append(panel);
        panel.addEventListener('click', (event) => {
            const target = event.target as HTMLElement;
            const select = target.closest<HTMLElement>('[data-team-select]');
            if (select?.dataset['teamSelect']) {
                const agentID = select.dataset['teamSelect'];
                this.#teamState = reduceTeam(this.#teamState, { type: 'select', agentID });
                this.setTab(this.#teamAgentTabs.get(agentID) ?? agentID);
                this.#renderTeam();
                return;
            }
            const tool = target.closest<HTMLElement>('[data-density-tool]');
            if (tool?.dataset['densityTool']) {
                this.#densityTool(tool.dataset['densityTool'] as DensityTool);
                return;
            }
            const action = target.closest<HTMLElement>('[data-team-action]');
            if (action?.dataset['teamAction']) this.#teamAction(action.dataset['teamAction']);
        });
        panel.addEventListener('change', (event) => {
            if (!(event.target instanceof HTMLInputElement) || !event.target.dataset['teamScope'])
                return;
            const ids = [...panel.querySelectorAll<HTMLInputElement>('[data-team-scope]')]
                .filter((input) => input.checked)
                .map((input) => input.dataset['teamScope']!);
            this.#teamState = reduceTeam(this.#teamState, { type: 'scope', ids });
            this.#renderTeam();
        });
    }

    #hudID(): string {
        const tab = this.registry.active();
        if (!tab) return '';
        const kernel = tabKernel(tab);
        return tab.view.focus && kernel.nodes.some((node) => node.id === tab.view.focus)
            ? tab.view.focus
            : planView(kernel).root;
    }

    #hudBody(): string {
        const tab = this.registry.active();
        if (!tab) return '';
        const kernel = tabKernel(tab);
        const id = this.#hudID();
        const close =
            '<button type="button" data-sg-interactive="true" data-hud-action="close">Close</button>';
        const line = (label: string, ids: readonly string[]): string =>
            `<div><b>${escapeHTML(label)}</b> ${escapeHTML(ids.join(', ') || 'none')}</div>`;
        if (id.startsWith('source:')) {
            const view = sourceView(kernel);
            const explain = sourceExplain(view, id);
            return (
                `<div class="gw-plan" data-hud-kind="source"><code>${escapeHTML(id)}</code><pre>${escapeHTML(sourceText(view, id))}</pre>${line('why', explain.why)}${line('containment', explain.containment)}${line('upstream', explain.upstream)}${line('downstream', explain.downstream)}${close}</div>` +
                this.#opTraceHTML() +
                this.#contextHTML(id)
            );
        }
        const explain = planExplanation(planView(kernel), id);
        return (
            `<div class="gw-plan"><code>${escapeHTML(id)}</code>${line('why', [...explain.why.answerIds])}${line('upstream', [...explain.upstream.answerIds])}${line('downstream', [...explain.downstream.answerIds])}${close}</div>` +
            this.#opTraceHTML() +
            this.#contextHTML(id)
        );
    }

    #opTraceHTML(): string {
        const domains = opTrace()
            .map(
                ({ domain, digest, rows, ops }) =>
                    `<div class="op-trace-domain"><b>${escapeHTML(domain.toUpperCase())}</b> <code>${escapeHTML(digest.slice(0, 12))}</code> <span>${rows.length} events · ${ops.length} ops</span></div>` +
                    rows
                        .map(
                            (row) =>
                                `<div class="op-trace-row"><code>${escapeHTML(row.event)}</code><span>${row.ops.map((op) => escapeHTML(opSummary(op))).join(', ') || '—'}</span></div>`,
                        )
                        .join(''),
            )
            .join('');
        return (
            `<div class="gw-plan op-trace" data-hud-kind="ops"><b>Event → op trace</b>${domains}</div>` +
            this.#replayHTML()
        );
    }

    #replayHTML(): string {
        const rows = ['data', 'filesystem', 'source', 'workflow'].flatMap((domain) => {
            const model = replayModel(domain, 2);
            if (!model) return [];
            return [
                `<div class="replay-row"><code>${escapeHTML(domain)}</code><span>step ${model.branch.at}/${model.steps.length} · ${model.branch.nodeCount} nodes · fork@${model.branch.at} · ${escapeHTML(model.digest.slice(0, 12))}</span></div>`,
            ];
        });
        return `<div class="gw-plan replay-model" data-hud-kind="replay"><b>Replay step / branch</b>${rows.join('')}</div>`;
    }

    #contextHTML(id: string): string {
        const tab = this.registry.active();
        if (!tab || !id) return '';
        const view = agentDomain.build(tabKernel(tab));
        const context = turnContext(view, id) ?? turnContext(view);
        if (!context) return '';
        const rows = context.labels
            .map((label) => `<div class="turn-context-row">${escapeHTML(label)}</div>`)
            .join('');
        return `<div class="gw-plan turn-context" data-hud-kind="context"><b>Turn context</b><code>${escapeHTML(context.turnID)}</code><span>${context.nodes} nodes · ${context.edges} edges · ${escapeHTML(context.attention.tone)} ×${context.attention.count}</span>${rows}</div>`;
    }

    #renderHud(): void {
        const pane = document.getElementById('lab-hud');
        const view = this.registry.active()?.view;
        if (!pane || pane.hidden || !view?.hud) return;
        const undoDepth = view.hudUndo?.length ?? 0;
        const redoDepth = view.hudRedo?.length ?? 0;
        const undoReason = undoDepth
            ? 'Undo the last window move or resize'
            : 'No window geometry to undo';
        const redoReason = redoDepth
            ? 'Redo the last window move or resize'
            : 'No window geometry to redo';
        const handles = `<button type="button" data-sg-interactive="true" data-hud-handle="move" aria-label="Move window">MOVE</button><button type="button" data-sg-interactive="true" data-hud-handle="resize" aria-label="Resize window">RESIZE</button><button type="button" data-sg-interactive="true" data-hud-action="follow" aria-label="Follow selection" aria-pressed="${view.hudFollow === true}">FOLLOW</button><button type="button" data-sg-interactive="true" data-hud-action="undo" aria-label="${undoReason}" title="${undoReason}" ${undoDepth ? '' : 'disabled'}>UNDO</button><button type="button" data-sg-interactive="true" data-hud-action="redo" aria-label="${redoReason}" title="${redoReason}" ${redoDepth ? '' : 'disabled'}>REDO</button>`;
        pane.innerHTML =
            handles +
            graphWindowHTML({
                id: 'hud:plan',
                title: this.#hudID().startsWith('source:') ? 'Source' : 'Plan',
                status: view.hudFollow ? 'following' : 'pinned',
                tabs: [],
                activeTab: 'plan',
                focused: true,
                band: 'detail',
                body: () => this.#hudBody(),
            });
        this.#applyHudGeometry();
    }

    #applyHudGeometry(): void {
        const pane = document.getElementById('lab-hud');
        const geometry = this.registry.active()?.view.hud;
        if (!pane || !geometry) return;
        pane.style.left = `${geometry.left}px`;
        pane.style.top = `${geometry.top}px`;
        pane.style.width = `${geometry.width}px`;
        pane.style.height = `${geometry.height}px`;
        pane.style.zIndex = String(geometry.z);
    }

    #placeHud(): void {
        const view = this.registry.active()?.view;
        if (!view?.hud || !view.hudFollow) return;
        const node = view.focus
            ? this.#model?.nodes.find((entry) => entry.id === view.focus)
            : undefined;
        if (!node) return;
        const stage = el('stage');
        const width = stage.clientWidth;
        const height = stage.clientHeight;
        const viewport = this.renderer.getViewport?.();
        const center = viewport?.center ?? [0, 0, 0];
        const extent = viewport?.extent ?? {
            width: width / Math.max(0.01, viewport?.zoom ?? 1),
            height: height / Math.max(0.01, viewport?.zoom ?? 1),
        };
        const x = width / 2 + (node.position[0] - center[0]) * (width / Math.max(1, extent.width));
        const y =
            height / 2 - (node.position[1] - center[1]) * (height / Math.max(1, extent.height));
        const left = Math.max(0, Math.min(width - view.hud.width, x + 18));
        const top = Math.max(0, Math.min(height - view.hud.height, y - 12));
        if (Math.abs(left - view.hud.left) < 1 && Math.abs(top - view.hud.top) < 1) return;
        this.patchView({ hud: { ...view.hud, left, top } });
        this.#applyHudGeometry();
    }

    hudActive(): boolean {
        const pane = document.getElementById('lab-hud');
        return Boolean(pane && !pane.hidden);
    }

    openHud(): boolean {
        const stage = document.getElementById('stage');
        if (!stage) return false;
        let pane = document.getElementById('lab-hud');
        if (!pane) {
            pane = document.createElement('div');
            pane.id = 'lab-hud';
            pane.setAttribute('role', 'region');
            pane.setAttribute('aria-label', 'Plan window');
            pane.tabIndex = -1;
            stage.append(pane);
            pane.addEventListener('pointerdown', (event) => {
                const target = event.target as HTMLElement;
                const handle = target.closest<HTMLElement>('[data-hud-handle]');
                if (handle)
                    this.#beginHudDrag(
                        event,
                        handle.dataset['hudHandle'] === 'resize' ? 'resize' : 'move',
                    );
                const action =
                    target.closest<HTMLElement>('[data-hud-action]')?.dataset['hudAction'];
                if (action === 'close') this.closeHud();
                else if (action === 'follow') this.toggleHudFollow();
                else if (action === 'undo') this.undoHudGeometry();
                else if (action === 'redo') this.redoHudGeometry();
            });
        }
        const tab = this.registry.active();
        if (!tab) return false;
        this.#hudTrigger =
            document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
        if (!tab.view.hud)
            this.patchView({ hud: { left: 24, top: 24, width: 360, height: 240, z: 1 } });
        pane.hidden = false;
        this.#renderHud();
        this.#placeHud();
        pane.focus();
        this.announce('Plan window opened');
        return true;
    }

    closeHud(): boolean {
        const pane = document.getElementById('lab-hud');
        if (!pane || pane.hidden) return false;
        pane.hidden = true;
        this.#hudTrigger?.focus();
        this.announce('Plan window closed');
        return true;
    }

    focusHud(): boolean {
        const pane = document.getElementById('lab-hud');
        if (!pane || pane.hidden) return false;
        pane.focus();
        return true;
    }

    #contextCanvasData(): ContextCanvasSource {
        const tab = this.registry.active();
        return {
            nodes: tab ? tabKernel(tab).nodes : [],
            usage: this.usage(),
            ...(this.#status.contextWindow !== undefined
                ? { contextWindow: this.#status.contextWindow }
                : {}),
        };
    }

    /** One read-mostly context viewer; edits stay in host view state, not durable facts. */
    toggleContextCanvas(force?: boolean): boolean {
        const open = force ?? !this.#contextCanvas;
        if (!open) {
            if (!this.#contextCanvas) return false;
            this.#contextCanvas.dispose();
            this.#contextCanvas = undefined;
            const container = document.getElementById('context-canvas');
            if (container) container.hidden = true;
            this.#contextCanvasTrigger?.focus();
            this.#contextCanvasTrigger = undefined;
            this.announce('Context canvas closed', { key: 'ctx' });
            return false;
        }
        if (this.#contextCanvas) return true;
        const container = document.getElementById('context-canvas');
        if (!container) return false;
        this.#contextCanvasTrigger =
            document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
        container.hidden = false;
        this.#contextCanvas = mountContextCanvas(container, {
            source: () => this.#contextCanvasData(),
            onReveal: (id) => this.reveal(id),
            onDetail: (id) => this.focus(id),
            onMute: (kind) => this.setFilter('kind', kind),
            onResetFilters: () => this.resetFilters(),
            onClose: () => {
                this.toggleContextCanvas(false);
            },
            reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
        });
        this.#contextCanvas.element.querySelector<HTMLElement>('.canvas-viewport')?.focus();
        this.announce(
            'Context canvas open. Arrow keys pan, plus and minus zoom, Enter shows detail.',
            { key: 'ctx' },
        );
        return true;
    }

    setHealth(health: Health | undefined): void {
        this.#health = health;
        if (this.#doctorOpen) this.renderDoctor();
    }

    /** Opt-in localised numbers, costs and times; a host that names none keeps the legacy text. */
    setLocale(locale?: string): void {
        this.#locale = locale ? resolveLocale(locale) : undefined;
        this.renderStatus();
        this.renderDoctor();
    }

    /** Read-only projection of the committed health facts; no command mutates them. */
    openDoctor(): boolean {
        const pane = document.getElementById('lab-doctor');
        if (!pane) return false;
        if (!pane.hidden) {
            pane.focus();
            return true;
        }
        this.#doctorTrigger =
            document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
        pane.hidden = false;
        this.#doctorOpen = true;
        this.renderDoctor();
        pane.focus();
        this.announce('Doctor opened');
        return true;
    }

    closeDoctor(): boolean {
        const pane = document.getElementById('lab-doctor');
        if (!pane || pane.hidden) return false;
        pane.hidden = true;
        this.#doctorOpen = false;
        this.#doctorTrigger?.focus();
        this.#doctorTrigger = undefined;
        this.announce('Doctor closed');
        return true;
    }

    toggleDoctor(force?: boolean): boolean {
        return (force ?? !this.#doctorOpen) ? this.openDoctor() : this.closeDoctor();
    }

    doctorOpen(): boolean {
        return this.#doctorOpen;
    }

    renderDoctor(): void {
        const pane = document.getElementById('lab-doctor');
        if (!pane || pane.hidden) return;
        const model = doctorModel(this.#health, this.#locale);
        pane.dataset['status'] = model.status;
        el('doctor-title').textContent = model.title;
        el('doctor-body').replaceChildren(
            ...model.sections.map((section) => {
                const group = document.createElement('section');
                group.className = 'doctor-section';
                const title = document.createElement('h3');
                title.textContent = section.title;
                const list = document.createElement('dl');
                for (const entry of section.rows) {
                    const term = document.createElement('dt');
                    term.textContent = entry.label;
                    const description = document.createElement('dd');
                    description.textContent = entry.value;
                    if (entry.tone) description.dataset['tone'] = entry.tone;
                    list.append(term, description);
                }
                group.append(title, list);
                return group;
            }),
        );
        this.announce(`${model.title}: ${model.status}`);
    }

    toggleHudFollow(): boolean {
        const tab = this.registry.active();
        const pane = document.getElementById('lab-hud');
        if (!tab?.view.hud || !pane || pane.hidden) return false;
        const next = !tab.view.hudFollow;
        this.patchView({ hudFollow: next });
        this.#renderHud();
        this.#placeHud();
        this.announce(next ? 'Plan window follows the selection' : 'Plan window pinned');
        return next;
    }

    #shiftHudGeometry(from: 'hudUndo' | 'hudRedo', to: 'hudUndo' | 'hudRedo'): boolean {
        const tab = this.registry.active();
        const current = tab?.view.hud;
        const previous = tab?.view[from]?.at(-1);
        if (!tab || !current || !previous) {
            this.announce(`No window geometry to ${from === 'hudUndo' ? 'undo' : 'redo'}`);
            return false;
        }
        this.patchView({
            hud: previous,
            hudFollow: false,
            [from]: tab.view[from]!.slice(0, -1),
            [to]: [...(tab.view[to] ?? []), current].slice(-10),
        });
        this.#renderHud();
        this.#applyHudGeometry();
        this.announce(`Window geometry ${from === 'hudUndo' ? 'undo' : 'redo'} done`);
        return true;
    }

    undoHudGeometry(): boolean {
        return this.#shiftHudGeometry('hudUndo', 'hudRedo');
    }

    redoHudGeometry(): boolean {
        return this.#shiftHudGeometry('hudRedo', 'hudUndo');
    }

    #beginHudDrag(event: PointerEvent, mode: 'move' | 'resize'): void {
        const pane = document.getElementById('lab-hud');
        const tab = this.registry.active();
        const geometry = tab?.view.hud;
        if (!pane || !geometry) return;
        event.preventDefault();
        pane.setPointerCapture(event.pointerId);
        this.patchView({
            hudFollow: false,
            hudUndo: [...(tab.view.hudUndo ?? []), geometry].slice(-10),
            hudRedo: [],
        });
        const { left, top, width, height, z } = geometry;
        const origin = { left, top, width, height, z, x: event.clientX, y: event.clientY };
        const rtl = document.documentElement.dir === 'rtl';
        const bounds = { width: el('stage').clientWidth, height: el('stage').clientHeight };
        const move = (next: PointerEvent): void => {
            const dx = rtl ? origin.x - next.clientX : next.clientX - origin.x;
            const dy = next.clientY - origin.y;
            const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));
            const hud: HudGeometry =
                mode === 'move'
                    ? {
                          left: clamp(origin.left + dx, bounds.width - origin.width),
                          top: clamp(origin.top + dy, bounds.height - origin.height),
                          width,
                          height,
                          z,
                      }
                    : {
                          left,
                          top,
                          z,
                          width: Math.max(240, Math.min(bounds.width - left, width + dx)),
                          height: Math.max(160, Math.min(bounds.height - top, height + dy)),
                      };
            this.patchView({ hud });
            this.#applyHudGeometry();
        };
        const done = (): void => {
            pane.removeEventListener('pointermove', move);
            pane.removeEventListener('pointerup', done);
            pane.removeEventListener('pointercancel', done);
            this.#renderHud();
            this.focusHud();
        };
        pane.addEventListener('pointermove', move);
        pane.addEventListener('pointerup', done);
        pane.addEventListener('pointercancel', done);
    }

    /** Agents are committed run/task nodes; a tab only supplies which sessions to read. */
    #teamModel(): TeamModel {
        const tabs = this.registry.list();
        const kernels = tabs.map((tab) => tab.session.state());
        this.#teamAgentTabs = new Map();
        const agents: TeamAgent[] = kernels.flatMap((kernel, index) => {
            const node = kernel.nodes.find(
                (candidate) =>
                    candidate.kind === 'task' ||
                    candidate.kind === 'run' ||
                    candidate.data?.['role'] === 'agent',
            );
            if (!node) return [];
            const data = node.data ?? {};
            this.#teamAgentTabs.set(node.id, tabs[index]!.id);
            return [
                {
                    id: node.id,
                    label: node.label,
                    role: String(data['role'] ?? data['kind'] ?? 'agent'),
                    status: String(data['status'] ?? 'working'),
                    tool: String(data['tool'] ?? data['phase'] ?? 'run'),
                    tokens:
                        typeof data['tokens'] === 'number' ? data['tokens'] : kernel.nodes.length,
                    files: [
                        ...new Set(
                            kernel.edges
                                .filter((edge) => edge.kind === 'writes' && edge.source === node.id)
                                .map((edge) => edge.target),
                        ),
                    ].slice(0, 3),
                },
            ];
        });
        const links: TeamLink[] = kernels.flatMap((kernel) =>
            kernel.edges
                .filter((edge) => (TEAM_EDGE_KINDS as readonly string[]).includes(edge.kind))
                .map((edge) => ({
                    id: edge.id,
                    source: edge.source,
                    target: edge.target,
                    kind: edge.kind,
                })),
        );
        return { operator: this.registry.activeID(), agents, links };
    }

    #densityModel(): {
        readonly nodes: readonly DensityNode[];
        readonly edges: readonly DensityEdge[];
    } {
        const nodes = this.#presented.nodes.flatMap((node) => {
            const point = this.#positions.get(node.id);
            return point
                ? [
                      {
                          id: node.id,
                          label: labelForNode({ ...node, label: node.label ?? node.id }),
                          x: point.x,
                          y: point.y,
                      },
                  ]
                : [];
        });
        return {
            nodes,
            edges: this.#presented.edges.map((edge) => ({
                source: edge.source,
                target: edge.target,
                kind: edge.kind,
            })),
        };
    }

    #densityFocus(nodes: readonly DensityNode[]): string | undefined {
        const selected = this.registry.active()?.view.focus;
        return selected && nodes.some((node) => node.id === selected) ? selected : nodes[0]?.id;
    }

    #densityPanel(): string {
        const { nodes, edges } = this.#densityModel();
        const viewport = this.renderer.getViewport?.() ?? { zoom: 1 };
        const focus = this.#densityFocus(nodes);
        let state: DensityState = {
            ...this.#densityState,
            zoom: viewport.zoom,
            focus: focus ?? this.#densityState.focus,
        };
        let gathered = 0;
        let scoped = 0;
        let internal = 0;
        if (state.tool === 'gather' && focus)
            gathered = gatherLayout(nodes, edges, focus).filter((node) => node.weight > 0).length;
        if (state.tool === 'lens' && focus) {
            const scope = lensScope(nodes, edges, focus, 6);
            scoped = scope.ids.length;
            internal = internalEdgeCount(edges, scope.ids);
        }
        if (state.tool === 'lasso') {
            scoped = state.selection.length;
            internal = internalEdgeCount(edges, state.selection);
        }
        if (state.tool === 'morph') {
            const layout = morphTarget(viewport.zoom, DENSITY_STOPS);
            state = reduceDensity(state, { type: 'layout', id: layout });
        }
        return densityPanelHTML({ state, gathered, scoped, internal });
    }

    toggleDensity(): boolean {
        if (!this.#labs) return false;
        if (!this.#teamEnabled) this.toggleTeam();
        const tool: DensityTool = this.#densityState.tool === 'off' ? 'gather' : 'off';
        this.#densityTool(tool);
        return tool !== 'off';
    }

    #densityTool(tool: DensityTool): void {
        this.#densityState = reduceDensity(this.#densityState, { type: 'tool', tool });
        const { nodes, edges } = this.#densityModel();
        const focus = this.#densityFocus(nodes);
        const viewport = this.renderer.getViewport?.() ?? { zoom: 1 };
        if (tool === 'gather' && focus) {
            this.focus(focus);
        } else if (tool === 'lens' && focus) {
            this.toggleFocusLens(focus);
        } else if (tool === 'lasso' && focus) {
            const point = this.#positions.get(focus);
            if (point) {
                const reach = 600 / Math.max(0.25, viewport.zoom);
                const ids = lassoScope(nodes, {
                    x: point.x - reach / 2,
                    y: point.y - reach / 2,
                    width: reach,
                    height: reach,
                });
                this.#densityState = reduceDensity(this.#densityState, { type: 'scope', ids });
                const tabs = new Set(this.registry.list().map((tab) => tab.id));
                const scoped = [...new Set(ids.map((id) => id.split(':')[1] ?? ''))].filter((id) =>
                    tabs.has(id),
                );
                this.#teamState = reduceTeam(this.#teamState, { type: 'scope', ids: scoped });
            }
        } else if (tool === 'morph') {
            const layout = morphTarget(viewport.zoom, DENSITY_STOPS) as LayoutName;
            this.#densityState = reduceDensity(this.#densityState, { type: 'layout', id: layout });
            if (LAYOUT_NAMES.includes(layout)) this.setLayout(layout);
        } else if (tool === 'off') {
            if (this.focusLensActive()) this.exitFocusLens();
            this.#densityState = reduceDensity(this.#densityState, { type: 'scope', ids: [] });
        }
        this.#renderTeam();
        this.announce(`Density tool: ${tool}`);
    }

    #renderTeam(): void {
        const panel = document.getElementById('lab-team');
        if (!panel || !this.#teamEnabled) return;
        const model = this.#teamModel();
        const stats = teamScopeStats(model.agents, this.#teamState.scope);
        panel.innerHTML = `<div class="team-controls">
            <input id="team-steer-input" placeholder="steer this agent…" aria-label="Steer message" />
            <button type="button" data-sg-interactive="true" data-team-action="steer">STEER</button>
            <button type="button" data-sg-interactive="true" data-team-action="approve">APPROVE</button>
        </div>${this.#densityPanel()}${teamPanelHTML({ model, state: this.#teamState, stats })}`;
    }

    #teamAction(action: string): void {
        if (action === 'steer') {
            const input = document.getElementById('team-steer-input');
            if (!(input instanceof HTMLInputElement)) return;
            this.#teamSteer(input.value.trim());
            input.value = '';
            return;
        }
        if (action === 'approve') this.#teamApprove();
    }

    #teamSteer(text: string): void {
        const tabID =
            this.#teamAgentTabs.get(this.#teamState.active) ??
            (this.#teamState.active || this.registry.activeID());
        const session = this.registry.get(tabID);
        if (!session || !text) return;
        const kernel = session.session.state();
        const conversation = kernel.nodes.find((node) => node.kind === 'conversation');
        const nodeID = `action:steer-${tabID}-${kernel.nodes.length + 1}`;
        this.consume(
            tabID,
            addNode(nodeID, 'action', `steer: ${text}`, {
                status: 'complete',
                role: 'action',
                target: tabID,
            }),
        );
        if (conversation) this.consume(tabID, addEdge('orders', conversation.id, nodeID));
        this.#teamState = reduceTeam(this.#teamState, { type: 'steer', agentID: tabID, text });
        this.#renderTeam();
        this.announce(`Steered ${tabID}`);
    }

    #teamApprove(): void {
        const tabID =
            this.#teamAgentTabs.get(this.#teamState.active) ??
            (this.#teamState.active || this.registry.activeID());
        const session = this.registry.get(tabID);
        if (!session) return;
        const task = session.session
            .state()
            .nodes.find((node) => node.kind === 'task' && node.data?.['status'] !== 'complete');
        if (!task) {
            this.announce('No pending task to approve');
            return;
        }
        this.consume(
            tabID,
            addNode(task.id, 'task', task.label, { ...task.data, status: 'complete' }),
        );
        this.#teamState = reduceTeam(this.#teamState, { type: 'approve', agentID: tabID });
        this.#renderTeam();
        this.announce(`Approved ${tabID}`);
    }

    toggleAtlas(trigger?: HTMLElement): boolean {
        if (!this.#labs) return false;
        const panel = document.getElementById('lab-atlas');
        if (!panel) return false;
        if (this.#atlasEnabled) {
            panel.hidden = true;
            this.announce('Session atlas off');
            trigger?.focus();
            return false;
        }
        this.#atlasEnabled = true;
        const total = Math.max(1, this.#atlasEvents().length);
        this.#atlasState = { total, prefix: total, playing: false };
        panel.hidden = false;
        this.announce('Session atlas on');
        this.#renderAtlas();
        return true;
    }

    atlasState(): AtlasState {
        return this.#atlasState;
    }

    #mountLabAtlas(): void {
        const panel = document.createElement('section');
        panel.id = 'lab-atlas';
        panel.hidden = true;
        panel.setAttribute('aria-label', 'Session atlas');
        el('stage').append(panel);
        panel.addEventListener('input', (event) => {
            if (
                !(event.target instanceof HTMLInputElement) ||
                event.target.dataset['atlasScrub'] === undefined
            )
                return;
            this.#atlasHandle?.cancel();
            const value = Number(event.target.value);
            this.#atlasState = reduceAtlas(this.#atlasState, { type: 'prefix', value });
            this.#scrubAtlas(value);
            this.#renderAtlas();
        });
        panel.addEventListener('click', (event) => {
            const target = event.target as HTMLElement;
            const chapter = target.closest<HTMLElement>('[data-atlas-chapter]');
            if (chapter?.dataset['atlasChapter']) {
                this.#atlasChapter(chapter.dataset['atlasChapter']);
                return;
            }
            const action = target.closest<HTMLElement>('[data-atlas-action]');
            if (action?.dataset['atlasAction']) this.#atlasAction(action.dataset['atlasAction']);
        });
    }

    #mountLabTabs(): void {
        const panel = document.createElement('section');
        panel.id = 'lab-tabs';
        panel.hidden = true;
        panel.setAttribute('aria-label', 'Conversation branches');
        el('stage').append(panel);
        panel.addEventListener('click', (event) => {
            const target = event.target as HTMLElement;
            const action = target.closest<HTMLElement>('[data-tab-action]:not(input)');
            if (action?.dataset['tabAction']) this.#tabAction(action.dataset['tabAction']);
        });
        panel.addEventListener('input', (event) => {
            if (!(event.target instanceof HTMLInputElement) || !event.target.dataset['tabAction'])
                return;
            this.#tabAction(`replay:${event.target.value}`);
        });
    }

    toggleTabs(trigger?: HTMLElement): boolean {
        if (!this.#labs) return false;
        const panel = document.getElementById('lab-tabs');
        if (!panel) return false;
        if (this.#tabsEnabled) {
            panel.hidden = true;
            this.announce('Conversation branches off');
            trigger?.focus();
            return false;
        }
        this.#tabsEnabled = true;
        panel.hidden = false;
        this.announce('Conversation branches on');
        this.#renderLabTabs();
        return true;
    }

    tabState(): TabModel {
        return this.#tabPanelModel;
    }

    #mountLabWeave(): void {
        const panel = document.createElement('section');
        panel.id = 'lab-weave';
        panel.className = 'weave';
        panel.hidden = true;
        panel.setAttribute('aria-label', 'Representation weave');
        panel.innerHTML = `<header class="topbar"><h1>Representation weave <span>one selection, thirteen modes</span></h1><div id="lab-weave-modes"></div><button id="lab-weave-direction" type="button" aria-label="Toggle direction">RTL</button><span class="spacer"></span><span id="lab-weave-status"></span></header><main class="surface" id="lab-weave-surface"></main><div id="lab-weave-announcer" class="sr-only" aria-live="polite"></div>`;
        el('stage').append(panel);
        document.getElementById('lab-weave-modes')!.innerHTML = WEAVE_MODES.map(
            (mode, index) =>
                `<button type="button" data-mode-button="${mode}" aria-pressed="false">${index + 1} · ${mode}</button>`,
        ).join('');
        const tab = this.registry.active();
        const kernel = tab ? tabKernel(tab) : undefined;
        this.#weaveHandle = mountWeave(
            document.getElementById('lab-weave-surface')!,
            kernel ? weaveFactsFrom(kernel.nodes, kernel.edges) : { steps: [], edges: [] },
            {
                statusID: 'lab-weave-status',
                announcerID: 'lab-weave-announcer',
                directionID: 'lab-weave-direction',
                keyboard: false,
                initial: this.#weaveInit,
                onSelect: (id) => this.select(id),
            },
        );
    }

    #renderWeave(kernel: Kernel): void {
        if (!this.#labs || !this.#weaveEnabled || !this.#weaveHandle) return;
        this.#weaveHandle.setFacts(weaveFactsFrom(kernel.nodes, kernel.edges));
    }

    toggleWeave(force?: boolean, trigger?: HTMLElement): boolean {
        if (!this.#labs) return false;
        const panel = document.getElementById('lab-weave');
        if (!panel) return false;
        const next = force ?? !this.#weaveEnabled;
        if (next === this.#weaveEnabled) return this.#weaveEnabled;
        if (!next) {
            panel.hidden = true;
            this.announce('Representation weave off');
            trigger?.focus();
            this.#weaveEnabled = false;
            return false;
        }
        this.#weaveEnabled = true;
        panel.hidden = false;
        this.announce('Representation weave on');
        const tab = this.registry.active();
        if (tab) this.#renderWeave(tabKernel(tab));
        return true;
    }

    weaveEnabled(): boolean {
        return this.#labs && this.#weaveEnabled;
    }

    setWeaveMode(index: number): boolean {
        const weave = this.#weaveHandle;
        const mode = weave?.modes()[index];
        if (!this.#labs || !weave || !mode) return false;
        weave.setMode(mode);
        this.announce(`${mode} representation`);
        this.#recordHistory();
        return true;
    }

    cycleWeave(delta: number): boolean {
        const weave = this.#weaveHandle;
        if (!this.#labs || !weave) return false;
        const modes = weave.modes();
        const index = modes.indexOf(weave.mode());
        if (index < 0) return false;
        weave.setMode(modes[(index + delta + modes.length) % modes.length]!);
        this.announce(`${weave.mode()} representation`);
        this.#recordHistory();
        return true;
    }

    stepWeave(delta: number): boolean {
        const weave = this.#weaveHandle;
        if (!this.#labs || !weave) return false;
        const visible = weave.visible();
        if (!visible.length) return false;
        const index = visible.indexOf(weave.selection());
        this.select(visible[(index + delta + visible.length) % visible.length]!);
        return true;
    }

    weaveState(): Record<string, unknown> {
        const weave = this.#weaveHandle;
        return {
            enabled: this.#weaveEnabled,
            mode: weave?.mode(),
            selection: weave?.selection(),
            query: weave?.query(),
            steps: weave?.facts().steps.map((step) => step.id) ?? [],
            edges: weave?.facts().edges.map((edge) => edge.kind) ?? [],
            visible: weave?.visible() ?? [],
        };
    }

    async toggleMixedViewport(
        force?: boolean,
        projection?: '2d' | '3d',
        trigger?: HTMLElement,
    ): Promise<boolean> {
        const next = force ?? !this.#mixedEnabled;
        if (next === this.#mixedEnabled) return this.#mixedEnabled;
        if (!next) {
            this.#destroyMixedViewport();
            this.announce('Mixed viewport off');
            trigger?.focus();
            this.#mixedEnabled = false;
            return false;
        }
        this.#mixedEnabled = true;
        await this.#mountMixedViewport(projection);
        this.announce('Mixed viewport on');
        const tab = this.registry.active();
        if (tab) this.#renderMixedViewport(tabKernel(tab));
        return true;
    }

    mixedViewportEnabled(): boolean {
        return this.#mixedEnabled;
    }

    async #mountMixedViewport(projection: '2d' | '3d' = '2d'): Promise<void> {
        if (this.#mixedRenderer) return;
        const panel = document.createElement('section');
        panel.id = 'lab-mixed';
        panel.className = 'mixed-viewport';
        panel.hidden = false;
        panel.setAttribute('aria-label', 'Mixed viewport');
        panel.innerHTML = `<header class="topbar"><h1>Mixed viewport <span>${projection === '2d' ? 'overview' : 'perspective'}</span></h1><button id="lab-mixed-close" type="button" aria-label="Close mixed viewport">×</button></header><main class="surface" id="lab-mixed-surface"></main>`;
        el('stage').append(panel);
        const tab = this.registry.active();
        const kernel = tab ? tabKernel(tab) : undefined;
        const model = kernel ? this.#buildMixedModel(kernel) : { nodes: [], edges: [] };
        this.#mixedRenderer = new SpaceGraphRenderer();
        try {
            await this.#mixedRenderer.mount(document.getElementById('lab-mixed-surface')!, {
                theme: THEMES[this.#theme],
                projection,
                reducedMotion: reducedMotion(),
            });
        } catch (error) {
            this.announce(`Failed to mount mixed viewport: ${error}`, { tone: 'error' });
            this.#destroyMixedViewport();
            return;
        }
        if (!this.#mixedRenderer) return;
        this.#mixedRenderer.setModel(model);
        this.#mixedViewport = this.#mixedRenderer.getViewport();
        if (this.#mixedViewport) {
            this.#mixedViewport.zoom = Math.max(0.15, this.#mixedViewport.zoom * 0.5);
            this.#mixedRenderer.setViewport(this.#mixedViewport);
        }
        el('lab-mixed-close').addEventListener('click', () => void this.toggleMixedViewport(false));
    }

    #destroyMixedViewport(): void {
        const panel = document.getElementById('lab-mixed');
        if (panel) panel.remove();
        this.#mixedRenderer?.dispose();
        this.#mixedRenderer = undefined;
        this.#mixedViewport = undefined;
    }

    #buildMixedModel(kernel: Kernel): RenderModel {
        const tab = this.registry.active();
        const view = tab?.view;
        const focus = view?.focus;
        const presented = this.#presentation(agentDomain.build(kernel), kernel, focus);
        const edgeCounts = new Map<string, Map<string, number>>();
        for (const edge of kernel.edges) {
            for (const id of [edge.source, edge.target]) {
                const counts = edgeCounts.get(id) ?? new Map<string, number>();
                counts.set(edge.kind, (counts.get(edge.kind) ?? 0) + 1);
                edgeCounts.set(id, counts);
            }
        }
        const orderIDs = kernel.edges
            .filter((edge) => edge.kind === 'orders')
            .map((edge) => edge.target);
        const groupOf = new Map<string, DurableGroup>();
        for (const group of this.#groups) {
            for (const member of group.members) {
                const current = groupOf.get(member);
                if (!current || group.members.length < current.members.length)
                    groupOf.set(member, group);
            }
        }
        const { weights, octaves, lensed } = this.#attentionFor(focus);
        const model = this.#adapter.build(
            {
                nodes: presented.nodes.map((node): DurableNode => {
                    const durable: DurableNode = {
                        id: node.id,
                        kind: node.kind,
                        label: node.label ?? node.id,
                        status: String(node.data?.['status'] ?? ''),
                        role: String(node.data?.['role'] ?? node.kind),
                        importance: this.#importanceOf(node),
                        octave: 0,
                        band: 'card',
                        data: {
                            ...node.data,
                            attention: weights.get(node.id) ?? 0,
                            detail: detailFor(
                                this.#rung,
                                node,
                                edgeCounts.get(node.id) ?? new Map(),
                                orderIDs.indexOf(node.id),
                                orderIDs.length,
                                groupOf.get(node.id),
                            ),
                        },
                    };
                    const octave =
                        lensed?.octaves.get(node.id) ??
                        octaves.get(node.id) ??
                        octaveFor(durable, this.#sample, focus);
                    const status = String(node.data?.['status'] ?? '');
                    const muted =
                        Boolean(lensed?.muted.has(node.id)) ||
                        rungEmphasis(this.#rung).mutedNode(node.kind) ||
                        !matchesFilter({ kind: node.kind, status }, this.#filter);
                    const sized: DurableNode = {
                        ...durable,
                        octave,
                        band: bandForOctave(octave),
                        data: {
                            ...durable.data,
                            octave,
                            size: scaledSize(octave, this.#density.scale),
                            muted,
                            pulse: node.id === this.#pulseID,
                            current: node.id === (view?.focus ?? view?.selection),
                        },
                    };
                    return {
                        ...sized,
                        label: labelForNode(sized),
                        summary: summaryForNode(sized, this.#locale),
                    };
                }),
                edges: presented.edges.map((edge) => ({
                    id: edge.id,
                    source: edge.source,
                    target: edge.target,
                    kind: edge.kind,
                })),
            },
            {
                level: 'execution',
                positions: this.#positions,
                focus,
                cardBudget: 30,
                bands: true,
            },
        );
        const viewed = this.#foldViews(model);
        return this.#labs ? this.#embedLabWindow(viewed, kernel, tab!.id) : viewed;
    }

    #renderMixedViewport(kernel: Kernel): void {
        if (!this.#mixedEnabled || !this.#mixedRenderer) return;
        const model = this.#buildMixedModel(kernel);
        this.#mixedRenderer.setModel(model);
    }

    tabDiff(peerID?: string): TerminalLineDiff {
        const lines = (): readonly TerminalLine[] => this.#terminalController?.lines() ?? [];
        const active = this.#tabPanelModel.tabs.find(
            (tab) => tab.id === this.#tabPanelModel.active,
        );
        const id =
            peerID ??
            active?.parentID ??
            this.registry.list().find((tab) => tab.id !== this.registry.activeID())?.id;
        const peer = id ? this.registry.get(id) : undefined;
        return peer
            ? terminalDiff(lines(), this.#consoleLines(tabKernel(peer)))
            : { added: [], removed: [], changed: [] };
    }

    #tabModel(): TabModel {
        const entryText = (op: KernelOp): string => {
            switch (op.op) {
                case 'add-node':
                    return op.node.label;
                case 'add-edge':
                    return `${op.edge.kind}: ${op.edge.source} → ${op.edge.target}`;
                case 'add-hyperedge':
                    return `hyperedge ${op.hyperedge.kind}`;
                default:
                    return `removed ${op.id}`;
            }
        };
        const tabs: ConversationTab[] = this.registry.list().map((tab) => {
            const kernel = tab.session.state();
            const boundary = kernel.nodes.find(
                (node) => node.kind === 'boundary' && typeof node.data?.['forkOf'] === 'string',
            );
            const parentID = boundary?.data?.['forkOf'];
            const forkEntryID = boundary?.data?.['entryId'];
            const entries = tab.session.entries.map((entry) => ({
                id: entry.id,
                text: entryText(entry.op),
            }));
            const at =
                typeof forkEntryID === 'string'
                    ? entries.findIndex((entry) => entry.id.endsWith(`:entry:${forkEntryID}`)) + 1
                    : 0;
            const requested = this.#tabPrefix.get(tab.id) ?? entries.length;
            return {
                id: tab.id,
                label: `Conversation ${tab.id}${typeof parentID === 'string' ? ' · fork' : ''}`,
                entries,
                prefix: Math.max(0, Math.min(requested, entries.length)),
                ...(typeof parentID === 'string' ? { parentID, forkAt: at || entries.length } : {}),
            };
        });
        return { tabs, active: this.registry.activeID() };
    }

    #renderLabTabs(): void {
        const panel = document.getElementById('lab-tabs');
        if (!panel || !this.#tabsEnabled) return;
        this.#tabPanelModel = this.#tabModel();
        const diff = this.#tabDiffOpen ? this.tabDiff() : undefined;
        panel.innerHTML = tabPanelHTML({
            model: this.#tabPanelModel,
            showDiff: this.#tabDiffOpen,
            ...(diff ? { diff } : {}),
        });
    }

    #tabAction(action: string): void {
        if (action.startsWith('tab:')) {
            this.setTab(action.slice(4));
            return;
        }
        if (action === 'fork') {
            void this.forkAt();
            return;
        }
        if (action === 'diff') {
            this.#tabDiffOpen = !this.#tabDiffOpen;
            this.announce(
                this.#tabDiffOpen ? 'Parent and child diff shown' : 'Parent and child diff hidden',
            );
            this.#renderLabTabs();
            return;
        }
        if (action.startsWith('replay:')) {
            const seq = Number(action.slice(7));
            const total =
                this.#tabPanelModel.tabs.find((tab) => tab.id === this.registry.activeID())?.entries
                    .length ?? 1;
            this.#tabPrefix.set(this.registry.activeID(), seq);
            this.scrubTo(seq >= total ? undefined : seq);
            this.#renderLabTabs();
        }
    }

    #atlasEvents(): readonly AtlasEvent[] {
        if (this.#asOf !== undefined && this.#atlasEventsCache.length > 0)
            return this.#atlasEventsCache;
        const tab = this.registry.active();
        if (!tab) return [];
        const kernel = tabKernel(tab);
        const nodes = kernel.nodes.filter((node) => TRANSCRIPT_KINDS.has(node.kind));
        const order = new Map<string, number>();
        kernel.edges
            .filter((edge) => edge.kind === 'orders')
            .forEach((edge, index) => {
                if (!order.has(edge.target)) order.set(edge.target, index + 1);
            });
        const events = nodes.map((node, index) => {
            const parent =
                kernel.edges.find((edge) => edge.kind === 'orders' && edge.target === node.id)
                    ?.source ??
                kernel.edges.find((edge) => edge.kind === 'checkpoint' && edge.target === node.id)
                    ?.source;
            const label = labelForNode(node);
            return {
                id: node.id,
                kind: node.kind,
                status: String(node.data?.['status'] ?? 'complete'),
                role: typeof node.data?.['role'] === 'string' ? node.data['role'] : '',
                text: dataText(node) || label || node.kind,
                turn:
                    order.get(node.id) ??
                    (typeof node.data?.['turn'] === 'number' ? node.data['turn'] : 1),
                at:
                    typeof node.data?.['at'] === 'number'
                        ? node.data['at']
                        : (order.get(node.id) ?? index + 1),
                label,
                parent,
            };
        });
        if (this.#asOf === undefined && !this.#atlasScrubbing) this.#atlasEventsCache = events;
        return events;
    }

    #renderAtlas(): void {
        const panel = document.getElementById('lab-atlas');
        if (!panel || !this.#atlasEnabled) return;
        const events = this.#atlasEvents();
        if (
            !this.#atlasScrubbing &&
            this.#asOf === undefined &&
            events.length !== this.#atlasState.total
        ) {
            const total = Math.max(1, events.length);
            this.#atlasState = { total, prefix: total, playing: false };
        }
        const model = atlasModel(events);
        panel.innerHTML = sessionAtlasHTML({
            model,
            state: this.#atlasState,
            stats: atlasStats(events, model.chapters, this.#atlasState.prefix),
        });
    }

    #scrubAtlas(value: number): void {
        this.#atlasScrubbing = true;
        this.scrubTo(value === this.#atlasState.total ? undefined : value);
        this.#atlasScrubbing = false;
        this.announce(
            value === this.#atlasState.total
                ? 'Session atlas returned to present'
                : `Session atlas as of event ${value}`,
        );
    }

    #atlasChapter(id: string): void {
        const events = this.#atlasEvents();
        const chapter = atlasModel(events).chapters.find((entry) => entry.id === id);
        if (!chapter) return;
        const value = events.findIndex((event) => event.id === chapter.ids.at(-1)) + 1;
        this.#atlasHandle?.cancel();
        this.#atlasState = reduceAtlas(this.#atlasState, { type: 'prefix', value });
        this.#scrubAtlas(value);
        this.announce(`Session chapter: ${chapter.label}`);
        this.#renderAtlas();
    }

    #atlasPlay(): void {
        this.#atlasHandle?.cancel();
        const events = this.#atlasEvents().map((event) => ({
            id: event.id,
            kind: event.kind,
            status: event.status,
            label: event.label,
            text: event.text,
            role: event.role,
            turn: event.turn,
            at: event.at,
        }));
        this.#atlasState = reduceAtlas(this.#atlasState, { type: 'play' });
        this.#atlasHandle = playTerminalReplay(
            terminalReplaySteps(events),
            (visible) => {
                this.#atlasState = reduceAtlas(this.#atlasState, {
                    type: 'prefix',
                    value: visible.length,
                });
                this.#renderAtlas();
            },
            {
                reducedMotion: reducedMotion(),
                onStep: (step, total) => {
                    if (step !== total) return;
                    this.#atlasState = reduceAtlas(this.#atlasState, { type: 'stop' });
                    this.#atlasScrubbing = true;
                    this.scrubTo(undefined);
                    this.#atlasScrubbing = false;
                    this.announce(`Replayed ${total} committed events`);
                    this.#renderAtlas();
                },
            },
        );
    }

    #atlasAction(action: string): void {
        const separator = action.indexOf(':');
        const kind = separator < 0 ? action : action.slice(0, separator);
        const args = separator < 0 ? [] : action.slice(separator + 1).split('|');
        if (kind === 'play') {
            this.#atlasPlay();
            return;
        }
        if (kind === 'stop') {
            this.#atlasHandle?.cancel();
            this.#atlasState = reduceAtlas(this.#atlasState, { type: 'stop' });
            this.#atlasScrubbing = true;
            this.scrubTo(undefined);
            this.#atlasScrubbing = false;
            this.announce('Session replay stopped');
            this.#renderAtlas();
            return;
        }
        if (kind === 'close') {
            this.#atlasState = reduceAtlas(this.#atlasState, { type: 'close' });
            this.announce('Event window closed');
            this.#renderAtlas();
            return;
        }
        if (kind === 'select' && args[0]) {
            this.#atlasState = reduceAtlas(this.#atlasState, { type: 'select', id: args[0] });
            this.focus(args[0]);
            this.#renderAtlas();
            return;
        }
        if (kind === 'window' && args[0]) {
            this.#atlasState = reduceAtlas(this.#atlasState, { type: 'window', id: args[0] });
            this.announce(`Event window opened: ${args[0]}`);
            this.#renderAtlas();
            return;
        }
        if (kind === 'travel' && args[0] && args[1]) this.#travelAtlas(args[0], args[1]);
    }

    #travelAtlas(fromID: string, toID: string): void {
        const from = this.#positions.get(fromID);
        const to = this.#positions.get(toID);
        if (!from || !to) {
            this.announce('Causal edge is out of view');
            return;
        }
        this.#atlasState = reduceAtlas(this.#atlasState, {
            type: 'travel',
            from: fromID,
            to: toID,
        });
        const a = { x: from.x, y: from.y };
        const b = { x: to.x, y: to.y };
        const change = {
            id: `atlas-travel:${fromID}:${toID}`,
            from: fromID,
            to: toID,
            duration: 0.65,
        };
        let previous = performance.now();
        const playback = playRepresentationChanges(
            [change],
            (_, t) => {
                const point = atlasTravel(a, b, t);
                this.#moveCamera(point);
            },
            { ease: 'power2.inOut', reducedMotion: reducedMotion() },
        );
        const step = (now: number): void => {
            const dt = (now - previous) / 1000;
            previous = now;
            if (!playback.done) {
                playback.advance(dt);
                requestAnimationFrame(step);
                return;
            }
            this.#atlasState = reduceAtlas(this.#atlasState, { type: 'arrive' });
            this.announce(`Travelled ${fromID} to ${toID}`);
            this.#renderAtlas();
        };
        requestAnimationFrame(step);
    }

    #syncConsoleOverlays(): void {
        const tab = this.registry.active();
        if (!tab) return;
        this.#terminalController?.setOverlays(
            this.#consoleOverlays(tabKernel(tab), this.#terminalController?.lines() ?? []),
        );
    }

    consoleGrown(): boolean {
        return Boolean(this.#growth);
    }

    /** Grow a bounded graph from a terminal line; calling again with the same seed closes it. */
    consoleGrow(id?: string): boolean {
        const seed = id ?? this.#terminalController?.tail();
        if (!seed) return false;
        if (this.#growth?.seed === seed) {
            this.#growth = undefined;
            this.#syncConsoleOverlays();
            this.announce('Graph collapsed back into the console');
            return false;
        }
        const tab = this.registry.active();
        if (!tab) return false;
        const kernel = tabKernel(tab);
        const growth = terminalGrow(
            seed,
            kernel.nodes.map((node) => ({
                id: node.id,
                label: node.label,
                kind: node.kind,
                status: typeof node.data?.['status'] === 'string' ? node.data['status'] : undefined,
                data: node.data,
            })),
            kernel.edges.map((edge) => ({
                source: edge.source,
                target: edge.target,
                kind: edge.kind,
            })),
        );
        if (!growth) {
            this.announce(`No graph grows from ${seed}`);
            return false;
        }
        this.#growth = growth;
        this.consoleFocus({ kind: 'line', id: seed });
        this.#syncConsoleOverlays();
        this.announce(`Graph grown from ${seed}: ${growth.chips.length} neighbours`);
        return true;
    }

    #growHTML(growth: TerminalGrowth): string {
        const spokes = growth.connectors
            .map(
                ({ x1, y1, x2, y2, kind }) =>
                    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" data-kind="${escapeHTML(kind)}" />`,
            )
            .join('');
        const chips = growth.placements
            .map(
                ({ chip, left, top, width, height }, index) =>
                    `<button type="button" class="sg-grow-chip" data-grow-id="${escapeHTML(chip.id)}" data-kind="${escapeHTML(chip.kind)}" title="${escapeHTML(chip.label)} · ${escapeHTML(chip.kind)}" style="left:${left}%;top:${top}%;width:${width}%;height:${height}%;--i:${index}">${escapeHTML(chip.label)}</button>`,
            )
            .join('');
        return `<div class="sg-grow" data-seed="${escapeHTML(growth.seed)}"><div class="sg-grow-head"><strong>${escapeHTML(growth.seed)}</strong><span class="sg-grow-count">${growth.chips.length} links</span><button type="button" class="sg-grow-close" aria-label="Collapse graph">×</button></div><div class="sg-grow-canvas"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${spokes}</svg>${chips}</div></div>`;
    }

    /** Continuous scale-domain opacity; the camera already owns geometry, so sizes stay fixed. */
    #applyConsoleFidelity(): void {
        const canvas = el('canvas');
        if (!this.#consolePresentation.continuousFidelity) {
            canvas.style.removeProperty('--tg-fidelity-opacity');
            return;
        }
        const sample = this.#consoleScale.sample(
            this.#consoleScale.normalizedAt(this.renderer.getViewport().zoom),
        );
        canvas.style.setProperty(
            '--tg-fidelity-opacity',
            String(terminalFidelity(sample.importance, this.#consoleLOD).opacity),
        );
    }

    /** Stable-id band swaps use the shared playback clock; reduced motion snaps to the final frame. */
    #playConsoleFidelity(from: string, to: string): void {
        if (!this.#consolePresentation.continuousFidelity) {
            requestAnimationFrame(() => this.#fadeConsoleLines());
            return;
        }
        const sample = this.#consoleScale.sample(
            this.#consoleScale.normalizedAt(this.renderer.getViewport().zoom),
        );
        const before = terminalFidelity(sample.importance, from).opacity;
        const after = terminalFidelity(sample.importance, to).opacity;
        const canvas = el('canvas');
        playTerminalFidelity(
            terminalFidelityChange(from, to),
            (value) =>
                canvas.style.setProperty(
                    '--tg-fidelity-opacity',
                    String(before + (after - before) * value),
                ),
            { reducedMotion: reducedMotion() },
        );
    }

    #fadeConsoleLines(): void {
        if (reducedMotion() || this.#viewName !== 'transcript') return;
        el('canvas')
            .querySelectorAll<HTMLElement>('.sg-terminal-line')
            .forEach((node) =>
                node.animate?.([{ opacity: 0.55 }, { opacity: 1 }], {
                    duration: 180,
                    easing: 'ease-out',
                }),
            );
    }

    #consoleLayout(lines = this.#terminalController?.lines() ?? []) {
        return terminalPlace(lines, this.#consoleGrid, {
            width: this.#consoleGrid.maxWidth,
            rowGap: 4,
            trimGutter: true,
        });
    }

    #consoleTarget(): TerminalRange | undefined {
        const selection = this.#terminalController?.selection();
        if (selection) return selection;
        const tail = this.#terminalController?.tail();
        return tail
            ? { anchor: { nodeID: tail, offset: 0 }, focus: { nodeID: tail, offset: 0 } }
            : undefined;
    }

    /** One catalog: lens grammar and console verbs resolve and run through the same registry. */
    #commands(): CommandRegistry {
        const lines = this.#terminalController?.lines() ?? [];
        const target = this.#consoleTarget();
        const registry = new CommandRegistry([
            ...LENS_COMMANDS.list().filter((command) => command.group === 'grammar'),
            ...terminalConsoleCommands({
                selection: Boolean(target),
                lines: lines.length > 0,
                fork: Boolean(target),
            }).list(),
        ]);
        registry.add({
            id: 'clear',
            label: 'clear',
            group: 'console',
            hint: '/clear',
            keywords: ['wipe', 'reset'],
            run: () => {
                this.clearConsole();
            },
        });
        registry.add({
            id: 'doctor',
            label: 'doctor',
            group: 'console',
            hint: '/doctor',
            run: () => {
                this.openDoctor();
            },
        });
        const action = (id: string, run: (rest: string) => void): void => {
            const command = registry.get(id);
            if (command) registry.add({ ...command, run: () => run(this.#commandValue) });
        };
        LENS_COMMANDS.list()
            .filter((command) => ['grammar', 'profile', 'verbs'].includes(command.group))
            .forEach((command) =>
                action(command.id, (rest) => {
                    this.lens(`${command.label}${rest ? ` ${rest}` : ''}`);
                }),
            );
        action('copy', () => {
            const text = this.#terminalController?.copy();
            this.announce(text ? 'Copied console selection' : 'Nothing to copy');
        });
        action('export', (rest) => this.export(rest === 'json' ? 'json' : 'markdown'));
        action('search', (rest) => {
            const count = this.consoleSearch(rest);
            this.announce(rest ? `${count} matches for ${rest}` : 'Console search cleared');
        });
        action('filter', (rest) => {
            this.setView('transcript');
            const facet = rest.trim() || undefined;
            this.consoleSelect({ ...this.#consoleSelector, filter: undefined, facet });
            this.announce(facet ? `Filtering console by ${facet}` : 'Console filter cleared');
        });
        action('read', (rest) => this.readInTranscript(rest || this.#terminalController?.tail()));
        action('zoom', (rest) => {
            if (isRung(rest)) this.setRung(rest);
            else this.announce(`Unknown landmark: ${rest || '(none)'}`);
        });
        action('pin.live', () => {
            this.setView('transcript');
            this.consoleSelect({ ...this.#consoleSelector, mode: 'live', follow: true });
            this.announce('Console pinned live');
        });
        action('pin.snapshot', () => {
            this.setView('transcript');
            this.consoleSelect({ ...this.#consoleSelector, mode: 'snapshot', follow: false });
            this.announce('Console pinned as snapshot');
        });
        action('pin.matches', () => {
            this.consolePinMatches();
        });
        action('monitor', () => {
            this.consoleToggleMonitor();
        });
        action('autoZoom', () => {
            this.consoleAutoZoom();
        });
        action('regions', (rest) => {
            this.setConsoleRegions(rest !== 'off');
        });
        action('lod', (rest) => {
            this.consoleLOD(rest.trim() || 'auto');
        });
        action('graph', (rest) => {
            this.consoleGraph(rest !== 'off');
        });
        action('grow', (rest) => {
            this.consoleGrow(rest.trim() || undefined);
        });
        action('embed', () => {
            this.viewSelection();
        });
        action('lens.focus', (rest) => {
            this.consoleFocus(rest);
        });
        action('bookmark', (rest) => {
            const index = Number(rest);
            if (Number.isFinite(index)) this.consoleBookmark(index);
            else this.announce('Usage: /bookmark <0-9>');
        });
        action('fidelity', (rest) => {
            this.setConsoleProfile(rest);
        });
        action('read.lens', (rest) => {
            const scopes: readonly TerminalReadingScope[] = [
                'all',
                'selection',
                'current',
                'last',
                'filtered',
            ];
            this.readConsole(
                scopes.includes(rest as TerminalReadingScope)
                    ? (rest as TerminalReadingScope)
                    : 'all',
            );
        });
        action('asOf', (rest) => {
            const seq = Number(rest);
            if (!rest || !Number.isFinite(seq)) return this.announce('Usage: /as of <seq>');
            this.setAsOf(seq);
        });
        action('fork', (rest) => {
            void this.forkAt(rest || this.#terminalController?.tail());
        });
        action('conversation', (rest) => {
            const [verb, arg] = rest.trim().toLowerCase().split(/\s+/);
            if (verb === 'tab') {
                const id = arg || this.registry.activeID();
                this.announce(
                    this.setTab(id)
                        ? `Switched to conversation ${id}`
                        : `Unknown conversation ${id}`,
                );
                return;
            }
            if (verb === 'fork') {
                void this.forkAt();
                return;
            }
            if (verb === 'diff') {
                if (!this.#tabsEnabled && this.#labs) this.toggleTabs();
                this.#tabDiffOpen = !this.#tabDiffOpen;
                this.announce(
                    this.#tabDiffOpen
                        ? 'Parent and child diff shown'
                        : 'Parent and child diff hidden',
                );
                this.#renderLabTabs();
                return;
            }
            if (verb === 'replay') {
                this.#tabAction(`replay:${Number(arg) || 1}`);
                return;
            }
            this.announce('Usage: /conversation <tab|fork|diff|replay> [arg]');
        });
        action('why', () => this.lens('why'));
        action('help', () => this.toggleHelp(true));
        return registry;
    }

    consoleCommand(text: string): boolean {
        const registry = this.#commands();
        const match = matchCommand(registry.list(), text);
        if (!match) {
            this.announce(`Unknown console command: ${text.trim()}`);
            return false;
        }
        if (match.command.disabledReason) {
            this.announce(match.command.disabledReason);
            return false;
        }
        this.#commandValue = match.rest;
        return registry.run(match.command.id);
    }

    consoleHelp(): string {
        const commands = this.#commands()
            .list()
            .filter((command) => command.group === 'console' || command.group === 'grammar')
            .map((command) => `${command.hint ?? `/${command.label}`} — ${command.label}`);
        return [
            ...commands,
            'x — grow a graph from the focused line',
            'Escape — collapse graph, detail or reading',
        ].join('\n');
    }

    #completeConsole(prefix: string, matches: readonly Command[]): void {
        const box = el('console-completions');
        if (!prefix) {
            box.hidden = true;
            box.replaceChildren();
            this.#terminalPrompt?.composer()?.element.removeAttribute('aria-activedescendant');
            return;
        }
        box.hidden = false;
        box.replaceChildren(
            ...matches.slice(0, 8).map((command, index) => {
                const item = document.createElement('button');
                item.type = 'button';
                item.id = `console-completion-${index}`;
                item.setAttribute('role', 'option');
                item.setAttribute('aria-selected', String(index === 0));
                item.textContent = command.hint ?? `/${command.label}`;
                item.addEventListener('click', () => {
                    const field = this.#terminalPrompt?.composer()?.element;
                    if (!field) return;
                    field.value = `${command.hint?.split(' ')[0] ?? `/${command.label}`} `;
                    this.#completeConsole('', []);
                    field.focus();
                });
                return item;
            }),
        );
        const field = this.#terminalPrompt?.composer()?.element;
        field?.setAttribute('aria-controls', 'console-completions');
        field?.setAttribute('aria-activedescendant', 'console-completion-0');
    }

    #openOverlay(
        key: 'menu' | 'reading' | 'help' | 'modes' | 'lens',
        container: HTMLElement,
        initialFocus: HTMLElement,
        onClose: () => void,
    ): void {
        this.#overlays.get(key)?.dispose();
        this.#overlays.set(key, new ScopedOverlay({ container, initialFocus, onClose }));
    }

    #closeOverlay(
        key: 'menu' | 'reading' | 'help' | 'modes' | 'lens',
        container: HTMLElement,
    ): void {
        container.hidden = true;
        this.#overlays.get(key)?.dispose();
        this.#overlays.delete(key);
    }

    openConsoleMenu(x?: number, y?: number): boolean {
        const menu = el('console-menu');
        const items = terminalContextMenu(
            this.#consoleTarget(),
            this.#commands()
                .list()
                .filter((command) => command.group === 'console'),
        );
        const host = el('console-menu-items');
        host.replaceChildren(
            ...items.map((item) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.setAttribute('role', 'menuitem');
                button.className = 'action';
                button.textContent = item.hint ?? item.label;
                button.title = item.disabledReason ?? item.group;
                button.disabled = item.disabled;
                button.addEventListener('click', () => {
                    this.closeConsoleMenu();
                    this.consoleCommand(`/${item.id}`);
                });
                return button;
            }),
        );
        menu.hidden = false;
        menu.style.insetInlineStart = `${x ?? 120}px`;
        menu.style.top = `${y ?? 120}px`;
        this.#openOverlay(
            'menu',
            menu,
            host.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? menu,
            () => this.closeConsoleMenu(),
        );
        return true;
    }

    closeConsoleMenu(): void {
        this.#closeOverlay('menu', el('console-menu'));
    }

    #searchMatches(): readonly TerminalSpan[] {
        return this.#terminalController?.view()?.matches ?? [];
    }

    consoleSearch(
        query: string,
        options: { readonly caseSensitive?: boolean; readonly regex?: boolean } = {},
    ): number {
        this.#matchIndex = 0;
        const previous = this.#consoleSelector.searchOptions ?? {};
        const searchOptions = {
            caseSensitive: options.caseSensitive ?? previous.caseSensitive ?? false,
            regex: options.regex ?? previous.regex ?? false,
        };
        this.setView('transcript');
        this.consoleSelect({ ...this.#consoleSelector, search: query, searchOptions });
        return this.#searchMatches().length;
    }

    consoleFocusSearch(): void {
        this.setView('transcript');
        const field = this.#terminalPrompt?.composer()?.element;
        if (!field) return;
        field.value = '/search ';
        this.#completeConsole('', []);
        field.focus();
    }

    consoleFindNext(delta = 1): string | undefined {
        const matches = this.#searchMatches();
        if (!matches.length) return undefined;
        this.#matchIndex =
            (((this.#matchIndex + delta) % matches.length) + matches.length) % matches.length;
        const match = matches[this.#matchIndex]!;
        this.#terminalController?.focusLine(match.lineID);
        this.announce(`Match ${this.#matchIndex + 1} of ${matches.length}`);
        return match.lineID;
    }

    consoleToggleSearchOption(option: 'case' | 'regex'): boolean {
        const current = this.#consoleSelector.searchOptions ?? {};
        const next = {
            caseSensitive:
                option === 'case' ? !current.caseSensitive : (current.caseSensitive ?? false),
            regex: option === 'regex' ? !current.regex : (current.regex ?? false),
        };
        this.consoleSearch(this.#consoleSelector.search ?? '', next);
        return option === 'case' ? next.caseSensitive : next.regex;
    }

    consolePinMatches(): boolean {
        const lines = this.#terminalController?.lines() ?? [];
        const matches = this.#searchMatches();
        if (!matches.length) {
            this.announce('No matches to pin');
            return false;
        }
        const ids = new Set(matches.map((match) => match.lineID));
        const derived = terminalDerived(lines, { filter: (line) => ids.has(line.id) });
        const kept = new Set(derived.lines.map((entry) => entry.id));
        this.consoleSelect({
            ...this.#consoleSelector,
            search: undefined,
            searchOptions: undefined,
            filter: (line) => kept.has(line.id),
            mode: 'snapshot',
            follow: false,
        });
        this.announce(`Pinned ${derived.lines.length} matching lines as snapshot`);
        return true;
    }

    consoleToggleMonitor(): boolean {
        this.#monitorEnabled = !this.#monitorEnabled;
        this.#refreshConsoleSidecar();
        this.announce(this.#monitorEnabled ? 'Console monitor on' : 'Console monitor off');
        return this.#monitorEnabled;
    }

    #refreshConsoleSidecar(): void {
        const container = el('console-sidecar');
        const lines = this.#terminalController?.lines() ?? [];
        const source: readonly TerminalSpan[] = this.#consoleSelector.search
            ? this.#searchMatches()
            : terminalDerived(lines, { facet: CONSOLE_MONITOR_FACET }).lines.map((line) => ({
                  lineID: line.id,
                  start: 0,
                  end: line.text.length,
              }));
        if (!this.#monitorEnabled && !this.#consoleSelector.search) {
            container.hidden = true;
            this.#consoleKit?.refresh([]);
            return;
        }
        container.hidden = false;
        if (!this.#consoleKit) {
            this.#consoleKit = createInstrumentKit(
                container,
                (node) => (node.data?.['instrument'] as InstrumentData | undefined) ?? {},
                undefined,
                {
                    max: { width: 360, height: 96 },
                    overflow: 'clip',
                    feedLayout: false,
                },
            );
        }
        const texts = [
            ...new Set(
                source.map((match) => lines.find((line) => line.id === match.lineID)?.text ?? ''),
            ),
        ]
            .filter(Boolean)
            .slice(-3);
        this.#consoleKit.refresh([
            {
                id: 'console-monitor',
                kind: 'widget',
                label: 'Console monitor',
                position: [0, 0, 0],
                data: { instrument: { lines: texts } },
                widgets: ['logtail'],
            },
        ]);
    }

    #focusTarget(target: TerminalLensTarget, record: boolean): boolean {
        const lines = this.#terminalController?.lines() ?? [];
        const rect = terminalLensRect(this.#consoleLayout(lines), target, lines, this.#consoleGrid);
        if (!rect) {
            this.announce('Lens target is outside the console');
            return false;
        }
        if (record) {
            const key = terminalLensKey(target);
            this.#lensTrail.push({ id: key, label: key, kind: target.kind });
        }
        this.#moveCamera({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
        const addressed = terminalLensIDs(
            target,
            lines.map((line) => line.id),
        );
        const lineID =
            (target.kind === 'window' ? addressed.at(-1) : addressed[0]) ?? lines.at(-1)?.id;
        if (lineID) this.#terminalController?.focusLine(lineID);
        this.announce(`Focused ${target.kind}`);
        return true;
    }

    consoleFocus(target: TerminalLensTarget | string): boolean {
        const resolved = typeof target === 'string' ? terminalLensFromKey(target) : target;
        if (!resolved) {
            this.announce('Unknown lens target');
            return false;
        }
        return this.#focusTarget(resolved, true);
    }

    consoleBookmark(index: number): TerminalBookmark | undefined {
        const key = terminalBookmark.key(index);
        const saved = this.#bookmarks.get(key);
        if (saved) {
            this.#focusTarget(saved.target, true);
            this.announce(`Recalled ${key}`);
            return saved;
        }
        const current = this.#lensTrail.current;
        const selection = this.#terminalController?.selection();
        const target: TerminalLensTarget | undefined = selection
            ? { kind: 'range', range: selection }
            : current
              ? terminalLensFromKey(current.id)
              : undefined;
        if (!target) {
            this.announce('Focus a console target first');
            return undefined;
        }
        const bookmark = { key, target };
        this.#bookmarks.set(key, bookmark);
        this.announce(`Saved ${key}`);
        return bookmark;
    }

    #trailStep(direction: -1 | 1): boolean {
        const entry = direction < 0 ? this.#lensTrail.back() : this.#lensTrail.forward();
        const target = entry ? terminalLensFromKey(entry.id) : undefined;
        return target ? this.#focusTarget(target, false) : false;
    }

    consoleTrailBack(): boolean {
        return this.#trailStep(-1);
    }

    consoleTrailForward(): boolean {
        return this.#trailStep(1);
    }

    consoleBreadcrumbs(id?: string): readonly string[] {
        const tab = this.registry.active();
        if (!tab) return [];
        const kernel = tabKernel(tab);
        const target = id ?? this.#terminalController?.tail();
        if (!target) return [];
        const children = new Map<string, string[]>();
        kernel.edges.forEach((edge) => {
            const list = children.get(edge.source) ?? [];
            list.push(edge.target);
            children.set(edge.source, list);
        });
        const nodes = new Map(
            kernel.nodes.map((entry) => [
                entry.id,
                { id: entry.id, kind: entry.kind, children: children.get(entry.id) ?? [] },
            ]),
        );
        const policy = kindDescent('console', ['entry', 'tool', 'message', 'fact', 'task']);
        const node = nodes.get(target);
        const descended = node ? (policy.children(node, { nodes }) ?? []) : [];
        const path = edgePath(
            {
                nodes: kernel.nodes.map((entry) => ({ id: entry.id })),
                edges: kernel.edges.map((edge) => ({
                    source: edge.source,
                    target: edge.target,
                    kind: edge.kind,
                })),
            },
            target,
            { directed: false },
        )
            .slice(0, 3)
            .map((step) => step.id);
        return [target, ...new Set([...descended, ...path])];
    }

    #reconcileLensTrail(): void {
        const lineIDs = (this.#terminalController?.lines() ?? []).map((line) => line.id);
        const known = new Set(lineIDs);
        const kept = new Map(
            this.#lensTrail.entries.flatMap((entry) => {
                const target = terminalLensFromKey(entry.id);
                return target && terminalLensIDs(target, lineIDs).some((id) => known.has(id))
                    ? ([[entry.id, entry]] as const)
                    : [];
            }),
        );
        this.#lensTrail.reconcile(kept);
    }

    setConsoleProfile(id: string): string {
        if (!TERMINAL_PROFILES.some((entry) => entry.id === id)) {
            this.announce(`Unknown fidelity preset: ${id}`);
            return terminalProfile('logs').id;
        }
        const profile = terminalProfile(id);
        this.#consolePolicyID = profile.id;
        Object.assign(this.#consoleGrid, CONSOLE_GRID, profile.grid);
        Object.assign(this.#consolePresentation, profile.presentation);
        this.#terminal()?.setPalette(profile.palette);
        this.refresh();
        this.announce(`Console profile: ${profile.label}`);
        return profile.id;
    }

    readConsole(scope: TerminalReadingScope = 'all'): number {
        const lines = this.#terminalController?.lines() ?? [];
        const nodes = terminalReadingLens(
            lines,
            this.#consoleSelector,
            this.#consolePresentation,
            scope,
        );
        const ids = new Set(nodes.map((node) => node.id));
        const sections = readingOrder(
            nodes,
            lines.flatMap((line) =>
                line.parent && ids.has(line.parent) && ids.has(line.id)
                    ? [{ source: line.parent, target: line.id }]
                    : [],
            ),
        );
        this.#consoleReadingController?.destroy();
        this.#consoleReadingController = mountReading(el('console-reading-body'), sections, {
            title: `Console — ${scope}`,
            announce: (message) => this.announce(message),
            onReveal: (id) => {
                this.closeConsoleReading();
                this.consoleFocus(`line:${id}`);
            },
        });
        el('console-reading').hidden = false;
        this.#openOverlay(
            'reading',
            el('console-reading'),
            el<HTMLButtonElement>('console-reading-close'),
            () => this.closeConsoleReading(),
        );
        this.announce(`Reading ${sections.length} console lines`);
        return sections.length;
    }

    closeConsoleReading(): void {
        this.#consoleReadingController?.destroy();
        this.#consoleReadingController = undefined;
        this.#closeOverlay('reading', el('console-reading'));
    }

    setConsoleRegions(enabled: boolean): boolean {
        this.#regionsEnabled = enabled;
        this.refresh();
        this.announce(enabled ? 'Console regions on' : 'Console regions off');
        return enabled;
    }

    consoleAutoZoom(): boolean {
        const lines = this.#terminalController?.lines() ?? [];
        if (!lines.length) return false;
        const churn = this.#terminal()?.churn();
        const zoom = terminalAutoZoom(lines, terminalRegions(lines, this.#consoleLayout(lines)), {
            minLines: churn && churn.slides > 20 ? 3 : 2,
            context: 1,
        });
        if (!zoom) {
            this.announce('No console region to zoom');
            return false;
        }
        const focused = this.consoleFocus(zoom.target);
        if (focused) this.announce(`Zoomed to region: ${zoom.region.label}`);
        return focused;
    }

    consoleQuality(): QualityReport {
        return checkQuality(
            {
                nodes: this.#consoleModel.nodes.map((node) => ({
                    id: node.id,
                    label: node.label,
                    kind: node.kind,
                    position: node.position,
                    data: node.data as Record<string, unknown>,
                })),
                edges: this.#consoleModel.edges.map((edge) => ({
                    id: edge.id,
                    source: edge.source,
                    target: edge.target,
                })),
            },
            {
                dom: el('canvas'),
                direction: document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr',
                reducedMotion: reducedMotion(),
            },
        );
    }

    #syncConsoleA11y(): void {
        const layer = this.#a11yLayer;
        if (!layer) return;
        const lines = this.#terminalController?.lines() ?? [];
        layer.setItems(
            lines.map((line) => ({
                id: line.id,
                label: `${line.label}: ${line.text}`,
                kind: line.kind,
                status: line.status,
            })),
        );
        const range = this.#terminalController?.selection();
        layer.setSelected(range ? terminalRangeIDs(range, terminalOrder(lines)) : null);
    }

    #consoleFocusRole(): 'camera' | 'view' | 'node' | 'input' {
        const active = document.activeElement;
        if (!active) return 'camera';
        const element = active as HTMLElement;
        if (isEditableTarget(active)) return 'input';
        if (element.closest('#chapter-rail, #trail, [role="menuitem"]')) return 'view';
        if (element.closest('[data-node-id]')) return 'node';
        return 'camera';
    }

    applyAddress(address: Address): boolean {
        this.#history.suppress(true);
        if (address.shot) this.applyShot(address.shot);
        if (address.profile && isProfileID(address.profile)) this.setProfile(address.profile);
        this.setModules(address.modules ? address.modules.split(',') : []);
        if (address.policy && isPolicyID(address.policy)) this.setConsoleProfile(address.policy);
        if (address.view) this.setView(address.view);
        if (address.rung) {
            this.setRung(address.rung);
            this.#recordTrail('rung:' + address.rung, address.rung, this.#viewName);
        }
        if (address.layout) this.setLayout(address.layout);
        if (address.wlabs === 'on') this.enableLabs();
        const weaveMode =
            address.weave && (WEAVE_MODES as readonly string[]).includes(address.weave)
                ? (address.weave as Mode)
                : undefined;
        if (weaveMode || address.wsel || address.wq !== undefined) {
            this.#weaveInit = {
                mode: weaveMode ?? this.#weaveInit.mode,
                selection: address.wsel ?? this.#weaveInit.selection,
                query: address.wq ?? this.#weaveInit.query,
            };
            if (this.#labs && this.#weaveHandle) {
                if (weaveMode) this.#weaveHandle.setMode(weaveMode);
                if (address.wsel) this.#weaveHandle.setSelection(address.wsel);
                if (address.wq !== undefined) this.#weaveHandle.setQuery(address.wq);
            }
        }
        if (address.asOf !== this.#asOf) this.setAsOf(address.asOf);
        if (address.zoom !== undefined && address.zoom > 0) {
            const viewport = this.renderer.getViewport?.();
            if (viewport)
                this.renderer.setViewport({ zoom: address.zoom, center: viewport.center });
        }
        const tabID = address.s;
        const tabApplied =
            tabID !== undefined && this.registry.get(tabID) !== undefined && this.setTab(tabID);
        if (address.focus) this.reveal(address.focus);
        else {
            this.patchView({ focus: undefined, selection: undefined });
            this.renderer.setSelection([]);
            this.#syncFocusChrome();
        }
        if (this.#viewName === 'transcript') {
            if (address.tail) this.#terminalController?.focusLine(address.tail);
            const range = terminalRangeFromKey(address.sel);
            this.#terminalController?.select(range);
            if (address.pal) this.#terminal()?.setPalette(address.pal);
            if (address.regions !== undefined) this.setConsoleRegions(address.regions === 'on');
            if (address.lod) this.consoleLOD(address.lod);
            if (address.lens) this.consoleFocus(address.lens);
            const presentation = terminalPresentationFromKey(address.pres);
            if (presentation) this.consolePresentation(presentation);
            const bookmark = terminalBookmark.decode(address.bm);
            if (bookmark) {
                this.#bookmarks.set(bookmark.key, bookmark);
                this.announce(`Loaded ${bookmark.key}`);
            }
            if (address.q !== undefined || address.mode !== undefined)
                this.consoleSelect({
                    ...this.#consoleSelector,
                    ...(address.q !== undefined ? { search: address.q } : {}),
                    ...(address.mode !== undefined ? { mode: address.mode } : {}),
                });
            const detail = parseDetailKey(address.det);
            if (detail) this.#setConsoleDetail(detail.mode, detail.id);
        }
        this.#history.suppress(false);
        return tabApplied || Boolean(address.focus);
    }

    compactAddress(): string {
        return `?at=${encodeAddress(this.address())}`;
    }

    hooks(): Record<string, unknown> {
        const lines = (): readonly TerminalLine[] => this.#terminalController?.lines() ?? [];
        return {
            ready: () => this.#ready,
            debugModel: () => {
                const tab = this.registry.active();
                if (!tab) return { tab: null, viewName: this.#viewName, labs: this.#labs };
                const kernel = tabKernel(tab);
                return {
                    tabId: tab.id,
                    viewName: this.#viewName,
                    labs: this.#labs,
                    kernelNodes: kernel.nodes.length,
                    kernelEdges: kernel.edges.length,
                };
            },
            debugRendererModel: () => {
                const model = this.renderer.getModel?.();
                return model ? { nodes: model.nodes.length, edges: model.edges.length } : null;
            },
            debugBaseModel: () => {
                const model = this.#baseModel;
                return model
                    ? {
                          nodes: model.nodes.length,
                          edges: model.edges.length,
                          labWindows: model.nodes
                              .filter((n) => n.id.startsWith('lab-window:'))
                              .map((n) => n.id),
                      }
                    : null;
            },
            refresh: () => this.refresh(),
            onKernelChange: (listener: () => void) => this.onKernelChange(listener),
            onSelection: (listener: (id: string) => void) => this.onSelection(listener),
            ops: () => this.opsCount,
            kernelOps: () => this.registry.active()?.session.entries.map((entry) => entry.op) ?? [],
            kernel: () => {
                const tab = this.registry.active();
                return tab ? tabKernel(tab) : new Kernel();
            },
            toggleContextCanvas: (open?: boolean) => this.toggleContextCanvas(open),
            contextCanvasOpen: () => Boolean(this.#contextCanvas),
            contextCanvasActive: () => this.#contextCanvas?.activeID(),
            contextCanvasSummary: () => ({
                nodes: this.#contextCanvasData().nodes.length,
                open: Boolean(this.#contextCanvas),
                active: this.#contextCanvas?.activeID(),
            }),
            openDoctor: () => this.openDoctor(),
            closeDoctor: () => this.closeDoctor(),
            toggleDoctor: (open?: boolean) => this.toggleDoctor(open),
            doctorOpen: () => this.#doctorOpen,
            doctorStatus: () => doctorModel(this.#health).status,
            doctorRows: () =>
                doctorModel(this.#health).sections.reduce(
                    (sum, section) => sum + section.rows.length,
                    0,
                ),
            locale: () => this.#locale ?? '',
            setLocale: (locale?: string) => this.setLocale(locale),
            sessions: () => this.registry.list().map((tab) => tab.id),
            sessionRows: () => this.sessionRows(),
            setSessionBrowser: (records: readonly SessionInfo[]) => this.setSessionBrowser(records),
            setSessionBrowserLoading: (loading: boolean) => this.setSessionBrowserLoading(loading),
            setSessionQuery: (query: string) => this.setSessionQuery(query),
            setSessionSort: (sort: string) => this.setSessionSort(sort),
            openSession: (id: string) => this.openSession(id),
            renameSession: (id: string, name: string) => this.renameSession(id, name),
            activeTab: () => this.registry.activeID(),
            setTab: (id: string) => this.setTab(id),
            reveal: (id: string) => this.reveal(id),
            readInTranscript: (id?: string) => this.readInTranscript(id),
            consoleRange: () => {
                const range = this.#terminalController?.selection();
                return range ? terminalRangeKey(range) : undefined;
            },
            copyConsole: () => this.#terminalController?.copy(),
            consoleText: () => this.#terminalController?.text(),
            replLines: () => this.replLines(),
            consoleChurn: () => this.#terminal()?.churn(),
            consoleSelect: (selector: TerminalSelector) => this.consoleSelect(selector),
            consoleMode: (mode: TerminalMode) => this.consoleMode(mode),
            consoleSelector: () => this.#consoleSelector,
            consoleView: () => this.#terminal()?.view(),
            consolePresentation: (presentation: TerminalPresentation) =>
                this.consolePresentation(presentation),
            consoleCommands: () => this.#commands().list(),
            consoleHelp: () => this.consoleHelp(),
            consoleCommand: (text: string) => this.consoleCommand(text),
            consoleMenu: (x?: number, y?: number) => this.openConsoleMenu(x, y),
            consoleSearch: (
                query: string,
                options?: {
                    readonly caseSensitive?: boolean;
                    readonly regex?: boolean;
                },
            ) => this.consoleSearch(query, options),
            consoleFindNext: (delta?: number) => this.consoleFindNext(delta),
            consoleCase: () => this.consoleToggleSearchOption('case'),
            consoleRegex: () => this.consoleToggleSearchOption('regex'),
            consolePinMatches: () => this.consolePinMatches(),
            consoleMonitor: () => this.consoleToggleMonitor(),
            consoleFocus: (target: string) => this.consoleFocus(target),
            consoleBookmark: (index: number) => this.consoleBookmark(index),
            consoleTrail: () => this.#lensTrail.entries.map((entry) => entry.id),
            consoleTrailBack: () => this.consoleTrailBack(),
            consoleTrailForward: () => this.consoleTrailForward(),
            consoleBreadcrumbs: (id?: string) => this.consoleBreadcrumbs(id),
            consoleProfile: (id: string) => this.setConsoleProfile(id),
            consoleProfiles: () => TERMINAL_PROFILES.map(({ id, label }) => ({ id, label })),
            consoleRead: (scope?: TerminalReadingScope) => this.readConsole(scope),
            consoleFocusRole: () => this.#consoleFocusRole(),
            consoleAutoZoom: () => this.consoleAutoZoom(),
            consoleRegions: (enabled: boolean) => this.setConsoleRegions(enabled),
            consoleQuality: () => this.consoleQuality(),
            exportConsole: (format: 'markdown' | 'json') => {
                const terminal = this.#terminal();
                return terminalExport(terminal.lines(), terminal.selection(), format, undefined, {
                    exact: true,
                });
            },
            consoleBand: () => this.#terminalController?.band() ?? DEFAULT_RUNG_IDS[0],
            consoleBandZoomed: () => this.consoleBandZoomed(),
            consoleBandBack: () => this.consoleBandBack(),
            consoleLOD: (band?: string) => this.consoleLOD(band),
            consoleGraph: (enabled?: boolean) => this.consoleGraph(enabled),
            consoleGrow: (id?: string) => this.consoleGrow(id),
            consoleGrown: () => this.consoleGrown(),
            viewLines: (ids: readonly string[], label?: string) => this.viewLines(ids, label),
            viewRange: (startID: string, endID: string) => this.viewRange(startID, endID),
            viewSelection: () => this.viewSelection(),
            unview: (id: string) => this.unview(id),
            views: () => this.views(),
            viewModes: () => this.viewModes(),
            applyMode: (id: string) => this.applyMode(id),
            modeState: () => this.modeState(),
            heuristicMode: () => this.heuristicMode(),
            openModeGallery: () => this.openModeGallery(),
            closeModeGallery: () => this.closeModeGallery(),
            filterModeGallery: (query: string) => this.filterModeGallery(query),
            stepModeGallery: (delta: number) => this.stepModeGallery(delta),
            chooseModeGallery: () => this.chooseModeGallery(),
            consoleChapters: () => terminalChapters(lines()),
            consoleReplaySteps: () => terminalReplaySteps(lines()).length,
            consoleChapterRail: () =>
                [...el('chapter-rail').querySelectorAll<HTMLButtonElement>('button')].map(
                    (element) => element.textContent ?? '',
                ),
            replayConsole: () => this.#playConsoleReplay(),
            consoleDetailMode: () => this.#detailMode,
            consoleExpanded: () => this.#expandedLine,
            setConsoleDetailMode: (mode: string) => {
                const detail = parseDetailKey(mode);
                if (!detail) return false;
                this.#setConsoleDetail(detail.mode, this.#expandedLine);
                return true;
            },
            toggleConsoleDetail: (id?: string) => {
                const target = id ?? this.#terminalController?.tail();
                if (!target) return false;
                this.#setConsoleDetail(
                    this.#detailMode,
                    this.#expandedLine === target ? undefined : target,
                );
                return true;
            },
            consoleCompare: (peerID: string) => {
                const peer = this.registry.get(peerID);
                if (!peer) return undefined;
                return terminalDiff(lines(), this.#consoleLines(tabKernel(peer)));
            },
            setConsoleCompare: (enabled: boolean) => {
                this.#consoleCompare = Boolean(enabled);
                this.refresh();
                return this.#consoleCompare;
            },
            consoleDiffLinked: (start: number, end: number) => {
                const [left, right] = this.#diffControllers ?? [];
                const ids = (left?.lines() ?? []).map((line) => line.id);
                const anchor = ids[start];
                const focus = ids[end];
                if (!left || !right || !anchor || !focus) return undefined;
                left.select({
                    anchor: { nodeID: anchor, offset: 0 },
                    focus: { nodeID: focus, offset: 0 },
                });
                terminalLink([left, right]).sync();
                return right.selection() ? terminalRangeKey(right.selection()!) : undefined;
            },
            consolePalettes: () => TERMINAL_PALETTES.map(({ id, label }) => ({ id, label })),
            setConsolePalette: (id: string) => this.#terminal()?.setPalette(id),
            setDirection: (value: string) => {
                document.documentElement.dir = value === 'rtl' ? 'rtl' : 'ltr';
                this.refresh();
                return document.documentElement.dir;
            },
            focus: (id: string) => this.focus(id),
            applyShot: (id: string) => this.applyShot(id),
            setAsOf: (seq?: number) => this.setAsOf(seq),
            loadShot: (
                id: string,
                options?: { readonly replay?: boolean; readonly asOf?: number },
            ) => this.loadShot(id, options),
            setStory: (id: string) => this.setStory(id),
            chapters: () => chapterCaptions(this.#story?.id),
            chapterFrames: () =>
                chapterFrames(this.#story?.id).map((frame) =>
                    'shot' in frame
                        ? { caption: frame.caption, shot: frame.shot }
                        : { caption: frame.caption, action: frame.action },
                ),
            scrub: (index: number) => this.scrub(index),
            permalink: () => this.permalink(),
            applyPermalink: (value: string) => this.applyPermalink(value),
            address: () => this.address(),
            compactAddress: () => this.compactAddress(),
            applyAddress: (value: string) => this.applyAddress(decodeAddress(value) ?? {}),
            trail: () =>
                RUNGS.slice(0, RUNGS.findIndex((entry) => entry.id === this.#rung) + 1).map(
                    (entry) => entry.id,
                ),
            lens: (query: string) => this.lens(query),
            lensHelp: () => LENS_HELP,
            lensCompletions: (prefix: string) => lensCompletions(prefix),
            lensHistory: () => this.lensHistorySource?.() ?? [],
            history: () => this.#history.entries,
            historyIndex: () => this.#history.index,
            historyBack: () => this.historyBack(),
            historyForward: () => this.historyForward(),
            trailState: () => this.#trailState,
            trailForwardState: () => this.#trailForwardState,
            trailBack: () => this.trailBack(),
            trailForward: () => this.trailForward(),
            setFeedID: (id: string) => this.setFeedID(id),
            scrubTo: (seq?: number) => this.scrubTo(seq),
            toggleAtlas: () => this.toggleAtlas(),
            atlasState: () => this.atlasState(),
            toggleTabs: () => this.toggleTabs(),
            tabState: () => this.tabState(),
            toggleWeave: (force?: boolean) => this.toggleWeave(force),
            weaveEnabled: () => this.weaveEnabled(),
            weaveState: () => this.weaveState(),
            weaveMode: (index: number) => this.setWeaveMode(index),
            weaveCycle: (delta: number) => this.cycleWeave(delta),
            weaveStep: (delta: number) => this.stepWeave(delta),
            toggleMixedViewport: (force?: boolean) => this.toggleMixedViewport(force),
            mixedViewportEnabled: () => this.mixedViewportEnabled(),
            enableLabs: () => this.enableLabs(),
            labs: () => this.#labs,
            tabDiff: (peerID?: string) => this.tabDiff(peerID),
            profile: () => this.#profile.id,
            setProfile: (id: string) => this.setProfile(id),
            modules: () => this.activeModules(),
            setModules: (ids: readonly string[]) => this.setModules(ids),
            policy: () => this.#consolePolicyID,
            announce: (message: string, outcome?: StatusOutcome) => this.announce(message, outcome),
            usage: () => this.usage(),
            capabilities: () => this.capabilities(),
            setCapabilities: (next: Capabilities) => this.setCapabilities(next),
            theme: () => this.theme(),
            toggleTheme: () => this.toggleTheme(),
            profiles: () =>
                PROFILES.map((entry) => ({
                    id: entry.id,
                    label: entry.label,
                    modules: entry.modules.map((module) => module.id),
                    installedTasks: entry.installedTasks,
                })),
            scale: () => scaleAt(this.renderer.getViewport?.().zoom ?? 1),
            openHud: () => this.openHud(),
            closeHud: () => this.closeHud(),
            hudGeometry: () => this.registry.active()?.view.hud,
            hudFollow: () => this.registry.active()?.view.hudFollow === true,
            toggleHudFollow: () => this.toggleHudFollow(),
            undoHudGeometry: () => this.undoHudGeometry(),
            redoHudGeometry: () => this.redoHudGeometry(),
            hudUndoDepth: () => this.registry.active()?.view.hudUndo?.length ?? 0,
            hudRedoDepth: () => this.registry.active()?.view.hudRedo?.length ?? 0,
            focusHud: () => this.focusHud(),
            hudActive: () => this.hudActive(),
            opTrace: () =>
                opTrace().map(({ domain, digest, rows, ops }) => ({
                    domain,
                    digest,
                    events: rows.length,
                    ops: ops.length,
                })),
            replayModel: (domain = 'data', at = 2) => replayModel(domain, at),
            turnContext: (id?: string) => {
                const tab = this.registry.active();
                if (!tab) return undefined;
                const view = agentDomain.build(tabKernel(tab));
                const context = turnContext(view, id ?? this.#hudID()) ?? turnContext(view);
                return (
                    context && {
                        turnID: context.turnID,
                        nodes: context.nodes,
                        edges: context.edges,
                        labels: context.labels,
                        attention: context.attention,
                    }
                );
            },
            sourceAt: (band: string) => {
                const tab = this.registry.active();
                return tab
                    ? sourceAt(sourceView(tabKernel(tab)), band as Band).map((node) => node.id)
                    : [];
            },
            sourceExplain: (id: string) => {
                const tab = this.registry.active();
                return tab ? sourceExplain(sourceView(tabKernel(tab)), id) : undefined;
            },
            sourceText: (id: string) => {
                const tab = this.registry.active();
                return tab ? sourceText(sourceView(tabKernel(tab)), id) : '';
            },
            planExplain: (id: string) => {
                const tab = this.registry.active();
                if (!tab) return undefined;
                const view = planView(tabKernel(tab));
                const explain = planExplanation(view, id);
                const ids = (values: ReadonlySet<string>) => [...values];
                return {
                    root: view.root,
                    turns: view.turns ?? [],
                    why: ids(explain.why.answerIds),
                    ledHere: ids(explain.ledHere.answerIds),
                    upstream: ids(explain.upstream.answerIds),
                    downstream: ids(explain.downstream.answerIds),
                    visibleEdges: ids(explain.overlay.visibleEdgeIds),
                };
            },
            planDiff: (peerID?: string) => {
                const tab = this.registry.active();
                const peer = peerID ? this.registry.get(peerID) : undefined;
                return tab && peer
                    ? planDiff(planView(tabKernel(tab)), planView(tabKernel(peer)))
                    : undefined;
            },
            openInnerTab: () => this.openInnerTab(),
            toggleDensity: () => this.toggleDensity(),
            densityState: () => this.#densityState,
            digest: () => this.digest(),
            instruments: () => this.instruments(),
            density: () => ({ ...this.#density }),
            emphasis: () => ({
                rung: this.#rung,
                mutedNodes:
                    this.#model?.nodes.filter((node) => node.data?.['muted'] === true).length ?? 0,
                mutedEdges: this.#mutedEdges,
                activeGroups: [...this.#activeGroups],
            }),
            thread: () => this.#thread,
            threadIDs: () =>
                this.#threadHead ? [this.#threadHead, ...this.#thread.map((step) => step.id)] : [],
            threadActive: () => this.threadActive(),
            followThread: (id: string) => this.followThread(id),
            nextThreadStep: () => this.nextThreadStep(),
            exitThread: () => this.exitThread(),
            focusLensActive: () => this.focusLensActive(),
            toggleFocusLens: (id?: string) => this.toggleFocusLens(id),
            exitFocusLens: () => this.exitFocusLens(),
            overlayPins: () => this.getOverlayPins(),
            toggleOverlayPin: (name: string) => {
                if (name !== 'transcript')
                    this.toggleOverlayPin(name as Exclude<ViewName, 'transcript'>);
            },
            clearOverlayPins: () => this.clearOverlayPins(),
            toggleLineExpansion: (id: string) => this.toggleLineExpansion(id),
            isLineExpanded: (id: string) => this.isLineExpanded(id),
            callouts: () => this.#callouts,
            filters: () => ({ filter: this.#filter, counts: this.filterCounts() }),
            setFilter: (group: 'kind' | 'status', value: string) => this.setFilter(group, value),
            resetFilters: () => this.resetFilters(),
            pinned: () => this.#pinnedID ?? null,
            pinCompare: (id?: string) => this.pinCompare(id),
            clearCompare: () => this.clearCompare(),
            ticker: () => this.#ticker,
            refreshInsights: () => this.renderInsights(),
            chapterIndex: () => this.#chapter,
            routeStep: (delta: number) => this.routeStep(delta),
            attention: () => ({
                stop: this.#sample.stop,
                position: this.#sample.position,
                importance: this.#sample.importance,
                weights: Object.fromEntries(this.#attention),
            }),
            layoutName: () => this.#layoutName,
            setLayout: (name: string) => {
                if (!LAYOUT_NAMES.includes(name as LayoutName)) return false;
                this.setLayout(name as LayoutName);
                return true;
            },
            export: (format: string) => this.export(format),
            health: () => ({ ...this.#status, offline: this.#offline }),
            abort: () => this.abort(),
            forkAt: (id?: string) => this.forkAt(id),
            newConversation: () => this.newConversation(),
            closeTab: (id?: string) => this.closeTab(id),
            setPreference: (key: string, value: string, announce?: boolean) =>
                this.setPreference(key, value, announce),
            preferences: () => this.preferences(),
            prompt: async (text: string, mode: 'steer' | 'followUp' = 'steer') => {
                const input = el<HTMLInputElement>('prompt-input');
                input.value = text;
                el<HTMLSelectElement>('prompt-mode').value = mode;
                el<HTMLFormElement>('prompt-form').requestSubmit();
                return { ok: true };
            },
            viewport: () => this.renderer.getViewport?.() ?? { zoom: 1, center: [0, 0, 0] },
            viewName: () => this.#viewName,
            rung: () => this.#rung,
            setRung: (rung: string) => this.setRung(rung as Rung),
            zoomBy: (factor: number) => this.zoomBy(factor),
            resetView: () => this.resetView(),
            setView: (name: string) => {
                if (!VIEW_NAMES.includes(name as ViewName)) return false;
                this.setView(name as ViewName);
                return true;
            },
            representation: () => {
                const focus = this.registry.active()?.view.focus;
                const octaves = this.#presented.nodes.map((node) =>
                    octaveFor(node, this.#sample, focus),
                );
                return {
                    view: this.#viewName,
                    nodes: this.#presented.nodes.length,
                    nodeIDs: this.#presented.nodes.map((node) => node.id),
                    edgeIDs: this.#presented.edges.map((edge) => edge.id),
                    omitted: this.#omitted,
                    edgeKinds: this.#presented.edges.map((edge) => edge.kind),
                    edgeLabels: [...this.#edgeLabels],
                    laneLabels: [...this.#laneNames],
                    axisLabels: [...this.#axisNames],
                    importance: tally(
                        this.#presented.nodes.map((node) => this.#importanceOf(node)),
                    ),
                    octaves: Object.fromEntries(
                        this.#presented.nodes.map((node, index) => [
                            node.id,
                            Number(octaves[index]!.toFixed(2)),
                        ]),
                    ),
                    bands: tally(octaves.map(bandForOctave)),
                };
            },
            layout: () => ({
                view: this.#viewName,
                nodes: this.#simulation.positions.size,
                first: [...this.#simulation.positions.values()][0] ?? null,
            }),
            vision: () => this.vision(),
            offline: () => this.#offline,
            shot: () => this.#shot ?? null,
        };
    }

    vision(): {
        readonly score: number;
        readonly nodes: number;
        readonly edges: number;
        readonly canvas: boolean;
    } {
        const canvas = Boolean(el('canvas').querySelector('canvas'));
        const cards = el('canvas').querySelectorAll('[data-kind]').length;
        const score =
            canvas && this.opsCount > 0 ? Math.min(1, 0.5 + cards / 40 + this.opsCount / 100) : 0;
        return { score, nodes: this.opsCount, edges: this.#baseModel?.edges.length ?? 0, canvas };
    }

    async abort(): Promise<boolean> {
        return this.#callAction(this.onAbort, 'Nothing to cancel');
    }

    async forkAt(id?: string): Promise<boolean> {
        if (!this.#ready) return false;
        if (id) this.reveal(id);
        return this.#callAction(this.onFork, 'Fork is unavailable');
    }

    async newConversation(): Promise<boolean> {
        return this.#callAction(this.onNew, 'New conversation is unavailable');
    }

    async #callAction(
        handler: (() => Promise<boolean>) | undefined,
        unavailable: string,
    ): Promise<boolean> {
        if (!this.#ready) return false;
        if (!handler) {
            this.announce(unavailable);
            return false;
        }
        return handler();
    }

    export(format: string): void {
        const tab = this.registry.active();
        if (!tab) return;
        if (this.#offline) {
            const blob = new Blob(
                [JSON.stringify({ tab: tab.id, view: tab.view, shot: this.#shot })],
                {
                    type: 'application/json',
                },
            );
            downloadBlob(
                blob,
                `conversation-${tab.id}.${format === 'json' ? 'json' : format === 'session' ? 'session.json' : format === 'svg' ? 'svg' : 'md'}`,
            );
            return;
        }
        location.assign(exportURL(format, tab.id));
    }

    /** One position authority: kit scopes define targets; the simulation owns the current frame. */
    #layout(
        nodes: readonly ScopeNode[],
        edges: readonly ScopeEdge[],
    ): ReadonlyMap<string, { readonly x: number; readonly y: number; readonly z: number }> {
        const ids = new Set(nodes.map((node) => node.id));
        const placed = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target));
        const contains: ScopeEdge[] = placed
            .filter((edge) => HIERARCHY.has(edge.kind))
            .map((edge, index) => ({
                id: `contains-${index}`,
                source: edge.source,
                target: edge.target,
                kind: 'contains',
            }));
        const focus = this.registry.active()?.view.focus;
        const octaves = nodes.map((node) => octaveFor(node, this.#sample, focus));
        const buckets = octaves.map(bandForOctave).join(',');
        const key = `${this.#layoutName}|${buckets}|${this.#density.scale.toFixed(2)}|${nodes.map((node) => node.id).join(',')}|${placed.map((edge) => edge.id).join(',')}`;
        if (key !== this.#scopeKey || !this.#scopes) {
            this.#scopes = buildScopes(nodes, contains, 120);
            this.#scopeKey = key;
        }
        const sizes = octaves.map((octave) => scaledSize(octave, this.#density.scale));
        const forest = buildScopeForest(
            nodes.map((node, index) => ({
                id: node.id,
                lane: this.#viewName,
                row: index,
                size: sizes[index]!,
            })),
            placed,
            this.#groups,
            LAYOUT_STRATEGIES[this.#layoutName],
        );
        this.#simulation.setSpecs(forest.specs);
        const pack: FlowPack =
            this.#layoutName === 'column' || this.#layoutName === 'lanes'
                ? this.#layoutName
                : 'rows';
        const positions = flowPositions(
            nodes.map((node, index) => ({
                id: node.id,
                kind: node.kind,
                width: sizes[index]![0],
                height: sizes[index]![1],
                turn: node.data?.['turn'] === undefined ? undefined : String(node.data['turn']),
            })),
            placed,
            pack,
        );
        const targets = new Map(
            [...positions].flatMap(([id, position]) => {
                const qualified = forest.nodePaths.get(id);
                return qualified ? [[qualified, position] as const] : [];
            }),
        );
        this.#simulation.setLayoutTargets(targets);
        this.#simulation.setPolicy({
            band: RUNGS.findIndex((entry) => entry.id === this.#rung),
            focus: focus ? forest.nodePaths.get(focus) : undefined,
        });
        this.#simulation.settle();
        const view = this.#simulation.view();
        this.#activeGroups = new Set(
            [...forest.groupPaths]
                .filter(([, path]) => view.frames.get(path)?.active)
                .map(([id]) => id),
        );
        return new Map(
            [...view.positions].flatMap(([qualified, position]) => {
                const id = forest.nodesByPath.get(qualified);
                return id ? [[id, position] as const] : [];
            }),
        );
    }

    /** Subgraphs come only from recorded edges: owners, waits and ordered threads. */
    #groupFrom(kernel: Kernel): readonly DurableGroup[] {
        const membersOf = new Map<string, Set<string>>();
        const kindOf = new Map<string, string>();
        const add = (id: string, ids: readonly string[], kind: string): void => {
            const members = membersOf.get(id) ?? new Set<string>();
            if (!kindOf.has(id)) kindOf.set(id, kind);
            for (const member of ids) members.add(member);
            membersOf.set(id, members);
        };
        for (const edge of kernel.edges) {
            if (HIERARCHY.has(edge.kind) || edge.kind === 'sleeps-on' || edge.kind === 'waiting.on')
                add(edge.source, [edge.source, edge.target], GROUP_KIND[edge.kind] ?? 'owner');
        }
        const order = kernel.edges.filter(
            (edge) => edge.kind === 'orders' || edge.kind === 'checkpoint',
        );
        for (const node of kernel.nodes.filter((entry) => entry.kind === 'conversation')) {
            const members = new Set<string>([node.id]);
            const queue = [node.id];
            while (queue.length) {
                const from = queue.pop()!;
                for (const edge of order) {
                    if (edge.source !== from || members.has(edge.target)) continue;
                    members.add(edge.target);
                    queue.push(edge.target);
                }
            }
            if (members.size > 1) add(node.id, [...members], 'thread');
        }
        const kinds = new Map(kernel.nodes.map((node) => [node.id, node.kind] as const));
        const forks = new Set(
            kernel.edges.filter((edge) => edge.kind === 'fork').map((edge) => edge.source),
        );
        return [...membersOf]
            .filter(([, members]) => members.size > 1)
            .map(([id, members]) => ({
                id,
                members: [...members],
                counts: {
                    task: [...members].filter(
                        (member) =>
                            TASK_KINDS.has(kinds.get(member) ?? '') &&
                            kinds.get(member) !== 'conversation',
                    ).length,
                    fork: [...members].filter((member) => forks.has(member)).length,
                },
                kind: kindOf.get(id) ?? 'thread',
            }));
    }

    /** Every placement reads the same folded kernel; only the selected data facet changes. */
    #presentation(
        view: { readonly nodes: readonly ScopeNode[]; readonly edges: readonly ScopeEdge[] },
        kernel: Kernel,
        focus: string | undefined,
    ): { readonly nodes: readonly ScopeNode[]; readonly edges: readonly ScopeEdge[] } {
        const data = this.#viewData(view, kernel);
        const scoped = this.#scoped(data, kernel, focus);
        const heroes = this.#heroIDs(scoped.nodes);
        if (focus) heroes.add(focus);
        return {
            nodes: scoped.nodes.map((node) => ({
                ...node,
                data: {
                    ...node.data,
                    importance: heroes.has(node.id) ? 'hero' : this.#importanceOf(node),
                },
            })),
            edges: scoped.edges,
        };
    }

    /** Scopes filter what the one renderer presents; the kernel keeps every fact. */
    #scoped(
        view: { readonly nodes: readonly ScopeNode[]; readonly edges: readonly ScopeEdge[] },
        kernel: Kernel,
        focus: string | undefined,
    ): { readonly nodes: readonly ScopeNode[]; readonly edges: readonly ScopeEdge[] } {
        if (this.#scope === 'all' || !focus) return view;
        const keep = this.#scopeIDs(kernel, focus);
        if (!keep) return view;
        const ids = new Set(view.nodes.filter((node) => keep.has(node.id)).map((node) => node.id));
        return {
            nodes: view.nodes.filter((node) => ids.has(node.id)),
            edges: view.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
        };
    }

    #scopeIDs(kernel: Kernel, focus: string): ReadonlySet<string> | undefined {
        if (this.#scope === 'turn') return this.#turnIDs(kernel, focus) ?? new Set([focus]);
        if (this.#scope === 'group') {
            const group = this.#groups.find((entry) => entry.members.includes(focus));
            return new Set(group?.members ?? [focus]);
        }
        return new Set(
            focusDistances(
                kernel.nodes.map((node) => node.id),
                kernel.edges,
                focus,
                PORTAL_DEPTH,
            ).keys(),
        );
    }

    #turnIDs(kernel: Kernel, focus: string): ReadonlySet<string> | undefined {
        const lines = this.#consoleLines(kernel);
        const order = terminalOrder(lines);
        const index = order.get(focus);
        if (index === undefined) return undefined;
        const chapter = terminalChapters(lines).find((entry) => {
            const start = order.get(entry.startID);
            const end = order.get(entry.endID);
            return start !== undefined && end !== undefined && index >= start && index <= end;
        });
        if (!chapter) return undefined;
        const start = order.get(chapter.startID)!;
        const end = order.get(chapter.endID)!;
        return new Set(lines.slice(start, end + 1).map((line) => line.id));
    }

    #heroIDs(nodes: readonly ScopeNode[]): Set<string> {
        return new Set(
            nodes
                .filter(
                    (node) =>
                        node.kind === 'conversation' ||
                        node.kind === 'run' ||
                        (node.kind === 'message' && node.data?.['role'] === 'assistant') ||
                        (node.kind === 'boundary' && node.data?.['head'] !== undefined),
                )
                .map((node) => node.id),
        );
    }

    #importanceOf(node: ScopeNode): Importance {
        const declared = node.data?.['importance'];
        if (declared === 'hero' || declared === 'medium' || declared === 'compact') return declared;
        const status = String(node.data?.['status'] ?? '');
        if (
            node.kind === 'task' &&
            ['active', 'running', 'streaming', 'sleeping', 'waiting'].includes(status)
        )
            return 'hero';
        return ['message', 'action', 'boundary', 'task', 'pending'].includes(node.kind)
            ? 'medium'
            : 'compact';
    }

    #viewData(
        view: { readonly nodes: readonly ScopeNode[]; readonly edges: readonly ScopeEdge[] },
        kernel: Kernel,
    ): { readonly nodes: readonly ScopeNode[]; readonly edges: readonly ScopeEdge[] } {
        const { nodes, edges } = view;
        if (this.#viewName === 'graph') return view;
        if (this.#viewName === 'trace') return { nodes: this.#traceNodes(view), edges: [] };
        if (this.#viewName === 'docs')
            return {
                nodes: nodes.filter((node) => typeof node.data?.['doc'] === 'string'),
                edges: [],
            };
        if (this.#viewName === 'diff') return this.#diffData(view, kernel);
        const kinds =
            this.#viewName === 'tasks'
                ? TASK_KINDS
                : this.#viewName === 'transcript'
                  ? TRANSCRIPT_KINDS
                  : TIMELINE_KINDS;
        const ids = new Set(nodes.filter((node) => kinds.has(node.kind)).map((node) => node.id));
        return {
            nodes: nodes.filter((node) => ids.has(node.id)),
            edges: edges.filter(
                (edge) =>
                    ids.has(edge.source) &&
                    ids.has(edge.target) &&
                    (this.#viewName !== 'transcript' ||
                        ['orders', 'checkpoint'].includes(edge.kind)),
            ),
        };
    }

    #traceNodes(view: { readonly nodes: readonly ScopeNode[] }): readonly ScopeNode[] {
        const spans = view.nodes.flatMap((node) => {
            const trace = node.data?.['trace'];
            if (!trace || typeof trace !== 'object' || Array.isArray(trace) || !('spans' in trace))
                return [];
            const values = (trace as { readonly spans?: unknown }).spans;
            if (!Array.isArray(values)) return [];
            return values
                .filter((span): span is string => typeof span === 'string')
                .map((span, index): ScopeNode => ({
                    id: `${node.id}:span:${index}`,
                    kind: 'state',
                    label: span,
                    data: { status: 'complete', trace: span, importance: 'compact' },
                }));
        });
        return spans.length
            ? spans
            : view.nodes.filter((node) => node.data?.['trace'] !== undefined);
    }

    /** Diff nodes and edges come only from the two kernels; the view invents no causal link. */
    #diffData(
        view: { readonly nodes: readonly ScopeNode[]; readonly edges: readonly ScopeEdge[] },
        kernel: Kernel,
    ): { readonly nodes: readonly ScopeNode[]; readonly edges: readonly ScopeEdge[] } {
        const peer = this.#pinnedID
            ? this.registry.get(this.#pinnedID)
            : this.registry.list().find((tab) => tab.id !== this.registry.activeID());
        const diff = diffKernels(peer ? tabKernel(peer) : new Kernel(), kernel);
        const added = new Set([...diff.nodes.added, ...diff.nodes.changed].map((node) => node.id));
        const nodes: ScopeNode[] = [
            ...view.nodes
                .filter((node) => added.has(node.id))
                .map((node) => ({ ...node, data: { ...node.data, diff: 'added' } })),
            ...diff.nodes.removed.map((node): ScopeNode => ({
                id: node.id,
                kind: node.kind,
                label: node.label,
                data: { ...node.data, status: 'removed', diff: 'removed' },
            })),
        ];
        const delta = new Map<string, 'added' | 'removed'>();
        for (const edge of diff.edges.added) delta.set(edge.id, 'added');
        for (const edge of diff.edges.removed)
            if (!delta.has(edge.id)) delta.set(edge.id, 'removed');
        const ids = new Set(nodes.map((node) => node.id));
        return {
            nodes,
            edges: [
                ...view.edges.filter((edge) => delta.get(edge.id) === 'added'),
                ...diff.edges.removed,
            ].filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
        };
    }

    #labels(
        presented: { readonly nodes: readonly ScopeNode[] },
        positions: ReadonlyMap<
            string,
            { readonly x: number; readonly y: number; readonly z: number }
        >,
    ): {
        readonly laneLabels: readonly {
            id: string;
            label: string;
            y: number;
            anchorNodeId?: string;
        }[];
        readonly axisLabels: readonly {
            id: string;
            label: string;
            x: number;
            y: number;
            role: 'row' | 'column';
        }[];
    } {
        const first = presented.nodes[0];
        if (!first) return { laneLabels: [], axisLabels: [] };
        const y = positions.get(first.id)?.y ?? 0;
        const laneLabels =
            this.#viewName === 'diff'
                ? ['added', 'removed'].flatMap((kind) => {
                      const anchor = presented.nodes.find((node) => node.data?.['diff'] === kind);
                      return anchor
                          ? [
                                {
                                    id: kind,
                                    label: kind,
                                    y: positions.get(anchor.id)?.y ?? y,
                                    anchorNodeId: anchor.id,
                                },
                            ]
                          : [];
                  })
                : [
                      {
                          id: this.#viewName,
                          label: VIEW_LABELS[this.#viewName],
                          y,
                          anchorNodeId: first.id,
                      },
                  ];
        const axisLabels =
            this.#viewName === 'timeline' || this.#viewName === 'transcript' || this.#viewName === 'spine'
                ? [
                      {
                          id: 'order',
                          label: 'committed order',
                          x: 0,
                          y: y - 90,
                          role: 'column' as const,
                      },
                  ]
                : [];
        return { laneLabels, axisLabels };
    }

    private renderSessionBrowser(): void {
        const list = el('session-list');
        const editing = list.dataset['editing'];
        const rows = this.sessionRows();
        const state = el('session-state');
        const message = this.#sessionsLoading
            ? 'Loading recovered conversations…'
            : rows.length
              ? ''
              : this.#sessionQuery
                ? `No conversations match “${this.#sessionQuery}”.`
                : 'No recovered conversations yet. Start one to see it here.';
        state.textContent = message;
        state.hidden = !message;
        list.setAttribute('aria-busy', String(this.#sessionsLoading));
        const action = (
            label: string,
            id: string,
            kind: string,
            reason: string,
            run: () => void,
        ): HTMLButtonElement => {
            const element = button(label, run, {
                className: 'action',
                title: reason,
                ariaLabel: reason,
                dataset: { sessionAction: kind, session: id },
            });
            return element;
        };
        list.replaceChildren(
            ...rows.map((row) => {
                const item = document.createElement('div');
                item.className = 'session-row';
                item.setAttribute('role', 'listitem');
                item.dataset['session'] = row.id;
                item.dataset['watched'] = String(row.watched);
                const identity = document.createElement('div');
                const name = document.createElement('div');
                name.className = 'session-name';
                name.textContent = row.displayName;
                const meta = document.createElement('div');
                meta.className = 'session-meta';
                const time =
                    row.updatedAt && Number.isFinite(row.updatedAt)
                        ? formatTime(row.updatedAt, this.#locale || undefined)
                        : '';
                const stamp = time
                    ? document.createElement('time')
                    : document.createElement('span');
                stamp.textContent = time || 'no timestamp';
                if (stamp instanceof HTMLTimeElement)
                    stamp.dateTime = new Date(row.updatedAt).toISOString();
                const match = row.matchSource === 'message' ? ' · message match' : '';
                meta.append(
                    document.createTextNode(`${row.id} · ${row.messages} messages · `),
                    stamp,
                    document.createTextNode(
                        `${row.parentID ? ` · fork of ${row.parentID}` : ''}${match}`,
                    ),
                );
                const summary = document.createElement('div');
                summary.className = 'session-recap';
                summary.textContent = row.recap;
                identity.append(name, meta, summary);
                const actions = document.createElement('div');
                actions.className = 'session-actions';
                if (editing === row.id) {
                    const input = document.createElement('input');
                    input.id = 'session-name-input';
                    input.type = 'text';
                    input.maxLength = 80;
                    input.value = row.displayName;
                    input.setAttribute('aria-label', `New name for session ${row.id}`);
                    const save = action(
                        'Save',
                        row.id,
                        'save',
                        `Save the name of ${row.displayName}`,
                        () => {
                            void this.renameSession(row.id, input.value);
                            delete list.dataset['editing'];
                            this.renderSessionBrowser();
                        },
                    );
                    const cancel = action('Cancel', row.id, 'cancel', 'Discard this rename', () => {
                        delete list.dataset['editing'];
                        this.renderSessionBrowser();
                    });
                    actions.append(save, cancel);
                    item.append(identity, input, actions);
                } else {
                    const recap = action(
                        'Recap',
                        row.id,
                        'recap',
                        `Recap session ${row.displayName}`,
                        () => {
                            this.announce(`Recap for session ${row.id}: ${row.recap}`, {
                                key: 'session',
                            });
                        },
                    );
                    const open = action(
                        'Open',
                        row.id,
                        'open',
                        `Open session ${row.displayName}`,
                        () => {
                            void this.openSession(row.id);
                        },
                    );
                    open.disabled = !this.onOpenSession;
                    if (open.disabled) open.title = 'Opening is read-only here';
                    const rename = action(
                        'Rename',
                        row.id,
                        'rename',
                        `Rename session ${row.displayName}`,
                        () => {
                            list.dataset['editing'] = row.id;
                            this.renderSessionBrowser();
                            list.querySelector<HTMLInputElement>('#session-name-input')?.focus();
                        },
                    );
                    rename.disabled = !this.onRenameSession;
                    if (rename.disabled) rename.title = 'Renaming is read-only here';
                    const archiveLabel = row.archived ? 'Unarchive' : 'Archive';
                    const archiveKind = row.archived ? 'unarchive' : 'archive';
                    const archive = action(
                        archiveLabel,
                        row.id,
                        archiveKind,
                        `${archiveLabel} session ${row.displayName}`,
                        () => {
                            void this.archiveSession(row.id, !row.archived);
                        },
                    );
                    archive.disabled = !this.onArchiveSession;
                    if (archive.disabled) archive.title = `${archiveLabel} is read-only here`;
                    const watchLabel = row.watched ? 'Unwatch' : 'Watch';
                    const watch = action(
                        watchLabel,
                        row.id,
                        'watch',
                        `${watchLabel} session ${row.displayName}`,
                        () => {
                            void this.toggleSessionWatched(row.id, !row.watched);
                        },
                    );
                    watch.disabled = !this.onToggleWatched;
                    if (watch.disabled) watch.title = `${watchLabel} is read-only here`;
                    const del = action(
                        'Delete',
                        row.id,
                        'delete',
                        `Delete session ${row.displayName}`,
                        () => {
                            if (
                                confirm(
                                    `Delete session "${row.displayName}"? This cannot be undone.`,
                                )
                            ) {
                                void this.deleteSession(row.id);
                            }
                        },
                    );
                    del.disabled = !this.onDeleteSession;
                    if (del.disabled) del.title = 'Deleting is read-only here';
                    del.style.borderColor = 'var(--error)';
                    del.style.color = 'var(--error)';
                    actions.append(recap, open, rename, archive, watch, del);
                    item.append(identity, actions);
                }
                return item;
            }),
        );
    }

    private renderTabs(): void {
        const strip = el('tab-strip');
        const all = this.registry.list();
        const active = this.registry.activeID();
        const maxVisible = 5;
        const activeTab = all.find((tab) => tab.id === active);
        const visible =
            all.length <= maxVisible
                ? all
                : activeTab && !all.slice(0, maxVisible - 1).includes(activeTab)
                  ? [...all.slice(0, maxVisible - 1), activeTab]
                  : all.slice(0, maxVisible);
        const hidden = all.filter((tab) => !visible.includes(tab));

        const tabButton = (id: string, role: boolean): HTMLButtonElement => {
            const selected = active === id;
            const element = button(id, () => this.setTab(id), {
                className: 'tab',
                dataset: { tab: id },
            });
            element.addEventListener('auxclick', (event) => {
                if (event.button !== 1) return;
                event.preventDefault();
                (this.onCloseTab ?? ((tab: string) => this.closeTab(tab)))(id);
            });
            element.id = role ? `tab-${id}` : `tab-overflow-${id}`;
            if (role) {
                element.setAttribute('role', 'tab');
                element.setAttribute('aria-controls', 'stage');
                element.setAttribute('aria-selected', String(selected));
                element.tabIndex = selected ? 0 : -1;
            } else {
                element.setAttribute('aria-label', `Open conversation ${id}`);
                if (selected) element.setAttribute('aria-current', 'true');
                element.setAttribute('role', 'menuitem');
            }
            return element;
        };

        const roving = (event: KeyboardEvent, id: string): void => {
            const rtl = document.dir === 'rtl';
            const delta =
                event.key === 'ArrowRight'
                    ? rtl
                        ? -1
                        : 1
                    : event.key === 'ArrowLeft'
                      ? rtl
                          ? 1
                          : -1
                      : 0;
            if (!delta) return;
            event.preventDefault();
            const index = visible.findIndex((entry) => entry.id === id);
            const next = visible[(index + delta + visible.length) % visible.length]!;
            this.setTab(next.id);
            strip.querySelector<HTMLButtonElement>(`[data-tab="${next.id}"]`)?.focus();
        };

        const nodes: HTMLElement[] = [];
        for (const tab of visible) {
            const element = tabButton(tab.id, true);
            element.addEventListener('keydown', (event) => roving(event, tab.id));
            nodes.push(element);
        }
        if (hidden.length) {
            const details = document.createElement('details');
            details.id = 'tab-overflow';
            details.className = 'toolbar-dropdown';
            const summary = document.createElement('summary');
            summary.className = 'tab';
            summary.textContent = `… ${hidden.length} more`;
            summary.setAttribute('aria-label', `${hidden.length} more conversations`);
            const menu = document.createElement('div');
            menu.className = 'dropdown-menu';
            menu.setAttribute('role', 'menu');
            menu.append(...hidden.map((tab) => tabButton(tab.id, false)));
            details.append(summary, menu);
            if (hidden.some((tab) => tab.id === active)) details.open = true;
            nodes.push(details);
        }
        strip.replaceChildren(...nodes);
        if (active && visible.some((tab) => tab.id === active))
            el('stage').setAttribute('aria-labelledby', `tab-${active}`);
        else el('stage').removeAttribute('aria-labelledby');
        const pin = el<HTMLButtonElement>('compare-pin');
        pin.disabled = all.length < 2;
        pin.title = pin.disabled
            ? 'Open a second conversation to compare'
            : 'Pin another conversation for comparison';
    }

    private renderStatus(): void {
        const usage = this.usage();
        this.#statusStrip.outcome(formatUsage(usage, this.#locale), {
            key: 'usage',
            passive: true,
        });
        const tab = this.registry.active() ?? this.registry.list()[0];
        const identity = tab ? agentIdentity(tabKernel(tab).nodes) : {};
        const kernel = tab ? tabKernel(tab) : { nodes: [] };
        const sleeping = kernel.nodes.filter(
            (node) => node.kind === 'task' && node.data?.['status'] === 'sleeping',
        ).length;
        const tasks = kernel.nodes.filter((node) => node.kind === 'task').length;
        const pending = kernel.nodes.filter((node) => node.kind === 'pending').length;
        const ctxPct =
            this.#status.contextWindow && this.#status.contextWindow > 0
                ? Math.round((usage.totalTokens / this.#status.contextWindow) * 100)
                : undefined;
        const ctxVisualizer =
            ctxPct !== undefined ? this.#buildContextVisualizer(ctxPct, usage) : null;
        const badges: HTMLElement[] = [];
        const addBadge = (label: string, tone: string, icon: string) => {
            const badge = document.createElement('span');
            badge.className = 'badge';
            badge.dataset['tone'] = tone;
            const glyph = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            glyph.setAttribute('class', 'icon');
            glyph.setAttribute('aria-hidden', 'true');
            const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            use.setAttribute('href', `#${icon}`);
            glyph.append(use);
            badge.append(glyph, document.createTextNode(label));
            badges.push(badge);
        };
        // Provider + storage consolidated
        addBadge(`${this.#status.provider} · ${this.#status.storage}`, 'accent', 'i-signal');
        // Model + effort consolidated
        if (identity.model) {
            const modelLabel = identity.effort ? `${identity.model} (${identity.effort})` : identity.model;
            addBadge(modelLabel, 'accent', 'i-signal');
        }
        // Usage + context visualizer
        addBadge(formatUsage(usage, this.#locale), 'muted', 'i-signal');
        if (ctxVisualizer) badges.push(ctxVisualizer);
        // Tasks + pending consolidated
        if (tasks || pending) {
            const taskLabel = tasks ? `${tasks} task${tasks === 1 ? '' : 's'}` : '';
            const pendingLabel = pending ? `${pending} pending` : '';
            const combined = [taskLabel, pendingLabel].filter(Boolean).join(' · ');
            const tone = sleeping ? 'warn' : tasks ? 'ok' : pending ? 'warn' : 'muted';
            addBadge(combined, tone, 'i-tasks');
        }
        // Context percentage (only if we have a context window)
        if (ctxPct !== undefined) {
            addBadge(
                `ctx ${ctxPct}%`,
                ctxPct >= 90 ? 'error' : ctxPct >= 75 ? 'warn' : 'ok',
                'i-lens',
            );
        }
        // Focus mode (only when active)
        if (this.#focusMode) addBadge('FOCUS', 'warn', 'i-inspect');
        // Omitted by budget (only when significant)
        if (this.#omitted && this.#omitted > 5) addBadge(`${this.#omitted} omitted`, 'warn', 'i-lens');
        el('status-badges').replaceChildren(...badges);
    }

    #buildContextVisualizer(pct: number, usage: UsageSummary): HTMLElement {
        const container = document.createElement('span');
        container.className = 'ctx-visualizer';
        container.title = `Context: ${usage.totalTokens} / ${this.#status.contextWindow} tokens (${pct}%)\nInput: ${usage.input} · Output: ${usage.output} · Cost: $${usage.cost.toFixed(4)}`;
        const segments = 10;
        for (let i = 0; i < segments; i++) {
            const seg = document.createElement('div');
            seg.className = 'ctx-segment';
            const segmentPct = ((i + 1) / segments) * 100;
            if (segmentPct <= pct) {
                seg.dataset['type'] = 'fill';
            } else {
                seg.dataset['type'] = 'fill';
                seg.style.opacity = '0.15';
            }
            container.append(seg);
        }
        return container;
    }

    private renderTasks(
        nodes: readonly {
            readonly id: string;
            readonly label: string;
            readonly kind: string;
            readonly data?: Readonly<Record<string, unknown>>;
        }[],
    ): void {
        const tasks = nodes.filter((node) => node.kind === 'task');
        el('tasks').replaceChildren(
            ...(tasks.length
                ? tasks.flatMap((node) => {
                      const data = node.data ?? {};
                      const status = String(data['status'] ?? 'pending');
                      const signals = data['signals'];
                      const phase = data['phase'];
                      const on = data['on'];
                      const policy = data['policy'];
                      const wake = data['wake'];
                      const retryOf = data['retryOf'];
                      const attempt = data['attempt'];
                      const outcome = data['outcome'];
                      const failFast = data['failFast'];
                      const background = data['background'];
                      const blocked = data['blocked'];
                      const until = data['until'];
                      const abortRequested = data['abortRequested'];
                      const mode = data['mode'];

                      const detailParts: string[] = [];
                      if (phase) detailParts.push(`phase:${phase}`);
                      if (on) detailParts.push(`waits:${String(on)}`);
                      if (policy) detailParts.push(`policy:${policy}`);
                      if (wake) detailParts.push(`wake:${wake}`);
                      if (retryOf) detailParts.push(`retry-of:${retryOf}`);
                      if (attempt !== undefined) detailParts.push(`attempt:${attempt}`);
                      if (outcome) detailParts.push(`outcome:${outcome}`);
                      if (failFast) detailParts.push('fail-fast');
                      if (background) detailParts.push('background');
                      if (blocked) detailParts.push(`blocked:${blocked}`);
                      if (abortRequested) detailParts.push('abort-requested');
                      if (mode) detailParts.push(`mode:${mode}`);
                      if (until !== undefined) {
                          const when = Number(until);
                          if (!Number.isNaN(when))
                              detailParts.push(`until:${formatTime(when, this.#locale)}`);
                      }

                      const firstLine = signals ? `${status}\n${String(signals)}` : status;
                      const secondLine = detailParts.length ? detailParts.join(' · ') : '';

                      return secondLine
                          ? [
                                row(node.label, firstLine, toneOf(node.kind, status)),
                                row('', secondLine, toneOf(node.kind, status)),
                            ]
                          : [row(node.label, firstLine, toneOf(node.kind, status))];
                  })
                : [row('No live tasks')]),
        );
    }

    private renderTimeline(
        nodes: readonly {
            readonly id: string;
            readonly label: string;
            readonly kind: string;
            readonly data?: Readonly<Record<string, unknown>>;
        }[],
        edges: readonly {
            readonly kind: string;
            readonly source: string;
            readonly target: string;
        }[],
    ): void {
        const ordered = new Set(
            edges.filter((edge) => edge.kind === 'orders').map((edge) => edge.target),
        );
        const timeline = nodes.filter(
            (node) => ordered.has(node.id) || ['message', 'boundary', 'state'].includes(node.kind),
        );
        el('timeline').replaceChildren(
            ...(timeline.length
                ? timeline.map((node) => row(node.kind, dataText(node) || node.label))
                : [row('No committed entries')]),
        );
    }

    private rungButton(rung: RungSpec, current: string): HTMLButtonElement {
        const element = button(rung.label.toLowerCase(), () => this.setRung(rung.id), {
            dataset: { rung: rung.id },
        });
        element.setAttribute('aria-current', current);
        return element;
    }

    private renderRungs(): void {
        el('rung-switch').replaceChildren(
            ...RUNGS.map((rung) => {
                const element = this.rungButton(rung, String(this.#rung === rung.id));
                element.title = rung.description;
                return element;
            }),
        );
        const current = RUNGS.find((entry) => entry.id === this.#rung)!;
        el('app').dataset['rung'] = this.#rung;
        el('rung-badge').textContent = current.id;
        el('rung-caption').textContent = current.description;
        this.renderTrail();
    }

    private renderTrail(): void {
        const trail = this.#trailState;
        const maxVisible = 5;
        const container = el('trail');
        container.replaceChildren();

        if (trail.length === 0) return;

        const visible = trail.slice(-maxVisible);
        const hasMore = trail.length > maxVisible;

        if (hasMore) {
            const expandBtn = button(
                `… ${trail.length - maxVisible} more`,
                () => this.openTrailPopover(),
                {
                    dataset: { trailExpand: 'true' },
                },
            );
            expandBtn.title = 'Show full trail';
            container.appendChild(expandBtn);
            container.appendChild(
                Object.assign(document.createElement('span'), { textContent: ' › ' }),
            );
        }

        const current: { button?: HTMLButtonElement } = {};
        visible.forEach((entry, index) => {
            if (index > 0) {
                container.appendChild(
                    Object.assign(document.createElement('span'), { textContent: ' › ' }),
                );
            }
            const isRungEntry = entry.id.startsWith('rung:');
            const isLayoutEntry = entry.id.startsWith('layout:');
            const btn = button(
                entry.label,
                () => {
                    if (isRungEntry) {
                        this.setRung(entry.id.slice(5) as Rung);
                    } else if (isLayoutEntry) {
                        this.setLayout(entry.id.slice(7) as LayoutName);
                    } else {
                        this.applyAddress({ view: entry.view, focus: entry.id });
                    }
                },
                {
                    dataset: { trailId: entry.id, trailView: entry.view },
                },
            );
            const isCurrentRung = isRungEntry && entry.id === 'rung:' + this.#rung;
            const isCurrentLayout = isLayoutEntry && entry.id === 'layout:' + this.#layoutName;
            const isCurrentView =
                !isRungEntry &&
                !isLayoutEntry &&
                entry.id === this.registry.active()?.view.focus &&
                entry.view === this.#viewName;
            if (isCurrentRung || isCurrentLayout || isCurrentView) {
                current.button = btn;
            }
            container.appendChild(btn);
        });
        current.button?.setAttribute('aria-current', 'page');
    }

    private openTrailPopover(): void {
        const trail = this.#trailState;
        const dialog = document.createElement('dialog');
        dialog.id = 'trail-popover';
        dialog.innerHTML = `
            <form method="dialog">
                <h3>Breadcrumb Trail (${trail.length} entries)</h3>
                <div class="trail-popover-list"></div>
                <menu>
                    <button value="close" class="action">Close</button>
                </menu>
            </form>
        `;
        const list = dialog.querySelector('.trail-popover-list')!;
        trail
            .slice()
            .reverse()
            .forEach((entry, index) => {
                const btn = button(`${entry.label} (${entry.view})`, () => {
                    this.applyAddress({ view: entry.view, focus: entry.id });
                    dialog.close();
                });
                btn.style.display = 'block';
                btn.style.textAlign = 'start';
                btn.style.width = '100%';
                list.appendChild(btn);
            });
        document.body.appendChild(dialog);
        dialog.showModal();
        dialog.addEventListener('close', () => dialog.remove());
    }

    private renderOverview(): void {
        if (!this.#ready || !this.#surveyEnabled) {
            el('survey').hidden = true;
            return;
        }
        el('survey').hidden = false;
        const svg = document.getElementById('survey-svg') as unknown as SVGSVGElement;
        const positions = new Map(
            [...this.#simulation.view().positions].map(([id, point]) => [
                id,
                { x: point.x, y: point.y },
            ]),
        );
        if (!positions.size) {
            this.#overviewProjection = undefined;
            svg.replaceChildren();
            return;
        }
        const viewport = this.renderer.getViewport?.();
        const projection = Navigation.project({
            positions,
            box: { width: 160, height: 100 },
            padding: 8,
            viewport: viewport?.extent
                ? { center: [viewport.center[0], viewport.center[1]], extent: viewport.extent }
                : undefined,
        });
        this.#overviewProjection = projection;
        const view = this.registry.active()?.view;
        const current = view?.focus ?? view?.selection;
        const dots = [...positions]
            .map(([id, point]) => {
                const at = projection.project(point);
                const here =
                    current !== undefined && (id === current || id.endsWith(`/${current}`));
                return `<circle data-node="${escapeHTML(id)}" cx="${at.x.toFixed(1)}" cy="${at.y.toFixed(1)}" r="${here ? 4 : 2.2}"${here ? ' class="current"' : ''} />`;
            })
            .join('');
        const rect = projection.viewRect;
        const reticle = rect
            ? `<rect x="${rect.x.toFixed(1)}" y="${rect.y.toFixed(1)}" width="${rect.width.toFixed(1)}" height="${rect.height.toFixed(1)}" />`
            : '';
        svg.innerHTML = `<rect class="plate-frame" x="1" y="1" width="158" height="98" />${dots}${reticle}`;
    }

    private renderView(): void {
        el('app').dataset['view'] = this.#viewName;
        if (this.#viewName !== 'transcript') this.#syncEmpty(false);
        el('view-badge').textContent =
            this.#viewName === 'transcript' && this.#overlayPins.size > 0
                ? `transcript + ${[...this.#overlayPins].join(', ')}`
                : this.#viewName;
        el('tasks').toggleAttribute('data-active', this.#viewName === 'tasks');
        el('timeline').toggleAttribute('data-active', this.#viewName === 'timeline');
        for (const element of document.querySelectorAll<HTMLButtonElement>('#view-switch button'))
            element.setAttribute(
                'aria-pressed',
                String(
                    element.dataset['view'] === this.#viewName ||
                        this.#overlayPins.has(
                            element.dataset['view'] as Exclude<ViewName, 'transcript'>,
                        ),
                ),
            );
        this.#renderChapterRail();
    }

    /** Documents keep the readable projection; transcript is a vector console over the same fold. */
    private renderReader(kernel: Kernel): void {
        const docs = this.#viewName === 'docs';
        const reader = el('reader');
        this.#readerController?.destroy();
        this.#readerController = undefined;
        reader.hidden = !docs;
        reader.setAttribute('aria-label', docs ? 'Documents' : 'Conversation transcript');
        el('canvas').hidden = docs;
        el('follow-badge').hidden = this.#viewName !== 'transcript';
        if (docs) {
            const nodes: readonly ReadingNode[] = kernel.nodes
                .filter((node) => typeof node.data?.['doc'] === 'string')
                .map((node) => ({
                    id: node.id,
                    label: labelForNode(node),
                    text: String(node.data?.['doc']),
                    format: 'markdown' as const,
                    meta: {
                        ...(typeof node.data?.['status'] === 'string'
                            ? { status: String(node.data['status']) }
                            : {}),
                    },
                }));
            this.#readerController = mountReading(reader, readingOrder(nodes, kernel.edges), {
                title: `Documents — ${this.registry.active()?.id ?? ''}`,
                announce: (message) => this.announce(message),
                onReveal: (id) => {
                    this.setView('graph');
                    this.reveal(id);
                },
            });
            return;
        }
        if (this.#viewName === 'transcript' && this.#overlayPins.size === 0)
            this.#renderConsole(kernel);
    }

    #terminal(): TerminalController {
        if (this.#terminalController) return this.#terminalController;
        const grid = this.#consoleGrid;
        const sink: TerminalSink<RenderModel> = {
            render: (model) => {
                this.#consoleModel = model;
                delete el('stage').dataset['loading'];
                this.renderer.setModel(model);
            },
            show: () => undefined,
            select: (target) =>
                this.renderer.setSelection(
                    target === null ? [] : typeof target === 'string' ? [target] : [...target],
                ),
            onNodeClick: (callback) => this.renderer.on('nodeClick', ({ id }) => callback(id)),
            onZoomBand: (callback) =>
                this.renderer.on('bandChange', ({ band }) => callback(CONSOLE_BAND[band] ?? band)),
        };
        this.#terminalController = mountTerminalSink(sink, {
            grid,
            windowConfig: { size: 28, margin: 6, hysteresis: 5 },
            selector: this.#consoleSelector,
            presentation: this.#consolePresentation,
            project: (context) => {
                const selection = this.#terminalController?.selection();
                const lines = this.#terminalController?.lines() ?? [];
                const foldedLines = new Set<string>();
                const expandableLines = new Set<string>();
                const tab = this.registry.active();
                const kernel = tab ? tabKernel(tab) : undefined;
                for (const line of lines) {
                    const attached = kernel ? this.#getAttachedSubgraphNodes(kernel, line) : [];
                    if (attached.length > 0) {
                        expandableLines.add(line.id);
                        if (!this.#isLineExpanded(line.id)) foldedLines.add(line.id);
                    }
                }
                return consoleModel(context, {
                    grid,
                    glyphs: terminalPalette(this.#terminalController?.palette() ?? 'classic')
                        .glyphs,
                    lines,
                    selection,
                    index: context.index,
                    direction: document.documentElement.dir === 'rtl' ? 'rtl' : undefined,
                    detailMode: this.#detailMode,
                    dimNonMatches: Boolean(this.#consoleSelector.search),
                    lod: this.#consoleLOD,
                    focusID: this.#terminalController?.tail(),
                    edges: Boolean(this.#consolePresentation.graphEdges),
                    chapterFrames: Boolean(this.#consolePresentation.graphEdges),
                    graphTarget: selection ? { kind: 'range', range: selection } : undefined,
                    foldedLines,
                    expandableLines,
                });
            },
            onReveal: (id) => {
                if (this.#growChipClick || id.startsWith('grow-')) return;
                if (id.startsWith('chapter-group-')) {
                    const lens = this.#consoleModel.nodes.find((node) => node.id === id)?.data?.[
                        'lens'
                    ] as string | undefined;
                    if (lens) {
                        this.consoleFocus(lens);
                        this.announce(`Descended into ${id}`);
                    }
                    return;
                }
                this.#expandedLine = this.#expandedLine === id ? undefined : id;
                this.announce(
                    this.#expandedLine ? `Expanded ${this.#expandedLine}` : 'Collapsed detail',
                );
                this.reveal(id);
            },
            onFocus: (id) => {
                requestAnimationFrame(() =>
                    el('canvas')
                        .querySelector<HTMLElement>(`[data-node-id="${id}"]`)
                        ?.focus({ preventScroll: true }),
                );
                const line = this.#terminalController?.lines().find((entry) => entry.id === id);
                if (line)
                    this.#a11yEvents.emit('focus:changed', {
                        node: new HtmlNode(undefined, {
                            id: line.id,
                            type: 'HtmlNode',
                            label: line.label,
                            position: [0, 0, 0],
                            data: { html: '' },
                        }),
                        focused: true,
                    });
            },
            announce: (message) => this.announce(message),
        });
        mountTerminalA11y(el('canvas'), {
            selector: '[data-node-id]:has(.sg-terminal-line)',
            announce: (message) => this.announce(message),
            onFocus: (id) => this.#terminalController?.focusLine(id),
            selection: () => this.#terminalController?.selection(),
            lines: () => this.#terminalController?.lines() ?? [],
            onSelect: (range) => {
                this.#terminalController?.select(range);
                this.#syncConsoleA11y();
            },
        });
        this.#a11yLayer = new AccessibilityLayer(el('console-a11y'), {
            label: 'Console lines',
            onSelect: (id) => this.consoleFocus(`line:${id}`),
            onEscape: () => this.closeConsoleReading(),
        });
        this.#unbindA11yFocus?.();
        this.#unbindA11yFocus = bindA11yFocus(this.#a11yEvents, this.#a11yLayer);
        this.#syncConsoleA11y();
        this.#terminalCamera = mountTerminalCamera(el('canvas'), this.#terminalController, {
            badge: el('follow-badge'),
            onFollowChange: (enabled) =>
                this.announce(enabled ? 'Following the console tail' : 'Camera released from tail'),
        });
        this.#terminalPrompt = mountTerminalPrompt(el('canvas'), {
            onSubmit: (text) => {
                el<HTMLInputElement>('prompt-input').value = text;
                el<HTMLFormElement>('prompt-form').requestSubmit();
                this.#terminalPrompt?.composer()?.clear();
            },
            commands: this.#commands(),
            onCommand: (id, rest) => {
                this.consoleCommand(`/${id}${rest ? ` ${rest}` : ''}`);
                this.#terminalPrompt?.composer()?.clear();
            },
            onComplete: (prefix, matches) => this.#completeConsole(prefix, matches),
        });

        // Fold buttons toggle the inline subgraph; drag handles pull it into the canvas.
        // Pointerdown capture owns the fold: a renderer drag would otherwise retarget the click.
        const canvasEl = el('canvas');
        let lastFoldLine = '';
        let lastFoldAt = 0;
        const foldFromEvent = (event: Event): boolean => {
            const foldBtn = (event.target as HTMLElement).closest('.tg-fold-btn');
            const lineId = foldBtn?.getAttribute('data-fold-target');
            if (!foldBtn || !lineId) return false;
            event.stopPropagation();
            event.preventDefault();
            lastFoldLine = lineId;
            lastFoldAt = Date.now();
            this.toggleLineExpansion(lineId);
            return true;
        };
        canvasEl.addEventListener('pointerdown', foldFromEvent, true);
        canvasEl.addEventListener('click', (event) => {
            const foldBtn = (event.target as HTMLElement).closest('.tg-fold-btn');
            const lineId = foldBtn?.getAttribute('data-fold-target');
            if (!foldBtn || !lineId) return;
            if (lineId === lastFoldLine && Date.now() - lastFoldAt < 500) return;
            foldFromEvent(event);
        }, true);
        canvasEl.addEventListener(
            'dragstart',
            (event) => {
                const handle = (event.target as HTMLElement).closest<HTMLElement>(
                    '[data-drag-line]',
                );
                if (!handle?.dataset['dragLine'] || !event.dataTransfer) return;
                event.dataTransfer.setData('text/plain', handle.dataset['dragLine']);
                event.dataTransfer.effectAllowed = 'copy';
            },
            true,
        );
        canvasEl.addEventListener('dragover', (event) => {
            if (event.dataTransfer?.types.includes('text/plain')) event.preventDefault();
        });
        canvasEl.addEventListener('drop', (event) => {
            const lineId = event.dataTransfer?.getData('text/plain');
            if (!lineId) return;
            event.preventDefault();
            this.consoleGrow(lineId);
        });

        return this.#terminalController;
    }

    #consoleLines(kernel: Kernel): readonly TerminalLine[] {
        return terminalVisibleAt(
            kernel.nodes
                .filter(
                    (node) =>
                        TRANSCRIPT_KINDS.has(node.kind) ||
                        (node.kind === 'config' && node.data?.['doc'] === 'pi.error'),
                )
                .map((node): TerminalLine => {
                    const error =
                        node.kind === 'config' && node.data?.['doc'] === 'pi.error'
                            ? [node.data['error'], node.data['recovery']]
                                  .filter(
                                      (value): value is string =>
                                          typeof value === 'string' && value.length > 0,
                                  )
                                  .join(' · ')
                            : '';
                    return {
                        id: node.id,
                        kind: node.kind,
                        status: String(node.data?.['status'] ?? 'complete'),
                        label: labelForNode(node),
                        text: short(error) || dataText(node) || labelForNode(node) || node.kind,
                        turn:
                            typeof node.data?.['turn'] === 'number' ? node.data['turn'] : undefined,
                        role:
                            typeof node.data?.['role'] === 'string' ? node.data['role'] : undefined,
                        at: typeof node.data?.['at'] === 'number' ? node.data['at'] : undefined,
                        octave: 0,
                    };
                }),
            this.#asOf,
        );
    }

    replLines(): readonly {
        readonly id: string;
        readonly role?: string;
        readonly text: string;
        readonly status: string;
    }[] {
        const tab = this.registry.active();
        if (!tab) return [];
        return this.#consoleLines(tabKernel(tab)).map((line) => ({
            id: line.id,
            ...(line.role ? { role: line.role } : {}),
            text: line.text,
            status: line.status,
        }));
    }

    #consoleView(kernel: Kernel): readonly TerminalLine[] {
        const lines = this.#consoleLines(kernel);
        if (!this.#consoleFloor) return lines;
        const floor = lines.findIndex((line) => line.id === this.#consoleFloor);
        return floor === -1 ? lines : lines.slice(floor + 1);
    }

    /** Clear the console view up to the newest line; committed facts stay untouched. */
    clearConsole(): void {
        const tab = this.registry.active();
        if (!tab) return this.announce('Console is already clear');
        const lines = this.#consoleLines(tabKernel(tab));
        const last = lines.at(-1)?.id;
        if (!last || last === this.#consoleFloor) return this.announce('Console is already clear');
        this.#consoleFloor = last;
        this.#consoleFramed = false;
        if (this.#viewName !== 'transcript') this.setView('transcript');
        else this.refresh();
        requestAnimationFrame(() => {
            if (this.#viewName === 'transcript') this.#frameConsole();
        });
        this.announce('Console cleared — committed facts stay in the kernel');
    }

    #consoleDetail(kernel: Kernel, line: TerminalLine): TerminalDetail {
        const node = kernel.nodes.find((entry) => entry.id === line.id);
        const tab = this.registry.active();
        const provenance = tab ? provenanceFor(tab, line.id) : undefined;
        const fields: (readonly [string, string])[] = [];
        const add = (key: string, value: unknown): void => {
            if (value !== undefined && value !== '') fields.push([key, String(value)]);
        };
        add('kind', node?.kind);
        add('status', node?.data?.['status']);
        add('tool', node?.data?.['toolName']);
        add('path', node?.data?.['path']);
        add('doc', node?.data?.['doc']);
        add('args', node?.data?.['toolArgs']);
        add('result', node?.data?.['toolResult']);
        add(
            'duration',
            typeof node?.data?.['durationMs'] === 'number'
                ? `${node.data['durationMs']}ms`
                : undefined,
        );
        add('outcome', node?.data?.['isError'] === true ? 'failed' : undefined);
        if (node?.data?.['doc'] === 'pi.error') {
            add('error', node.data['error']);
            add('recovery', node.data['recovery']);
        }
        add('role', node?.data?.['role']);
        add(
            'child',
            typeof node?.data?.['byTaskId'] === 'string'
                ? `Task ${node.data['byTaskId']}`
                : undefined,
        );
        add(
            'owner',
            typeof node?.data?.['ownerTaskId'] === 'string'
                ? `Task ${node.data['ownerTaskId']}`
                : undefined,
        );
        add('turn', node?.data?.['turn']);
        add(
            'at',
            typeof node?.data?.['at'] === 'number' ? new Date(node.data['at']).toISOString() : '',
        );
        add(
            'commit',
            provenance?.sequence
                ? `#${provenance.sequence}${provenance.at ? ` · ${new Date(provenance.at).toISOString()}` : ''}`
                : undefined,
        );
        const thinking =
            typeof node?.data?.['thinking'] === 'string' ? node.data['thinking'] : undefined;
        const redacted = node?.data?.['redacted'] === true;
        const diff = typeof node?.data?.['diff'] === 'string' ? node.data['diff'] : undefined;
        return {
            title: line.label,
            fields,
            text: line.text,
            ...(thinking !== undefined || redacted ? { thinking: thinking ?? '', redacted } : {}),
            ...(diff ? { diff } : {}),
        };
    }

    #getLineExpansion(kernel: Kernel, line: TerminalLine): readonly TerminalOverlay[] {
        const expansions: TerminalOverlay[] = [];

        // Always show detail when expanded
        const content = this.#consoleDetail(kernel, line);
        const code =
            line.text.includes('```') &&
            parseDocument(line.text).some((block) => block.kind === 'code');
        const format = code || this.#consolePresentation.markdownDetail ? 'markdown' : 'text';
        const [width, height] = terminalDetailSize(
            content,
            this.#consoleGrid,
            format,
            'inline',
        );
        expansions.push({
            id: `detail-${line.id}`,
            lineID: line.id,
            slot: 'margin',
            reveal: 'always',
            mode: 'inline',
            node: {
                id: `detail-${line.id}`,
                type: 'HtmlNode',
                label: 'detail',
                data: {
                    html: terminalDetailHTML(content, {
                        format,
                        ...(code ? { codeCopy: true } : {}),
                    }),
                    width,
                    height,
                    fieldCount: content.fields.length,
                },
            } as NodeSpec,
        });

        // Find attached subgraph nodes for this transcript line
        const attachedNodes = this.#getAttachedSubgraphNodes(kernel, line);
        if (attachedNodes.length > 0) {
            attachedNodes.forEach((node, i) => {
                const nodeId = `line-subgraph-${line.id}-${node.id}`;
                expansions.push({
                    id: nodeId,
                    lineID: line.id,
                    slot: 'margin',
                    reveal: 'always',
                    mode: 'rail',
                    node: {
                        id: nodeId,
                        type: 'HtmlNode',
                        label: node.kind,
                        data: {
                            html: `<div class="durable-card band-card subgraph-node" data-kind="${escapeHTML(node.kind)}" data-original="${escapeHTML(node.id)}">${escapeHTML(node.label ?? node.id)}</div>`,
                            width: 280,
                            height: 80,
                            fieldCount: 1,
                        },
                    } as NodeSpec,
                });
            });
        }

        return expansions;
    }

    /**
     * Direct neighbours that disclose from a transcript line: fork children, checkpoint
     * targets, adjacent tool actions and any non-transcript fact. Plain chat neighbours
     * on `orders` edges are already lines on the spine, so they stay out of the subgraph.
     */
    #getAttachedSubgraphNodes(kernel: Kernel, line: TerminalLine): Kernel['nodes'] {
        const byID = new Map(kernel.nodes.map((node) => [node.id, node] as const));
        if (!byID.has(line.id)) return [];
        const attached: Array<Kernel['nodes'][number]> = [];
        const seen = new Set<string>([line.id]);
        for (const edge of kernel.edges) {
            const otherID =
                edge.source === line.id ? edge.target : edge.target === line.id ? edge.source : undefined;
            if (!otherID || seen.has(otherID)) continue;
            const other = byID.get(otherID);
            if (!other || other.kind === 'conversation' || other.kind === 'run') continue;
            if (edge.kind === 'orders' && other.kind !== 'action') continue;
            seen.add(otherID);
            attached.push(other);
        }
        return attached;
    }

    toggleLineExpansion(lineId: string): void {
        if (this.#expandedLines.has(lineId)) this.#expandedLines.delete(lineId);
        else this.#expandedLines.add(lineId);
        this.#persistExpandedLines();
        this.refresh();
    }

    isLineExpanded(lineId: string): boolean {
        return this.#isLineExpanded(lineId);
    }

    toggleLineFold(lineId: string): void {
        this.toggleLineExpansion(lineId);
    }

    isLineFolded(lineId: string): boolean {
        return !this.#isLineExpanded(lineId);
    }

    setLineFold(lineId: string, folded: boolean): void {
        if (folded) this.#expandedLines.delete(lineId);
        else this.#expandedLines.add(lineId);
        this.#persistExpandedLines();
        this.refresh();
    }

    #consoleOverlays(kernel: Kernel, lines: readonly TerminalLine[]): readonly TerminalOverlay[] {
        const gap = (line: TerminalLine): TerminalOverlay[] => [
            { id: `gap-${line.id}`, lineID: line.id, slot: 'gap', reveal: 'always' },
        ];
        const gutter = (line: TerminalLine): TerminalOverlay[] => [
            { id: `gutter-${line.id}`, lineID: line.id, slot: 'gutter', reveal: 'always' },
        ];
        const detail = (line: TerminalLine): TerminalOverlay[] => {
            const content = this.#consoleDetail(kernel, line);
            const code =
                line.text.includes('```') &&
                parseDocument(line.text).some((block) => block.kind === 'code');
            const format = code || this.#consolePresentation.markdownDetail ? 'markdown' : 'text';
            const [width, height] = terminalDetailSize(
                content,
                this.#consoleGrid,
                format,
                'inline',
            );
            return [
                {
                    id: `detail-${line.id}`,
                    lineID: line.id,
                    slot: 'margin',
                    reveal: 'always',
                    mode: 'inline',
                    node: {
                        id: `detail-${line.id}`,
                        type: 'HtmlNode',
                        label: 'detail',
                        data: {
                            html: terminalDetailHTML(content, {
                                format,
                                ...(code ? { codeCopy: true } : {}),
                            }),
                            width,
                            height,
                            fieldCount: content.fields.length,
                        },
                    } as NodeSpec,
                },
            ];
        };
        const chapterLabels = (): TerminalOverlay[] =>
            terminalChapters(lines).map((chapter) => ({
                id: `chapter-label-${chapter.startID}`,
                lineID: chapter.startID,
                slot: 'margin' as const,
                reveal: 'zoom' as const,
                band: 'card',
                mode: 'rail' as const,
                node: {
                    id: `chapter-label-${chapter.startID}`,
                    type: 'HtmlNode',
                    label: chapter.label,
                    data: {
                        html: terminalDetailHTML({ title: chapter.label, fields: [] }),
                        width: 180,
                        height: 30,
                    },
                } as NodeSpec,
            }));
        const base = lines.flatMap((line, index) => [
            ...(index % 4 === 0 ? gap(line) : []),
            ...(index % 3 === 0 ? gutter(line) : []),
            ...(this.#isLineExpanded(line.id) ? this.#getLineExpansion(kernel, line) : []),
        ]);
        const grown =
            this.#growth && lines.some((line) => line.id === this.#growth?.seed)
                ? [
                      {
                          id: `grow-${this.#growth.seed}`,
                          lineID: this.#growth.seed,
                          slot: 'margin' as const,
                          reveal: 'always' as const,
                          mode: 'popup' as const,
                          node: {
                              id: `grow-${this.#growth.seed}`,
                              type: 'HtmlNode',
                              label: 'grown graph',
                              data: {
                                  html: this.#growHTML(this.#growth),
                                  width: 360,
                                  height: 260,
                              },
                          } as NodeSpec,
                      },
                  ]
                : [];
        const all = [...base, ...chapterLabels(), ...grown];
        if (!this.#regionsEnabled) return all;
        return [
            ...all,
            ...terminalRegions(lines, this.#consoleLayout(lines))
                .slice(1)
                .map((region) => ({
                    id: `region-${region.startID}`,
                    lineID: region.startID,
                    slot: 'gap' as const,
                    reveal: 'always' as const,
                })),
        ];
    }

    /** The welcome is chrome over the same scene; emptiness is the committed line count. */
    #syncEmpty(empty: boolean): void {
        const show = empty && this.#viewName === 'transcript';
        el('empty-console').hidden = !show;
        if (!show) {
            if (this.#emptyFocused) {
                this.#emptyFocused = false;
                const field = el<HTMLTextAreaElement>('prompt-input');
                if (document.activeElement === field && !field.value) field.blur();
            }
            return;
        }
        this.#consoleFramed = false;
        if (this.#emptyFocused) return;
        this.#emptyFocused = true;
        requestAnimationFrame(() => {
            if (el('empty-console').hidden) return;
            const field = el<HTMLTextAreaElement>('prompt-input');
            field.focus({ preventScroll: true });
        });
    }

    #renderConsole(kernel: Kernel): void {
        const lines = this.#consoleView(kernel);
        const terminal = this.#terminal();
        this.#replay?.cancel();
        terminal.setOverlays(this.#consoleOverlays(kernel, lines));
        terminal.setLines(lines);
        this.#reconcileLensTrail();
        this.#syncConsoleA11y();
        this.#renderChapterRail();
        this.#syncEmpty(lines.length === 0 && !this.#consoleFloor);
        if (!this.#consoleFramed && lines.length) this.#frameConsole();
        if (this.#replayPending) {
            this.#replayPending = false;
            this.#playConsoleReplay();
        }
    }

    /** Hybrid "spine" view: transcript lines as vertical column, graph nodes branching from related entries. */
    #renderSpine(kernel: Kernel): void {
        const lines = this.#consoleView(kernel);
        const visible = lines.filter((line) => line.id.startsWith('d:')); // committed entries
        if (!visible.length) return;

        // Ensure terminal is initialized to get palette
        this.#terminal();

        // Use terminalPlace for the spine (transcript lines)
        const lineWidth = this.#consoleGrid.maxWidth;
        const layout = terminalPlace(visible, this.#consoleGrid, {
            width: lineWidth,
            rowGap: 4,
            trimGutter: true,
        });

        const glyphs = terminalPalette(this.#terminalController?.palette() ?? 'classic').glyphs;

        // Build spine nodes from transcript lines
        const spineNodes: RenderNode[] = visible.map((entry) => {
            const placement = layout.placements.get(entry.id)!;
            const [width, height] = placement.size;
            const number = (terminalOrder(lines).get(entry.id) ?? 0) + 1;
            return {
                id: `spine:${entry.id}`,
                kind: entry.kind,
                label: entry.label,
                html: `<div class="sg-terminal-line sg-terminal-wrap" data-kind="${entry.kind}" data-status="${entry.status}">${terminalLineHTML(entry, glyphs, {
                    direction: document.documentElement.dir as 'ltr' | 'rtl',
                })}</div>`,
                position: [placement.position[0], placement.position[1], 0] as [number, number, number],
                size: [width, height + 8, 0] as [number, number, number],
                data: { spine: true, lineID: entry.id },
            };
        });

        // Build graph nodes that connect to spine entries
        const entryToGraph = new Map<string, string[]>();
        for (const edge of kernel.edges) {
            if (edge.kind === 'orders') {
                const sourceEntry = kernel.nodes.find((n) => n.id === edge.source);
                const targetEntry = kernel.nodes.find((n) => n.id === edge.target);
                if (sourceEntry && targetEntry) {
                    const sourceLine = sourceEntry.id;
                    if (!entryToGraph.has(sourceLine)) entryToGraph.set(sourceLine, []);
                    entryToGraph.get(sourceLine)!.push(targetEntry.id);
                }
            }
        }

        // Position graph nodes around their parent spine entries
        const graphNodes: RenderNode[] = [];
        const graphEdges: RenderEdge[] = [];
        const angleStep = (2 * Math.PI) / 8;
        const radius = 280;

        for (const [spineId, graphIds] of entryToGraph) {
            const spinePlacement = layout.placements.get(spineId);
            if (!spinePlacement) continue;
            const cx = spinePlacement.position[0] + spinePlacement.size[0] + 40;
            const cy = spinePlacement.position[1] + spinePlacement.size[1] / 2;

            graphIds.forEach((graphId, i) => {
                const node = kernel.nodes.find((n) => n.id === graphId);
                if (!node) return;
                const angle = i * angleStep;
                const x = cx + Math.cos(angle) * radius;
                const y = cy + Math.sin(angle) * radius;
                const nodeId = `spine-graph:${graphId}`;
                graphNodes.push({
                    id: nodeId,
                    kind: node.kind,
                    label: node.label ?? graphId,
                    html: `<div class="durable-card band-card" data-kind="${node.kind}">${node.label ?? graphId}</div>`,
                    position: [x, y, 0] as [number, number, number],
                    size: [200, 80, 0] as [number, number, number],
                    data: { graphNode: true, originalId: graphId },
                });
                // Edge from spine to graph node
                graphEdges.push({
                    id: `spine-edge:${spineId}-${graphId}`,
                    source: `spine:${spineId}`,
                    target: nodeId,
                    kind: 'orders',
                });
            });
        }

        const model: RenderModel = {
            nodes: [...spineNodes, ...graphNodes],
            edges: graphEdges,
        };

        delete el('stage').dataset['loading'];
        this.renderer.setModel(model);
        this.announce('Spine view — transcript spine with graph branches');
    }

    #renderTranscriptWithOverlays(kernel: Kernel, baseModel: RenderModel): void {
        // Render the transcript (console) as the base
        this.#renderConsole(kernel);

        // For each overlay pin, add its content to the model
        for (const pin of this.#overlayPins) {
            switch (pin) {
                case 'graph':
                    this.#addGraphOverlay(kernel);
                    break;
                case 'tasks':
                    this.#addTasksOverlay(kernel);
                    break;
                case 'timeline':
                    this.#addTimelineOverlay(kernel);
                    break;
                case 'diff':
                    this.#addDiffOverlay(kernel);
                    break;
                case 'trace':
                    this.#addTraceOverlay(kernel);
                    break;
                case 'docs':
                    this.#addDocsOverlay(kernel);
                    break;
                case 'spine':
                    // Spine is already a hybrid, delegate to #renderSpine
                    this.#renderSpine(kernel);
                    return; // Spine replaces the transcript+overlays entirely
            }
        }
    }

    #addGraphOverlay(kernel: Kernel): void {
        // Add graph nodes to the existing transcript model
        const currentModel = this.renderer.getModel?.();
        if (!currentModel) return;

        const lines = this.#consoleView(kernel);
        const visible = lines.filter((line) => line.id.startsWith('d:'));
        const layout = terminalPlace(visible, this.#consoleGrid, {
            width: this.#consoleGrid.maxWidth,
            rowGap: 4,
            trimGutter: true,
        });

        const graphNodes: RenderNode[] = [];
        const graphEdges: RenderEdge[] = [];
        const seenGraph = new Set<string>();
        const angleStep = (2 * Math.PI) / 8;
        const radius = 280;

        for (const edge of kernel.edges) {
            if (edge.kind === 'orders') {
                const sourceEntry = kernel.nodes.find((n) => n.id === edge.source);
                const targetEntry = kernel.nodes.find((n) => n.id === edge.target);
                if (
                    sourceEntry &&
                    targetEntry &&
                    !seenGraph.has(targetEntry.id) &&
                    currentModel.nodes.some((n) => n.id === sourceEntry.id)
                ) {
                    seenGraph.add(targetEntry.id);
                    const spinePlacement = layout.placements.get(sourceEntry.id);
                    if (!spinePlacement) continue;
                    const cx = spinePlacement.position[0] + spinePlacement.size[0] + 40;
                    const cy = spinePlacement.position[1] + spinePlacement.size[1] / 2;
                    const node = targetEntry;
                    const angle = graphNodes.length * angleStep;
                    const x = cx + Math.cos(angle) * radius;
                    const y = cy + Math.sin(angle) * radius;
                    const nodeId = `overlay-graph:${node.id}`;
                    graphNodes.push({
                        id: nodeId,
                        kind: node.kind,
                        label: node.label ?? node.id,
                        html: `<div class="durable-card band-card overlay-node" data-kind="${escapeHTML(node.kind)}">${escapeHTML(node.label ?? node.id)}</div>`,
                        position: [x, y, 0] as [number, number, number],
                        size: [200, 80, 0] as [number, number, number],
                        data: { overlayGraph: true, originalId: node.id },
                    });
                    graphEdges.push({
                        id: `overlay-edge:${sourceEntry.id}-${node.id}`,
                        source: sourceEntry.id,
                        target: nodeId,
                        kind: 'orders',
                    });
                }
            }
        }

        this.renderer.setModel({
            nodes: [...currentModel.nodes, ...graphNodes],
            edges: [...currentModel.edges, ...graphEdges],
        });
    }

    #addTasksOverlay(kernel: Kernel): void {
        const currentModel = this.renderer.getModel?.();
        if (!currentModel) return;

        const taskNodes = kernel.nodes.filter((n) => n.kind === 'task');
        if (taskNodes.length === 0) return;

        const lines = this.#consoleView(kernel);
        const visible = lines.filter((line) => line.id.startsWith('d:'));
        const layout = terminalPlace(visible, this.#consoleGrid, {
            width: this.#consoleGrid.maxWidth,
            rowGap: 4,
            trimGutter: true,
        });

        const overlayNodes: RenderNode[] = [];
        const overlayEdges: RenderEdge[] = [];

        taskNodes.forEach((task, i) => {
            const spinePlacement = layout.placements.get(visible[0]?.id ?? '');
            if (!spinePlacement) return;
            const cx = spinePlacement.position[0] + spinePlacement.size[0] + 40;
            const cy = spinePlacement.position[1] + spinePlacement.size[1] / 2 + i * 100;
            const nodeId = `overlay-task:${task.id}`;
            const status = String(task.data?.['status'] ?? '');
            const statusClass = status === 'sleeping' ? 'warning' : status === 'running' ? 'active' : 'neutral';
            overlayNodes.push({
                id: nodeId,
                kind: 'task',
                label: task.label ?? task.id,
                html: `<div class="durable-card band-card overlay-node task-${statusClass}" data-kind="task" data-status="${escapeHTML(status)}">${escapeHTML(task.label ?? task.id)}</div>`,
                position: [cx, cy, 0] as [number, number, number],
                size: [240, 90, 0] as [number, number, number],
                data: { overlayTask: true, originalId: task.id },
            });
            // Connect to the first visible transcript line
            if (visible[0] && currentModel.nodes.some((n) => n.id === visible[0]!.id)) {
                overlayEdges.push({
                    id: `overlay-task-edge:${visible[0].id}-${task.id}`,
                    source: visible[0].id,
                    target: nodeId,
                    kind: 'orders',
                });
            }
        });

        this.renderer.setModel({
            nodes: [...currentModel.nodes, ...overlayNodes],
            edges: [...currentModel.edges, ...overlayEdges],
        });
    }

    #addTimelineOverlay(kernel: Kernel): void {
        const currentModel = this.renderer.getModel?.();
        if (!currentModel) return;

        // Timeline shows entries in temporal order
        const entryNodes = kernel.nodes.filter((n) => n.kind.startsWith('pi.'));
        if (entryNodes.length === 0) return;

        const lines = this.#consoleView(kernel);
        const visible = lines.filter((line) => line.id.startsWith('d:'));
        const layout = terminalPlace(visible, this.#consoleGrid, {
            width: this.#consoleGrid.maxWidth,
            rowGap: 4,
            trimGutter: true,
        });

        const overlayNodes: RenderNode[] = [];
        const overlayEdges: RenderEdge[] = [];

        entryNodes.forEach((entry, i) => {
            const spinePlacement = layout.placements.get(visible[0]?.id ?? '');
            if (!spinePlacement) return;
            const cx = spinePlacement.position[0] + spinePlacement.size[0] + 40;
            const cy = spinePlacement.position[1] + spinePlacement.size[1] / 2 + i * 80;
            const nodeId = `overlay-timeline:${entry.id}`;
            overlayNodes.push({
                id: nodeId,
                kind: entry.kind,
                label: entry.label ?? entry.id,
                html: `<div class="durable-card band-card overlay-node" data-kind="${escapeHTML(entry.kind)}">${escapeHTML(entry.label ?? entry.id)}</div>`,
                position: [cx, cy, 0] as [number, number, number],
                size: [240, 70, 0] as [number, number, number],
                data: { overlayTimeline: true, originalId: entry.id },
            });
            if (visible[0] && currentModel.nodes.some((n) => n.id === visible[0]!.id)) {
                overlayEdges.push({
                    id: `overlay-timeline-edge:${visible[0].id}-${entry.id}`,
                    source: visible[0].id,
                    target: nodeId,
                    kind: 'orders',
                });
            }
        });

        this.renderer.setModel({
            nodes: [...currentModel.nodes, ...overlayNodes],
            edges: [...currentModel.edges, ...overlayEdges],
        });
    }

    #addDiffOverlay(kernel: Kernel): void {
        // Diff overlay shows comparison with pinned conversation
        const currentModel = this.renderer.getModel?.();
        if (!currentModel || !this.#pinnedID) return;

        const peer = this.registry.get(this.#pinnedID);
        if (!peer) return;

        const peerKernel = tabKernel(peer);
        const peerLines = this.#consoleLines(peerKernel);
        const peerVisible = peerLines.filter((line) => line.id.startsWith('d:'));

        const lines = this.#consoleView(kernel);
        const visible = lines.filter((line) => line.id.startsWith('d:'));

        const layout = terminalPlace(visible, this.#consoleGrid, {
            width: this.#consoleGrid.maxWidth,
            rowGap: 4,
            trimGutter: true,
        });

        const overlayNodes: RenderNode[] = [];
        const overlayEdges: RenderEdge[] = [];

        peerVisible.forEach((entry, i) => {
            const spinePlacement = layout.placements.get(visible[0]?.id ?? '');
            if (!spinePlacement) return;
            const cx = spinePlacement.position[0] - 300; // To the left
            const cy = spinePlacement.position[1] + spinePlacement.size[1] / 2 + i * 80;
            const nodeId = `overlay-diff:${entry.id}`;
            overlayNodes.push({
                id: nodeId,
                kind: entry.kind,
                label: entry.label ?? entry.id,
                html: `<div class="durable-card band-card overlay-node diff-peer" data-kind="${escapeHTML(entry.kind)}">${escapeHTML(entry.label ?? entry.id)}</div>`,
                position: [cx, cy, 0] as [number, number, number],
                size: [280, 70, 0] as [number, number, number],
                data: { overlayDiff: true, originalId: entry.id },
            });
            if (visible[0] && currentModel.nodes.some((n) => n.id === visible[0]!.id)) {
                overlayEdges.push({
                    id: `overlay-diff-edge:${visible[0].id}-${entry.id}`,
                    source: visible[0].id,
                    target: nodeId,
                    kind: 'orders',
                });
            }
        });

        this.renderer.setModel({
            nodes: [...currentModel.nodes, ...overlayNodes],
            edges: [...currentModel.edges, ...overlayEdges],
        });
    }

    #addTraceOverlay(kernel: Kernel): void {
        const currentModel = this.renderer.getModel?.();
        if (!currentModel) return;

        const traceNodes = kernel.nodes.filter((n) => n.kind === 'trace' || n.kind.startsWith('pi.trace'));
        if (traceNodes.length === 0) return;

        const lines = this.#consoleView(kernel);
        const visible = lines.filter((line) => line.id.startsWith('d:'));
        const layout = terminalPlace(visible, this.#consoleGrid, {
            width: this.#consoleGrid.maxWidth,
            rowGap: 4,
            trimGutter: true,
        });

        const overlayNodes: RenderNode[] = [];
        const overlayEdges: RenderEdge[] = [];

        traceNodes.forEach((trace, i) => {
            const spinePlacement = layout.placements.get(visible[0]?.id ?? '');
            if (!spinePlacement) return;
            const cx = spinePlacement.position[0] + spinePlacement.size[0] + 40;
            const cy = spinePlacement.position[1] + spinePlacement.size[1] / 2 + i * 80;
            const nodeId = `overlay-trace:${trace.id}`;
            overlayNodes.push({
                id: nodeId,
                kind: trace.kind,
                label: trace.label ?? trace.id,
                html: `<div class="durable-card band-card overlay-node trace-node" data-kind="${escapeHTML(trace.kind)}">${escapeHTML(trace.label ?? trace.id)}</div>`,
                position: [cx, cy, 0] as [number, number, number],
                size: [240, 70, 0] as [number, number, number],
                data: { overlayTrace: true, originalId: trace.id },
            });
            if (visible[0] && currentModel.nodes.some((n) => n.id === visible[0]!.id)) {
                overlayEdges.push({
                    id: `overlay-trace-edge:${visible[0].id}-${trace.id}`,
                    source: visible[0].id,
                    target: nodeId,
                    kind: 'orders',
                });
            }
        });

        this.renderer.setModel({
            nodes: [...currentModel.nodes, ...overlayNodes],
            edges: [...currentModel.edges, ...overlayEdges],
        });
    }

    #addDocsOverlay(kernel: Kernel): void {
        const currentModel = this.renderer.getModel?.();
        if (!currentModel) return;

        const docNodes = kernel.nodes.filter((n) => n.kind === 'doc' || n.kind === 'pi.doc');
        if (docNodes.length === 0) return;

        const lines = this.#consoleView(kernel);
        const visible = lines.filter((line) => line.id.startsWith('d:'));
        const layout = terminalPlace(visible, this.#consoleGrid, {
            width: this.#consoleGrid.maxWidth,
            rowGap: 4,
            trimGutter: true,
        });

        const overlayNodes: RenderNode[] = [];
        const overlayEdges: RenderEdge[] = [];

        docNodes.forEach((doc, i) => {
            const spinePlacement = layout.placements.get(visible[0]?.id ?? '');
            if (!spinePlacement) return;
            const cx = spinePlacement.position[0] - 300; // To the left
            const cy = spinePlacement.position[1] + spinePlacement.size[1] / 2 + i * 80;
            const nodeId = `overlay-doc:${doc.id}`;
            overlayNodes.push({
                id: nodeId,
                kind: doc.kind,
                label: doc.label ?? doc.id,
                html: `<div class="durable-card band-card overlay-node doc-node" data-kind="${escapeHTML(doc.kind)}">${escapeHTML(doc.label ?? doc.id)}</div>`,
                position: [cx, cy, 0] as [number, number, number],
                size: [280, 70, 0] as [number, number, number],
                data: { overlayDoc: true, originalId: doc.id },
            });
            if (visible[0] && currentModel.nodes.some((n) => n.id === visible[0]!.id)) {
                overlayEdges.push({
                    id: `overlay-doc-edge:${visible[0].id}-${doc.id}`,
                    source: visible[0].id,
                    target: nodeId,
                    kind: 'orders',
                });
            }
        });

        this.renderer.setModel({
            nodes: [...currentModel.nodes, ...overlayNodes],
            edges: [...currentModel.edges, ...overlayEdges],
        });
    }

    #renderConsoleDiff(kernel: Kernel): void {
        const peer = this.registry.list().find((tab) => tab.id !== this.registry.activeID());
        if (!peer) return;
        const groups = [
            { tag: 'left', lines: this.#consoleLines(kernel) },
            { tag: 'right', lines: this.#consoleLines(tabKernel(peer)) },
        ];
        const columns = groups.map(({ tag, lines }) => {
            let model: RenderModel = { nodes: [], edges: [] };
            const sink: TerminalSink<RenderModel> = {
                render: (next) => {
                    model = next;
                },
                show: () => undefined,
                select: () => undefined,
                onNodeClick: () => () => undefined,
                onZoomBand: () => () => undefined,
            };
            const controller = mountTerminalSink(sink, {
                grid: this.#consoleGrid,
                project: (context) =>
                    consoleModel(context, {
                        grid: this.#consoleGrid,
                        glyphs: terminalPalette(this.#terminalController?.palette() ?? 'classic')
                            .glyphs,
                        lines,
                        direction: document.documentElement.dir === 'rtl' ? 'rtl' : undefined,
                        promptID: `terminal-prompt-${tag}`,
                        detailMode: 'inline',
                        foldedLines: new Set(),
                        expandableLines: new Set(),
                    }),
            });
            controller.setLines(lines);
            return { controller, model: () => model, tag };
        });
        this.#diffControllers = columns.map((column) => column.controller);
        terminalLink(this.#diffControllers).sync();
        const offset = this.#consoleGrid.maxWidth + 60;
        const nodes = columns.flatMap(({ model, tag }, index) =>
            model().nodes.map((node) => ({
                ...node,
                id: `${tag}:${node.id}`,
                position: [
                    node.position[0] + index * offset,
                    node.position[1],
                    node.position[2],
                ] as [number, number, number],
            })),
        );
        delete el('stage').dataset['loading'];
        this.renderer.setModel({ nodes, edges: [] });
        this.announce('Linked console comparison');
    }

    #renderChapterRail(): void {
        const rail = el('chapter-rail');
        const inConsole = this.#viewName === 'transcript';
        const chapters = inConsole ? terminalChapters(this.#terminalController?.lines() ?? []) : [];
        rail.hidden = !inConsole || chapters.length < 2;
        rail.replaceChildren(
            ...chapters.map((chapter, index) => {
                const element = button(chapter.label, () => void this.#activateChapter(index), {
                    title: `Jump to ${chapter.label}`,
                    dataset: { chapter: String(index), line: chapter.startID },
                });
                element.setAttribute('aria-current', String(this.#chapter === index));
                return element;
            }),
        );
    }

    async #activateChapter(index: number): Promise<void> {
        const chapter = terminalChapters(this.#terminalController?.lines() ?? [])[index];
        if (this.#story?.frames[index]) await this.scrub(index);
        if (chapter) this.#terminalController?.focusLine(chapter.startID);
        this.#terminalCamera?.follow(true);
        this.announce(`Chapter ${index + 1}: ${chapter?.label ?? 'line'}`);
    }

    #playConsoleReplay(): boolean {
        const terminal = this.#terminal();
        const total = terminal.lines().length;
        if (!total) return false;
        this.#replay?.cancel();
        const reduced = reducedMotion();
        this.#replay = playTerminalReplay(
            terminalReplaySteps(terminal.lines()),
            (prefix) => terminal.setLines(prefix),
            {
                reducedMotion: reduced,
                onStep: (step, count) => {
                    if (step === count) this.announce(`Replayed ${count} committed lines`);
                },
            },
        );
        return true;
    }

    private renderLegend(): void {
        const statuses: readonly [string, string][] = [
            ['committed · complete', 'ok'],
            ['sleeping · waiting · pending', 'warn'],
            ['running · streaming', 'running'],
            ['failed · aborted', 'error'],
        ];
        el('legend').replaceChildren(
            ...statuses.map(([label, tone]) => row(label, tone, tone)),
            ...Object.entries(EDGE_LABELS).map(([kind, label]) =>
                row(`${edgeStyleForKind(kind).glyph} ${label}`, label, edgeStyleForKind(kind).tone),
            ),
        );
    }

    private renderGlossary(): void {
        el('glossary').replaceChildren(
            ...Object.entries(GLOSSARY).map(([term, definition]) =>
                row(term, undefined, undefined, definition),
            ),
        );
    }

    private bindChrome(): void {
        for (const element of document.querySelectorAll<HTMLButtonElement>('#view-switch button'))
            element.addEventListener('click', () => {
                const view = element.dataset['view'] as ViewName;
                // From the transcript home the drawer pins overlays; elsewhere it switches.
                if (this.#viewName === 'transcript' && view !== 'transcript')
                    this.toggleOverlayPin(view);
                else this.setView(view);
            });
        el('help-close').addEventListener('click', () => this.toggleHelp(false));
        el<HTMLInputElement>('session-search').addEventListener('input', (event) =>
            this.setSessionQuery((event.target as HTMLInputElement).value),
        );
        el<HTMLSelectElement>('session-sort').addEventListener('change', (event) =>
            this.setSessionSort((event.target as HTMLSelectElement).value),
        );
        el<HTMLInputElement>('session-watched-only').addEventListener('change', (event) =>
            this.setSessionWatchedOnly((event.target as HTMLInputElement).checked),
        );
        this.renderSessionBrowser();
        el('survey').addEventListener('click', (event) => {
            const projection = this.#overviewProjection;
            if (!projection) return;
            if (this.#viewName === 'transcript') this.#terminalCamera?.follow(true);
            const rect = el('survey').getBoundingClientRect();
            this.#moveCamera(
                projection.unproject({
                    x: ((event.clientX - rect.left) / rect.width) * 160,
                    y: ((event.clientY - rect.top) / rect.height) * 100,
                }),
            );
        });
        el('survey').addEventListener('keydown', (event) => {
            const projection = this.#overviewProjection;
            if (!projection) return;
            const rect = projection.viewRect;
            const flip = getComputedStyle(el('survey')).direction === 'rtl' ? -1 : 1;
            const dx = (event.key === 'ArrowRight' ? 8 : event.key === 'ArrowLeft' ? -8 : 0) * flip;
            const dy = event.key === 'ArrowDown' ? 8 : event.key === 'ArrowUp' ? -8 : 0;
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                const rect = projection.viewRect;
                this.#moveCamera(projection.unproject({ x: rect?.x ?? 80, y: rect?.y ?? 50 }));
                return;
            }
            if (!dx && !dy) return;
            event.preventDefault();
            this.#moveCamera(
                projection.unproject({
                    x: (rect?.x ?? 80) + (rect?.width ?? 0) / 2 + dx,
                    y: (rect?.y ?? 50) + (rect?.height ?? 0) / 2 + dy,
                }),
            );
        });
    }

    #moveCamera(point: { x: number; y: number }): void {
        const viewport = this.renderer.getViewport?.();
        if (!viewport) return;
        this.renderer.setViewport({
            zoom: viewport.zoom,
            center: [point.x, point.y, viewport.center[2]],
        });
    }

    toggleHelp(visible?: boolean, trigger?: HTMLElement): void {
        const help = el('help');
        const next = visible ?? help.hidden;
        if (next === !help.hidden) return;
        help.hidden = !next;
        if (next) el('console-help').textContent = this.consoleHelp();
        this.#overlays.get('help')?.dispose();
        this.#overlays.delete('help');
        if (next) {
            this.#openOverlay('help', help, el<HTMLButtonElement>('help-close'), () => {
                this.toggleHelp(false);
                trigger?.focus();
            });
        } else if (trigger) {
            trigger.focus();
        }
    }
}
