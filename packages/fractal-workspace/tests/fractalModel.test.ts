import { Kernel } from '@spacegraphjs/kernel';
import { describe, expect, it } from 'vitest';
import { fractalDetail, fractalDetailHTML, fractalModel } from '../src/model';
import { scaleAtFractal } from '../src/scale';

const recordedKernel = (): Kernel =>
    new Kernel({
        nodes: [
            { id: 'world', kind: 'conversation', label: 'World', data: { position: [0, 0, 0] } },
            { id: 'cluster', kind: 'task', label: 'Cluster', data: { lodThreshold: 0.6 } },
            {
                id: 'leaf',
                kind: 'fact',
                label: 'Leaf',
                data: { status: 'complete', grain: '<script>x</script>' },
            },
            { id: 'peer', kind: 'fact', label: 'Peer' },
        ],
        edges: [
            { id: 'e1', kind: 'contains', source: 'world', target: 'cluster' },
            { id: 'e2', kind: 'owns', source: 'cluster', target: 'leaf' },
            { id: 'e3', kind: 'delegates', source: 'leaf', target: 'peer' },
        ],
        hyperedges: [],
        version: 1,
    });

describe('fractalDetail', () => {
    it('lists recorded links and escaped grain without inferring relations', () => {
        const detail = fractalDetail(recordedKernel(), 'leaf');
        expect(detail).toMatchObject({
            id: 'leaf',
            status: 'complete',
            grain: '<script>x</script>',
        });
        expect(detail?.links).toEqual([
            { id: 'cluster', kind: 'owns' },
            { id: 'peer', kind: 'delegates' },
        ]);
        expect(fractalDetailHTML(detail)).toContain('&lt;script&gt;');
        expect(fractalDetail(recordedKernel(), 'missing')).toBeUndefined();
    });
});

describe('fractalModel', () => {
    it('nests groups from recorded containment and ownership edges only', () => {
        const { model, groups } = fractalModel(recordedKernel());

        expect(groups.map((group) => group.id)).toEqual(['world', 'cluster']);
        expect(groups[0]).toMatchObject({ id: 'world', members: ['cluster'], depth: 0 });
        expect(groups[1]).toMatchObject({
            id: 'cluster',
            parent: 'world',
            members: ['leaf'],
            depth: 1,
        });

        const byID = new Map(model.nodes.map((node) => [node.id, node]));
        expect(byID.get('world')).toMatchObject({ shape: 'group' });
        expect(byID.get('cluster')).toMatchObject({ shape: 'group', parent: 'world' });
        expect(byID.get('leaf')).toMatchObject({ parent: 'cluster' });
        expect(byID.get('peer')).not.toHaveProperty('parent');
        expect(byID.get('leaf')?.shape).toBeUndefined();
    });

    it('carries every recorded edge without inferring a missing one', () => {
        const { model } = fractalModel(recordedKernel());
        const pair = (source: string, target: string): boolean =>
            model.edges.some((edge) => edge.source === source && edge.target === target);

        expect(model.edges).toHaveLength(3);
        expect(pair('leaf', 'peer')).toBe(true);
        expect(pair('world', 'leaf')).toBe(false);
        expect(pair('world', 'peer')).toBe(false);
        expect(model.edges.find((edge) => edge.kind === 'contains')?.visible).toBe(false);
        expect(model.edges.find((edge) => edge.kind === 'delegates')?.visible).toBe(true);
    });

    it('keeps ids stable across calls and namespaces them by snapshot', () => {
        const kernel = recordedKernel();
        expect(fractalModel(kernel)).toEqual(fractalModel(kernel));

        const scoped = fractalModel(kernel, 'snap-7');
        expect(scoped.groups.map((group) => group.id)).toEqual(['snap-7:world', 'snap-7:cluster']);
        expect(scoped.groups[1]?.parent).toBe('snap-7:world');
        expect(scoped.model.nodes[1]?.parent).toBe('snap-7:world');
        expect(scoped.model.edges[2]?.id).toBe('snap-7:edge:e3');
        expect([...scoped.bands.keys()]).toContain('snap-7:cluster');
    });

    it('inherits lodThreshold down a group and derives each band from it', () => {
        const { model, groups, bands } = fractalModel(recordedKernel());
        const byID = new Map(model.nodes.map((node) => [node.id, node]));

        expect(byID.get('cluster')?.data?.['lodThreshold']).toBe(0.6);
        expect(byID.get('leaf')?.data?.['lodThreshold']).toBe(0.6);
        expect(byID.get('world')?.data?.['lodThreshold']).toBe(0);
        expect(groups[1]?.lodThreshold).toBe(0.6);
        expect(bands.get('cluster')).toBe(scaleAtFractal(0.6).band);
        expect(bands.get('leaf')).toBe(scaleAtFractal(0.6).band);
    });

    it('does not infer nesting from non-containment edges or cycles', () => {
        const acyclic = new Kernel({
            nodes: [
                { id: 'a', kind: 'conversation', label: 'A' },
                { id: 'b', kind: 'task', label: 'B' },
            ],
            edges: [{ id: 'e', kind: 'delegates', source: 'a', target: 'b' }],
            hyperedges: [],
        });
        expect(fractalModel(acyclic).groups).toEqual([]);
        expect(fractalModel(acyclic).model.nodes[1]).not.toHaveProperty('parent');

        const cyclic = new Kernel({
            nodes: [
                { id: 'a', kind: 'conversation', label: 'A' },
                { id: 'b', kind: 'task', label: 'B' },
            ],
            edges: [
                { id: 'ab', kind: 'contains', source: 'a', target: 'b' },
                { id: 'ba', kind: 'owns', source: 'b', target: 'a' },
            ],
            hyperedges: [],
        });
        const result = fractalModel(cyclic);
        expect(result.groups).toHaveLength(1);
        expect(result.groups[0]?.depth).toBe(0);
    });
});
