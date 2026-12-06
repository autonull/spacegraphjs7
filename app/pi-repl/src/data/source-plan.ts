import { foldKernelOps, type Kernel, type KernelOp } from '@spacegraphjs/kernel';
import {
    buildSourceView,
    downstream,
    roleOf,
    snapshotOps,
    upstream,
    why,
    type SourceSnapshot,
    type SourceView,
} from '@spacegraphjs/source';
import type { Band } from './profile';

/** A small build-time scan fixture; the full snapshot is fetched, never shipped in the bundle. */
export const sourceFixture: SourceSnapshot = {
    id: 'pi-durable',
    label: 'Pi Durable source',
    files: [
        {
            id: 'src/translator',
            path: 'app/pi-durable/src/translator.ts',
            packageId: 'pi-durable',
            symbols: [
                {
                    name: 'translateTasks',
                    kind: 'function',
                    fileId: 'src/translator',
                    line: 217,
                    signature: 'export const translateTasks = (id, tasks): readonly KernelOp[]',
                    doc: 'Project durable task facts into stable, idempotent ops.',
                    grain: 'export const translateTasks = (id, tasks): readonly KernelOp[] =>\n    tasks.flatMap((task) => translateTask(id, task));',
                    references: ['src/server:answerFor'],
                },
                {
                    name: 'DurableTask',
                    kind: 'type',
                    fileId: 'src/translator',
                    line: 26,
                    signature: 'export type DurableTask = { id; kind; owner; state }',
                    doc: 'A committed durable task fact.',
                    grain: 'export type DurableTask = {\n    id: string;\n    kind: string;\n    owner: string;\n    state: string;\n};',
                },
            ],
            imports: [
                {
                    specifier: './server',
                    fileId: 'src/server',
                    names: ['answerFor'],
                    kind: 'import',
                },
            ],
            grain: 'import { answerFor } from "./server";\n/** Projects durable tasks into committed ops. */',
        },
        {
            id: 'src/server',
            path: 'app/pi-durable/src/server.ts',
            packageId: 'pi-durable',
            symbols: [
                {
                    name: 'answerFor',
                    kind: 'function',
                    fileId: 'src/server',
                    line: 203,
                    signature: 'function answerFor(text: string): string',
                    doc: 'Deterministic faux answer used by the server and workers.',
                    grain: 'function answerFor(text: string): string {\n    return /capital of france/i.test(text) ? "Paris." : "Durable facts.";\n}',
                },
            ],
            imports: [],
        },
        {
            id: 'tests/translator.test',
            path: 'app/pi-durable/tests/translator.test.ts',
            packageId: 'pi-durable',
            symbols: [],
            imports: [
                {
                    specifier: '../src/translator',
                    fileId: 'src/translator',
                    names: ['translateTasks'],
                    kind: 'import',
                },
            ],
        },
    ],
};

export const sourceOps = (snapshot: SourceSnapshot = sourceFixture): readonly KernelOp[] =>
    snapshotOps(snapshot);

/** Only joins the snapshot or a committed node already records; no cause is inferred from prose. */
export const sourceJoins = (kernel: Pick<Kernel, 'nodes' | 'edges'>): readonly KernelOp[] => {
    const files = kernel.nodes.filter((node) => roleOf(node) === 'file');
    const byPath = new Map(files.map((node) => [String(node.data?.['path']), node.id]));
    const joins: KernelOp[] = [];
    for (const node of kernel.nodes) {
        const isToolResult = node.kind === 'action' || node.data?.['doc'] === 'pi.error';
        if (!isToolResult) continue;
        const path = node.data?.['path'];
        if (typeof path !== 'string') continue;
        const target = byPath.get(path);
        if (!target || target === node.id) continue;
        const relation = node.data?.['doc'] === 'pi.error' ? 'error-path' : 'tool-write';
        joins.push({
            op: 'add-edge',
            edge: {
                id: `${relation}:${node.id}:${target}`,
                kind: relation === 'error-path' ? 'references' : 'writes',
                source: node.id,
                target,
                data: { relation },
            },
        });
    }
    for (const edge of kernel.edges) {
        if (edge.kind !== 'imports') continue;
        const source = kernel.nodes.find((node) => node.id === edge.source);
        const path = String(source?.data?.['path'] ?? '');
        if (!/\.test\.|[/\\]tests?[/\\]/.test(path)) continue;
        joins.push({
            op: 'add-edge',
            edge: {
                id: `test-adjacency:${edge.source}:${edge.target}`,
                kind: 'references',
                source: edge.source,
                target: edge.target,
                data: { relation: 'test-adjacency' },
            },
        });
    }
    return joins;
};

export const sourceView = (kernel: Pick<Kernel, 'nodes' | 'edges'>): SourceView =>
    buildSourceView(foldKernelOps([...sourceOps(), ...sourceJoins(kernel)]), sourceFixture.id);

const SYMBOL_BANDS: Readonly<Record<Band, readonly string[]>> = {
    dot: ['package'],
    chip: ['file'],
    card: ['class', 'function', 'interface', 'type', 'const', 'enum', 'namespace'],
    panel: ['class', 'function', 'interface', 'type', 'const', 'enum', 'namespace'],
    monument: ['class', 'function', 'interface', 'type', 'const', 'enum', 'namespace'],
};

/** Zoom discloses packages, files, symbols then signatures; it never hides a committed fact. */
export const sourceAt = (view: SourceView, band: Band): SourceView['nodes'] =>
    view.nodes.filter((node) => SYMBOL_BANDS[band].includes(roleOf(node)));

export type SourceExplanation = {
    readonly why: readonly string[];
    readonly upstream: readonly string[];
    readonly downstream: readonly string[];
    /** Containment is structural context, not a dependency; keep it captioned apart. */
    readonly containment: readonly string[];
};

export const sourceExplain = (view: SourceView, id: string): SourceExplanation => ({
    why: [...why(view, id).answerIds],
    upstream: [...upstream(view, id).answerIds],
    downstream: [...downstream(view, id).answerIds],
    containment: view.edges
        .filter((edge) => edge.kind === 'contains' && (edge.source === id || edge.target === id))
        .map((edge) => (edge.source === id ? edge.target : edge.source)),
});

/** The symbol body is escaped by the host; this returns only committed signature and doc text. */
export const sourceText = (view: SourceView, id: string): string => {
    const node = view.nodes.find((candidate) => candidate.id === id);
    const data = node?.data as Record<string, unknown> | undefined;
    return [
        String(data?.['signature'] ?? ''),
        String(data?.['doc'] ?? ''),
        typeof data?.['grain'] === 'string' ? String(data['grain']) : '',
    ]
        .filter(Boolean)
        .join('\n');
};
