import type { Kernel, Node } from '@spacegraphjs/kernel';
import type { RenderEdge, RenderModel, RenderNode } from '@spacegraphjs/renderer';
import { scaleAtFractal } from './scale';

export type FractalGroup = {
    readonly id: string;
    readonly parent?: string;
    readonly members: readonly string[];
    readonly depth: number;
    readonly lodThreshold: number;
};

export type FractalModel = {
    readonly model: RenderModel;
    readonly groups: readonly FractalGroup[];
    readonly bands: ReadonlyMap<string, string>;
};
export type FractalDetail = {
    readonly id: string;
    readonly label: string;
    readonly kind: string;
    readonly status: string;
    readonly links: readonly { readonly id: string; readonly kind: string }[];
    readonly grain?: string;
};
const escapeHTML = (value: string): string => value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));
/** Facts only: a detail card never infers a relation or reads a file at runtime. */
export const fractalDetail = (kernel: Kernel, id: string): FractalDetail | undefined => {
    const node = kernel.nodes.find((candidate) => candidate.id === id);
    if (!node) return undefined;
    const data = node.data as Readonly<Record<string, unknown>> | undefined;
    const text = (key: string): string => (typeof data?.[key] === 'string' ? String(data[key]) : '');
    return {
        id: node.id,
        label: node.label,
        kind: node.kind,
        status: text('status') || 'committed',
        links: kernel.edges
            .filter((edge) => edge.source === id || edge.target === id)
            .map((edge) => ({
                id: edge.source === id ? edge.target : edge.source,
                kind: edge.kind,
            })),
        ...(text('grain') ? { grain: text('grain') } : {}),
    };
};
export const fractalDetailHTML = (detail: FractalDetail | undefined): string => {
    if (!detail) return '<p class="fractal-empty">Select a node to inspect its committed facts.</p>';
    const links = detail.links.length
        ? `<ul>${detail.links.map((link) =>
            `<li><b>${escapeHTML(link.kind)}</b> <code>${escapeHTML(link.id)}</code></li>`).join('')}</ul>`
        : '<p>no recorded links</p>';
    return `<header><b>${escapeHTML(detail.label)}</b> <small>${escapeHTML(detail.kind)}</small></header>
        <div>${escapeHTML(detail.status)} · <code>${escapeHTML(detail.id)}</code></div>
        ${links}${detail.grain ? `<pre>${escapeHTML(detail.grain)}</pre>` : ''}`;
};

const CONTAINMENT = new Set(['contains', 'owns']);

const numberAt = (
    data: Readonly<Record<string, unknown>> | undefined,
    key: string,
): number | undefined => {
    const value = data?.[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};

const tripleAt = (
    data: Readonly<Record<string, unknown>> | undefined,
    key: string,
): [number, number, number] | undefined => {
    const value = data?.[key];
    if (!Array.isArray(value) || value.length < 3) return undefined;
    if (!value.every((part) => typeof part === 'number' && Number.isFinite(part))) return undefined;
    return [value[0] as number, value[1] as number, value[2] as number];
};

const positionOf = (node: Node): [number, number, number] => {
    const declared = tripleAt(node.data, 'position');
    if (declared) return declared;
    const [x, y, z] = ['x', 'y', 'z'].map((key) => numberAt(node.data, key));
    return [x ?? 0, y ?? 0, z ?? 0];
};

const sizeOf = (node: Node): [number, number, number] | undefined => tripleAt(node.data, 'size');

/** One fold per conversation: only recorded `contains`/`owns` edges become nesting. */
export const fractalModel = (kernel: Kernel, snapshotID?: string): FractalModel => {
    const scoped = (id: string): string => (snapshotID ? `${snapshotID}:${id}` : id);
    const byID = new Map(kernel.nodes.map((node) => [node.id, node]));
    const order = new Map(kernel.nodes.map((node, index) => [node.id, index]));
    const parents = new Map<string, string>();

    for (const edge of kernel.edges) {
        if (!CONTAINMENT.has(edge.kind)) continue;
        if (!byID.has(edge.source) || !byID.has(edge.target) || edge.source === edge.target)
            continue;
        if (parents.has(edge.target)) continue;
        let ancestor = edge.source;
        let cyclic = false;
        while (parents.has(ancestor)) {
            ancestor = parents.get(ancestor)!;
            if (ancestor === edge.target) {
                cyclic = true;
                break;
            }
        }
        if (!cyclic) parents.set(edge.target, edge.source);
    }

    const members = new Map<string, string[]>();
    for (const [child, parent] of parents) {
        const list = members.get(parent) ?? [];
        list.push(child);
        members.set(parent, list);
    }
    for (const list of members.values()) {
        list.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    }

    const depths = new Map<string, number>();
    const depthOf = (id: string): number => {
        const cached = depths.get(id);
        if (cached !== undefined) return cached;
        const parent = parents.get(id);
        const depth = parent === undefined ? 0 : depthOf(parent) + 1;
        depths.set(id, depth);
        return depth;
    };

    const thresholds = new Map<string, number>();
    const thresholdOf = (node: Node): number => {
        const cached = thresholds.get(node.id);
        if (cached !== undefined) return cached;
        const parentID = parents.get(node.id);
        const parent = parentID === undefined ? undefined : byID.get(parentID);
        const threshold = numberAt(node.data, 'lodThreshold') ?? (parent ? thresholdOf(parent) : 0);
        thresholds.set(node.id, threshold);
        return threshold;
    };

    const bands = new Map<string, string>();
    const nodes: RenderNode[] = kernel.nodes.map((node) => {
        const children = members.get(node.id) ?? [];
        const threshold = thresholdOf(node);
        const size = sizeOf(node);
        const parent = parents.get(node.id);
        const id = scoped(node.id);
        bands.set(id, scaleAtFractal(threshold).band);
        return {
            id,
            kind: node.kind,
            label: node.label,
            position: positionOf(node),
            ...(size ? { size } : {}),
            ...(children.length > 0 ? { shape: 'group' as const } : {}),
            ...(parent === undefined ? {} : { parent: scoped(parent) }),
            data: { ...node.data, lodThreshold: threshold },
            visible: true,
            interactive: true,
        };
    });

    const edges: RenderEdge[] = kernel.edges
        .filter((edge) => byID.has(edge.source) && byID.has(edge.target))
        .map((edge) => ({
            id: scoped(`edge:${edge.id}`),
            source: scoped(edge.source),
            target: scoped(edge.target),
            kind: edge.kind,
            confidence: 'explicit',
            ...(edge.data ? { data: { ...edge.data } } : {}),
            visible: !CONTAINMENT.has(edge.kind),
        }));

    const groups: FractalGroup[] = kernel.nodes
        .filter((node) => (members.get(node.id)?.length ?? 0) > 0)
        .map((node) => {
            const parent = parents.get(node.id);
            return {
                id: scoped(node.id),
                ...(parent === undefined ? {} : { parent: scoped(parent) }),
                members: members.get(node.id)!.map(scoped),
                depth: depthOf(node.id),
                lodThreshold: thresholdOf(node),
            };
        });

    return { model: { nodes, edges }, groups, bands };
};
