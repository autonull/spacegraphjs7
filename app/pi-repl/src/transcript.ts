import { foldKernelOps, type Kernel, type KernelOp } from '@spacegraphjs/kernel';
import type { TerminalLine } from 'spacegraphjs/terminal';

/** Shared transcript projection and persistence helpers for the main and hybrid entries. */
export type FoldableTab = { ops: KernelOp[]; kernel: Kernel };

export const TRANSCRIPT_KINDS = new Set(['message', 'state', 'action', 'boundary']);

export const EXPANDED_KEY = 'pi-repl:expanded-lines';

export const STATE_KEY = 'pi-repl:state-v1';

export type Checkpoint = {
    readonly id: string;
    readonly label: string;
    readonly tabId: string;
    readonly seq: number;
    readonly at: number;
};

export const str = (value: unknown): string => (typeof value === 'string' ? value : '');

export const esc = (value: string): string =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

export const dataOf = (node: Kernel['nodes'][number]): Readonly<Record<string, unknown>> =>
    (node.data ?? {}) as Readonly<Record<string, unknown>>;

export const attachedOf = (kernel: Kernel, id: string): Kernel['nodes'] => {
    const byID = new Map(kernel.nodes.map((node) => [node.id, node] as const));
    const out: Array<Kernel['nodes'][number]> = [];
    const seen = new Set<string>([id]);
    for (const edge of kernel.edges) {
        const otherID =
            edge.source === id ? edge.target : edge.target === id ? edge.source : undefined;
        if (!otherID || seen.has(otherID)) continue;
        const other = byID.get(otherID);
        if (!other || other.kind === 'conversation' || other.kind === 'run') continue;
        if (edge.kind === 'orders' && other.kind !== 'action') continue;
        seen.add(otherID);
        out.push(other);
    }
    return out;
};

export const toLine = (node: Kernel['nodes'][number]): TerminalLine => {
    const data = dataOf(node);
    return {
        id: node.id,
        kind: node.kind,
        status: str(data['status']) || 'complete',
        label: node.label ?? node.id,
        text: str(data['text']) || node.label || node.id,
        role: str(data['role']) || undefined,
    };
};

export const transcriptLines = (kernel: Kernel): Kernel['nodes'] => {
    const lines = kernel.nodes.filter((node) => TRANSCRIPT_KINDS.has(node.kind));
    const next = new Map<string, string>();
    for (const edge of kernel.edges)
        if (edge.kind === 'orders' && !next.has(edge.source)) next.set(edge.source, edge.target);
    const byID = new Map(lines.map((node) => [node.id, node] as const));
    const head = kernel.nodes.find((node) => node.kind === 'conversation');
    const ordered: Array<Kernel['nodes'][number]> = [];
    const seen = new Set<string>();
    let cursor = head ? next.get(head.id) : undefined;
    while (cursor && byID.has(cursor) && !seen.has(cursor)) {
        ordered.push(byID.get(cursor)!);
        seen.add(cursor);
        cursor = next.get(cursor);
    }
    for (const line of lines) if (!seen.has(line.id)) ordered.push(line);
    return ordered;
};

export const loadJSON = <T>(key: string, fallback: T): T => {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
        return parsed === null ? fallback : (parsed as T);
    } catch {
        return fallback;
    }
};

export const saveJSON = (key: string, value: unknown): void => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Session-only then; the fold still applies.
    }
};

export const refold = (tab: FoldableTab): void => {
    tab.kernel = foldKernelOps(tab.ops);
};
