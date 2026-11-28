import { describe, expect, it } from 'vitest';
import { scopeFromSelection } from 'spacegraphjs/layout';

const model = {
    nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
    ],
};

describe('scopeFromSelection', () => {
    it('keeps selected ids and separates boundary from internal edges', () => {
        const scope = scopeFromSelection(model, ['a', 'b']);
        expect(scope.ids).toEqual(['a', 'b']);
        expect(scope.nodes.map((node) => node.id)).toEqual(['a', 'b']);
        expect(scope.internalEdges).toEqual([{ source: 'a', target: 'b' }]);
        expect(scope.edges).toHaveLength(2);
    });

    it('returns empty sets for an unknown selection without changing the input', () => {
        expect(scopeFromSelection(model, []).ids).toEqual([]);
        expect(model.nodes).toHaveLength(3);
    });
});
