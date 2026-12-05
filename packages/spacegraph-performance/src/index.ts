// ============================================================================
// Types
// ============================================================================

/** Memory information. */
export interface MemoryInfo {
    usedJSHeapSize: number;
    totalJSHeapSize: number;
    jsHeapSizeLimit: number;
}

/** Frame metrics. */
export interface FrameMetrics {
    timestamp: number;
    frameTime: number;
    fps: number;
    cpuTime: number;
    gpuTime: number;
    drawCalls: number;
    triangles: number;
    nodes: number;
    edges: number;
}

/** Profile result. */
export interface ProfileResult {
    name: string;
    duration: number;
    samples: number;
    average: number;
    min: number;
    max: number;
}

/** Performance monitor interface. */
export interface PerformanceMonitor {
    readonly fps: number;
    readonly frameTime: number;
    readonly gpuTime: number;
    readonly cpuTime: number;
    readonly memory: MemoryInfo;
    readonly drawCalls: number;
    readonly triangles: number;
    readonly nodes: number;
    readonly edges: number;

    mark(name: string): void;
    measure(name: string, start: string, end: string): number;
    startProfile(name: string): void;
    stopProfile(name: string): ProfileResult | null;

    // Frame recording
    beginFrame(): void;
    endFrame(stats?: Partial<FrameMetrics>): void;

    // Threshold monitoring
    setThreshold(metric: string, value: number): void;
    clearThreshold(metric: string): void;

    // Events
    onFrame: (callback: (m: FrameMetrics) => void) => () => void;
    onThresholdExceeded: (callback: (metric: string, value: number, threshold: number) => void) => () => void;

    // Reset
    reset(): void;
}

/** Performance configuration. */
export interface PerformanceConfig {
    sampleSize?: number;
    collectMemory?: boolean;
    thresholds?: Record<string, number>;
}

/** GPU timer interface. */
export interface GPUTimer {
    beginQuery(name: string): void;
    endQuery(name: string): void;
    getResult(name: string): number | null;
    getAll(): Map<string, number>;
    clear(): void;
    readonly available: boolean;
}

/** Node inspection result. */
export interface NodeInspection {
    id: string;
    data: Record<string, unknown>;
    position: [number, number, number] | null;
    visible: boolean;
    representation: string;
}

/** Edge inspection result. */
export interface EdgeInspection {
    id: string;
    source: string;
    target: string;
    data: Record<string, unknown>;
    visible: boolean;
}

/** Timeline recording. */
export interface TimelineRecording {
    name: string;
    startTime: number;
    events: Array<{ time: number; name: string; data?: unknown }>;
}

/** Timeline data. */
export interface TimelineData {
    name: string;
    duration: number;
    events: Array<{ time: number; name: string; data?: unknown }>;
}

/** Heap snapshot placeholder. */
export interface HeapSnapshot {
    timestamp: number;
    size: number;
}

/** DevTools integration interface. */
export interface DevToolsIntegration {
    connect(port: MessagePortLike): void;
    disconnect(): void;
    readonly connected: boolean;

    inspectNode(id: string): NodeInspection | null;
    inspectEdge(id: string): EdgeInspection | null;
    setNodeProvider(fn: (id: string) => NodeInspection | null): void;
    setEdgeProvider(fn: (id: string) => EdgeInspection | null): void;

    recordTimeline(name: string): TimelineRecording;
    stopTimeline(rec: TimelineRecording): TimelineData;
    takeHeapSnapshot(): Promise<HeapSnapshot>;

    mark(name: string): void;
}

/** MessagePort-like interface. */
export interface MessagePortLike {
    postMessage(message: unknown): void;
    addEventListener?(type: string, listener: (event: unknown) => void): void;
    removeEventListener?(type: string, listener: (event: unknown) => void): void;
    onmessage?: ((event: unknown) => void) | null;
}

// ============================================================================
// Performance Monitor
// ============================================================================

/** Create a performance monitor. */
export function createPerformanceMonitor(config: PerformanceConfig = {}): PerformanceMonitor {
    const sampleSize = config.sampleSize ?? 60;
    const frameTimes: number[] = [];
    const cpuTimes: number[] = [];
    const gpuTimes: number[] = [];
    const marks = new Map<string, number>();
    const profiles = new Map<string, number[]>();
    const thresholds = new Map<string, number>(Object.entries(config.thresholds ?? {}));

    let frameStart = 0;
    let lastFrameTime = 0;
    let drawCalls = 0;
    let triangles = 0;
    let nodes = 0;
    let edges = 0;

    const frameListeners = new Set<(m: FrameMetrics) => void>();
    const thresholdListeners = new Set<(metric: string, value: number, threshold: number) => void>();

    const average = (arr: number[]): number =>
        arr.length === 0 ? 0 : arr.reduce((a, b) => a + b, 0) / arr.length;

    const pushSample = (arr: number[], value: number) => {
        arr.push(value);
        if (arr.length > sampleSize) arr.shift();
    };

    const checkThresholds = (metrics: FrameMetrics) => {
        const values: Record<string, number> = {
            fps: metrics.fps,
            frameTime: metrics.frameTime,
            cpuTime: metrics.cpuTime,
            gpuTime: metrics.gpuTime,
            drawCalls: metrics.drawCalls,
            triangles: metrics.triangles,
            nodes: metrics.nodes,
            edges: metrics.edges,
        };

        for (const [metric, threshold] of thresholds) {
            const value = values[metric];
            if (value !== undefined && value > threshold) {
                for (const listener of thresholdListeners) {
                    try {
                        listener(metric, value, threshold);
                    } catch {
                        // Ignore listener errors
                    }
                }
            }
        }
    };

    const getMemory = (): MemoryInfo => {
        if (config.collectMemory === false) {
            return { usedJSHeapSize: 0, totalJSHeapSize: 0, jsHeapSizeLimit: 0 };
        }
        const perf = globalThis.performance as Performance & { memory?: MemoryInfo };
        return perf?.memory ?? { usedJSHeapSize: 0, totalJSHeapSize: 0, jsHeapSizeLimit: 0 };
    };

    return {
        get fps() { return frameTimes.length > 0 ? 1000 / average(frameTimes) : 0; },
        get frameTime() { return average(frameTimes); },
        get cpuTime() { return average(cpuTimes); },
        get gpuTime() { return average(gpuTimes); },
        get memory() { return getMemory(); },
        get drawCalls() { return drawCalls; },
        get triangles() { return triangles; },
        get nodes() { return nodes; },
        get edges() { return edges; },

        mark(name: string) {
            marks.set(name, performance.now());
        },

        measure(name: string, start: string, end: string) {
            const startTime = marks.get(start);
            const endTime = marks.get(end);
            if (startTime === undefined || endTime === undefined) return 0;
            const duration = endTime - startTime;
            marks.set(name, duration);
            return duration;
        },

        startProfile(name: string) {
            profiles.set(name, [performance.now()]);
        },

        stopProfile(name: string) {
            const samples = profiles.get(name);
            if (!samples) return null;

            samples.push(performance.now());
            const start = samples[0];
            const end = samples[samples.length - 1];
            const duration = end - start;

            profiles.delete(name);
            return {
                name,
                duration,
                samples: samples.length,
                average: duration / Math.max(1, samples.length - 1),
                min: Math.min(...samples),
                max: Math.max(...samples),
            };
        },

        beginFrame() {
            frameStart = performance.now();
        },

        endFrame(stats) {
            const now = performance.now();
            const frameTime = now - frameStart;
            pushSample(frameTimes, frameTime);

            const cpuTime = stats?.cpuTime ?? frameTime;
            pushSample(cpuTimes, cpuTime);

            if (stats?.gpuTime !== undefined) {
                pushSample(gpuTimes, stats.gpuTime);
            }

            drawCalls = stats?.drawCalls ?? drawCalls;
            triangles = stats?.triangles ?? triangles;
            nodes = stats?.nodes ?? nodes;
            edges = stats?.edges ?? edges;

            const metrics: FrameMetrics = {
                timestamp: now,
                frameTime,
                fps: frameTimes.length > 0 ? 1000 / average(frameTimes) : 0,
                cpuTime,
                gpuTime: average(gpuTimes),
                drawCalls,
                triangles,
                nodes,
                edges,
            };

            lastFrameTime = now;

            for (const listener of frameListeners) {
                try {
                    listener(metrics);
                } catch {
                    // Ignore listener errors
                }
            }

            checkThresholds(metrics);
        },

        setThreshold(metric: string, value: number) {
            thresholds.set(metric, value);
        },

        clearThreshold(metric: string) {
            thresholds.delete(metric);
        },

        onFrame(callback: (m: FrameMetrics) => void) {
            frameListeners.add(callback);
            return () => frameListeners.delete(callback);
        },

        onThresholdExceeded(callback: (metric: string, value: number, threshold: number) => void) {
            thresholdListeners.add(callback);
            return () => thresholdListeners.delete(callback);
        },

        reset() {
            frameTimes.length = 0;
            cpuTimes.length = 0;
            gpuTimes.length = 0;
            marks.clear();
            profiles.clear();
            drawCalls = 0;
            triangles = 0;
            nodes = 0;
            edges = 0;
        },
    };
}

// ============================================================================
// GPU Timer
// ============================================================================

/** Create a GPU timer (no-op fallback). */
export function createGPUTimer(): GPUTimer {
    const results = new Map<string, number>();
    const active = new Map<string, number>();

    return {
        available: false,

        beginQuery(name: string) {
            active.set(name, performance.now());
        },

        endQuery(name: string) {
            const start = active.get(name);
            if (start !== undefined) {
                results.set(name, (performance.now() - start) * 1e6); // Convert to nanoseconds
                active.delete(name);
            }
        },

        getResult(name: string) {
            return results.get(name) ?? null;
        },

        getAll() {
            return new Map(results);
        },

        clear() {
            results.clear();
            active.clear();
        },
    };
}

// ============================================================================
// DevTools Integration
// ============================================================================

/** Create DevTools integration. */
export function createDevToolsIntegration(): DevToolsIntegration {
    let port: MessagePortLike | null = null;
    let nodeProvider: (id: string) => NodeInspection | null = () => null;
    let edgeProvider: (id: string) => EdgeInspection | null = () => null;
    const recordings = new Map<string, TimelineRecording>();

    return {
        get connected() { return port !== null; },

        connect(newPort: MessagePortLike) {
            port = newPort;
        },

        disconnect() {
            port = null;
        },

        inspectNode(id: string) {
            return nodeProvider(id);
        },

        inspectEdge(id: string) {
            return edgeProvider(id);
        },

        setNodeProvider(fn) {
            nodeProvider = fn;
        },

        setEdgeProvider(fn) {
            edgeProvider = fn;
        },

        recordTimeline(name: string) {
            const rec: TimelineRecording = {
                name,
                startTime: performance.now(),
                events: [],
            };
            recordings.set(name, rec);
            return rec;
        },

        stopTimeline(rec: TimelineRecording) {
            const duration = performance.now() - rec.startTime;
            recordings.delete(rec.name);
            return {
                name: rec.name,
                duration,
                events: [...rec.events],
            };
        },

        async takeHeapSnapshot() {
            const memory = (globalThis.performance as Performance & { memory?: MemoryInfo })?.memory;
            return {
                timestamp: performance.now(),
                size: memory?.usedJSHeapSize ?? 0,
            };
        },

        mark(name: string) {
            for (const rec of recordings.values()) {
                rec.events.push({ time: performance.now() - rec.startTime, name });
            }
        },
    };
}

// ============================================================================
// Utilities
// ============================================================================

/** Calculate FPS from frame times. */
export function calculateFPS(frameTimes: number[]): number {
    if (frameTimes.length === 0) return 0;
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    return avg > 0 ? 1000 / avg : 0;
}

/** Format bytes to human-readable string. */
export function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[Math.min(i, units.length - 1)]}`;
}

/** Compute percentile from sorted values. */
export function percentile(values: number[], p: number): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const index = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[Math.max(0, index)];
}

// Types are exported via their declarations above.