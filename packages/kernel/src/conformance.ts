import { foldKernelOps } from './domain';
import type { Kernel } from './kernel';
import type { KernelOp } from './session';

export type ConformanceIssue = {
    readonly invariant: string;
    readonly message: string;
    readonly id?: string;
};

export type ConformanceRule = (kernel: Kernel) => readonly ConformanceIssue[];

export type ConformanceResult = {
    readonly ok: boolean;
    readonly issues: readonly ConformanceIssue[];
};

export const danglingEdgesRule: ConformanceRule = (kernel) =>
    kernel.diagnostics().danglingEdges.map((id) => ({
        invariant: 'no-dangling-edges',
        message: `Edge ${id} references a missing node`,
        id,
    }));

export const duplicateIDsRule: ConformanceRule = (kernel) => {
    const diagnostics = kernel.diagnostics();
    return [
        ...diagnostics.duplicateNodes.map((id) => ({
            invariant: 'unique-node-ids',
            message: `Node ${id} is duplicated`,
            id,
        })),
        ...diagnostics.duplicateEdges.map((id) => ({
            invariant: 'unique-edge-ids',
            message: `Edge ${id} is duplicated`,
            id,
        })),
    ];
};

export const hyperedgeNodesRule: ConformanceRule = (kernel) =>
    kernel.diagnostics().hyperedgeMissingNodes.map(({ hyperedge, node }) => ({
        invariant: 'hyperedge-nodes-exist',
        message: `Hyperedge ${hyperedge} references missing node ${node}`,
        id: hyperedge,
    }));

export const defaultConformanceRules: readonly ConformanceRule[] = [
    danglingEdgesRule,
    duplicateIDsRule,
    hyperedgeNodesRule,
];

export const runConformance = (
    kernel: Kernel,
    rules: readonly ConformanceRule[] = defaultConformanceRules,
): ConformanceResult => {
    const issues = rules.flatMap((rule) => rule(kernel));
    return { ok: issues.length === 0, issues };
};

export type MapperConformanceCase = {
    readonly name: string;
    readonly check: () => void;
};

export type MapperConformanceInput<Event> = {
    readonly makeMapper: () => { map(event: Event): readonly KernelOp[] };
    readonly events: () => readonly Event[];
    /** Relation kinds allowed to point at symbols outside the fixture, e.g. cross-package links. */
    readonly openEdgeKinds?: readonly string[];
};

/** The contract every event-to-op mapper shares, independent of its domain vocabulary. */
export const mapperConformance = <Event>(
    input: MapperConformanceInput<Event>,
): readonly MapperConformanceCase[] => {
    const ops = (): readonly KernelOp[] => {
        const mapper = input.makeMapper();
        return input.events().flatMap((event) => mapper.map(event));
    };
    return [
        {
            name: 'is deterministic for a fixed event stream',
            check: () => {
                if (JSON.stringify(ops()) !== JSON.stringify(ops()))
                    throw new Error('mapper output changed between two identical streams');
            },
        },
        {
            name: 'has no unexpected dangling edges',
            check: () => {
                const allowed = new Set(input.openEdgeKinds ?? []);
                for (const issue of danglingEdgesRule(foldKernelOps(ops()))) {
                    if (!allowed.has(issue.id?.split(':')[0] ?? '')) throw new Error(issue.message);
                }
            },
        },
    ];
};
