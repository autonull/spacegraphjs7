import { describe, expect, it } from 'vitest';
import type { GraphEdge, GraphNode, GraphViewData } from '@spacegraphjs/shared';
import { turnContext } from '../src/context-model';

const node = (id: string, kind: string, data: Record<string, unknown>): GraphNode => ({
    id,
    label: `${kind} ${id}`,
    kind,
    status: 'complete',
    data,
});
const edge = (id: string, source: string, target: string, kind: string): GraphEdge => ({
    id,
    source,
    target,
    kind,
});

const view: GraphViewData = {
    nodes: [
        node('turn', 'unit', { role: 'unit' }),
        node('q', 'message', { role: 'user' }),
        node('tool', 'action', { role: 'tool' }),
        node('far', 'message', { role: 'user' }),
    ],
    edges: [edge('e1', 'turn', 'q', 'contains'), edge('e2', 'q', 'tool', 'orders')],
    turns: ['turn'],
    activeTurn: 'turn',
};

describe('turn context', () => {
    it('projects the neighbourhood of the active turn', () => {
        const context = turnContext(view);
        expect(context).toBeDefined();
        expect(context!.turnID).toBe('turn');
        expect(context!.nodes).toBe(3);
        expect(context!.edges).toBe(2);
        expect(context!.labels).toContain('message q');
        expect(context!.labels).not.toContain('message far');
        expect(context!.attention).toEqual({ tone: 'none', count: 0 });
        expect(context!.model.nodes.map((entry) => entry.id)).toHaveLength(3);
    });

    it('returns undefined for an unknown turn and accepts an explicit id', () => {
        expect(turnContext(view, 'missing')).toBeUndefined();
        expect(turnContext(view, 'q')?.turnID).toBe('q');
    });
});
