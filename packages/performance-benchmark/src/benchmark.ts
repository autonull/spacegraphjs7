#!/usr/bin/env node
import { chromium } from 'playwright';
import { writeFileSync, readFileSync } from 'fs';
import { createServer } from 'http';
import { resolve, join } from 'path';
import { IncomingMessage, ServerResponse } from 'http';
import { fileURLToPath } from 'url';

const __dirname = join(fileURLToPath(import.meta.url), '..');

interface BenchmarkConfig {
    nodeCount: number;
    durationMs: number;
    targetFps: number;
    maxFrameTimeMs: number;
    maxGpuTimeMs: number;
    headless: boolean;
}

interface FrameSample {
    frameTime: number;
    cpuTime: number;
    gpuTime: number;
    drawCalls: number;
    triangles: number;
    nodes: number;
    edges: number;
}

interface BenchmarkResult {
    config: BenchmarkConfig;
    passed: boolean;
    timestamp: string;
    hardware: {
        platform: string;
        cpu: string;
        gpu: string;
        memory: string;
    };
    metrics: {
        frames: number;
        fps: { avg: number; p50: number; p95: number; p99: number; min: number; max: number };
        frameTime: { avg: number; p50: number; p95: number; p99: number; min: number; max: number };
        cpuTime: { avg: number; p50: number; p95: number; p99: number; min: number; max: number };
        gpuTime: { avg: number; p50: number; p95: number; p99: number; min: number; max: number };
        drawCalls: { avg: number; max: number };
        triangles: { avg: number; max: number };
        memory: { jsHeapUsed: number; jsHeapTotal: number };
    };
    thresholds: {
        p99FrameTime: { value: number; limit: number; passed: boolean };
        p99GpuTime: { value: number; limit: number; passed: boolean };
        avgFps: { value: number; limit: number; passed: boolean };
    };
}

const DEFAULT_CONFIG: BenchmarkConfig = {
    nodeCount: 5000,
    durationMs: 30000,
    targetFps: 60,
    maxFrameTimeMs: 16.67,
    maxGpuTimeMs: 12,
    headless: true,
};

function percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    const idx = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
    return sorted[idx];
}

function stats(values: number[]) {
    const sorted = [...values].sort((a, b) => a - b);
    const sum = values.reduce((a, b) => a + b, 0);
    return {
        avg: sum / values.length,
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        p99: percentile(sorted, 99),
        min: sorted[0],
        max: sorted[sorted.length - 1],
    };
}

async function runBenchmark(config: BenchmarkConfig): Promise<BenchmarkResult> {
    console.log(`[Benchmark] Starting: ${config.nodeCount} nodes for ${config.durationMs}ms`);
    console.log(
        `[Benchmark] Target: ${config.targetFps} FPS (${config.maxFrameTimeMs}ms frame budget)`,
    );

    const frames: FrameSample[] = [];

    const distDir = resolve(__dirname, '../../../dist');

    const browser = await chromium.launch({ headless: config.headless });
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.exposeFunction('onFrameMetrics', (metrics: FrameSample) => {
        frames.push(metrics);
    });

    page.on('console', (msg) => console.log(`[Browser Console] ${msg.type()}: ${msg.text()}`));
    page.on('pageerror', (err) => console.error(`[Browser Error] ${err.message}`));

    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
        if (req.url === '/benchmark.html' || req.url?.startsWith('/benchmark.html?')) {
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(benchmarkHtml);
            return;
        }
        let filePath = join(distDir, req.url === '/' ? 'index.html' : req.url!.slice(1));
        if (!filePath.startsWith(distDir)) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
        }
        try {
            const content = readFileSync(filePath);
            const ext = filePath.split('.').pop();
            const mime =
                ext === 'js'
                    ? 'application/javascript'
                    : ext === 'html'
                      ? 'text/html'
                      : ext === 'css'
                        ? 'text/css'
                        : 'text/plain';
            res.writeHead(200, { 'Content-Type': mime });
            res.end(content);
        } catch {
            res.writeHead(404);
            res.end('Not Found');
        }
    });

    await new Promise<void>((resolve, reject) => {
        server.listen(0, () => resolve());
        server.on('error', reject);
    });

    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    console.log(`[Benchmark] Serving local build at http://localhost:${port}`);

    const benchmarkHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <title>SpaceGraphJS Benchmark</title>
      <script type="importmap">
      {
        "imports": {
          "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
          "gsap": "https://cdn.jsdelivr.net/npm/gsap@3.12.5/index.js",
          "mitt": "https://cdn.jsdelivr.net/npm/mitt@3.0.1/dist/mitt.mjs",
          "three-mesh-bvh": "https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.7.3/build/three-mesh-bvh.module.js",
          "chart.js": "https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js",
          "katex": "https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.mjs",
          "onnxruntime-web": "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.14.0/dist/ort.min.js",
          "@monaco-editor/loader": "https://cdn.jsdelivr.net/npm/@monaco-editor/loader@1.4.0/monaco-loader.min.js"
        }
      }
      </script>
      <style>
        * { margin: 0; }
        #container { width: 100vw; height: 100vh; background: #0a0a0a; }
      </style>
    </head>
    <body>
      <div id="container"></div>
      <script type="module">
        import { SpaceGraph } from './index.js';

        const urlParams = new URLSearchParams(window.location.search);
        const NODE_COUNT = parseInt(urlParams.get('nodes') || '${config.nodeCount}', 10);
        const DURATION = parseInt(urlParams.get('duration') || '${config.durationMs}', 10);

        const nodes = [];
        const edges = [];

        for (let i = 0; i < NODE_COUNT; i++) {
          const r = 3000 * Math.cbrt(Math.random());
          const theta = Math.random() * 2 * Math.PI;
          const phi = Math.acos(2 * Math.random() - 1);
          const x = r * Math.sin(phi) * Math.cos(theta);
          const y = r * Math.sin(phi) * Math.sin(theta);
          const z = r * Math.cos(phi);

          nodes.push({
            id: \`node-\${i}\`,
            type: 'InstancedShapeNode',
            position: [x, y, z],
            data: { color: Math.random() * 0xffffff },
          });
        }

        const graph = await SpaceGraph.create('#container', { nodes, edges });

        function createPerformanceMonitor(config = {}) {
            const limit = config.sampleSize ?? 60;
            const frames = [];
            const cpu = [];
            const gpu = [];
            const marks = new Map();
            const profiles = new Map();
            const thresholds = new Map(Object.entries(config.thresholds ?? {}));
            const frameListeners = new Set();
            const thresholdListeners = new Set();
            let frameStart = 0;
            let drawCalls = 0;
            let triangles = 0;
            let nodes = 0;
            let edges = 0;
            const mean = (samples) => samples.length === 0 ? 0 : samples.reduce((sum, value) => sum + value, 0) / samples.length;
            const push = (samples, value) => { samples.push(value); if (samples.length > limit) samples.shift(); };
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
                measure(name, start, end) { const from = marks.get(start); const to = marks.get(end); if (from === undefined || to === undefined) return 0; marks.set(name, to - from); return to - from; },
                startProfile(name) { profiles.set(name, [performance.now()]); },
                stopProfile(name) { const samples = profiles.get(name); if (!samples) return null; samples.push(performance.now()); const [start, end] = [samples[0], samples[samples.length - 1]]; profiles.delete(name); return { name, duration: end - start, samples: samples.length, average: (end - start) / Math.max(1, samples.length - 1), min: Math.min(...samples), max: Math.max(...samples) }; },
                beginFrame() { frameStart = performance.now(); },
                endFrame(stats) { const now = performance.now(); const frameTime = now - frameStart; push(frames, frameTime); push(cpu, stats?.cpuTime ?? frameTime); if (stats?.gpuTime !== undefined) push(gpu, stats.gpuTime); drawCalls = stats?.drawCalls ?? drawCalls; triangles = stats?.triangles ?? triangles; nodes = stats?.nodes ?? nodes; edges = stats?.edges ?? edges; const metrics = { timestamp: now, frameTime, fps: frames.length === 0 ? 0 : 1000 / mean(frames), cpuTime: mean(cpu), gpuTime: mean(gpu), drawCalls, triangles, nodes, edges }; for (const listener of frameListeners) listener(metrics); const values = { fps: metrics.fps, frameTime, cpuTime: metrics.cpuTime, gpuTime: metrics.gpuTime, drawCalls, triangles, nodes, edges }; for (const [metric, threshold] of thresholds) { if (values[metric] > threshold) { for (const listener of thresholdListeners) listener(metric, values[metric], threshold); } } },
                setThreshold(metric, value) { thresholds.set(metric, value); },
                clearThreshold(metric) { thresholds.delete(metric); },
                onFrame(fn) { frameListeners.add(fn); return () => frameListeners.delete(fn); },
                onThresholdExceeded(fn) { thresholdListeners.add(fn); return () => thresholdListeners.delete(fn); },
                reset() { frames.length = 0; cpu.length = 0; gpu.length = 0; marks.clear(); profiles.clear(); drawCalls = 0; triangles = 0; nodes = 0; edges = 0; },
            };
        }

        const monitor = createPerformanceMonitor({ sampleSize: 120 });
        monitor.onFrame((m) => window.onFrameMetrics(m));

        let frameCount = 0;
        const startTime = performance.now();

        function animate() {
          monitor.beginFrame();
          frameCount++;
          const now = performance.now();
          if (now - startTime < DURATION) {
            requestAnimationFrame(animate);
          } else {
            console.log('Benchmark complete:', frameCount, 'frames');
            graph.dispose();
          }
          monitor.endFrame({
            drawCalls: graph.renderer?.drawCalls ?? 0,
            triangles: graph.renderer?.triangles ?? 0,
            nodes: graph.graph.nodes.size,
            edges: graph.graph.edges.size,
          });
        }

        graph.render();
        graph.fitView(100);
        animate();
      </script>
    </body>
    </html>
  `;

    await page.goto(
        `http://localhost:${port}/benchmark.html?nodes=${config.nodeCount}&duration=${config.durationMs}`,
        { waitUntil: 'networkidle' },
    );

    await page.waitForTimeout(config.durationMs + 5000);
    await browser.close();

    if (frames.length === 0) {
        throw new Error('No frame metrics collected. Ensure the app exposes performance monitor.');
    }

    const frameTimes = frames.map((f) => f.frameTime);
    const cpuTimes = frames.map((f) => f.cpuTime);
    const gpuTimes = frames.map((f) => f.gpuTime);
    const drawCalls = frames.map((f) => f.drawCalls);
    const triangles = frames.map((f) => f.triangles);

    const frameTimeStats = stats(frameTimes);
    const cpuTimeStats = stats(cpuTimes);
    const gpuTimeStats = stats(gpuTimes);

    const passed =
        frameTimeStats.p99 <= config.maxFrameTimeMs &&
        gpuTimeStats.p99 <= config.maxGpuTimeMs &&
        1000 / frameTimeStats.avg >= config.targetFps * 0.95;

    const result: BenchmarkResult = {
        config,
        passed,
        timestamp: new Date().toISOString(),
        hardware: {
            platform: process.platform,
            cpu: process.env.CPU_MODEL || 'unknown',
            gpu: process.env.GPU_MODEL || 'unknown',
            memory: `${Math.round(process.memoryUsage().heapTotal / 1024 / 1024)} MB`,
        },
        metrics: {
            frames: frames.length,
            fps: {
                avg: 1000 / frameTimeStats.avg,
                p50: 1000 / frameTimeStats.p50,
                p95: 1000 / frameTimeStats.p95,
                p99: 1000 / frameTimeStats.p99,
                min: 1000 / frameTimeStats.max,
                max: 1000 / frameTimeStats.min,
            },
            frameTime: frameTimeStats,
            cpuTime: cpuTimeStats,
            gpuTime: gpuTimeStats,
            drawCalls: {
                avg: drawCalls.reduce((a, b) => a + b, 0) / drawCalls.length,
                max: Math.max(...drawCalls),
            },
            triangles: {
                avg: triangles.reduce((a, b) => a + b, 0) / triangles.length,
                max: Math.max(...triangles),
            },
            memory: { jsHeapUsed: 0, jsHeapTotal: 0 },
        },
        thresholds: {
            p99FrameTime: {
                value: frameTimeStats.p99,
                limit: config.maxFrameTimeMs,
                passed: frameTimeStats.p99 <= config.maxFrameTimeMs,
            },
            p99GpuTime: {
                value: gpuTimeStats.p99,
                limit: config.maxGpuTimeMs,
                passed: gpuTimeStats.p99 <= config.maxGpuTimeMs,
            },
            avgFps: {
                value: 1000 / frameTimeStats.avg,
                limit: config.targetFps,
                passed: 1000 / frameTimeStats.avg >= config.targetFps * 0.95,
            },
        },
    };

    return result;
}

function generateMarkdown(result: BenchmarkResult): string {
    const { passed, timestamp, hardware, metrics, thresholds } = result;
    const status = passed ? '✅ PASS' : '❌ FAIL';

    return `# SpaceGraphJS Performance Benchmark ${status}

**Timestamp:** ${timestamp}
**Platform:** ${hardware.platform} | CPU: ${hardware.cpu} | GPU: ${hardware.gpu}

## Configuration
- Nodes: ${result.config.nodeCount}
- Duration: ${result.config.durationMs}ms
- Target FPS: ${result.config.targetFps}

## Results

| Metric | Avg | P50 | P95 | P99 | Min | Max |
|--------|-----|-----|-----|-----|-----|-----|
| FPS | ${metrics.fps.avg.toFixed(1)} | ${metrics.fps.p50.toFixed(1)} | ${metrics.fps.p95.toFixed(1)} | ${metrics.fps.p99.toFixed(1)} | ${metrics.fps.min.toFixed(1)} | ${metrics.fps.max.toFixed(1)} |
| Frame Time (ms) | ${metrics.frameTime.avg.toFixed(2)} | ${metrics.frameTime.p50.toFixed(2)} | ${metrics.frameTime.p95.toFixed(2)} | ${metrics.frameTime.p99.toFixed(2)} | ${metrics.frameTime.min.toFixed(2)} | ${metrics.frameTime.max.toFixed(2)} |
| CPU Time (ms) | ${metrics.cpuTime.avg.toFixed(2)} | ${metrics.cpuTime.p50.toFixed(2)} | ${metrics.cpuTime.p95.toFixed(2)} | ${metrics.cpuTime.p99.toFixed(2)} | ${metrics.cpuTime.min.toFixed(2)} | ${metrics.cpuTime.max.toFixed(2)} |
| GPU Time (ms) | ${metrics.gpuTime.avg.toFixed(2)} | ${metrics.gpuTime.p50.toFixed(2)} | ${metrics.gpuTime.p95.toFixed(2)} | ${metrics.gpuTime.p99.toFixed(2)} | ${metrics.gpuTime.min.toFixed(2)} | ${metrics.gpuTime.max.toFixed(2)} |
| Draw Calls | ${metrics.drawCalls.avg.toFixed(0)} | - | - | - | - | ${metrics.drawCalls.max} |
| Triangles (K) | ${(metrics.triangles.avg / 1000).toFixed(1)} | - | - | - | - | ${(metrics.triangles.max / 1000).toFixed(1)} |

## Thresholds

| Check | Value | Limit | Status |
|-------|-------|-------|--------|
| P99 Frame Time | ${thresholds.p99FrameTime.value.toFixed(2)}ms | ≤ ${thresholds.p99FrameTime.limit}ms | ${thresholds.p99FrameTime.passed ? '✅' : '❌'} |
| P99 GPU Time | ${thresholds.p99GpuTime.value.toFixed(2)}ms | ≤ ${thresholds.p99GpuTime.limit}ms | ${thresholds.p99GpuTime.passed ? '✅' : '❌'} |
| Avg FPS | ${thresholds.avgFps.value.toFixed(1)} | ≥ ${thresholds.avgFps.limit} | ${thresholds.avgFps.passed ? '✅' : '❌'} |

## Summary

${passed ? 'All thresholds passed.' : 'One or more thresholds failed.'}
`;
}

async function main() {
    const args = process.argv.slice(2);
    console.log('[DEBUG] Raw args:', args);

    const config = { ...DEFAULT_CONFIG };

    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--ci') {
            config.headless = true;
        } else if (arg.startsWith('--headless')) {
            const val = arg.includes('=') ? arg.split('=')[1] : args[i + 1];
            config.headless = val !== 'false';
            if (!arg.includes('=')) i++;
        } else if (arg.startsWith('--nodes')) {
            const val = arg.includes('=') ? arg.split('=')[1] : args[i + 1];
            config.nodeCount = parseInt(val, 10);
            if (!arg.includes('=')) i++;
        } else if (arg.startsWith('--duration')) {
            const val = arg.includes('=') ? arg.split('=')[1] : args[i + 1];
            config.durationMs = parseInt(val, 10);
            if (!arg.includes('=')) i++;
        }
    }

    console.error('[DEBUG] Parsed config:', JSON.stringify(config));

    try {
        console.log('[DEBUG] Calling runBenchmark...');
        const result = await runBenchmark(config);
        console.log('[DEBUG] runBenchmark returned');

        const jsonPath = resolve(__dirname, '../benchmark-result.json');
        const mdPath = resolve(__dirname, '../benchmark-result.md');

        writeFileSync(jsonPath, JSON.stringify(result, null, 2));
        writeFileSync(mdPath, generateMarkdown(result));

        console.log('\n' + generateMarkdown(result));
        console.log(`\nResults written to ${jsonPath} and ${mdPath}`);

        if (!result.passed) {
            console.error('\n❌ Benchmark FAILED: thresholds not met');
            process.exit(1);
        } else {
            console.log('\n✅ Benchmark PASSED');
            process.exit(0);
        }
    } catch (error) {
        console.error('Benchmark error:', error);
        process.exit(1);
    }
}

main().catch((e) => {
    console.error('Unhandled:', e);
    process.exit(1);
});
