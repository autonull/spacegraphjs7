// The capability gallery: one entry per library surface the demo host uses.
//
// Every entry *runs* its module against the host's model and reports what it produced. A gallery
// entry that only claimed to work would be a caption; these are measurements, and the unit test
// runs every one of them against the real model.

import {
    ContrastAuditor,
    supportsMotionVerb,
    supportsSceneFeature,
    supportsSensorySeam,
    type RendererCapabilities,
} from '@spacegraphjs/renderer';
import type { RenderModel, RenderTheme } from '@spacegraphjs/composition';
import { motion } from '@spacegraphjs/composition';
import { control } from '@spacegraphjs/composition';
import { layout } from '@spacegraphjs/composition';
import { depth, type DepthMode } from '@spacegraphjs/composition';
import { levels } from '@spacegraphjs/composition';
import { navigation } from '@spacegraphjs/composition';
import { computeFocusOverlay, FOCUS_OPACITY_STOPS } from '@spacegraphjs/overlays';
import {
    Kernel,
    createGraphHistory,
    SessionKernel,
    type SpatialMemoryStore,
    type SpatialMemoryRecord,
    type KernelOp,
    collapseGroups,
    filterByKind,
    filterByEdgeKind,
    filterByTime,
    graphContentHash,
    spatialMemoryKey,
    writeSpatialMemory,
    readSpatialMemory,
    decodeSpatialMemory,
    foldKernelOps,
    type KernelShape,
    type KernelNode,
    type KernelEdge,
    type KernelHyperedge,
} from '@spacegraphjs/composition';
import type { CodeDiff, GraphFacets } from '@spacegraphjs/composition';
import { appendTo, isEditableTarget } from 'spacegraphjs/utils';
import { round } from './dom';
import { representations } from '@spacegraphjs/composition';
import {
    enabledSceneFeatures,
    SCENE_FEATURES,
    SENSORY_SEAMS,
    supportsSensory,
    worldPolicyFor,
    type WorldCapabilities,
} from 'spacegraphjs/world';
import { zoom } from '@spacegraphjs/composition';
import {
    BANDS,
    LAYOUT_CONFIG,
    LEVELS,
    OUTCOME_COLUMNS,
    searchableFields,
    summaryConfig,
    type BuildEdge,
    type BuildLevel,
    type BuildModel,
    type BuildNode,
    type HostView,
} from './model';
import {
    type TraceConfig,
    type TraceModel,
    type TraceNode,
    type TraceEdge,
    traceWhy,
    traceLedHere,
    traceRelated,
    traceDownstream,
    litNodeIds,
    isLit,
    isAnswer,
    stepLitNode,
} from '@spacegraphjs/trace';
import {
    applyFacets,
    composeScopes,
    facetsToQuery,
    facetsFromQuery,
    hasFacets,
    facetCounts,
    type FacetAccessors,
    SavedQuery,
    saveQuery,
    isSavedQuery,
    normalizeSavedQueries,
    PaletteSources,
    paletteEntries,
    paletteGroup,
} from '@spacegraphjs/search';
import {
    AgentEventMapper,
    agentDomain,
    changedArtifacts,
    type AgentEvent,
} from '@spacegraphjs/agent';
import {
    workflowDomain,
    fixtureOps as workflowOps,
    artifactProducers,
} from '@spacegraphjs/workflow';
import {
    filesystemDomain,
    fixtureOps as filesystemOps,
    changeOrigins,
    symbolDependents,
} from '@spacegraphjs/filesystem';
import { dataDomain, fixtureOps as dataOps, lineage, regressions } from '@spacegraphjs/data';
import {
    apiCensus,
    buildSourceView,
    fixtureOps as sourceOpsFixture,
    foldSourceOps,
} from '@spacegraphjs/source';

const addNode = (id: string, kind = 'node', label = id): KernelOp => ({
    op: 'add-node',
    node: { id, kind, label },
});

/** Extract a subgraph rooted at a node, following child edges of a specific kind. */
function extractSubgraph(
    model: BuildModel,
    rootId: string,
    options: { childEdgeKind: string },
): { root: BuildNode | undefined; nodes: BuildNode[]; edges: BuildModel['edges'] } {
    const root = model.nodes.find((n) => n.id === rootId);
    if (!root) return { root: undefined, nodes: [], edges: [] };

    const visited = new Set<string>([rootId]);
    const queue = [rootId];
    const nodes: BuildNode[] = [root];
    const nodeByID = new Map(model.nodes.map((node) => [node.id, node]));
    const childrenByID = new Map<string, BuildModel['edges'][number][]>();
    for (const edge of model.edges) {
        if (edge.kind !== options.childEdgeKind) continue;
        const list = childrenByID.get(edge.source) ?? [];
        list.push(edge);
        childrenByID.set(edge.source, list);
    }

    while (queue.length > 0) {
        const current = queue.shift()!;
        for (const edge of childrenByID.get(current) ?? []) {
            if (visited.has(edge.target)) continue;
            const node = nodeByID.get(edge.target);
            if (!node) continue;
            visited.add(edge.target);
            nodes.push(node);
            queue.push(edge.target);
        }
    }

    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = model.edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target));

    return { root, nodes, edges };
}

/** Parse a unified diff patch into line objects with tone. */
function parsePatch(patch: string): Array<{ tone: 'added' | 'removed' | 'context'; text: string }> {
    const lines = patch.split('\n');
    return lines
        .filter((line) => line.length > 0)
        .map((line) => {
            if (line.startsWith('+')) return { tone: 'added' as const, text: line.slice(1) };
            if (line.startsWith('-')) return { tone: 'removed' as const, text: line.slice(1) };
            return { tone: 'context' as const, text: line };
        });
}

export interface MirrorState {
    /** The nodes the accessibility mirror lists. */
    nodes: readonly { id: string; label: string }[];
    /** The edges the accessibility mirror lists. */
    edges: readonly { id: string; source: string; target: string }[];
    /** The announcement the mirror makes for the current selection. */
    announcement: string;
}

/** What a capability is allowed to read. The gallery never touches the DOM. */
export interface CapabilityContext {
    readonly model: BuildModel;
    readonly controller: control.GraphController;
    readonly theme: RenderTheme;
    readonly level: BuildLevel;
    readonly view: HostView;
    readonly depth: DepthMode;
    readonly selection: readonly string[];
    /** The name of the mounted renderer, or undefined when none is mounted. */
    readonly rendererName?: string;
    /** The renderer's capabilities, when one is mounted. */
    readonly capabilities?: RendererCapabilities;
    /** The layout of the current view. */
    layout(): layout.GraphLayout;
    /** The layout of another view, over the same model. */
    layoutOf(view: HostView): layout.GraphLayout;
    /** The render model of the current view. */
    renderModel(): RenderModel;
    /** The accessibility mirror's state. */
    mirror(): MirrorState;
    /** The changed files of the last finished stage. */
    diffs(): readonly CodeDiff[];
}

export interface Capability {
    id: string;
    title: string;
    /** The library surfaces this entry exercises. */
    modules: readonly string[];
    summary: string;
    /** The view the canvas shows when this entry runs, when it changes the canvas. */
    view?: HostView;
    /** The level the canvas draws when this entry runs. */
    level?: BuildLevel;
    /** The depth treatment the canvas applies when this entry runs. */
    depth?: DepthMode;
    /** The node the scoped overlay opens around. */
    overlay?: string;
    /** Whether the diff panel opens when this entry runs. */
    diff?: boolean;
    /** Nodes the capability selects before it runs, so neighbourhood behaviors have a source. */
    select?: readonly string[];
    /**
     * `'stub'` when the pipeline model contains no nodes of the kind this entry measures: the
     * gallery menu shows `reason` instead of running it against an empty subject. The standalone
     * module demo of the same name runs in Showcase.
     */
    status?: 'implemented' | 'stub';
    /** Why the entry is a stub; required when `status` is `'stub'`. */
    reason?: string;
    /** The evidence this entry produced. */
    run: (context: CapabilityContext) => readonly string[];
}

/** The metadata bag on a build node, when the node carries one. */
const metadataOf = (node: BuildNode): Record<string, unknown> =>
    (node.data?.metadata as Record<string, unknown> | undefined) ?? {};

/** The legacy graph type tag some capability entries measure, when a node or edge carries one. */
const demoTypeOf = (node: BuildNode | BuildEdge): string | undefined =>
    (node as BuildNode & { type?: string }).type;

const SEARCH_QUERY = 'vitest';
const SCOPE_ROOT = 'stage:verify';

/** The size of a layout's content, in the units the renderer draws. */
function extent(layout: layout.GraphLayout): string {
    const width = layout.bounds.max.x - layout.bounds.min.x;
    const height = layout.bounds.max.y - layout.bounds.min.y;

    return `${Math.round(width)} × ${Math.round(height)}`;
}

export const CAPABILITIES: readonly Capability[] = [
    {
        id: 'utils',
        title: 'Host utilities',
        modules: ['@spacegraphjs/composition', 'spacegraphjs/utils'],
        summary:
            'One labelled DOM lookup, editable-target guard and collection helper for every host.',
        run: () => {
            const buckets = new Map<string, string[]>();
            appendTo(buckets, 'run', 'stage:build');
            appendTo(buckets, 'run', 'stage:verify');
            return [
                `appendTo groups ${buckets.get('run')?.length ?? 0} ids under one key`,
                `isEditableTarget(null) = ${isEditableTarget(null)} — shared shortcut guard`,
            ];
        },
    },
    {
        id: 'theme',
        title: 'Theme and contrast',
        modules: ['@spacegraphjs/renderer'],
        summary: 'The host maps its tokens; the contract audits the result against WCAG.',
        run: (context) => {
            const report = new ContrastAuditor().audit(context.theme);

            return [
                `text ${round(report.ratios.text ?? 0)}:1 · muted text ${round(report.ratios.textMuted ?? 0)}:1 · target 4.5`,
                report.passed
                    ? 'every role clears its target'
                    : `failing: ${report.failures
                          .map((failure) => `${failure.role} ${round(failure.ratio ?? 0)}:1`)
                          .join(', ')}`,
            ];
        },
    },
    {
        id: 'renderers',
        title: 'The three renderers',
        modules: [
            '@spacegraphjs/spacegraph-renderer',
            '@spacegraphjs/cytoscape-renderer',
            '@spacegraphjs/svg-renderer',
            'spacegraphjs/motion',
        ],
        summary: 'The same RenderModel, drawn by WebGL, by Canvas, and as static SVG.',
        run: (context) => {
            const capabilities = context.capabilities;

            if (!capabilities) return ['no renderer is mounted'];

            const advertised = (values: readonly string[], supported: (value: string) => boolean) =>
                values.filter(supported).join(', ') || 'none';

            return [
                `${context.rendererName}`,
                `DOM cards: ${capabilities.domNodes ? `yes, up to ${capabilities.maxDomNodes}` : 'no'}`,
                `projections: ${capabilities.projections.join(', ')}`,
                `motion verbs: ${advertised(motion.CAMERA_MOTION_VERBS, (verb) => supportsMotionVerb(capabilities, verb))}`,
                `scene features: ${advertised(SCENE_FEATURES, (feature) => supportsSceneFeature(capabilities, feature))}`,
                `sensory seams: ${advertised(SENSORY_SEAMS, (seam) => supportsSensorySeam(capabilities, seam))}`,
            ];
        },
    },
    {
        id: 'adapter',
        title: 'The model adapter',
        modules: ['@spacegraphjs/adapter'],
        summary: 'The host model becomes the renderer model through one pipeline.',
        run: (context) => {
            const model = context.renderModel();
            const cards = model.nodes.filter((node) => node.html && node.kind !== 'lane').length;
            const chrome = model.nodes.filter((node) => node.kind === 'stage').length;
            const captions = model.nodes.filter((node) => node.kind === 'lane').length;

            return [
                `${model.nodes.length} nodes mapped · ${cards} cards drawn (budget ${levels.Levels.domBudget(
                    context.level,
                    LEVELS,
                )})`,
                `${model.edges.length} edges emitted · ${chrome} chrome nodes, ${captions} gutter captions`,
            ];
        },
    },
    {
        id: 'levels',
        title: 'Semantic levels',
        modules: ['spacegraphjs/levels'],
        summary: 'The host decides what exists at each level; the library filters and budgets.',
        level: 'execution',
        run: (context) =>
            (['overview', 'execution', 'detail'] as const).map((level) => {
                const nodes = levels.Levels.nodesAtLevel(context.model, level, LEVELS);
                const edges = levels.Levels.edgesAtLevel(context.model, level, undefined, LEVELS);

                return `${level} · ${nodes.length} nodes · ${edges.length} edges · budget ${levels.Levels.domBudget(
                    level,
                    LEVELS,
                )}`;
            }),
    },
    {
        id: 'layout',
        title: 'Layout strategies',
        modules: ['spacegraphjs/layout'],
        summary: 'Lanes, a timeline and a hierarchy, all from one configuration.',
        view: 'lanes',
        run: (context) => {
            const layout = context.layout();

            return [
                `${layout.strategy} · ${layout.positions.size} nodes placed`,
                `bounds ${extent(layout)}`,
                `lanes: ${LAYOUT_CONFIG.laneList.join(', ')}`,
            ];
        },
    },
    {
        id: 'placements',
        title: 'The placement engines',
        modules: ['spacegraphjs/layout'],
        summary: 'A tree and a force simulation place the same boxes in two different shapes.',
        view: 'tree',
        run: (context) => {
            const tree = context.layoutOf('tree');
            const force = context.layoutOf('force');

            return [
                `tree · ${tree.positions.size} boxes placed · bounds ${extent(tree)}`,
                `force · ${force.positions.size} boxes placed · bounds ${extent(force)}`,
                `the same ${tree.positions.size} boxes, two shapes`,
            ];
        },
    },
    {
        id: 'representations',
        title: 'Summary representations',
        modules: ['spacegraphjs/representations'],
        summary: 'A ribbon of the stages and a matrix of the outcomes.',
        view: 'ribbon',
        run: (context) => {
            const config = summaryConfig({ categoryMap: OUTCOME_COLUMNS });
            const model = { nodes: context.model.nodes, rows: context.model.turns };
            const rows = representations.Representations.summaryRows(model, config);
            const ribbon = representations.Representations.ribbonLayout(model, config);
            const matrix = representations.Representations.matrixLayout(model, config);
            const columns = representations.Representations.summaryColumns(config);

            return [
                `ribbon · ${rows.length} rows (${rows.map((row) => row.length).join(' + ')}) · ${
                    ribbon.positions.size
                } placed`,
                `matrix · ${columns.length} columns: ${columns
                    .map((column) => column.label)
                    .join(', ')} · ${matrix.positions.size} placed`,
            ];
        },
    },
    {
        id: 'navigation',
        title: 'Search, minimap and trail',
        modules: ['spacegraphjs/navigation'],
        summary:
            'The host owns the fields and the dots; the library owns the matching and the geometry.',
        run: (context) => {
            const hits = navigation.Navigation.search(
                context.model,
                SEARCH_QUERY,
                searchableFields,
            );
            const projection = navigation.Navigation.project({
                positions: context.layout().positions,
                box: { width: 220, height: 140 },
                padding: 8,
            });

            return [
                `search "${SEARCH_QUERY}" → ${hits.length} nodes (${hits.map((hit) => hit.id).join(', ')})`,
                `minimap scale ${round(projection.scale)} · content ${Math.round(
                    projection.bounds.maxX - projection.bounds.minX,
                )} × ${Math.round(projection.bounds.maxY - projection.bounds.minY)}`,
                `trail: ${context.controller.trail.entries.length} entries`,
            ];
        },
    },
    {
        id: 'bands',
        title: 'Zoom bands and the controller',
        modules: ['spacegraphjs/control', 'spacegraphjs/zoom'],
        summary: 'One state machine owns the selection, the trail and the band.',
        run: (context) => {
            const snapshot = context.controller.bands.snapshot();
            const definition = new zoom.ZoomBands({ bands: [...BANDS] });

            return [
                `band: ${snapshot.label ?? snapshot.band} · zoom ${round(snapshot.normalized * 100)}%`,
                `bands: ${definition.bands
                    .map((band) => `${band.label ?? band.id} ${band.min}–${band.max}`)
                    .join(', ')}`,
                `selection: ${context.selection.length ? context.selection.join(', ') : 'none'}`,
                `trail: ${context.controller.trail.toLabels().join(' → ') || 'empty'}`,
            ];
        },
    },
    {
        id: 'a11y',
        title: 'The accessibility mirror',
        modules: ['spacegraphjs/a11y'],
        summary: 'Every node and every connection, reachable without the canvas.',
        run: (context) => {
            const mirror = context.mirror();

            return [
                `${mirror.nodes.length} nodes and ${mirror.edges.length} edges listed`,
                `announcement: "${mirror.announcement}"`,
            ];
        },
    },
    {
        id: 'depth',
        title: 'The depth spectrum',
        modules: ['spacegraphjs/depth'],
        summary: 'Depth is a spectrum, not a two-dimensional switch.',
        depth: 'layered',
        run: (context) => {
            const treatment = depth.depthTreatment(context.depth);

            return [
                `${context.depth} · ${treatment.projection} · phi ${round(treatment.phi)}`,
                `fade ${treatment.fade} · orbit ${treatment.orbit ? 'on' : 'off'}`,
            ];
        },
    },
    {
        id: 'world',
        title: 'World and sensory seams',
        modules: ['spacegraphjs/world'],
        summary: 'Scene features and sensory channels are gated descriptors, not defaults.',
        run: () => {
            const policy = worldPolicyFor('all', 'sound', 'card');
            const capabilities: WorldCapabilities = { sceneFeatures: ['fog'], sensory: [] };
            const features = enabledSceneFeatures(capabilities, policy.features);
            return [
                `features ${features.join(', ') || 'none'} of ${policy.features.join(', ')}`,
                `representation ${policy.representation}`,
                `sensory ${policy.sensory}: ${supportsSensory(capabilities, policy.sensory) ? 'supported' : 'unsupported'}`,
            ];
        },
    },
    {
        id: 'overlay',
        title: 'The scoped overlay',
        modules: ['spacegraphjs/overlays'],
        summary: 'A neighbourhood around one node, and nothing else.',
        overlay: SCOPE_ROOT,
        run: (context) => {
            const scope = extractSubgraph(context.model, SCOPE_ROOT, { childEdgeKind: 'part-of' });

            return [
                `scope around "${scope.root?.label ?? SCOPE_ROOT}": ${scope.nodes.length} nodes, ${
                    scope.edges.length
                } edges`,
                `members: ${scope.nodes.map((node) => node.id).join(', ')}`,
            ];
        },
    },
    {
        id: 'diff',
        title: 'The code diff',
        modules: ['spacegraphjs/overlays', '@spacegraphjs/shared'],
        summary: 'A unified patch as selectable text, never as markup.',
        diff: true,
        run: (context) => {
            const diffs = context.diffs();
            const lines = diffs.flatMap((diff) => parsePatch(diff.patch));
            const added = lines.filter((line) => line.tone === 'added').length;
            const removed = lines.filter((line) => line.tone === 'removed').length;

            return [
                `${diffs.length} files · ${added} added lines, ${removed} removed lines`,
                ...diffs.map((diff) => `${diff.file} (+${diff.additions} −${diff.deletions})`),
            ];
        },
    },
    {
        id: 'trace',
        title: 'Trace classification',
        modules: ['@spacegraphjs/trace'],
        summary: 'Classify why/led-here/related/downstream overlays over a cause graph.',
        run: (context) => {
            const model = context.model as unknown as TraceModel;
            const chain = (m: TraceModel, id: string, kind: string): TraceNode[] => {
                const result: TraceNode[] = [];
                const next = new Map<string, string>();
                for (const edge of m.edges)
                    if (edge.kind === kind) next.set(edge.source, edge.target);
                const nodes = new Map(m.nodes.map((n) => [n.id, n]));
                let current = id;
                for (;;) {
                    const n = next.get(current);
                    if (!n) break;
                    const node = nodes.get(n);
                    if (!node) break;
                    result.push(node);
                    current = n;
                }
                return result;
            };
            const traversal = {
                incoming: (m: TraceModel, id: string) => m.edges.filter((e) => e.target === id),
                outgoing: (m: TraceModel, id: string) => m.edges.filter((e) => e.source === id),
                ancestors: (m: TraceModel, id: string) => chain(m, id, 'part-of'),
                forwardChain: (m: TraceModel, id: string) => chain(m, id, 'sequence'),
                downstreamChain: (m: TraceModel, id: string) => {
                    const result: { node: TraceNode; edge: TraceEdge; confidence: string }[] = [];
                    const seen = new Set([id]);
                    const nodes = new Map(m.nodes.map((n) => [n.id, n]));
                    const queue = [id];
                    for (let index = 0; index < queue.length; index++) {
                        const current = queue[index];
                        for (const edge of m.edges) {
                            if (edge.source !== current) continue;
                            if (!['sequence', 'produces', 'writes'].includes(edge.kind)) continue;
                            if (seen.has(edge.target)) continue;
                            const node = nodes.get(edge.target);
                            if (!node) continue;
                            seen.add(edge.target);
                            queue.push(edge.target);
                            result.push({ node, edge, confidence: edge.confidence ?? 'explicit' });
                        }
                    }
                    return result;
                },
                nodeIndex: (m: TraceModel) => new Map(m.nodes.map((n) => [n.id, n])),
                parentIndex: (m: TraceModel) => {
                    const map = new Map<string, string>();
                    for (const edge of m.edges)
                        if (edge.kind === 'part-of') map.set(edge.source, edge.target);
                    return map;
                },
                childIndex: (m: TraceModel) => {
                    const map = new Map<string, string[]>();
                    for (const edge of m.edges) {
                        if (edge.kind === 'part-of') {
                            const arr = map.get(edge.target) ?? [];
                            arr.push(edge.source);
                            map.set(edge.target, arr);
                        }
                    }
                    return map;
                },
                sequenceIndex: (m: TraceModel) => {
                    const next = new Map<string, string>();
                    const previous = new Map<string, string>();
                    for (const edge of m.edges) {
                        if (edge.kind === 'sequence') {
                            next.set(edge.source, edge.target);
                            previous.set(edge.target, edge.source);
                        }
                    }
                    return { next, previous };
                },
            };
            const vocabulary = {
                provenanceEdgeKinds: new Set(['reads', 'writes', 'produces', 'evidence']),
                readEdgeKinds: new Set(['reads', 'searches', 'references']),
                downstreamEdgeKinds: new Set(['sequence', 'produces', 'writes']),
            };
            const config: TraceConfig = { model, traversal, vocabulary };

            const why = traceWhy(config, 'file:a.ts');
            const led = traceLedHere(config, 'tool:1');
            const related = traceRelated(config, 'tool:2');
            const downstream = traceDownstream(config, 'tool:1');

            return [
                `why(file:a.ts) → ${why.answerIds.size} answers, ${why.contextIds.size} context`,
                `led-here(tool:1) → ${led.answerIds.size} answers`,
                `related(tool:2) → ${related.answerIds.size} answers`,
                `downstream(tool:1) → ${downstream.answerIds.size} answers`,
                `lit nodes: ${litNodeIds(why).size}`,
                `isLit: ${isLit(why, 'tool:1')}`,
                `isAnswer: ${isAnswer(why, 'tool:1')}`,
                `step: ${stepLitNode(why, undefined, 1)}`,
            ];
        },
    },
    {
        id: 'facets',
        title: 'Facets, saved queries, and palette',
        modules: ['@spacegraphjs/search'],
        summary: 'Filter by facets, save queries, and build a command palette.',
        run: (context) => {
            const model = context.model as unknown as {
                nodes: Array<{
                    id: string;
                    label: string;
                    kind: string;
                    status: string;
                    summary?: string;
                    data?: Record<string, unknown>;
                }>;
                edges: BuildModel['edges'];
                turns?: string[];
                activeTurn?: string;
            };

            const accessors: FacetAccessors = {
                kind: (node) => node.kind,
                status: (node) => node.status,
                domain: (node) => node.data?.domain as string | undefined,
                rootId: (m) => m.nodes[0]?.id ?? '',
            };

            const knownKinds = Array.from(new Set(model.nodes.map((n) => n.kind)));
            const knownStatuses = Array.from(new Set(model.nodes.map((n) => n.status)));
            const knownDomains = [
                'session',
                ...Array.from(
                    new Set(
                        model.nodes
                            .map((n) => n.data?.domain)
                            .filter((domain): domain is string => typeof domain === 'string'),
                    ),
                ),
            ];

            const facets: GraphFacets = {
                query: '',
                kinds: new Set(['tool']),
                statuses: new Set(),
                domains: new Set(['session']),
            };
            const filtered = applyFacets({ model, facets, accessors });

            const composed = composeScopes({
                model,
                facets,
                keptIds: null,
                collapsedGroups: new Set(),
                accessors,
                collapseGroups: (m) => m,
            });

            const queryString = facetsToQuery(facets, knownKinds, knownStatuses, knownDomains);
            const parsed = facetsFromQuery(queryString, knownKinds, knownStatuses, knownDomains);

            const counts = facetCounts(
                model,
                facets,
                accessors,
                knownKinds,
                knownStatuses,
                knownDomains,
            );

            const hasAny = hasFacets(facets);

            const serializeOpts = { knownKinds, knownStatuses, knownDomains };
            const savedQueries: SavedQuery[] = [];
            const newSaved = saveQuery(savedQueries, facets, 'Failed tools', serializeOpts);
            const normalized = normalizeSavedQueries([
                { label: 'Test', query: 'kind:tool status:failed' },
                { label: 'Test 2', query: 'kind:tool status:failed' }, // duplicate
                { query: 'kind:file' }, // no label
            ]);
            const isSaved = isSavedQuery(newSaved, facets, serializeOpts);

            const sources: PaletteSources = {
                actions: [
                    { id: 'export', label: 'Export graph', detail: 'Save as JSON' },
                    { id: 'why', label: 'Why failed', detail: 'Show failure reason' },
                ],
                lenses: [{ id: 'focus', label: 'Focus mode', description: 'Dim unrelated nodes' }],
                surfaces: [{ id: 'timeline', label: 'Timeline view' }],
                savedQueries: newSaved,
            };
            const palette = paletteEntries(model, 'auth', sources);
            const nodeEntries = paletteGroup(palette, 'node');
            const actionEntries = paletteGroup(palette, 'action');
            const savedEntries = paletteGroup(palette, 'saved-query');

            return [
                `applyFacets: ${model.nodes.length} → ${filtered.nodes.length} nodes (kinds: tool)`,
                `composeScopes: ${composed.nodes.length} nodes`,
                `facetsToQuery: "${queryString}"`,
                `facetsFromQuery: query="${parsed.query}", kinds=[${Array.from(parsed.kinds).join(',')}]`,
                `facetCounts: kinds=${counts.kinds.length}, statuses=${counts.statuses.length}, domains=${counts.domains.length}`,
                `hasFacets: ${hasAny}`,
                `saveQuery: ${newSaved.length} saved, isSaved=${isSaved}`,
                `normalizeSavedQueries: ${normalized.length} entries (deduped)`,
                `paletteEntries: ${palette.length} total (${nodeEntries.length} nodes, ${actionEntries.length} actions, ${savedEntries.length} saved)`,
            ];
        },
    },
    {
        id: 'time-travel',
        title: 'Time-travel history',
        modules: ['@spacegraphjs/kernel'],
        summary: 'Capture, checkout, fork, and bounded snapshots over a SessionKernel.',
        run: () => {
            // Build a session kernel with some history
            let session = new SessionKernel();
            for (let i = 0; i < 5; i++) {
                session = session.append({
                    id: `e${i}`,
                    op: addNode(`n${i}`, 'step', `Step ${i}`),
                });
            }

            const history = createGraphHistory(session, 3, (v) => `v${v}`);

            history.captureAt(1);
            history.captureAt(3);
            history.captureAt(5);

            // Checkout version 2
            const checkedOut = history.checkout(2);
            // Fork from version 2
            const forked = history.fork(2);
            const diverged = forked.append({
                id: 'e-fork',
                op: addNode('n-fork', 'fork', 'Forked Step'),
            });

            // Test getSnapshotAtOrBefore (fallback)
            const fallback = history.getSnapshotAtOrBefore(4);

            return [
                `captured: ${history.size} snapshots (limit 3)`,
                `snapshots: ${history.all.map((s) => `${s.version}(${s.label})`).join(', ')}`,
                `checkout(2): ${checkedOut.version} nodes=${checkedOut.state().nodes.length}`,
                `fork(2) + append: ${diverged.version} nodes=${diverged.state().nodes.length}`,
                `fallback at 4: ${fallback?.version ?? 'none'}`,
                `latest: ${history.latest?.version ?? 'none'}`,
            ];
        },
    },
    {
        id: 'focus',
        title: 'Focus overlay',
        modules: ['@spacegraphjs/overlays'],
        summary: 'BFS distance overlay for neighborhood highlighting.',
        select: ['build:compile'],
        run: (context) => {
            const model = context.model;
            const selection = context.selection;

            const overlay = computeFocusOverlay({
                model,
                selection,
                maxDistance: 3,
            });

            // Show that nodes beyond maxDistance are dimmed
            const allNodeIds = new Set(model.nodes.map((n) => n.id));
            const inOverlay = new Set(overlay.keys());
            const outside = [...allNodeIds].filter((id) => !inOverlay.has(id));
            const distances = [...overlay.entries()].map(([k, v]) => `${k}=${v}`);

            return [
                `focus nodes: ${overlay.size}`,
                `outside BFS range: ${outside.length} nodes dimmed to 0.15`,
                `distances: ${distances.join(', ')}`,
                `stops: ${FOCUS_OPACITY_STOPS.join(', ')}`,
            ];
        },
    },
    {
        id: 'kernel-filters',
        title: 'Kernel projections',
        modules: ['@spacegraphjs/kernel'],
        summary: 'Project a kernel by time window, node kind, and edge kind.',
        run: (context) => {
            const model = context.model;
            const kernel = new Kernel({
                nodes: model.nodes.map((node, index) => ({
                    id: node.id,
                    kind: node.kind,
                    label: node.label,
                    data: { time: index },
                })),
                edges: model.edges.map((edge) => ({
                    id: edge.id,
                    kind: edge.kind,
                    source: edge.source,
                    target: edge.target,
                })),
                hyperedges: [],
            });
            const until = Math.floor(model.nodes.length / 2);
            const timed = filterByTime(kernel, { from: 0, to: until });
            const kinds = [...new Set(kernel.nodes.map((node) => node.kind))].slice(0, 2);
            const byKind = filterByKind(kernel, kinds);
            const edgeKinds = [...new Set(kernel.edges.map((edge) => edge.kind))].slice(0, 2);
            const byEdgeKind = filterByEdgeKind(kernel, edgeKinds);

            return [
                `kernel: ${kernel.nodes.length} nodes, ${kernel.edges.length} edges`,
                `time [0..${until}]: ${timed.nodes.length} nodes, ${timed.edges.length} edges`,
                `node kinds [${kinds.join(',')}]: ${byKind.nodes.length} nodes`,
                `edge kinds [${edgeKinds.join(',')}]: ${byEdgeKind.edges.length} edges`,
            ];
        },
    },
    {
        id: 'collapse',
        title: 'Group collapse',
        modules: ['@spacegraphjs/kernel'],
        summary: 'Collapse group members and their incident edges.',
        run: (context) => {
            // Build a model with groups
            const model = context.model;

            // Find group nodes
            const groups = model.nodes.filter((n) => n.clusterOf && n.clusterOf.length > 0);

            if (groups.length === 0) {
                return ['no groups in model'];
            }

            const groupId = groups[0]!.id;
            const collapsed = new Set([groupId]);
            const result = collapseGroups(model, collapsed);

            const hiddenMembers =
                groups[0]!.clusterOf?.filter((m) => !result.nodes.some((n) => n.id === m)) ?? [];
            const hiddenEdges = model.edges.filter(
                (e) =>
                    collapsed.has(e.source) ||
                    collapsed.has(e.target) ||
                    hiddenMembers.includes(e.source) ||
                    hiddenMembers.includes(e.target),
            ).length;

            return [
                `original nodes: ${model.nodes.length}, edges: ${model.edges.length}`,
                `collapsed group: ${groupId} (${groups[0]!.clusterOf?.length ?? 0} members)`,
                `result nodes: ${result.nodes.length}, edges: ${result.edges.length}`,
                `hidden members: ${hiddenMembers.length}`,
                `hidden edges: ${hiddenEdges}`,
            ];
        },
    },
    {
        id: 'spatial-memory',
        title: 'Spatial memory',
        modules: ['@spacegraphjs/kernel'],
        summary: 'Content hash, key generation, and LRU storage for graph positions.',
        run: (context) => {
            const model = context.model;

            // Build hashable model
            const hashableModel = {
                root: model.nodes[0]?.id ?? 'root',
                turns: model.turns ?? [],
                nodes: model.nodes.map((n) => {
                    const turnID = n.data?.turnID as string | undefined;
                    return {
                        id: n.id,
                        kind: n.kind,
                        ...(turnID !== undefined ? { turnID } : {}),
                        ...(n.clusterOf ? { clusterOf: [...n.clusterOf] } : {}),
                    };
                }),
            };

            const hash = graphContentHash(hashableModel);
            const parts = {
                sessionKey: 'demo-session',
                layout: 'lanes',
                level: 'execution',
                hash,
            };
            const key = spatialMemoryKey(parts);

            // Test storage
            const storage = new Map<string, string>();
            const store: SpatialMemoryStore = {
                getItem: (k: string) => storage.get(k) ?? null,
                setItem: (k: string, v: string) => {
                    storage.set(k, v);
                },
                removeItem: (k: string) => {
                    storage.delete(k);
                },
                keys: () => Array.from(storage.keys()),
            };

            const record: SpatialMemoryRecord = {
                positions: { n1: [10, 20, 0], n2: [30, 40, 0] },
                selection: 'n1',
                camera: { zoom: 1.5, center: [100, 100, 0] },
                collapsedGroups: ['group1'],
            };

            writeSpatialMemory(store, parts, record);
            const read = readSpatialMemory(store, parts);
            const decoded = decodeSpatialMemory(
                JSON.stringify({ ...record, timestamp: Date.now() }),
            );

            return [
                `hash: ${hash}`,
                `key: ${key}`,
                `written: ${store.keys().length} entry`,
                `read positions: ${read ? Object.keys(read.positions).length : 0}`,
                `decoded selection: ${decoded?.selection ?? 'none'}`,
                `decoded camera zoom: ${decoded?.camera?.zoom ?? 'none'}`,
            ];
        },
    },
    {
        id: 'agent-domain',
        title: 'Agent domain',
        modules: ['@spacegraphjs/agent'],
        summary: 'Agent events become KernelOps; selectors answer which artifacts changed.',
        run: () => {
            const mapper = new AgentEventMapper('agent');
            const events: readonly AgentEvent[] = [
                { type: 'run-start', runId: 'r' },
                { type: 'unit-start', runId: 'r', unitId: 'u1' },
                {
                    type: 'action',
                    runId: 'r',
                    unitId: 'u1',
                    id: 'a1',
                    toolName: 'read',
                    phase: 'end',
                },
                {
                    type: 'artifact',
                    runId: 'r',
                    unitId: 'u1',
                    id: 'session',
                    path: 'src/auth/session.ts',
                    producerId: 'a1',
                },
            ];
            const view = agentDomain.build(
                foldKernelOps(events.flatMap((event) => mapper.map(event))),
            );
            const artifacts = changedArtifacts(view);
            return [
                `agent nodes: ${view.nodes.length}`,
                `roles: ${view.turns?.length ?? 0} units`,
                `changed artifacts: ${artifacts.map((id) => view.nodes.find((node) => node.id === id)?.label ?? id).join(', ')}`,
            ];
        },
    },
    {
        id: 'workflow-domain',
        title: 'Workflow domain',
        modules: ['@spacegraphjs/workflow'],
        summary: 'Workflow fixture yields steps, retries and artifact producers.',
        run: () => {
            const view = workflowDomain.build(foldKernelOps(workflowOps()));
            const flows = artifactProducers(view);
            return [
                `workflow nodes: ${view.nodes.length}`,
                `steps: ${view.turns?.length ?? 0}`,
                `artifact producers: ${flows.map((flow) => `${flow.path} ← ${flow.writers.length}`).join(', ')}`,
            ];
        },
    },
    {
        id: 'filesystem-domain',
        title: 'Filesystem domain',
        modules: ['@spacegraphjs/filesystem'],
        summary: 'Filesystem selectors answer what produced a change and what depends on a symbol.',
        run: () => {
            const view = filesystemDomain.build(foldKernelOps(filesystemOps()));
            const origins = changeOrigins(view);
            return [
                `filesystem nodes: ${view.nodes.length}`,
                `change origins: ${origins.map((origin) => `${origin.path} ← ${origin.producers.length}`).join(', ')}`,
                `dependents of verify: ${symbolDependents(view, 'filesystem:c1:verify').length}`,
            ];
        },
    },
    {
        id: 'data-domain',
        title: 'Data domain',
        modules: ['@spacegraphjs/data'],
        summary: 'Data selectors derive metric lineage and regressions from recorded values.',
        run: () => {
            const view = dataDomain.build(foldKernelOps(dataOps()));
            const drops = regressions(view);
            return [
                `data nodes: ${view.nodes.length}`,
                `auc lineage: ${lineage(view, 'data:p1:auc').answerIds.size} upstream nodes`,
                `regressions: ${drops.map((metric) => `${metric.label} ${metric.delta.toFixed(3)}`).join(', ')}`,
            ];
        },
    },
    {
        id: 'source-domain',
        title: 'Source-code domain',
        modules: ['@spacegraphjs/source'],
        summary:
            'A TypeScript API snapshot folds into packages, files, exported symbols and dependency edges.',
        run: () => {
            const view = buildSourceView(foldSourceOps(sourceOpsFixture()));
            const counts = apiCensus(view);
            const symbols =
                counts.class + counts.function + counts.interface + counts.type + counts.const;
            return [
                `source nodes: ${counts.package} packages · ${counts.file} files · ${symbols} symbols`,
                `relations: ${view.edges.length} edges · root ${view.root.split(':').at(-1)}`,
            ];
        },
    },
    {
        id: 'particle-flow',
        status: 'stub',
        reason: 'The pipeline model has no particle-emitter nodes. The standalone demo runs in Showcase.',
        title: 'Particle flow visualization',
        modules: ['@spacegraphjs/renderer', 'spacegraphjs/edges'],
        summary: 'Animated particle emitters and flow edges demonstrate dynamic data streams.',
        run: (context) => {
            const model = context.model;
            const emitters = model.nodes.filter((n) => n.data?.particleCount).length;
            const flowEdges = model.edges.filter((e) => demoTypeOf(e) === 'FlowEdge').length;
            return [
                `particle emitters: ${emitters}`,
                `flow edges: ${flowEdges}`,
                `total particles: ${model.nodes.reduce((sum: number, n) => sum + ((n.data?.particleCount as number | undefined) ?? 0), 0)}`,
            ];
        },
    },
    {
        id: 'massive-graph',
        status: 'stub',
        reason: 'The pipeline model has no instanced nodes or clusters. The standalone demo runs in Showcase.',
        title: 'Massive graph stress test',
        modules: ['@spacegraphjs/renderer', '@spacegraphjs/kernel'],
        summary: 'Renders 5000+ nodes across 15 clusters with instanced rendering.',
        run: (context) => {
            const model = context.model;
            const instanced = model.nodes.filter((n) => demoTypeOf(n) === 'InstancedNode').length;
            const clusters = new Set(model.nodes.map((n) => n.data?.cluster).filter(Boolean)).size;
            return [
                `total nodes: ${model.nodes.length}`,
                `instanced nodes: ${instanced}`,
                `clusters: ${clusters}`,
                `edges: ${model.edges.length}`,
            ];
        },
    },
    {
        id: 'neural-network',
        status: 'stub',
        reason: 'The pipeline model has no layered neural-network nodes. The standalone demo runs in Showcase.',
        title: 'Neural network architecture',
        modules: ['@spacegraphjs/renderer', 'spacegraphjs/nodes'],
        summary: 'Visualizes a deep neural network with 9 layers and animated activations.',
        run: (context) => {
            const model = context.model;
            const layers = new Set(
                model.nodes
                    .map((n) => n.data?.layer)
                    .filter((v: unknown): v is number => typeof v === 'number'),
            ).size;
            const layerTypes = new Set(model.nodes.map((n) => n.data?.layerType).filter(Boolean))
                .size;
            return [
                `neurons: ${model.nodes.length}`,
                `synapses: ${model.edges.length}`,
                `layers: ${layers}`,
                `layer types: ${layerTypes}`,
            ];
        },
    },
    {
        id: 'quantum-circuit',
        status: 'stub',
        reason: 'The pipeline model has no quantum-gate nodes. The standalone demo runs in Showcase.',
        title: 'Quantum circuit visualization',
        modules: ['@spacegraphjs/renderer', 'spacegraphjs/nodes'],
        summary: 'Renders a quantum circuit with 8 qubits across 12 time steps.',
        run: (context) => {
            const model = context.model;
            const gates = model.nodes.filter((n) => metadataOf(n).isGate).length;
            const measurements = model.nodes.filter((n) => metadataOf(n).isMeasurement).length;
            const qubits = new Set(
                model.nodes
                    .map((n) => n.data?.qubit)
                    .filter((v: unknown): v is number => typeof v === 'number'),
            ).size;
            return [
                `total nodes: ${model.nodes.length}`,
                `gates: ${gates}`,
                `measurements: ${measurements}`,
                `qubits: ${qubits}`,
            ];
        },
    },
    {
        id: 'realtime-flow',
        status: 'stub',
        reason: 'The pipeline model has no flow edges. The standalone demo runs in Showcase.',
        title: 'Real-time data flow',
        modules: ['@spacegraphjs/renderer', 'spacegraphjs/edges'],
        summary: 'Animated flow edges with live throughput metrics and particle animation.',
        run: (context) => {
            const model = context.model;
            const flowEdges = model.edges.filter((e) => demoTypeOf(e) === 'FlowEdge').length;
            const totalFlow = model.edges.reduce(
                (sum: number, e) =>
                    sum +
                    (((e as BuildEdge & { data?: Record<string, unknown> }).data?.currentFlow as
                        number | undefined) ?? 0),
                0,
            );
            return [
                `nodes: ${model.nodes.length}`,
                `flow edges: ${flowEdges}`,
                `total flow: ${(totalFlow / 1e6).toFixed(2)}M/s`,
                `node types: ${new Set(model.nodes.map((n) => n.data?.nodeType).filter(Boolean)).size}`,
            ];
        },
    },
    {
        id: 'audio-reactive',
        status: 'stub',
        reason: 'The pipeline model has no audio-band nodes. The standalone demo runs in Showcase.',
        title: 'Audio reactive visualizer',
        modules: ['@spacegraphjs/renderer', 'spacegraphjs/nodes'],
        summary: '5 visualization modes reacting to simulated audio frequency data.',
        run: (context) => {
            const model = context.model;
            return [
                `bands: ${new Set(model.nodes.map((n) => n.data?.bandIndex).filter((v: unknown): v is number => typeof v === 'number')).size}`,
                `nodes: ${model.nodes.length}`,
                `modes: bars, wave, circle, particle-field, 3d-landscape`,
            ];
        },
    },
    {
        id: 'shader-showcase',
        status: 'stub',
        reason: 'The pipeline model has no shader nodes. The standalone demo runs in Showcase.',
        title: 'Shader showcase',
        modules: ['@spacegraphjs/renderer', 'spacegraphjs/nodes'],
        summary: '8 custom shader types with real-time parameter controls.',
        run: (context) => {
            const model = context.model;
            const shaders = new Set(model.nodes.map((n) => n.data?.shaderType).filter(Boolean))
                .size;
            return [
                `main shaders: ${shaders}`,
                `total nodes: ${model.nodes.length}`,
                `edges: ${model.edges.length}`,
            ];
        },
    },
    {
        id: 'force-3d',
        status: 'stub',
        reason: 'The pipeline model has no 3D clusters. The standalone demo runs in Showcase.',
        title: '3D force-directed layout',
        modules: ['spacegraphjs/layout', '@spacegraphjs/kernel'],
        summary: 'Interactive 3D force simulation with 2000 nodes and live parameter controls.',
        run: (context) => {
            const model = context.model;
            const clusters = new Set(
                model.nodes
                    .map((n) => n.data?.cluster)
                    .filter((v: unknown): v is number => typeof v === 'number'),
            ).size;
            return [
                `nodes: ${model.nodes.length}`,
                `edges: ${model.edges.length}`,
                `clusters: ${clusters}`,
                `anchors: ${model.nodes.filter((n) => n.data?.isFixed).length}`,
            ];
        },
    },
    {
        id: 'graph-diff-visual',
        status: 'stub',
        reason: 'The pipeline model has no added, removed or moved nodes. The standalone demo runs in Showcase.',
        title: 'Graph diff visualization',
        modules: ['@spacegraphjs/renderer', 'spacegraphjs/edges'],
        summary: 'Visual diff showing added, removed, modified, and moved nodes.',
        run: (context) => {
            const model = context.model;
            const diffCounts = model.nodes.reduce(
                (acc: Record<string, number>, n) => {
                    const type = String(n.data?.diffType ?? 'unknown');
                    acc[type] = (acc[type] ?? 0) + 1;
                    return acc;
                },
                {} as Record<string, number>,
            );
            return [
                `added: ${diffCounts.added ?? 0}`,
                `removed: ${diffCounts.removed ?? 0}`,
                `modified: ${diffCounts.modified ?? 0}`,
                `moved: ${diffCounts.moved ?? 0}`,
                `unchanged: ${diffCounts.unchanged ?? 0}`,
            ];
        },
    },
    {
        id: 'collaborative-edit',
        status: 'stub',
        reason: 'The pipeline model has no collaborative document nodes. The standalone demo runs in Showcase.',
        title: 'Collaborative editing simulation',
        modules: ['@spacegraphjs/renderer', '@spacegraphjs/kernel'],
        summary: 'Simulates multi-user cursors, selections, and real-time edits.',
        run: (context) => {
            const model = context.model;
            const cursors = model.nodes.filter((n) => metadataOf(n).isCursor).length;
            const selections = model.nodes.filter((n) => metadataOf(n).isSelection).length;
            const docs = model.nodes.filter(
                (n) =>
                    demoTypeOf(n) === 'HtmlNode' &&
                    !metadataOf(n).isCursor &&
                    !metadataOf(n).isSelection,
            ).length;
            return [
                `document nodes: ${docs}`,
                `active cursors: ${cursors}`,
                `active selections: ${selections}`,
                `users: 3-5 simulated`,
            ];
        },
    },
    {
        id: 'time-travel-debugger',
        status: 'stub',
        reason: 'The pipeline model has no commit-history nodes. The standalone demo runs in Showcase.',
        title: 'Time-travel debugger',
        modules: ['@spacegraphjs/kernel', '@spacegraphjs/renderer'],
        summary: 'Navigates commit history with branches, tags, and future predictions.',
        run: (context) => {
            const model = context.model;
            const past = model.nodes.filter((n) => n.data?.state === 'past').length;
            const present = model.nodes.filter((n) => n.data?.state === 'present').length;
            const future = model.nodes.filter((n) => n.data?.state === 'future').length;
            const branches = model.nodes.filter((n) => n.data?.state === 'branch').length;
            const tags = model.nodes.filter((n) => metadataOf(n).isTag).length;
            return [
                `past commits: ${past}`,
                `present (HEAD): ${present}`,
                `future predicted: ${future}`,
                `branch nodes: ${branches}`,
                `tags: ${tags}`,
            ];
        },
    },
    {
        id: 'webgl-particle-system',
        status: 'stub',
        reason: 'The pipeline model has no particle-system nodes. The standalone demo runs in Showcase.',
        title: 'WebGL Particle System',
        modules: ['@spacegraphjs/renderer', 'spacegraphjs/nodes'],
        summary:
            '6 particle presets (fire, smoke, magic, sparks, snow, plasma) with full parameter controls.',
        run: (context) => {
            const model = context.model;
            const systems = model.nodes.filter(
                (n) => metadataOf(n).isPreset || metadataOf(n).isCustom,
            ).length;
            const attractors = model.nodes.filter((n) => metadataOf(n).isAttractor).length;
            const totalParticles = model.nodes.reduce((sum: number, n) => {
                const emissionRate = n.data?.emissionRate as number | undefined;
                const lifetime = n.data?.particleLifetime as [number, number] | undefined;
                const maxParticles = n.data?.maxParticles as number;
                if (emissionRate && lifetime) {
                    const avgLifetime = (lifetime[0] + lifetime[1]) / 2;
                    return sum + Math.min(maxParticles, emissionRate * avgLifetime);
                }
                return sum;
            }, 0);
            return [
                `particle systems: ${systems}`,
                `attractors: ${attractors}`,
                `estimated particles: ~${Math.floor(totalParticles).toLocaleString()}`,
                `presets: fire, smoke, magic, sparks, snow, plasma`,
            ];
        },
    },
    {
        id: 'animation-timeline',
        status: 'stub',
        reason: 'The pipeline model has no animation-timeline nodes. The standalone demo runs in Showcase.',
        title: 'Animation Timeline System',
        modules: ['@spacegraphjs/renderer', 'spacegraphjs/nodes', 'spacegraphjs/utils'],
        summary:
            'Multi-track animation timeline with keyframes, easing, and synchronized playback.',
        run: (context) => {
            const model = context.model;
            const timelineNodes = model.nodes.filter((n) => metadataOf(n).isTimelineNode).length;
            const totalTracks = model.nodes.reduce(
                (sum: number, n) => sum + ((n.data?.tracks as unknown[] | undefined)?.length ?? 0),
                0,
            );
            const controller = model.nodes.find((n) => metadataOf(n).isController);
            return [
                `timeline nodes: ${timelineNodes}`,
                `total tracks: ${totalTracks}`,
                `duration: ${(controller?.data?.duration as number | undefined) ?? 10}s`,
                `features: keyframes, easing, sync, trails, speed control`,
            ];
        },
    },
];

/** Every library surface the gallery exercises. A new module needs an entry. */
export const GALLERY_MODULES: readonly string[] = [
    ...new Set(CAPABILITIES.flatMap((capability) => capability.modules)),
];
