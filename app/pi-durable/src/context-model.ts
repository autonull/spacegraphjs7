import { failureAttention, type AgentView } from '@spacegraphjs/agent';
import { buildTurnRenderModel, turnGraphModel } from '@spacegraphjs/turn-map/turnMap';
import type { GraphViewData } from '@spacegraphjs/shared';

const LIMIT = 7;

export type TurnContext = {
    readonly turnID: string;
    readonly nodes: number;
    readonly edges: number;
    readonly labels: readonly string[];
    readonly attention: { readonly tone: string; readonly count: number };
    readonly model: ReturnType<typeof buildTurnRenderModel>;
};

/** One read model of what a turn could see: the turn neighbourhood, its labels and attention. */
export const turnContext = (view: GraphViewData, turnID?: string): TurnContext | undefined => {
    const id =
        turnID ??
        (view as AgentView).activeTurn ??
        view.turns?.[0] ??
        view.nodes.find((node) => node.kind === 'message')?.id;
    if (!id) return undefined;
    const scoped = turnGraphModel(view, id, LIMIT);
    if (!scoped.nodes.length) return undefined;
    const attention = failureAttention(view as AgentView);
    return {
        turnID: id,
        nodes: scoped.nodes.length,
        edges: scoped.edges.length,
        labels: scoped.nodes.slice(0, LIMIT).map((node) => node.label),
        attention: { tone: attention.tone, count: attention.count },
        model: buildTurnRenderModel(view, id, { limit: LIMIT }),
    };
};
