/**
 * Frame metrics and profiling results a monitor reports. One shape for the composition monitor,
 * the devtools wire protocol and benchmark samplers, so every host reads the same numbers.
 */

/** One frame's timings and scene counters. */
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

/** Aggregated frame times over one profiling span. */
export interface ProfileResult {
    name: string;
    duration: number;
    samples: number;
    average: number;
    min: number;
    max: number;
}
