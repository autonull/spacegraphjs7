// The demo's own domain: a release pipeline. The model, level table, lane names, layout, card
// markup and statuses are defined here; the library supplies the algorithms that operate on them.

import { escapeHtml, ModelAdapter } from '@spacegraphjs/adapter';
import type { NodeStatus } from '@spacegraphjs/renderer';
import type { RenderEdge } from '@spacegraphjs/composition';
import { levels } from '@spacegraphjs/composition';
import type { LevelConfig } from 'spacegraphjs/levels';
import type { LayoutConfig } from 'spacegraphjs';

export type BuildLevel = 'overview' | 'execution' | 'detail';

/** The layouts the host can draw. The two summaries are the host's own; the rest are the library's. */
export type HostView = 'ribbon' | 'matrix' | 'lanes' | 'timeline' | 'hierarchy' | 'tree' | 'force';

/** The views in the order the picker shows them: the summaries first, then the geometries. */
export const HOST_VIEWS: readonly HostView[] = [
    'ribbon',
    'matrix',
    'lanes',
    'timeline',
    'hierarchy',
    'tree',
    'force',
];

/** The views with no lane gutter: a summary has rows and columns, and the two free geometries have
 * no lanes at all — a card's place in the tree or the simulation says nothing about its lane. */
export const LANELESS_VIEWS: readonly HostView[] = ['ribbon', 'matrix', 'tree', 'force'];

/**
 * The leaves a tree block holds before it folds to the next row. Two, not the library's default of
 * four: the pipeline's stages each own a row of work, and four leaves per block make the tree wider
 * than the canvas, so the frame shows its beginning and the reader pans the rest.
 */
export const TREE_COLUMNS = 2;
export type BuildStatus = 'queued' | 'running' | 'passed' | 'changed' | 'failed' | 'retried';
export type BuildKind =
    'stage' | 'step' | 'note' | 'tool' | 'artifact' | 'failure' | 'retry' | 'group';
export type BuildLane = 'plan' | 'fetch' | 'compile' | 'test' | 'package' | 'publish';
export type BuildOutcome = 'planned' | 'changed' | 'failed' | 'retried';
export type BuildEdgeKind = 'sequence' | 'evidence' | 'part-of' | 'reads' | 'writes' | 'produces';

export interface BuildNode {
    id: string;
    kind: BuildKind;
    label: string;
    summary?: string;
    data?: Record<string, unknown>;
    status: BuildStatus;
    lane: BuildLane;
    /** The stage the node belongs to; the root belongs to none. */
    stage?: string;
    outcome: BuildOutcome;
    size: readonly [number, number];
    /** Members of this group node; when non-empty the node is a collapsed group. */
    clusterOf?: readonly string[];
}

export interface BuildEdge {
    id: string;
    source: string;
    target: string;
    kind: BuildEdgeKind;
    label?: string;
    confidence: 'explicit' | 'structural' | 'inferred';
}

export interface BuildModel {
    nodes: readonly BuildNode[];
    edges: readonly BuildEdge[];
    /** The root of the pipeline. */
    root: string;
    /** The stages, in order; they are the columns of the summary representations. */
    turns: readonly string[];
}

const LANES: readonly BuildLane[] = ['plan', 'fetch', 'compile', 'test', 'package', 'publish'];

/** The zoom bands the host declares; the controller and the zoom module both read this table. */
export const BANDS = [
    { id: 'overview', min: 0, max: 0.45, label: 'Overview' },
    { id: 'execution', min: 0.45, max: 0.8, label: 'Execution' },
    { id: 'detail', min: 0.8, max: 1, label: 'Detail' },
] as const;

const STAGES: readonly string[] = ['stage:plan', 'stage:build', 'stage:verify', 'stage:ship'];

/** The host's name for each stage; the summary representations caption their rows with it. */
export const STAGE_LABELS: Readonly<Record<string, string>> = {
    'stage:plan': 'Plan',
    'stage:build': 'Build',
    'stage:verify': 'Verify',
    'stage:ship': 'Ship',
};

/** The column of each outcome in the matrix representation. */
export const OUTCOME_INDEX: Record<BuildOutcome, number> = {
    planned: 0,
    changed: 1,
    failed: 2,
    retried: 3,
};

export const OUTCOME_COLUMNS: Readonly<Record<number, string>> = {
    0: 'planned',
    1: 'changed',
    2: 'failed',
    3: 'retried',
};

export const summaryConfig = <Extra extends Record<string, unknown> = Record<string, never>>(
    extra?: Extra,
) => ({
    nodeSizeFn: (node: BuildNode) => node.size,
    cellSize: [200, 64] as const,
    rowKeyFn: (node: BuildNode) => node.stage,
    rowOrderFn: (nodes: readonly BuildNode[]) => [...nodes],
    columnKeyFn: (node: BuildNode) => OUTCOME_INDEX[node.outcome],
    levelFilter: (node: BuildNode) => node.kind !== 'stage',
    ...extra,
});

const CARD: readonly [number, number] = [200, 64];
const BADGE: readonly [number, number] = [200, 44];

function node(
    id: string,
    kind: BuildKind,
    label: string,
    lane: BuildLane,
    stage: string | undefined,
    outcome: BuildOutcome,
    status: BuildStatus,
    summary?: string,
    clusterOf?: readonly string[],
): BuildNode {
    const size = kind === 'failure' || kind === 'retry' ? BADGE : CARD;

    return {
        id,
        kind,
        label,
        lane,
        ...(stage !== undefined ? { stage } : {}),
        outcome,
        status,
        ...(summary !== undefined ? { summary } : {}),
        size,
        ...(clusterOf !== undefined ? { clusterOf } : {}),
    };
}

function edge(
    source: string,
    target: string,
    kind: BuildEdgeKind,
    confidence: BuildEdge['confidence'],
    label?: string,
): BuildEdge {
    return {
        id: `${source}->${target}:${kind}`,
        source,
        target,
        kind,
        confidence,
        ...(label !== undefined ? { label } : {}),
    };
}

/** The pipeline this host draws: scope, build, verify, ship — with one failure and one retry. */
export function buildModel(): BuildModel {
    const nodes: BuildNode[] = [
        node('release', 'stage', 'Release 4.2', 'plan', undefined, 'planned', 'running'),
        node('stage:plan', 'stage', 'Plan', 'plan', 'stage:plan', 'planned', 'passed'),
        node(
            'plan:scope',
            'step',
            'Scope the release',
            'plan',
            'stage:plan',
            'planned',
            'passed',
            '2 hotfixes, 1 feature',
        ),
        node(
            'plan:notes',
            'note',
            'Freeze the branch',
            'plan',
            'stage:plan',
            'planned',
            'passed',
            'no schema change',
        ),
        node('stage:build', 'stage', 'Build', 'compile', 'stage:build', 'changed', 'passed'),
        node(
            'fetch:deps',
            'tool',
            'pnpm install',
            'fetch',
            'stage:build',
            'changed',
            'passed',
            'frozen lockfile',
        ),
        node(
            'build:compile',
            'tool',
            'tsc -b',
            'compile',
            'stage:build',
            'changed',
            'passed',
            '12 packages',
        ),
        node(
            'build:bundle',
            'tool',
            'vite build',
            'compile',
            'stage:build',
            'changed',
            'passed',
            '184 kB gzip',
        ),
        node(
            'build:tarball',
            'artifact',
            'dist/4.2.0.tgz',
            'package',
            'stage:build',
            'changed',
            'passed',
            '2.1 MB',
        ),
        // Group: all build tools
        node(
            'group:build-tools',
            'group',
            'Build Tools',
            'compile',
            'stage:build',
            'changed',
            'passed',
            '4 tools',
            ['fetch:deps', 'build:compile', 'build:bundle', 'build:tarball'],
        ),
        node('stage:verify', 'stage', 'Verify', 'test', 'stage:verify', 'changed', 'failed'),
        node(
            'test:unit',
            'tool',
            'vitest run',
            'test',
            'stage:verify',
            'changed',
            'passed',
            '511 passed',
        ),
        node(
            'test:failure',
            'failure',
            'expected 12 to equal 13',
            'test',
            'stage:verify',
            'failed',
            'failed',
            'billing/totals.test.ts',
        ),
        node(
            'test:retry',
            'retry',
            'retry #1',
            'test',
            'stage:verify',
            'retried',
            'retried',
            'round before summing',
        ),
        node(
            'test:pass',
            'tool',
            'vitest run',
            'test',
            'stage:verify',
            'changed',
            'passed',
            '512 passed',
        ),
        // Group: test tools
        node(
            'group:test-tools',
            'group',
            'Test Tools',
            'test',
            'stage:verify',
            'failed',
            'failed',
            '4 tools',
            ['test:unit', 'test:failure', 'test:retry', 'test:pass'],
        ),
        node('stage:ship', 'stage', 'Ship', 'publish', 'stage:ship', 'changed', 'queued'),
        node(
            'ship:sign',
            'tool',
            'cosign sign',
            'publish',
            'stage:ship',
            'changed',
            'queued',
            'keyless',
        ),
        node(
            'ship:publish',
            'tool',
            'npm publish',
            'publish',
            'stage:ship',
            'changed',
            'queued',
            'dist-tag latest',
        ),
        node(
            'ship:note',
            'note',
            'Awaiting the registry',
            'publish',
            'stage:ship',
            'planned',
            'queued',
        ),
        // Trace demo nodes (compatible with @spacegraphjs/trace types)
        node('turn:1', 'step', 'Turn 1', 'plan', 'stage:plan', 'planned', 'passed'),
        node('phase:1:explore', 'step', 'Explore', 'plan', 'stage:plan', 'planned', 'passed'),
        node('tool:1', 'tool', 'read a.ts', 'fetch', 'stage:build', 'changed', 'passed'),
        node('file:a.ts', 'artifact', 'a.ts', 'package', 'stage:build', 'changed', 'passed'),
        node('phase:1:edit', 'step', 'Edit', 'compile', 'stage:build', 'changed', 'passed'),
        node('tool:2', 'tool', 'edit a.ts', 'compile', 'stage:build', 'changed', 'passed'),
        node('phase:1:verify', 'step', 'Verify', 'test', 'stage:verify', 'changed', 'passed'),
        node('tool:3', 'tool', 'test', 'test', 'stage:verify', 'changed', 'passed'),
        node('result:1', 'artifact', 'tests pass', 'test', 'stage:verify', 'changed', 'passed'),
        node('turn:2', 'step', 'Turn 2', 'plan', 'stage:plan', 'planned', 'passed'),
        node('phase:2:explore', 'step', 'Explore', 'plan', 'stage:plan', 'planned', 'passed'),
        node('tool:4', 'tool', 'read b.ts', 'fetch', 'stage:build', 'changed', 'passed'),
        node('file:b.ts', 'artifact', 'b.ts', 'package', 'stage:build', 'changed', 'passed'),
        node('phase:2:edit', 'step', 'Edit', 'compile', 'stage:build', 'changed', 'passed'),
        node('tool:5', 'tool', 'edit b.ts', 'compile', 'stage:build', 'changed', 'passed'),
        node('tool:6', 'tool', 'edit a.ts', 'compile', 'stage:build', 'changed', 'passed'),
    ];

    const edges: BuildEdge[] = [
        edge('stage:plan', 'release', 'part-of', 'explicit'),
        edge('stage:build', 'release', 'part-of', 'explicit'),
        edge('stage:verify', 'release', 'part-of', 'explicit'),
        edge('stage:ship', 'release', 'part-of', 'explicit'),
        edge('plan:scope', 'stage:plan', 'part-of', 'explicit'),
        edge('plan:notes', 'stage:plan', 'part-of', 'explicit'),
        edge('fetch:deps', 'stage:build', 'part-of', 'explicit'),
        edge('build:compile', 'stage:build', 'part-of', 'explicit'),
        edge('build:bundle', 'stage:build', 'part-of', 'explicit'),
        edge('build:tarball', 'stage:build', 'part-of', 'explicit'),
        edge('group:build-tools', 'stage:build', 'part-of', 'explicit'),
        edge('fetch:deps', 'group:build-tools', 'part-of', 'explicit'),
        edge('build:compile', 'group:build-tools', 'part-of', 'explicit'),
        edge('build:bundle', 'group:build-tools', 'part-of', 'explicit'),
        edge('build:tarball', 'group:build-tools', 'part-of', 'explicit'),
        edge('test:unit', 'stage:verify', 'part-of', 'explicit'),
        edge('test:failure', 'stage:verify', 'part-of', 'explicit'),
        edge('test:retry', 'stage:verify', 'part-of', 'explicit'),
        edge('test:pass', 'stage:verify', 'part-of', 'explicit'),
        edge('group:test-tools', 'stage:verify', 'part-of', 'explicit'),
        edge('test:unit', 'group:test-tools', 'part-of', 'explicit'),
        edge('test:failure', 'group:test-tools', 'part-of', 'explicit'),
        edge('test:retry', 'group:test-tools', 'part-of', 'explicit'),
        edge('test:pass', 'group:test-tools', 'part-of', 'explicit'),
        edge('ship:sign', 'stage:ship', 'part-of', 'explicit'),
        edge('ship:publish', 'stage:ship', 'part-of', 'explicit'),
        edge('ship:note', 'stage:ship', 'part-of', 'explicit'),
        edge('release', 'stage:plan', 'sequence', 'explicit'),
        edge('stage:plan', 'stage:build', 'sequence', 'explicit'),
        edge('stage:build', 'stage:verify', 'sequence', 'explicit'),
        edge('stage:verify', 'stage:ship', 'sequence', 'explicit'),
        edge('plan:scope', 'fetch:deps', 'sequence', 'explicit'),
        edge('fetch:deps', 'build:compile', 'sequence', 'explicit'),
        edge('build:compile', 'build:bundle', 'sequence', 'explicit'),
        edge('build:bundle', 'build:tarball', 'sequence', 'explicit'),
        edge('build:compile', 'test:unit', 'sequence', 'explicit'),
        edge('test:unit', 'test:failure', 'sequence', 'explicit'),
        edge('test:retry', 'test:pass', 'sequence', 'explicit'),
        edge('test:pass', 'ship:sign', 'sequence', 'explicit'),
        edge('ship:sign', 'ship:publish', 'sequence', 'explicit'),
        edge('ship:publish', 'ship:note', 'sequence', 'explicit'),
        edge('test:failure', 'test:retry', 'evidence', 'structural', 'evidence'),
        // Trace demo edges
        edge('turn:1', 'release', 'part-of', 'explicit'),
        edge('phase:1:explore', 'turn:1', 'part-of', 'explicit'),
        edge('tool:1', 'phase:1:explore', 'part-of', 'explicit'),
        edge('phase:1:edit', 'turn:1', 'part-of', 'explicit'),
        edge('tool:2', 'phase:1:edit', 'part-of', 'explicit'),
        edge('phase:1:verify', 'turn:1', 'part-of', 'explicit'),
        edge('tool:3', 'phase:1:verify', 'part-of', 'explicit'),
        edge('result:1', 'phase:1:verify', 'part-of', 'explicit'),
        edge('turn:2', 'release', 'part-of', 'explicit'),
        edge('phase:2:explore', 'turn:2', 'part-of', 'explicit'),
        edge('tool:4', 'phase:2:explore', 'part-of', 'explicit'),
        edge('phase:2:edit', 'turn:2', 'part-of', 'explicit'),
        edge('tool:5', 'phase:2:edit', 'part-of', 'explicit'),
        edge('tool:6', 'phase:2:edit', 'part-of', 'explicit'),
        edge('tool:1', 'file:a.ts', 'reads', 'explicit'),
        edge('tool:4', 'file:b.ts', 'reads', 'explicit'),
        edge('tool:2', 'file:a.ts', 'writes', 'explicit'),
        edge('tool:5', 'file:b.ts', 'writes', 'explicit'),
        edge('tool:6', 'file:a.ts', 'writes', 'explicit'),
        edge('tool:3', 'result:1', 'produces', 'explicit'),
        edge('tool:1', 'tool:2', 'sequence', 'explicit'),
        edge('tool:2', 'tool:3', 'sequence', 'explicit'),
        edge('tool:4', 'tool:5', 'sequence', 'explicit'),
        edge('tool:5', 'tool:6', 'sequence', 'explicit'),
    ];

    return { nodes, edges, root: 'release', turns: STAGES };
}

/** The host's level table: which kinds and edge kinds exist at which level, and what each may spend. */
export const LEVELS: levels.LevelConfig<
    BuildLevel,
    BuildKind,
    BuildEdgeKind,
    BuildNode,
    BuildEdge
> = {
    levelRank: { overview: 0, execution: 1, detail: 2 },
    kindMinLevel: {
        stage: 'overview',
        step: 'overview',
        note: 'overview',
        tool: 'execution',
        artifact: 'execution',
        failure: 'detail',
        retry: 'detail',
        group: 'detail',
    },
    edgeMinLevel: {
        sequence: 'execution',
        evidence: 'detail',
        'part-of': 'overview',
        reads: 'detail',
        writes: 'detail',
        produces: 'detail',
    },
    domBudget: { overview: 6, execution: 14, detail: 20 },
    isClusterExpanded: (level) => level !== 'overview',
};

/** The parent of a node: the `part-of` edge that names it. The tree hangs a node under its parent. */
function parentOf(model: BuildModel, id: string): string | undefined {
    return model.edges.find((edge) => edge.kind === 'part-of' && edge.source === id)?.target;
}

/**
 * The nodes the force layout pulls a node towards: the structure around it — what it belongs to and
 * what came before it. A link is a claim about the pipeline's shape, not about cause, so the
 * evidence edge stays out of it.
 */
function structureLinks(model: BuildModel, id: string): readonly string[] {
    return model.edges.flatMap((edge) => {
        if (edge.kind === 'evidence') return [];
        if (edge.source === id) return [edge.target];
        if (edge.target === id) return [edge.source];
        return [];
    });
}

/** The host's lane names and the box each node occupies. */
export const LAYOUT_CONFIG = {
    nodeSizeFn: (node: BuildNode) => node.size,
    laneList: LANES,
    laneOfFn: (node: BuildNode) => node.lane,
    depthMap: { stage: 0, step: 1, note: 1, tool: 1, artifact: 2, failure: 2, retry: 2 },
    turnIdFn: (node: BuildNode) => node.stage,
    parentOfFn: (model: BuildModel, node: BuildNode) => parentOf(model, node.id),
    forceLinksFn: (model: BuildModel, node: BuildNode) => structureLinks(model, node.id),
    geometry: { standardSize: CARD, indentStep: 120, depthLevels: 3, padding: 24 },
};

const STATUS: Record<BuildStatus, NodeStatus> = {
    queued: 'pending',
    running: 'running',
    passed: 'success',
    changed: 'success',
    failed: 'error',
    retried: 'warning',
};

/** The host's card markup. The library escapes the text that reaches it. */
function cardMarkup(node: BuildNode): string {
    const body = node.summary ?? node.outcome;

    return (
        `<div class="card" data-kind="${node.kind}" data-status="${node.status}">` +
        `<b>${escapeHtml(node.label)}</b><span>${escapeHtml(body)}</span></div>`
    );
}

/** The host's adapter: its own kinds, statuses, chrome and edge mapping. */
export class BuildAdapter extends ModelAdapter<BuildNode, BuildEdge, BuildLevel, BuildModel> {
    nodeShape(node: BuildNode): 'panel' | 'card' | 'badge' {
        if (node.kind === 'stage') return 'panel';
        if (node.kind === 'failure' || node.kind === 'retry') return 'badge';
        return 'card';
    }

    nodeStatus(node: BuildNode): NodeStatus {
        return STATUS[node.status];
    }

    isStructuralKind(kind: BuildKind): boolean {
        return kind === 'stage';
    }

    nodeData(node: BuildNode, _level: BuildLevel, _dimmed: boolean): Record<string, unknown> {
        return { stage: node.stage ?? '', outcome: node.outcome };
    }

    toRenderEdge(edge: BuildEdge, _level: BuildLevel): RenderEdge {
        return {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            kind: edge.kind,
            ...(edge.label !== undefined ? { label: edge.label } : {}),
            confidence: edge.confidence,
            directed: true,
        };
    }
}

/** The adapter configuration: the host's level rules, its budget, its neighbours and its chrome. */
export function adapterConfig(placed: () => ReadonlySet<string>) {
    return {
        nodeFilter: (model: BuildModel, level: BuildLevel) =>
            levels.Levels.nodesAtLevel(model, level, LEVELS).filter((node) =>
                placed().has(node.id),
            ),
        edgeFilter: (model: BuildModel, level: BuildLevel, focus: string | undefined) =>
            levels.Levels.edgesAtLevel(model, level, focus, LEVELS).filter(
                (edge: BuildEdge) => placed().has(edge.source) && placed().has(edge.target),
            ),
        cardBudget: (level: BuildLevel) => levels.Levels.domBudget(level, LEVELS),
        neighbors: (model: BuildModel, id: string) =>
            model.edges.flatMap((edge) =>
                edge.source === id ? [edge.target] : edge.target === id ? [edge.source] : [],
            ),
        renderCardTemplate: cardMarkup,
        isClusterExpanded: (level: BuildLevel) => LEVELS.isClusterExpanded(level),
        nodeSizeFn: (node: BuildNode) => node.size,
        geometry: {
            panelSize: [200, 64, 0] as [number, number, number],
            chipSize: [200, 44, 0] as [number, number, number],
            laneLabelSize: [120, 24, 0] as [number, number, number],
            axisLabelSize: [120, 24, 0] as [number, number, number],
        },
    };
}

/** The host's own searchable fields: a label, a summary, a lane and an outcome. */
export function searchableFields(node: BuildNode): readonly string[] {
    return [node.label, node.summary ?? '', node.lane, node.outcome];
}
