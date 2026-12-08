// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { GraphBuilder } from '../src/builder/graph';
import { NodeFactory } from '../src/builder/factories';

const dataOf = (builder: { build(): { data?: Record<string, unknown> } }) =>
    builder.build().data ?? {};

describe('NodeFactory', () => {
    it('writes the data keys its control nodes read', () => {
        expect(dataOf(NodeFactory.colorPicker('c', '#00ff00')).color).toBe('#00ff00');
        expect(dataOf(NodeFactory.markdown('m', '# Hi')).markdown).toBe('# Hi');
        expect(dataOf(NodeFactory.math('x', 'a+b')).math).toBe('a+b');
        expect(dataOf(NodeFactory.video('v', 'movie.mp4')).src).toBe('movie.mp4');
        expect(dataOf(NodeFactory.audio('a', 'sound.mp3')).src).toBe('sound.mp3');
        expect(dataOf(NodeFactory.port('p', 'input')).portDirection).toBe('input');
    });

    it('has() reports defined data keys only', () => {
        const picker = NodeFactory.colorPicker('c', '#00ff00');
        expect(picker.has('color')).toBe(true);
        expect(picker.has('missing')).toBe(false);
    });

    it('clones a graph builder with edge endpoints remapped to the copied nodes', () => {
        const builder = new GraphBuilder();
        builder.addNodes(['a', 'b']).connect('a', 'b');
        const cloned = builder.clone().build();
        expect(cloned.nodes.map((n) => n.id)).toEqual(['a-copy', 'b-copy']);
        expect(cloned.edges).toEqual([
            expect.objectContaining({ id: 'e-a-b-copy', source: 'a-copy', target: 'b-copy' }),
        ]);
        expect(builder.build().edges[0]).toMatchObject({ source: 'a', target: 'b' });
    });

    it('maps dropdown labels to option objects with matching ids and labels', () => {
        expect(dataOf(NodeFactory.dropdown('d', ['A', 'B'])).options).toEqual([
            { id: 'A', label: 'A' },
            { id: 'B', label: 'B' },
        ]);
    });
});
