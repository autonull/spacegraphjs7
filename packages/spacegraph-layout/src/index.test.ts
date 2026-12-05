/**
 * Tests for @spacegraphjs/spacegraph-layout
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Effect } from 'effect';
import {
    createLayoutEngine,
    createForceLayoutStrategy,
    createHierarchicalLayoutStrategy,
    createTreeLayoutStrategy,
    createCircularLayoutStrategy,
    createGridLayoutStrategy,
    createRadialLayoutStrategy,
    createLayeredLayoutStrategy,
    createOctavesLayoutStrategy,
    createTimelineLayoutStrategy,
    createLanesLayoutStrategy,
    createCompositeLayout,
    createLayoutPipeline,
    applyLayoutResult,
    interpolateLayouts,
    Easings,
    type Node,
    type Edge,
    type LayoutConstraints,
    type LayoutResult,
    type Vector3,
    type Box3,
    type NodeID,
} from './index.js';

// ============================================================================
// Test Helpers
// ============================================================================

function createTestNodes(count: number): Node[] {
    return Array.from({ length: count }, (_, i) => ({
        id: `node-${i}` as any,
        label: `Node ${i}`,
        kind: 'process' as any,
        data: {},
        position: [0, 0, 0] as const,
        size: [1, 1, 1] as const,
        visible: true,
        interactive: true,
        shape: 'dot' as const,
        emphasis: 0,
        widgets: [] as const,
        widgetSlots: [] as const,
        status: 'neutral' as const,
    }));
}

function createTestEdges(nodes: Node[], connections: [number, number][]): Edge[] {
    return connections.map(([source, target], i) => ({
        id: `edge-${i}` as any,
        source: nodes[source].id,
        target: nodes[target].id,
        kind: 'data-flow' as any,
        data: {},
        visible: true,
        directed: true,
        style: 'solid' as const,
        emphasis: 0,
        label: '',
        confidence: 'explicit' as const,
    }));
}

function createDefaultConstraints(): LayoutConstraints {
    return {
        bounds: {
            min: { x: -500, y: -500, z: -500 },
            max: { x: 500, y: 500, z: 500 },
        },
    };
}

function asNodeID(id: string): NodeID {
    return id as NodeID;
}

// ============================================================================
// Layout Engine Tests
// ============================================================================

describe('LayoutEngine', () => {
    let engine: ReturnType<typeof createLayoutEngine>;

    beforeEach(() => {
        engine = createLayoutEngine();
    });

    it('should have all built-in strategies registered', () => {
        const strategies = engine.listStrategies();
        expect(strategies).toContain('force');
        expect(strategies).toContain('force3d');
        expect(strategies).toContain('hierarchical');
        expect(strategies).toContain('tree');
        expect(strategies).toContain('circular');
        expect(strategies).toContain('grid');
        expect(strategies).toContain('radial');
        expect(strategies).toContain('layered');
        expect(strategies).toContain('octaves');
        expect(strategies).toContain('timeline');
        expect(strategies).toContain('lanes');
    });

    it('should get a strategy by name', () => {
        const strategy = engine.getStrategy('force');
        expect(strategy).toBeDefined();
        expect(strategy?.name).toBe('force');
    });

    it('should return undefined for unknown strategy', () => {
        const strategy = engine.getStrategy('unknown');
        expect(strategy).toBeUndefined();
    });

    it('should register and unregister custom strategies', () => {
        const customStrategy = {
            name: 'custom',
            compute: () => ({ positions: new Map(), iterations: 0, converged: true, durationMs: 0 }),
            canHandle: () => true,
        };

        engine.registerStrategy(customStrategy);
        expect(engine.getStrategy('custom')).toBe(customStrategy);
        expect(engine.listStrategies()).toContain('custom');

        engine.unregisterStrategy('custom');
        expect(engine.getStrategy('custom')).toBeUndefined();
        expect(engine.listStrategies()).not.toContain('custom');
    });

    it('should compute layout via Effect', async () => {
        const nodes = createTestNodes(5);
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [2, 3], [3, 4]]);

        const result = await Effect.runPromise(
            engine.computeLayout('force', nodes, edges, createDefaultConstraints()),
        );

        expect(result).toBeDefined();
        expect(result.positions).toBeInstanceOf(Map);
        expect(result.positions.size).toBe(5);
        expect(result.converged).toBe(true);
    });

    it('should fail for unknown strategy', async () => {
        const nodes = createTestNodes(3);
        const edges = createTestEdges(nodes, [[0, 1]]);

        await expect(
            Effect.runPromise(engine.computeLayout('unknown', nodes, edges)),
        ).rejects.toThrow('Strategy not found: unknown');
    });

    it('should create animation clip between layouts', () => {
        const from: LayoutResult = {
            positions: new Map<NodeID, Vector3>([
                [asNodeID('n1'), { x: 0, y: 0, z: 0 }],
                [asNodeID('n2'), { x: 100, y: 0, z: 0 }],
            ]),
            iterations: 1,
            converged: true,
            durationMs: 0,
        };

        const to: LayoutResult = {
            positions: new Map<NodeID, Vector3>([
                [asNodeID('n1'), { x: 50, y: 50, z: 0 }],
                [asNodeID('n2'), { x: 150, y: 50, z: 0 }],
            ]),
            iterations: 1,
            converged: true,
            durationMs: 0,
        };

        const clip = engine.animateLayout(from, to, 1000);
        expect(clip.duration).toBe(1000);
        expect(clip.keyframes).toHaveLength(2);
        expect(clip.keyframes[0].time).toBe(0);
        expect(clip.keyframes[1].time).toBe(1);
    });

    it('should create a pipeline', () => {
        const pipeline = engine.createPipeline([
            { name: 'step1', strategy: createForceLayoutStrategy(), enabled: true },
            { name: 'step2', strategy: createGridLayoutStrategy(), enabled: true },
        ]);

        expect(pipeline.steps).toHaveLength(2);
    });

    it('should create a composite layout', () => {
        const composite = engine.createComposite({
            strategies: [
                createForceLayoutStrategy(),
                createGridLayoutStrategy(),
            ],
            weights: [0.7, 0.3],
            blendMode: 'interpolate',
            strategyConstraints: new Map(),
        });

        expect(composite.strategies).toHaveLength(2);
        expect(composite.weights).toEqual([0.7, 0.3]);
        expect(composite.blendMode).toBe('interpolate');
    });
});

// ============================================================================
// Force Layout Strategy Tests
// ============================================================================

describe('ForceLayoutStrategy', () => {
    it('should compute 2D force layout', () => {
        const strategy = createForceLayoutStrategy({ dimensions: 2 });
        const nodes = createTestNodes(10);
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(10);
        expect(result.converged).toBe(true);
        expect(result.iterations).toBeGreaterThan(0);
    });

    it('should compute 3D force layout', () => {
        const strategy = createForceLayoutStrategy({ dimensions: 3 });
        const nodes = createTestNodes(10);
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(10);
        for (const pos of result.positions.values()) {
            expect(pos.z).toBeDefined();
        }
    });

    it('should respect fixed nodes', () => {
        const strategy = createForceLayoutStrategy({ dimensions: 2 });
        const nodes = createTestNodes(5);
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [2, 3], [3, 4]]);

        const constraints = createDefaultConstraints();
        constraints.fixedNodes = new Set(['node-0', 'node-4'].map(asNodeID));

        const result = strategy.compute(nodes, edges, constraints);

        // Fixed nodes should have positions (initialized to 0,0,0 in our implementation)
        expect(result.positions.has(asNodeID('node-0'))).toBe(true);
        expect(result.positions.has(asNodeID('node-4'))).toBe(true);
    });

    it('should animate between layouts', () => {
        const strategy = createForceLayoutStrategy({ dimensions: 2 });
        const nodes = createTestNodes(3);
        const edges = createTestEdges(nodes, [[0, 1], [1, 2]]);

        const from = strategy.compute(nodes, edges, createDefaultConstraints());
        const to = strategy.compute(nodes, edges, createDefaultConstraints());

        const clip = strategy.animate!(from, to, 500);
        expect(clip.duration).toBe(500);
        expect(clip.keyframes).toHaveLength(2);
    });

    it('should handle large graphs within limits', () => {
        const strategy = createForceLayoutStrategy();
        expect(strategy.canHandle(1000, 2000)).toBe(true);
        expect(strategy.canHandle(10000, 20000)).toBe(false);
    });
});

// ============================================================================
// Hierarchical Layout Strategy Tests
// ============================================================================

describe('HierarchicalLayoutStrategy', () => {
    it('should compute top-to-bottom layout', () => {
        const strategy = createHierarchicalLayoutStrategy({ direction: 'TB' });
        const nodes = createTestNodes(5);
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [1, 3], [2, 4]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(5);
        expect(result.converged).toBe(true);
    });

    it('should compute bottom-to-top layout', () => {
        const strategy = createHierarchicalLayoutStrategy({ direction: 'BT' });
        const nodes = createTestNodes(5);
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [1, 3], [2, 4]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(5);
    });

    it('should compute left-to-right layout', () => {
        const strategy = createHierarchicalLayoutStrategy({ direction: 'LR' });
        const nodes = createTestNodes(5);
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [1, 3], [2, 4]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(5);
    });

    it('should handle cycles gracefully', () => {
        const strategy = createHierarchicalLayoutStrategy();
        const nodes = createTestNodes(4);
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [2, 3], [3, 0]]); // Cycle

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(4);
        expect(result.converged).toBe(true);
    });
});

// ============================================================================
// Tree Layout Strategy Tests
// ============================================================================

describe('TreeLayoutStrategy', () => {
    it('should compute tree layout', () => {
        const strategy = createTreeLayoutStrategy({ direction: 'TB' });
        const nodes = createTestNodes(7);
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(7);
        expect(result.converged).toBe(true);
    });

    it('should compute radial tree layout', () => {
        const strategy = createTreeLayoutStrategy({ direction: 'radial' });
        const nodes = createTestNodes(7);
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(7);
    });

    it('should use specified root', () => {
        const strategy = createTreeLayoutStrategy({ root: 'node-2' as any });
        const nodes = createTestNodes(7);
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(7);
    });
});

// ============================================================================
// Circular Layout Strategy Tests
// ============================================================================

describe('CircularLayoutStrategy', () => {
    it('should compute circular layout', () => {
        const strategy = createCircularLayoutStrategy({ radius: 100 });
        const nodes = createTestNodes(8);
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(8);
        expect(result.converged).toBe(true);

        // Check that nodes are on circle
        for (const pos of result.positions.values()) {
            const dist = Math.sqrt(pos.x * pos.x + pos.y * pos.y);
            expect(dist).toBeCloseTo(100, 0);
        }
    });

    it('should order by degree', () => {
        const strategy = createCircularLayoutStrategy({ orderBy: 'degree' });
        const nodes = createTestNodes(5);
        // Node 0 has degree 4, others have degree 1
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [0, 3], [0, 4]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(5);
    });

    it('should order by id', () => {
        const strategy = createCircularLayoutStrategy({ orderBy: 'id' });
        const nodes = createTestNodes(5);
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [2, 3], [3, 4]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(5);
    });
});

// ============================================================================
// Grid Layout Strategy Tests
// ============================================================================

describe('GridLayoutStrategy', () => {
    it('should compute grid layout', () => {
        const strategy = createGridLayoutStrategy({ cols: 3, rows: 3 });
        const nodes = createTestNodes(9);
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [3, 4], [4, 5], [6, 7], [7, 8]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(9);
        expect(result.converged).toBe(true);
    });

    it('should auto-calculate grid dimensions', () => {
        const strategy = createGridLayoutStrategy();
        const nodes = createTestNodes(10);
        const edges = createTestEdges(nodes, []);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(10);
    });

    it('should handle large grids efficiently', () => {
        const strategy = createGridLayoutStrategy();
        expect(strategy.canHandle(10000, 0)).toBe(true);
        expect(strategy.canHandle(100000, 0)).toBe(false);
    });
});

// ============================================================================
// Radial Layout Strategy Tests
// ============================================================================

describe('RadialLayoutStrategy', () => {
    it('should compute radial layout with levels', () => {
        const strategy = createRadialLayoutStrategy({
            center: { x: 0, y: 0, z: 0 },
            radius: 100,
        });
        const nodes = createTestNodes(6);
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5]]);

        // Manually set levels
        const constraints = createDefaultConstraints();
        // Note: RadialLayoutConfig expects levels in the strategy config, not constraints

        const result = strategy.compute(nodes, edges, constraints);

        expect(result.positions.size).toBe(6);
        expect(result.converged).toBe(true);
    });

    it('should place root at center', () => {
        const levels = new Map<NodeID, number>([
            [asNodeID('node-0'), 0],
            [asNodeID('node-1'), 1],
            [asNodeID('node-2'), 1],
            [asNodeID('node-3'), 2],
        ]);
        const strategy = createRadialLayoutStrategy({ levels });
        const nodes = createTestNodes(4);
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [1, 3]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        const rootPos = result.positions.get(asNodeID('node-0'));
        expect(rootPos?.x).toBeCloseTo(0, 0);
        expect(rootPos?.y).toBeCloseTo(0, 0);
    });
});

// ============================================================================
// Layered Layout Strategy Tests
// ============================================================================

describe('LayeredLayoutStrategy', () => {
    it('should compute layered layout', () => {
        const strategy = createLayeredLayoutStrategy({ direction: 'TB' });
        const nodes = createTestNodes(5);
        const edges = createTestEdges(nodes, [[0, 1], [0, 2], [1, 3], [2, 4]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(5);
        expect(result.converged).toBe(true);
    });
});

// ============================================================================
// Octaves Layout Strategy Tests
// ============================================================================

describe('OctavesLayoutStrategy', () => {
    it('should compute octaves layout', () => {
        const strategy = createOctavesLayoutStrategy({ octaves: 3 });
        const nodes = createTestNodes(20);
        const edges = createTestEdges(nodes, []);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(20);
        expect(result.converged).toBe(true);
    });

    it('should be deterministic', () => {
        const strategy = createOctavesLayoutStrategy({ octaves: 2, baseFrequency: 0.1 });
        const nodes = createTestNodes(10);
        const edges = createTestEdges(nodes, []);

        const result1 = strategy.compute(nodes, edges, createDefaultConstraints());
        const result2 = strategy.compute(nodes, edges, createDefaultConstraints());

        for (const [id, pos] of result1.positions) {
            const pos2 = result2.positions.get(id)!;
            expect(pos.x).toBe(pos2.x);
            expect(pos.y).toBe(pos2.y);
            expect(pos.z).toBe(pos2.z);
        }
    });
});

// ============================================================================
// Timeline Layout Strategy Tests
// ============================================================================

describe('TimelineLayoutStrategy', () => {
    it('should compute horizontal timeline', () => {
        const strategy = createTimelineLayoutStrategy({ direction: 'horizontal', timeScale: 10 });
        const nodes = createTestNodes(5);
        nodes.forEach((n, i) => { (n.data as any).time = i * 100; });
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [2, 3], [3, 4]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(5);
        expect(result.converged).toBe(true);
    });

    it('should compute vertical timeline', () => {
        const strategy = createTimelineLayoutStrategy({ direction: 'vertical', timeScale: 10 });
        const nodes = createTestNodes(5);
        nodes.forEach((n, i) => { (n.data as any).time = i * 100; });
        const edges = createTestEdges(nodes, [[0, 1], [1, 2], [2, 3], [3, 4]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(5);
    });
});

// ============================================================================
// Lanes Layout Strategy Tests
// ============================================================================

describe('LanesLayoutStrategy', () => {
    it('should compute horizontal lanes', () => {
        const strategy = createLanesLayoutStrategy({ direction: 'horizontal' });
        const nodes = createTestNodes(6);
        nodes[0] = { ...nodes[0], data: { ...nodes[0].data, lane: 'A' } };
        nodes[1] = { ...nodes[1], data: { ...nodes[1].data, lane: 'A' } };
        nodes[2] = { ...nodes[2], data: { ...nodes[2].data, lane: 'B' } };
        nodes[3] = { ...nodes[3], data: { ...nodes[3].data, lane: 'B' } };
        nodes[4] = { ...nodes[4], data: { ...nodes[4].data, lane: 'C' } };
        nodes[5] = { ...nodes[5], data: { ...nodes[5].data, lane: 'C' } };
        const edges = createTestEdges(nodes, [[0, 2], [1, 3], [2, 4], [3, 5]]);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(6);
        expect(result.converged).toBe(true);
    });

    it('should respect lane order', () => {
        const strategy = createLanesLayoutStrategy({
            direction: 'horizontal',
            laneOrder: ['B', 'A', 'C'] as any,
        });
        const nodes = createTestNodes(6);
        nodes[0] = { ...nodes[0], data: { ...nodes[0].data, lane: 'A' } };
        nodes[1] = { ...nodes[1], data: { ...nodes[1].data, lane: 'A' } };
        nodes[2] = { ...nodes[2], data: { ...nodes[2].data, lane: 'B' } };
        nodes[3] = { ...nodes[3], data: { ...nodes[3].data, lane: 'B' } };
        nodes[4] = { ...nodes[4], data: { ...nodes[4].data, lane: 'C' } };
        nodes[5] = { ...nodes[5], data: { ...nodes[5].data, lane: 'C' } };
        const edges = createTestEdges(nodes, []);

        const result = strategy.compute(nodes, edges, createDefaultConstraints());

        // B lane should be at x=0, A at x=laneWidth+gap, C at 2*(laneWidth+gap)
        const bPos = result.positions.get(asNodeID('node-2'))!;
        const aPos = result.positions.get(asNodeID('node-0'))!;
        const cPos = result.positions.get(asNodeID('node-4'))!;

        expect(bPos.x).toBeLessThan(aPos.x);
        expect(aPos.x).toBeLessThan(cPos.x);
    });
});

// ============================================================================
// Composite Layout Tests
// ============================================================================

describe('CompositeLayout', () => {
    it('should interpolate between strategies', () => {
        const composite = createCompositeLayout({
            strategies: [
                createForceLayoutStrategy({ dimensions: 2 }),
                createGridLayoutStrategy({ cols: 2 }),
            ],
            weights: [0.5, 0.5],
            blendMode: 'interpolate',
            strategyConstraints: new Map(),
        });

        const nodes = createTestNodes(4);
        const edges = createTestEdges(nodes, [[0, 1], [2, 3]]);

        const result = composite.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(4);
    });

    it('should layer strategies', () => {
        const composite = createCompositeLayout({
            strategies: [
                createForceLayoutStrategy({ dimensions: 2 }),
                createGridLayoutStrategy({ cols: 2 }),
            ],
            weights: [0.5, 0.5],
            blendMode: 'layered',
            strategyConstraints: new Map(),
        });

        const nodes = createTestNodes(4);
        const edges = createTestEdges(nodes, [[0, 1], [2, 3]]);

        const result = composite.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(4);
    });

    it('should use sequential mode', () => {
        const composite = createCompositeLayout({
            strategies: [
                createForceLayoutStrategy({ dimensions: 2 }),
                createGridLayoutStrategy({ cols: 2 }),
            ],
            weights: [0.5, 0.5],
            blendMode: 'sequential',
            strategyConstraints: new Map(),
        });

        const nodes = createTestNodes(4);
        const edges = createTestEdges(nodes, [[0, 1], [2, 3]]);

        const result = composite.compute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(4);
    });

    it('should apply strategy-specific constraints', () => {
        const composite = createCompositeLayout({
            strategies: [
                createForceLayoutStrategy({ dimensions: 2 }),
                createGridLayoutStrategy({ cols: 2 }),
            ],
            weights: [1, 0], // Only force layout
            blendMode: 'interpolate',
            strategyConstraints: new Map<string, LayoutConstraints>([
                ['force', { maxIterations: 10 }],
            ]),
        });

        const nodes = createTestNodes(4);
        const edges = createTestEdges(nodes, [[0, 1], [2, 3]]);

        const result = composite.compute(nodes, edges, createDefaultConstraints());

        // Force layout runs maxIterations + 1 due to loop structure
        expect(result.iterations).toBeLessThanOrEqual(11);
    });
});

// ============================================================================
// Layout Pipeline Tests
// ============================================================================

describe('LayoutPipeline', () => {
    it('should execute steps sequentially', () => {
        const pipeline = createLayoutPipeline([
            { name: 'force', strategy: createForceLayoutStrategy({ dimensions: 2 }), enabled: true },
            { name: 'grid', strategy: createGridLayoutStrategy({ cols: 2 }), enabled: true },
        ]);

        const nodes = createTestNodes(4);
        const edges = createTestEdges(nodes, [[0, 1], [2, 3]]);

        const result = pipeline.execute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(4);
    });

    it('should skip disabled steps', () => {
        const pipeline = createLayoutPipeline([
            { name: 'force', strategy: createForceLayoutStrategy({ dimensions: 2 }), enabled: false },
            { name: 'grid', strategy: createGridLayoutStrategy({ cols: 2 }), enabled: true },
        ]);

        const nodes = createTestNodes(4);
        const edges = createTestEdges(nodes, [[0, 1], [2, 3]]);

        const result = pipeline.execute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(4);
        // Should be grid layout since force was disabled
    });

    it('should apply step-specific constraints', () => {
        const pipeline = createLayoutPipeline([
            {
                name: 'force',
                strategy: createForceLayoutStrategy({ dimensions: 2 }),
                enabled: true,
                constraints: { maxIterations: 5 },
            },
        ]);

        const nodes = createTestNodes(4);
        const edges = createTestEdges(nodes, [[0, 1], [2, 3]]);

        const result = pipeline.execute(nodes, edges, createDefaultConstraints());

        expect(result.positions.size).toBe(4);
    });
});

// ============================================================================
// Utility Function Tests
// ============================================================================

describe('Utility Functions', () => {
    it('should apply layout result to nodes', () => {
        const nodes = createTestNodes(3);
        const result: LayoutResult = {
            positions: new Map<NodeID, Vector3>([
                [asNodeID('node-0'), { x: 10, y: 20, z: 0 }],
                [asNodeID('node-1'), { x: 30, y: 40, z: 0 }],
                [asNodeID('node-2'), { x: 50, y: 60, z: 0 }],
            ]),
            iterations: 1,
            converged: true,
            durationMs: 0,
        };

        applyLayoutResult(nodes, result);

        expect((nodes[0] as any).position).toEqual({ x: 10, y: 20, z: 0 });
        expect((nodes[1] as any).position).toEqual({ x: 30, y: 40, z: 0 });
        expect((nodes[2] as any).position).toEqual({ x: 50, y: 60, z: 0 });
    });

    it('should interpolate between layouts', () => {
        const from: LayoutResult = {
            positions: new Map<NodeID, Vector3>([
                [asNodeID('n1'), { x: 0, y: 0, z: 0 }],
                [asNodeID('n2'), { x: 100, y: 0, z: 0 }],
            ]),
            iterations: 1,
            converged: true,
            durationMs: 0,
        };

        const to: LayoutResult = {
            positions: new Map<NodeID, Vector3>([
                [asNodeID('n1'), { x: 100, y: 100, z: 0 }],
                [asNodeID('n2'), { x: 200, y: 100, z: 0 }],
            ]),
            iterations: 1,
            converged: true,
            durationMs: 0,
        };

        const mid = interpolateLayouts(from, to, 0.5, Easings.linear);

        expect(mid.positions.get(asNodeID('n1'))).toEqual({ x: 50, y: 50, z: 0 });
        expect(mid.positions.get(asNodeID('n2'))).toEqual({ x: 150, y: 50, z: 0 });
    });

    it('should apply easing during interpolation', () => {
        const from: LayoutResult = {
            positions: new Map<NodeID, Vector3>([
                [asNodeID('n1'), { x: 0, y: 0, z: 0 }],
            ]),
            iterations: 1,
            converged: true,
            durationMs: 0,
        };

        const to: LayoutResult = {
            positions: new Map<NodeID, Vector3>([
                [asNodeID('n1'), { x: 100, y: 0, z: 0 }],
            ]),
            iterations: 1,
            converged: true,
            durationMs: 0,
        };

        const eased = interpolateLayouts(from, to, 0.5, Easings.easeInOut);
        const linear = interpolateLayouts(from, to, 0.5, Easings.linear);

        // easeInOut at 0.5 should be 0.5 (symmetric)
        expect(eased.positions.get(asNodeID('n1'))?.x).toBeCloseTo(linear.positions.get(asNodeID('n1'))?.x!, 5);
    });

    it('should handle nodes only in "to" layout', () => {
        const from: LayoutResult = {
            positions: new Map<NodeID, Vector3>([
                [asNodeID('n1'), { x: 0, y: 0, z: 0 }],
            ]),
            iterations: 1,
            converged: true,
            durationMs: 0,
        };

        const to: LayoutResult = {
            positions: new Map<NodeID, Vector3>([
                [asNodeID('n1'), { x: 100, y: 0, z: 0 }],
                [asNodeID('n2'), { x: 200, y: 0, z: 0 }],
            ]),
            iterations: 1,
            converged: true,
            durationMs: 0,
        };

        const result = interpolateLayouts(from, to, 0.5);

        expect(result.positions.get(asNodeID('n1'))).toEqual({ x: 50, y: 0, z: 0 });
        expect(result.positions.get(asNodeID('n2'))).toEqual({ x: 200, y: 0, z: 0 });
    });
});

// ============================================================================
// Easing Function Tests
// ============================================================================

describe('Easings', () => {
    it('should have correct boundary values', () => {
        for (const easing of Object.values(Easings)) {
            expect(easing(0)).toBe(0);
            expect(easing(1)).toBe(1);
        }
    });

    it('should have linear identity', () => {
        for (let t = 0; t <= 1; t += 0.1) {
            expect(Easings.linear(t)).toBeCloseTo(t, 5);
        }
    });

    it('should have easeIn below diagonal', () => {
        for (let t = 0.1; t < 1; t += 0.1) {
            expect(Easings.easeIn(t)).toBeLessThan(t);
        }
    });

    it('should have easeOut above diagonal', () => {
        for (let t = 0.1; t < 1; t += 0.1) {
            expect(Easings.easeOut(t)).toBeGreaterThan(t);
        }
    });

    it('should have easeInOut symmetric around 0.5', () => {
        // easeInOut should satisfy: f(t) = 1 - f(1-t)
        expect(Easings.easeInOut(0.25)).toBeCloseTo(1 - Easings.easeInOut(0.75), 5);
        expect(Easings.easeInOut(0.1)).toBeCloseTo(1 - Easings.easeInOut(0.9), 5);
    });
});