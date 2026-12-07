import type { GraphNode } from '@spacegraphjs/shared';

/** Search function signature for custom ranking. */
export type SearchTextFn = (node: GraphNode) => string[];

// Search runs per keystroke over the same model; stringifying an input object again per query is
// the hot cost. View models are rebuilt on fold, so an unchanged input identity means unchanged
// text — cache by identity and let unreachable inputs be collected with their nodes.
const inputTextCache = new WeakMap<object, string>();

/** The stringified `data.input` of a node, cached by input identity; undefined when there is none. */
export const stringifiedInput = (node: GraphNode): string | undefined => {
    const input = node.data?.input;
    if (!input) return undefined;
    if (typeof input !== 'object') return JSON.stringify(input);
    const cached = inputTextCache.get(input);
    if (cached !== undefined) return cached;
    const text = JSON.stringify(input);
    inputTextCache.set(input, text);
    return text;
};

/** Default search text extractor: label, summary and the common data fields. */
export const defaultSearchText: SearchTextFn = (node: GraphNode) =>
    [
        node.label,
        node.summary,
        node.data?.name as string | undefined,
        node.data?.path as string | undefined,
        node.data?.command as string | undefined,
        stringifiedInput(node),
    ].filter((value): value is string => !!value);
