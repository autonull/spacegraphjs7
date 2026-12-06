import { describe, it, expect, vi } from 'vitest';
import {
    createActionRegistry,
    createDefaultActionRegistry,
    createPerformanceMonitor,
    createGPUTimer,
    createDevToolsIntegration,
    createSchemaRegistry,
    defineNodeSchema,
    defineEdgeSchema,
    createSyncEngine,
    createPollingSource,
    createBranchingHistory,
    serializeInterchange,
    deserializeInterchange,
    GraphHistory,
    KernelCodec,
    defaultTokens,
    motion,
    layout,
    levels,
    a11y,
} from './index.js';

const isNodeData = (
    value: unknown,
): value is { id: string; label: string; kind: string; value?: number } =>
    typeof value === 'object' && value !== null && 'id' in value && 'label' in value;

const isEdgeData = (
    value: unknown,
): value is { id: string; source: string; target: string; kind: string } =>
    typeof value === 'object' && value !== null && 'source' in value && 'target' in value;

describe('re-exported implementations', () => {
    it('exposes core namespaces', () => {
        expect(motion.MOTION_EASINGS).toBeDefined();
        expect(layout).toBeDefined();
        expect(levels).toBeDefined();
        expect(a11y).toBeDefined();
    });

    it('exposes kernel and shared implementations', () => {
        expect(GraphHistory).toBeTypeOf('function');
        expect(KernelCodec).toBeDefined();
        expect(defaultTokens).toBeDefined();
    });
});

describe('action registry', () => {
    it('registers, executes, and refuses guarded actions', async () => {
        const registry = createActionRegistry();
        const execute = vi.fn(() => ({ success: true, data: 'ok' }));
        registry.register({
            id: 'demo',
            name: 'Demo',
            description: '',
            category: 'demo',
            when: (ctx) => ctx.allowed === true,
            execute,
        });

        expect(await registry.execute('demo', {})).toEqual({ success: false });
        expect(await registry.execute('demo', { allowed: true })).toEqual({
            success: true,
            data: 'ok',
        });
        expect(execute).toHaveBeenCalledTimes(1);
    });

    it('provides 18 built-ins and resolves keybindings', () => {
        const registry = createDefaultActionRegistry();
        expect(registry.list()).toHaveLength(18);

        registry.setKeybinding('select.all', { key: 'a', ctrl: true });
        expect(registry.findByKeybinding({ key: 'A', ctrl: true })?.id).toBe('select.all');
    });

    it('drives a selection-like context', async () => {
        const selection = {
            selected: new Set(['n1']),
            primary: 'n1',
            clear: vi.fn(),
            selectAll: vi.fn(),
            invert: vi.fn(),
            selectConnected: vi.fn(),
            selectSubgraph: vi.fn(),
        };
        await createDefaultActionRegistry().execute('select.none', { selection });
        expect(selection.clear).toHaveBeenCalled();
    });

    it('delegates camera actions to a host adapter', async () => {
        const registry = createDefaultActionRegistry();
        const camera = {
            fit: vi.fn(),
            focus: vi.fn(),
            flyTo: vi.fn(),
            orbit: vi.fn(),
            zoom: vi.fn(),
            reset: vi.fn(),
        };

        expect(registry.canExecute('camera.zoomIn', {})).toBe(false);
        expect(registry.canExecute('camera.zoomIn', { camera })).toBe(true);

        expect((await registry.execute('camera.zoomIn', { camera })).success).toBe(true);
        expect(camera.zoom).toHaveBeenCalledWith(1, 300);

        await registry.execute('camera.reset', { camera });
        expect(camera.reset).toHaveBeenCalled();
    });

    it('guards playback and layout actions on their adapters', async () => {
        const registry = createDefaultActionRegistry();
        expect(registry.canExecute('animation.play', {})).toBe(false);

        const animation = { play: vi.fn(), pause: vi.fn(), reset: vi.fn() };
        await registry.execute('animation.play', { animation });
        expect(animation.play).toHaveBeenCalled();
    });
});

describe('schema registry', () => {
    it('validates and creates typed nodes', () => {
        const registry = createSchemaRegistry();
        registry.registerNode(defineNodeSchema('task', isNodeData, { label: 'Untitled' }));

        const created = registry.createNode('task', { id: 'n1', label: 'Build' });
        expect(created).toMatchObject({ id: 'n1', label: 'Build', kind: 'task' });
        expect(registry.validateNode(created).success).toBe(true);
        expect(registry.validateNode({ kind: 'unknown' }).success).toBe(false);
    });

    it('validates edges by kind', () => {
        const registry = createSchemaRegistry();
        registry.registerEdge(defineEdgeSchema('flow', isEdgeData));

        expect(
            registry.validateEdge({ id: 'e1', source: 'a', target: 'b', kind: 'flow' }).success,
        ).toBe(true);
        expect(registry.validateEdge({ id: 'e1', source: 'a', kind: 'flow' }).success).toBe(false);
    });
});

describe('sync engine', () => {
    it('reconciles a polling-style source into a target', () => {
        let emit: ((data: Array<{ id: string }>) => void) | undefined;
        const source = {
            id: 'test',
            subscribe: (cb: (data: Array<{ id: string }>) => void) => {
                emit = cb;
                return {
                    active: true,
                    unsubscribe: () => {
                        emit = undefined;
                    },
                };
            },
        };
        const added: string[] = [];
        const target = {
            hasNode: (id: string) => added.includes(id),
            addNode: (node: { id: string }) => {
                added.push(node.id);
            },
            hasEdge: () => true,
            addEdge: () => {},
            removeNode: () => {},
            removeEdge: () => {},
        };

        const engine = createSyncEngine();
        engine.connect(
            source,
            {
                key: (item) => item.id,
                nodes: (item) => [{ id: item.id, label: item.id }],
                edges: () => [],
            },
            target,
        );
        emit?.([{ id: 'n1' }, { id: 'n2' }]);

        expect(added).toEqual(['n1', 'n2']);
        expect(engine.getStatus('test').active).toBe(true);
        engine.pause('test');
        expect(engine.getStatus('test').active).toBe(false);
    });

    it('describes polling sources', () => {
        expect(createPollingSource('http://example.test', 1000).id).toContain('poll:');
    });
});

describe('performance', () => {
    it('records frames and emits metrics', () => {
        const monitor = createPerformanceMonitor();
        const frames: number[] = [];
        monitor.onFrame((m) => frames.push(m.nodes));

        monitor.beginFrame();
        monitor.endFrame({ nodes: 10, edges: 5, drawCalls: 3 });

        expect(frames).toEqual([10]);
        expect(monitor.nodes).toBe(10);
    });

    it('fires thresholds', () => {
        const monitor = createPerformanceMonitor({ thresholds: { nodes: 5 } });
        const exceeded = vi.fn();
        monitor.onThresholdExceeded(exceeded);
        monitor.beginFrame();
        monitor.endFrame({ nodes: 9 });
        expect(exceeded).toHaveBeenCalledWith('nodes', 9, 5);
    });

    it('supports GPU queries and DevTools timelines', () => {
        const timer = createGPUTimer();
        timer.beginQuery('draw');
        timer.endQuery('draw');
        expect(timer.getResult('draw')).toBeGreaterThan(0);

        const devtools = createDevToolsIntegration();
        const recording = devtools.recordTimeline('frame');
        devtools.mark('start');
        const data = devtools.stopTimeline(recording);
        expect(data.events).toHaveLength(1);
    });
});

describe('branching history', () => {
    it('captures, undoes, tags, branches, and merges', () => {
        const history = createBranchingHistory<{ n: number }>({
            merge: (ours, theirs) => ({ n: ours.n + theirs.n }),
        });
        history.capture({ n: 1 });
        history.capture({ n: 2 }, 'second');
        expect(history.undo()).toEqual({ n: 1 });
        expect(history.redo()).toEqual({ n: 2 });

        history.tag(1, 'v1');
        expect(history.checkout('v1')).toEqual({ n: 2 });

        history.createBranch('feature');
        const merged = history.mergeBranch('feature');
        expect(merged).toEqual({ n: 4 });
    });
});

describe('interchange formats', () => {
    const graph = {
        nodes: [
            { id: 'n1', label: 'One' },
            { id: 'n2', label: 'Two' },
        ],
        edges: [{ id: 'e1', source: 'n1', target: 'n2' }],
    };

    it('round-trips Cytoscape JSON', () => {
        const result = deserializeInterchange(
            serializeInterchange(graph, 'cytoscape'),
            'cytoscape',
        );
        expect(result.nodes).toHaveLength(2);
        expect(result.edges[0].source).toBe('n1');
    });

    it('round-trips GraphML and GEXF', () => {
        for (const format of ['graphml', 'gexf'] as const) {
            const result = deserializeInterchange(serializeInterchange(graph, format), format);
            expect(result.nodes).toHaveLength(2);
            expect(result.edges).toHaveLength(1);
        }
    });
});
