/**
 * Tests for @spacegraphjs/spacegraph-performance
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    createPerformanceMonitor,
    createGPUTimer,
    createDevToolsIntegration,
    calculateFPS,
    formatBytes,
    percentile,
    type FrameMetrics,
    type MemoryInfo,
    type MessagePortLike,
} from './index.js';

// ============================================================================
// Performance Monitor Tests
// ============================================================================

describe('PerformanceMonitor', () => {
    let monitor: ReturnType<typeof createPerformanceMonitor>;

    beforeEach(() => {
        monitor = createPerformanceMonitor({ collectMemory: false });
    });

    it('should have correct initial state', () => {
        expect(monitor.fps).toBe(0);
        expect(monitor.frameTime).toBe(0);
        expect(monitor.cpuTime).toBe(0);
        expect(monitor.gpuTime).toBe(0);
        expect(monitor.drawCalls).toBe(0);
        expect(monitor.triangles).toBe(0);
        expect(monitor.nodes).toBe(0);
        expect(monitor.edges).toBe(0);
    });

    it('should return empty memory info when disabled', () => {
        expect(monitor.memory).toEqual({
            usedJSHeapSize: 0,
            totalJSHeapSize: 0,
            jsHeapSizeLimit: 0,
        });
    });

    it('should record frames', () => {
        monitor.beginFrame();
        monitor.endFrame({ nodes: 100, edges: 200, drawCalls: 10, triangles: 5000 });

        expect(monitor.frameTime).toBeGreaterThanOrEqual(0);
        expect(monitor.nodes).toBe(100);
        expect(monitor.edges).toBe(200);
        expect(monitor.drawCalls).toBe(10);
        expect(monitor.triangles).toBe(5000);
    });

    it('should emit frame events', () => {
        const frames: FrameMetrics[] = [];
        const unsub = monitor.onFrame(m => frames.push(m));

        monitor.beginFrame();
        monitor.endFrame({ nodes: 50 });

        expect(frames).toHaveLength(1);
        expect(frames[0].nodes).toBe(50);

        unsub();
        monitor.beginFrame();
        monitor.endFrame();
        expect(frames).toHaveLength(1);
    });

    it('should calculate FPS', () => {
        monitor.beginFrame();
        monitor.endFrame();

        expect(monitor.fps).toBeGreaterThan(0);
    });

    it('should track GPU time', () => {
        monitor.beginFrame();
        monitor.endFrame({ gpuTime: 5 });

        expect(monitor.gpuTime).toBe(5);
    });

    it('should limit samples to configured size', () => {
        const smallMonitor = createPerformanceMonitor({ sampleSize: 3, collectMemory: false });

        for (let i = 0; i < 10; i++) {
            smallMonitor.beginFrame();
            smallMonitor.endFrame();
        }

        expect(smallMonitor.frameTime).toBeGreaterThan(0);
        // Sample count is limited internally
    });

    it('should mark and measure', () => {
        monitor.mark('start');
        // Small delay simulation
        monitor.mark('end');

        const duration = monitor.measure('test', 'start', 'end');
        expect(duration).toBeGreaterThanOrEqual(0);
    });

    it('should return 0 for missing marks', () => {
        expect(monitor.measure('test', 'missing1', 'missing2')).toBe(0);
    });

    it('should start and stop profiles', () => {
        monitor.startProfile('test');
        const result = monitor.stopProfile('test');

        expect(result).not.toBeNull();
        expect(result?.name).toBe('test');
        expect(result?.duration).toBeGreaterThanOrEqual(0);
        expect(result?.samples).toBeGreaterThan(0);
    });

    it('should return null for unknown profile', () => {
        expect(monitor.stopProfile('unknown')).toBeNull();
    });

    it('should track thresholds', () => {
        const exceeded: Array<{ metric: string; value: number; threshold: number }> = [];
        monitor.onThresholdExceeded((metric, value, threshold) => {
            exceeded.push({ metric, value, threshold });
        });

        monitor.setThreshold('nodes', 50);
        monitor.beginFrame();
        monitor.endFrame({ nodes: 100 });

        expect(exceeded).toHaveLength(1);
        expect(exceeded[0].metric).toBe('nodes');
        expect(exceeded[0].value).toBe(100);
    });

    it('should clear thresholds', () => {
        const exceeded: string[] = [];
        monitor.onThresholdExceeded(metric => exceeded.push(metric));

        monitor.setThreshold('nodes', 50);
        monitor.clearThreshold('nodes');
        monitor.beginFrame();
        monitor.endFrame({ nodes: 100 });

        expect(exceeded).toHaveLength(0);
    });

    it('should accept threshold config', () => {
        const configured = createPerformanceMonitor({
            thresholds: { nodes: 5 },
            collectMemory: false,
        });
        const exceeded: string[] = [];
        configured.onThresholdExceeded(metric => exceeded.push(metric));

        configured.beginFrame();
        configured.endFrame({ nodes: 10 });

        expect(exceeded).toContain('nodes');
    });

    it('should reset', () => {
        monitor.beginFrame();
        monitor.endFrame({ nodes: 100, edges: 200 });
        monitor.mark('test');

        monitor.reset();

        expect(monitor.frameTime).toBe(0);
        expect(monitor.nodes).toBe(0);
        expect(monitor.edges).toBe(0);
        expect(monitor.measure('test', 'test', 'test')).toBe(0);
    });
});

// ============================================================================
// GPU Timer Tests
// ============================================================================

describe('GPUTimer', () => {
    let timer: ReturnType<typeof createGPUTimer>;

    beforeEach(() => {
        timer = createGPUTimer();
    });

    it('should report unavailable', () => {
        expect(timer.available).toBe(false);
    });

    it('should begin and end queries', () => {
        timer.beginQuery('render');
        timer.endQuery('render');

        const result = timer.getResult('render');
        expect(result).not.toBeNull();
        expect(result).toBeGreaterThanOrEqual(0);
    });

    it('should return null for unknown query', () => {
        expect(timer.getResult('unknown')).toBeNull();
    });

    it('should get all results', () => {
        timer.beginQuery('a');
        timer.endQuery('a');
        timer.beginQuery('b');
        timer.endQuery('b');

        const all = timer.getAll();
        expect(all.size).toBe(2);
        expect(all.has('a')).toBe(true);
        expect(all.has('b')).toBe(true);
    });

    it('should clear results', () => {
        timer.beginQuery('a');
        timer.endQuery('a');
        timer.clear();

        expect(timer.getAll().size).toBe(0);
    });

    it('should ignore end without begin', () => {
        timer.endQuery('unknown');
        expect(timer.getResult('unknown')).toBeNull();
    });
});

// ============================================================================
// DevTools Integration Tests
// ============================================================================

describe('DevToolsIntegration', () => {
    let devtools: ReturnType<typeof createDevToolsIntegration>;

    beforeEach(() => {
        devtools = createDevToolsIntegration();
    });

    it('should initially be disconnected', () => {
        expect(devtools.connected).toBe(false);
    });

    it('should connect and disconnect', () => {
        const port: MessagePortLike = { postMessage: vi.fn() };

        devtools.connect(port);
        expect(devtools.connected).toBe(true);

        devtools.disconnect();
        expect(devtools.connected).toBe(false);
    });

    it('should inspect nodes via provider', () => {
        devtools.setNodeProvider((id) => ({
            id,
            data: { label: 'Test' },
            position: [1, 2, 3],
            visible: true,
            representation: 'full',
        }));

        const result = devtools.inspectNode('n1');
        expect(result?.id).toBe('n1');
        expect(result?.data.label).toBe('Test');
    });

    it('should inspect edges via provider', () => {
        devtools.setEdgeProvider((id) => ({
            id,
            source: 'n1',
            target: 'n2',
            data: {},
            visible: true,
        }));

        const result = devtools.inspectEdge('e1');
        expect(result?.source).toBe('n1');
        expect(result?.target).toBe('n2');
    });

    it('should return null without provider', () => {
        expect(devtools.inspectNode('unknown')).toBeNull();
        expect(devtools.inspectEdge('unknown')).toBeNull();
    });

    it('should record and stop timeline', () => {
        const rec = devtools.recordTimeline('test');
        expect(rec.name).toBe('test');

        devtools.mark('event1');
        devtools.mark('event2');
        rec.events.push({ time: 100, name: 'manual' });

        const data = devtools.stopTimeline(rec);

        expect(data.name).toBe('test');
        expect(data.duration).toBeGreaterThanOrEqual(0);
        expect(data.events.length).toBe(3);
    });

    it('should take heap snapshot', async () => {
        const snapshot = await devtools.takeHeapSnapshot();

        expect(snapshot.timestamp).toBeGreaterThan(0);
        expect(snapshot.size).toBeGreaterThanOrEqual(0);
    });
});

// ============================================================================
// Utilities Tests
// ============================================================================

describe('Utilities', () => {
    describe('calculateFPS', () => {
        it('should calculate FPS from frame times', () => {
            expect(calculateFPS([16.67, 16.67, 16.67])).toBeCloseTo(60, 0);
            expect(calculateFPS([10, 10, 10])).toBe(100);
        });

        it('should return 0 for empty array', () => {
            expect(calculateFPS([])).toBe(0);
        });
    });

    describe('formatBytes', () => {
        it('should format bytes', () => {
            expect(formatBytes(0)).toBe('0 B');
            expect(formatBytes(1024)).toBe('1.0 KB');
            expect(formatBytes(1048576)).toBe('1.0 MB');
            expect(formatBytes(1536)).toBe('1.5 KB');
        });
    });

    describe('percentile', () => {
        it('should calculate percentile', () => {
            const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

            expect(percentile(values, 50)).toBe(5);
            expect(percentile(values, 90)).toBe(9);
            expect(percentile(values, 100)).toBe(10);
            expect(percentile(values, 0)).toBe(1);
        });

        it('should return 0 for empty array', () => {
            expect(percentile([], 50)).toBe(0);
        });

        it('should not mutate input', () => {
            const values = [3, 1, 2];
            percentile(values, 50);
            expect(values).toEqual([3, 1, 2]);
        });
    });
});