import type { GraphNode, GraphViewData } from '@spacegraphjs/shared';

const TRANSCRIPT_KINDS = new Set(['message', 'tool', 'read-tool', 'artifact', 'approval', 'error']);
const TOOL_KINDS = new Set(['tool', 'read-tool']);

export type CompactTurn = {
    readonly id: string;
    readonly prompt: string;
    readonly answer: string;
    readonly tools: readonly string[];
    readonly thinking: string | undefined;
    readonly nodeIDs: readonly string[];
};

const textOf = (node: GraphNode): string =>
    String(node.data?.fullLabel ?? node.data?.text ?? node.summary ?? node.label ?? '');

/** Groups one unit's transcript facts into the last prompt, tool summary and final answer. */
export const compactTurns = (view: GraphViewData): readonly CompactTurn[] => {
    const units = new Map<string, GraphNode[]>();
    for (const node of view.nodes) {
        if (!TRANSCRIPT_KINDS.has(node.kind)) continue;
        const id = String(node.data?.unitId ?? node.id);
        units.set(id, [...(units.get(id) ?? []), node]);
    }
    return [...units].map(([id, nodes]) => {
        const messages = nodes.filter((node) => node.kind === 'message');
        const prompt = messages.find((node) => node.data?.role === 'user');
        const answer = [...messages].reverse().find((node) => node.data?.role === 'assistant');
        return {
            id,
            prompt: prompt ? textOf(prompt) : '',
            answer: answer ? textOf(answer) : '',
            tools: nodes.filter((node) => TOOL_KINDS.has(node.kind)).map((node) => textOf(node)),
            thinking: nodes
                .map((node) => node.data?.['thinking'])
                .find((value): value is string => typeof value === 'string'),
            nodeIDs: nodes.map((node) => node.id),
        };
    });
};
