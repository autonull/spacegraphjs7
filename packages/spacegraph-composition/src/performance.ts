/** Frame metrics, GPU timing and DevTools hooks — absent from kernel/shared/core. */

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

export interface ProfileResult {
    name: string;
    duration: number;
    samples: number;
    average: number;
    min: number;
    max: number;
}

export interface PerformanceMonitor {
    readonly fps: number;
    readonly frameTime: number;
    readonly cpuTime: number;
    readonly gpuTime: number;
    readonly drawCalls: number;
    readonly triangles: number;
    readonly nodes: number;
    readonly edges: number;
    mark(name: string): void;
    measure(name: string, start: string, end: string): number;
    startProfile(name: string): void;
    stopProfile(name: string): ProfileResult | null;
    beginFrame(): void;
    endFrame(stats?: Partial<FrameMetrics>): void;
    setThreshold(metric: string, value: number): void;
    clearThreshold(metric: string): void;
    onFrame(fn: (m: FrameMetrics) => void): () => void;
    onThresholdExceeded(fn: (metric: string, value: number, threshold: number) => void): () => void;
    reset(): void;
}

export interface PerformanceConfig {
    sampleSize?: number;
    thresholds?: Record<string, number>;
}

export function createPerformanceMonitor(config: PerformanceConfig = {}): PerformanceMonitor {
    const limit = config.sampleSize ?? 60;
    const frames: number[] = [];
    const cpu: number[] = [];
    const gpu: number[] = [];
    const marks = new Map<string, number>();
    const profiles = new Map<string, number[]>();
    const thresholds = new Map(Object.entries(config.thresholds ?? {}));
    const frameListeners = new Set<(m: FrameMetrics) => void>();
    const thresholdListeners = new Set<(metric: string, value: number, threshold: number) => void>();

    let frameStart = 0;
    let drawCalls = 0;
    let triangles = 0;
    let nodes = 0;
    let edges = 0;

    const mean = (samples: number[]): number =>
        samples.length === 0 ? 0 : samples.reduce((sum, value) => sum + value, 0) / samples.length;

    const push = (samples: number[], value: number): void => {
        samples.push(value);
        if (samples.length > limit) samples.shift();
    };

    return {
        get fps() { return frames.length === 0 ? 0 : 1000 / mean(frames); },
        get frameTime() { return mean(frames); },
        get cpuTime() { return mean(cpu); },
        get gpuTime() { return mean(gpu); },
        get drawCalls() { return drawCalls; },
        get triangles() { return triangles; },
        get nodes() { return nodes; },
        get edges() { return edges; },

        mark(name) { marks.set(name, performance.now()); },
        measure(name, start, end) {
            const from = marks.get(start);
            const to = marks.get(end);
            if (from === undefined || to === undefined) return 0;
            marks.set(name, to - from);
            return to - from;
        },
        startProfile(name) { profiles.set(name, [performance.now()]); },
        stopProfile(name) {
            const samples = profiles.get(name);
            if (!samples) return null;
            samples.push(performance.now());
            const [start, end] = [samples[0], samples[samples.length - 1]];
            profiles.delete(name);
            return {
                name,
                duration: end - start,
                samples: samples.length,
                average: (end - start) / Math.max(1, samples.length - 1),
                min: Math.min(...samples),
                max: Math.max(...samples),
            };
        },

        beginFrame() { frameStart = performance.now(); },
        endFrame(stats) {
            const now = performance.now();
            const frameTime = now - frameStart;
            push(frames, frameTime);
            push(cpu, stats?.cpuTime ?? frameTime);
            if (stats?.gpuTime !== undefined) push(gpu, stats.gpuTime);

            drawCalls = stats?.drawCalls ?? drawCalls;
            triangles = stats?.triangles ?? triangles;
            nodes = stats?.nodes ?? nodes;
            edges = stats?.edges ?? edges;

            const metrics: FrameMetrics = {
                timestamp: now,
                frameTime,
                fps: frames.length === 0 ? 0 : 1000 / mean(frames),
                cpuTime: mean(cpu),
                gpuTime: mean(gpu),
                drawCalls,
                triangles,
                nodes,
                edges,
            };

            for (const listener of frameListeners) listener(metrics);

            const values: Record<string, number> = {
                fps: metrics.fps, frameTime, cpuTime: metrics.cpuTime, gpuTime: metrics.gpuTime,
                drawCalls, triangles, nodes, edges,
            };
            for (const [metric, threshold] of thresholds) {
                if (values[metric] > threshold) {
                    for (const listener of thresholdListeners) listener(metric, values[metric], threshold);
                }
            }
        },

        setThreshold(metric, value) { thresholds.set(metric, value); },
        clearThreshold(metric) { thresholds.delete(metric); },
        onFrame(fn) { frameListeners.add(fn); return () => frameListeners.delete(fn); },
        onThresholdExceeded(fn) { thresholdListeners.add(fn); return () => thresholdListeners.delete(fn); },
        reset() {
            frames.length = 0;
            cpu.length = 0;
            gpu.length = 0;
            marks.clear();
            profiles.clear();
            drawCalls = 0;
            triangles = 0;
            nodes = 0;
            edges = 0;
        },
    };
}

export interface GPUTimer {
    readonly available: boolean;
    beginQuery(name: string): void;
    endQuery(name: string): void;
    getResult(name: string): number | null;
    getAll(): ReadonlyMap<string, number>;
    clear(): void;
}

/** CPU-timed fallback; hosts with WebGL2/WebGPU can replace this. */
export function createGPUTimer(): GPUTimer {
    const results = new Map<string, number>();
    const active = new Map<string, number>();
    return {
        available: false,
        beginQuery(name) { active.set(name, performance.now()); },
        endQuery(name) {
            const start = active.get(name);
            if (start !== undefined) {
                results.set(name, (performance.now() - start) * 1e6);
                active.delete(name);
            }
        },
        getResult: (name) => results.get(name) ?? null,
        getAll: () => new Map(results),
        clear() { results.clear(); active.clear(); },
    };
}

export interface TimelineRecording {
    name: string;
    startTime: number;
    events: Array<{ time: number; name: string; data?: unknown }>;
}

export interface DevToolsIntegration {
    readonly connected: boolean;
    connect(port: { postMessage(message: unknown): void }): void;
    disconnect(): void;
    recordTimeline(name: string): TimelineRecording;
    stopTimeline(recording: TimelineRecording): { name: string; duration: number; events: TimelineRecording['events'] };
    mark(name: string): void;
}

export function createDevToolsIntegration(): DevToolsIntegration {
    const recordings = new Map<string, TimelineRecording>();
    let connected = false;
    return {
        get connected() { return connected; },
        connect() { connected = true; },
        disconnect() { connected = false; },
        recordTimeline(name) {
            const recording = { name, startTime: performance.now(), events: [] };
            recordings.set(name, recording);
            return recording;
        },
        stopTimeline(recording) {
            const duration = performance.now() - recording.startTime;
            recordings.delete(recording.name);
            return { name: recording.name, duration, events: [...recording.events] };
        },
        mark(name) {
            for (const recording of recordings.values()) {
                recording.events.push({ time: performance.now() - recording.startTime, name });
            }
        },
    };
}

export const calculateFPS = (frameTimes: number[]): number =>
    frameTimes.length === 0 ? 0 : 1000 / (frameTimes.reduce((sum, value) => sum + value, 0) / frameTimes.length);

export function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / 1024 ** index).toFixed(1)} ${units[index]}`;
}

export function percentile(values: number[], p: number): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}
