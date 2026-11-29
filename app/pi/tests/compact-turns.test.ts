import { describe, expect, it } from 'vitest';
import type { GraphNode, GraphViewData } from '@spacegraphjs/shared';
import { compactTurns } from '../src/compact-turns';

const node = (id: string, kind: string, data: Record<string, unknown>): GraphNode => ({
    id,
    label: `${kind} ${id}`,
    kind,
    status: 'complete',
    data,
});

const view: GraphViewData = {
    nodes: [
        node('u1:q', 'message', { unitId: 'u1', role: 'user', text: 'Find auth' }),
        node('u1:t', 'tool', { unitId: 'u1' }),
        node('u1:a', 'message', {
            unitId: 'u1',
            role: 'assistant',
            text: 'Done',
            thinking: 'check files',
        }),
        node('u2:q', 'message', { unitId: 'u2', role: 'user', text: 'Summarise' }),
        node('u2:a', 'message', { unitId: 'u2', role: 'assistant', text: 'Two lines' }),
        node('run', 'run', { unitId: 'u1' }),
    ],
    edges: [],
};

describe('compact turns', () => {
    it('groups one unit into prompt, tool summary, answer and thinking', () => {
        const turns = compactTurns(view);
        expect(turns.map((turn) => turn.id)).toEqual(['u1', 'u2']);
        expect(turns[0]).toMatchObject({
            prompt: 'Find auth',
            answer: 'Done',
            tools: ['tool u1:t'],
            thinking: 'check files',
            nodeIDs: ['u1:q', 'u1:t', 'u1:a'],
        });
        expect(turns[1]).toMatchObject({
            prompt: 'Summarise',
            answer: 'Two lines',
            tools: [],
            thinking: undefined,
        });
    });

    it('does not mutate the source view', () => {
        const before = view.nodes.length;
        compactTurns(view);
        expect(view.nodes).toHaveLength(before);
    });
});
