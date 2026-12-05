/**
 * Tests for @spacegraphjs/spacegraph-lod
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    createLODSystem,
    createAutoLOD,
    createDefaultLODLevels,
    getNodeRepresentation,
    getEdgeRepresentation,
    shouldUseInstancing,
    shouldCullFrustum,
    computeLODFromDistance,
    computeLODFromScreenSize,
    type LODLevel,
    type NodeID,
} from './index.js';

// ============================================================================
// Test Helpers
// ============================================================================

function asNodeID(id: string): NodeID {
    return id as NodeID;
}

function createMockCamera(initialDistance = 500) {
    let position = { x: 0, y: 0, z: initialDistance };
    return {
        getState: () => ({
            position: { ...position },
            target: { x: 0, y: 0, z: 0 },
            projection: 'perspective' as const,
            fov: Math.PI / 4,
            near: 0.1,
            far: 10000,
            zoom: 1,
        }),
        setPosition: (z: number) => { position = { x: 0, y: 0, z }; },
        orbit: vi.fn(),
        pan: vi.fn(),
        dolly: vi.fn(),
        zoom: vi.fn(),
        focus: vi.fn(),
        focusBounds: vi.fn(),
        focusNodes: vi.fn(),
        follow: vi.fn(),
        unfollow: vi.fn(),
        animateTo: vi.fn(),
        stopAnimation: vi.fn(),
        setBounds: vi.fn(),
        setMinMaxZoom: vi.fn(),
        setMinMaxDistance: vi.fn(),
        onChange: vi.fn(),
        get position() { return { ...position }; },
        get target() { return { x: 0, y: 0, z: 0 }; },
        get projection() { return 'perspective' as const; },
        get fov() { return Math.PI / 4; },
        get near() { return 0.1; },
        get far() { return 10000; },
        get zoomLevel() { return 1; },
        setState: vi.fn(),
    };
}

function createTestNodes(count: number) {
    return Array.from({ length: count }, (_, i) => ({
        id: `node-${i}` as any,
        label: `Node ${i}`,
        kind: 'process' as any,
        data: {},
        position: [i * 10, 0, 0] as [number, number, number],
        size: [50, 50, 50] as [number, number, number],
        visible: true,
        interactive: true,
        shape: 'dot' as const,
        emphasis: 0,
        widgets: [] as string[],
        widgetSlots: [] as string[],
        status: 'neutral' as const,
    }));
}

// ============================================================================
// Default LOD Levels Tests
// ============================================================================

describe('createDefaultLODLevels', () => {
    it('should create 5 levels', () => {
        const levels = createDefaultLODLevels();
        expect(levels).toHaveLength(5);
    });

    it('should have levels in order', () => {
        const levels = createDefaultLODLevels();
        for (let i = 0; i < levels.length; i++) {
            expect(levels[i].index).toBe(i);
        }
    });

    it('should have full detail at level 0', () => {
        const levels = createDefaultLODLevels();
        expect(levels[0].nodeRepresentation.type).toBe('full');
        expect(levels[0].edgeRepresentation.type).toBe('full');
    });

    it('should have hidden at last level', () => {
        const levels = createDefaultLODLevels();
        const last = levels[levels.length - 1];
        expect(last.nodeRepresentation.type).toBe('hidden');
        expect(last.edgeRepresentation.type).toBe('hidden');
    });

    it('should increase max nodes with level', () => {
        const levels = createDefaultLODLevels();
        for (let i = 1; i < levels.length; i++) {
            expect(levels[i].maxNodes).toBeGreaterThan(levels[i - 1].maxNodes);
        }
    });
});

// ============================================================================
// LOD System Tests
// ============================================================================

describe('LODSystem', () => {
    let lod: ReturnType<typeof createLODSystem>;

    beforeEach(() => {
        lod = createLODSystem();
    });

    it('should have correct initial state', () => {
        expect(lod.levels).toHaveLength(5);
        expect(lod.currentLevel).toBe(0);
        expect(lod.autoSwitch).toBe(true);
    });

    it('should set level manually', () => {
        lod.setLevel(2);
        expect(lod.currentLevel).toBe(2);
    });

    it('should clamp level to valid range', () => {
        lod.setLevel(-1);
        expect(lod.currentLevel).toBe(0);

        lod.setLevel(100);
        expect(lod.currentLevel).toBe(4);
    });

    it('should set level by distance', () => {
        lod.setLevelByDistance(25);
        expect(lod.currentLevel).toBe(0);

        lod.setLevelByDistance(100);
        expect(lod.currentLevel).toBe(1);

        lod.setLevelByDistance(200);
        expect(lod.currentLevel).toBe(2);

        lod.setLevelByDistance(600);
        expect(lod.currentLevel).toBe(3);

        lod.setLevelByDistance(2000);
        expect(lod.currentLevel).toBe(4);
    });

    it('should set level by screen size', () => {
        lod.setLevelByScreenSize(200);
        expect(lod.currentLevel).toBe(0);

        lod.setLevelByScreenSize(60);
        expect(lod.currentLevel).toBe(1);

        lod.setLevelByScreenSize(20);
        expect(lod.currentLevel).toBe(2);

        lod.setLevelByScreenSize(5);
        expect(lod.currentLevel).toBe(3);

        lod.setLevelByScreenSize(1);
        expect(lod.currentLevel).toBe(4);
    });

    it('should set and get node-specific LOD', () => {
        lod.setNodeLOD(asNodeID('n1'), 3);

        expect(lod.getNodeLOD(asNodeID('n1'))).toBe(3);
        expect(lod.getNodeLOD(asNodeID('n2'))).toBe(0); // Falls back to current
    });

    it('should get level by index', () => {
        const level = lod.getLevel(2);
        expect(level?.name).toBe('billboard');
        expect(lod.getLevel(100)).toBeUndefined();
    });

    it('should add and remove levels', () => {
        lod.addLevel({
            index: 5,
            name: 'custom',
            minDistance: 2000,
            maxDistance: Infinity,
            minScreenSize: 0,
            maxScreenSize: 1,
            nodeRepresentation: { type: 'hidden' },
            edgeRepresentation: { type: 'hidden' },
            maxNodes: 1000000,
            useInstancing: true,
            cullFrustum: false,
        });

        expect(lod.levels).toHaveLength(6);
        expect(lod.getLevel(5)?.name).toBe('custom');

        lod.removeLevel(5);
        expect(lod.levels).toHaveLength(5);
    });

    it('should emit change events', () => {
        const changes: Array<{ old: number; next: number }> = [];
        const unsub = lod.onChange((old, next) => changes.push({ old, next }));

        lod.setLevel(2);

        expect(changes).toHaveLength(1);
        expect(changes[0]).toEqual({ old: 0, next: 2 });

        unsub();
        lod.setLevel(3);
        expect(changes).toHaveLength(1);
    });

    it('should not emit event when level unchanged', () => {
        const changes: number[] = [];
        lod.onChange((_, next) => changes.push(next));

        lod.setLevel(0);
        expect(changes).toHaveLength(0);
    });

    it('should accept custom levels', () => {
        const customLevels: LODLevel[] = [
            {
                index: 0,
                name: 'near',
                minDistance: 0,
                maxDistance: 100,
                minScreenSize: 50,
                maxScreenSize: Infinity,
                nodeRepresentation: { type: 'full', detail: 1 },
                edgeRepresentation: { type: 'full', detail: 1 },
                maxNodes: 100,
                useInstancing: false,
                cullFrustum: true,
            },
            {
                index: 1,
                name: 'far',
                minDistance: 100,
                maxDistance: Infinity,
                minScreenSize: 0,
                maxScreenSize: 50,
                nodeRepresentation: { type: 'point', size: 1 },
                edgeRepresentation: { type: 'hidden' },
                maxNodes: 10000,
                useInstancing: true,
                cullFrustum: false,
            },
        ];

        const custom = createLODSystem({ levels: customLevels });
        expect(custom.levels).toHaveLength(2);
    });
});

// ============================================================================
// Auto-LOD Tests
// ============================================================================

describe('AutoLOD', () => {
    let lod: ReturnType<typeof createLODSystem>;
    let camera: ReturnType<typeof createMockCamera>;
    let nodes: ReturnType<typeof createTestNodes>;
    let autoLOD: ReturnType<typeof createAutoLOD>;

    beforeEach(() => {
        lod = createLODSystem();
        camera = createMockCamera(25);
        nodes = createTestNodes(10);
        autoLOD = createAutoLOD({
            camera: camera as any,
            lod,
            nodes: () => nodes,
            interval: 100,
            viewportWidth: 800,
            viewportHeight: 600,
        });
    });

    it('should have correct initial state', () => {
        expect(autoLOD.camera).toBe(camera);
        expect(autoLOD.lod).toBe(lod);
        expect(autoLOD.interval).toBe(100);
    });

    it('should calculate screen size', () => {
        const node = nodes[0];
        const screenSize = autoLOD.calculateScreenSize(node as any);

        expect(screenSize).toBeGreaterThan(0);
    });

    it('should update based on node count', () => {
        // Create more nodes than current level allows
        nodes = createTestNodes(200);
        lod.setLevel(0);

        autoLOD.update();

        expect(lod.currentLevel).toBe(1);
    });

    it('should update based on distance', () => {
        camera.setPosition(250);
        lod.setLevel(0);

        autoLOD.update();

        expect(lod.currentLevel).toBe(2); // ~250 distance => billboard level
    });

    it('should not update when autoSwitch disabled', () => {
        const noAuto = createLODSystem({ autoSwitch: false });
        const auto = createAutoLOD({
            camera: camera as any,
            lod: noAuto,
            nodes: () => nodes,
        });

        noAuto.setLevel(0);
        auto.update();

        expect(noAuto.currentLevel).toBe(0);
        expect(auto.shouldUpdate()).toBe(false);
    });

    it('should start and stop timer', () => {
        autoLOD.start();
        autoLOD.start(); // Double start should be safe

        autoLOD.stop();
        autoLOD.stop(); // Double stop should be safe

        expect(true).toBe(true);
    });

    it('should emit level change events', () => {
        const changes: Array<{ old: number; next: number }> = [];
        const unsub = autoLOD.onLevelChange((old, next) => changes.push({ old, next }));

        lod.setLevel(3);

        expect(changes).toHaveLength(1);
        expect(changes[0]).toEqual({ old: 0, next: 3 });

        unsub();
        lod.setLevel(4);
        expect(changes).toHaveLength(1);
    });
});

// ============================================================================
// LOD Utilities Tests
// ============================================================================

describe('LOD Utilities', () => {
    const levels = createDefaultLODLevels();

    it('should get node representation', () => {
        expect(getNodeRepresentation(levels[0]).type).toBe('full');
        expect(getNodeRepresentation(levels[2]).type).toBe('billboard');
        expect(getNodeRepresentation(levels[4]).type).toBe('hidden');
    });

    it('should get edge representation', () => {
        expect(getEdgeRepresentation(levels[0]).type).toBe('full');
        expect(getEdgeRepresentation(levels[1]).type).toBe('straight');
        expect(getEdgeRepresentation(levels[3]).type).toBe('bundled');
    });

    it('should check instancing flag', () => {
        expect(shouldUseInstancing(levels[0])).toBe(false);
        expect(shouldUseInstancing(levels[1])).toBe(true);
    });

    it('should check frustum culling flag', () => {
        expect(shouldCullFrustum(levels[0])).toBe(true);
        expect(shouldCullFrustum(levels[4])).toBe(false);
    });

    it('should compute LOD from distance', () => {
        expect(computeLODFromDistance(25, levels)).toBe(0);
        expect(computeLODFromDistance(100, levels)).toBe(1);
        expect(computeLODFromDistance(200, levels)).toBe(2);
        expect(computeLODFromDistance(600, levels)).toBe(3);
        expect(computeLODFromDistance(2000, levels)).toBe(4);
    });

    it('should compute LOD from screen size', () => {
        expect(computeLODFromScreenSize(200, levels)).toBe(0);
        expect(computeLODFromScreenSize(60, levels)).toBe(1);
        expect(computeLODFromScreenSize(20, levels)).toBe(2);
        expect(computeLODFromScreenSize(5, levels)).toBe(3);
        expect(computeLODFromScreenSize(1, levels)).toBe(4);
    });

    it('should clamp distance below range', () => {
        expect(computeLODFromDistance(-100, levels)).toBe(0);
    });
});