import { describe, expect, it } from 'vitest';
import {
    ModelAdapter,
    type AdapterEdge,
    type AdapterModel,
    type BuildOptions,
} from '@spacegraphjs/adapter';
import type { RenderEdge, RenderModel } from '@spacegraphjs/renderer';
import type { GraphLayout } from 'spacegraphjs/layout';
import { createGraphHost } from './host.js';

interface FixtureNode {
    id: string;
    kind: string;
    label: string;
    summary?: string;
    status: string;
}
interface FixtureEdge {
    id: string;
    source: string;
    target: string;
    kind: string;
}
interface FixtureModel extends AdapterModel<FixtureNode, FixtureEdge> {
    nodes: FixtureNode[];
    edges: FixtureEdge[];
}

const MODEL: FixtureModel = {
    nodes: [
        { id: 'a', kind: 'step', label: 'A', status: 'passed' },
        { id: 'b', kind: 'step', label: 'B', status: 'running' },
    ],
    edges: [{ id: 'e1', source: 'a', target: 'b', kind: 'sequence' }],
};

/** Records every build's options so host wiring is asserted without a renderer. */
class RecordingAdapter extends ModelAdapter<FixtureNode, FixtureEdge, string, FixtureModel> {
    readonly builds: BuildOptions<FixtureNode, string>[] = [];

    nodeShape(): 'card' {
        return 'card';
    }
    nodeStatus(): 'success' {
        return 'success';
    }
    isStructuralKind(): boolean {
        return false;
    }
    nodeData(): Record<string, unknown> {
        return {};
    }
    toRenderEdge(edge: FixtureEdge): RenderEdge {
        return { id: edge.id, source: edge.source, target: edge.target, kind: edge.kind };
    }
    override build(model: FixtureModel, options: BuildOptions<FixtureNode, string>): RenderModel {
        this.builds.push(options);
        return super.build(model, options);
    }
}

const layoutAt = (x: number, y: number): GraphLayout => ({
    positions: new Map([
        ['a', { x: 0, y: 0, z: 0 }],
        ['b', { x, y, z: 0 }],
    ]),
    clusters: new Map(),
    bounds: { min: { x: 0, y: 0, z: 0 }, max: { x, y, z: 0 } },
    strategy: 'lanes',
});

function fixture() {
    let view = 'grid';
    const adapter = new RecordingAdapter();
    const host = createGraphHost<FixtureModel, FixtureNode, FixtureEdge, string, string>({
        model: MODEL,
        adapter,
        layoutOf: (next) => (next === 'list' ? layoutAt(0, 10) : layoutAt(10, 0)),
        view: () => view,
        level: () => 'detail',
        bandsForView: (next) => next === 'grid',
        laneLabels: () => [{ id: 'lane', label: 'Lane', y: 0 }],
        axisLabels: () => [{ id: 'row:a', label: 'A', x: 0, y: 0, role: 'row' }],
    });
    return { host, adapter, setView: (next: string) => (view = next) };
}

describe('createGraphHost', () => {
    it('delegates layout to layoutOf for the current view', () => {
        const { host, setView } = fixture();
        expect(host.layout().positions.get('b')).toEqual({ x: 10, y: 0, z: 0 });
        setView('list');
        expect(host.layout().positions.get('b')).toEqual({ x: 0, y: 10, z: 0 });
        expect(host.layoutOf('grid').positions.get('b')).toEqual({ x: 10, y: 0, z: 0 });
    });

    it('assembles the render model through the adapter with host wiring', () => {
        const { host, adapter } = fixture();
        const model = host.renderModel();

        expect(model.nodes.map((node) => node.id)).toContain('a');
        expect(model.nodes.map((node) => node.id)).toContain('b');
        expect(model.nodes.find((node) => node.id === 'b')?.position).toEqual([10, 0, 0]);

        const options = adapter.builds[0]!;
        expect(options.level).toBe('detail');
        expect(options.bands).toBe(true);
        expect(options.edges).toBe(true);
        expect(options.focus).toBeUndefined();
        expect(options.laneLabels).toEqual([{ id: 'lane', label: 'Lane', y: 0 }]);
        expect(options.axisLabels).toEqual([{ id: 'row:a', label: 'A', x: 0, y: 0, role: 'row' }]);
    });

    it('drives bands and focus from view and selection', () => {
        const { host, adapter, setView } = fixture();
        host.select(['b']);
        expect(host.controller.selection).toEqual(['b']);

        setView('list');
        host.renderModel();
        const options = adapter.builds[0]!;
        expect(options.bands).toBe(false);
        expect(options.focus).toBe('b');
    });

    it('installs the derived control model on a fresh controller', () => {
        const { host } = fixture();
        expect(host.controller.selectedNode).toBeUndefined();
        host.select(['a']);
        expect(host.controller.selectedNode?.label).toBe('A');
        expect(host.controller.connections('a').map((connection) => connection.edge.id)).toEqual([
            'e1',
        ]);
    });
});
