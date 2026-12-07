#!/usr/bin/env tsx
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium, type Page, type Browser } from '@playwright/test';
import { bootEntry } from '../../../test/e2e/demo-harness.js';
import { demoHref, DEMOS } from '../src/registry';
import {
    solveErgonomicLayout,
    type ErgonomicsNode,
    type ErgonomicsEdge,
    type ErgonomicsOptions,
    type ErgonomicsViewport,
    type ErgonomicLayout,
} from 'spacegraphjs/layout/ergonomics';
import { TARGET_DEMOS_FOR_TUNING } from '../demo-capture.config';
import { visionRecordOrNull } from '../../../src/vision/assert';

interface VisionGrade {
    score: number;
    overlaps: number;
    failures: number;
    strategy: string;
}

interface ErgonomicsMetrics {
    occupancy: number;
    meanEdgeLength: number;
    aspectFit: number;
    overlaps: number;
    labelFloorMet: boolean;
    columns: number;
    rows: number;
    nodes: number;
    score: number;
}

interface TuningConfig {
    spacing: { windowGap: number };
    fontSize: { base: number };
    colors: { contrast: number };
    heuristics: { repulsion: number; alignment: number; edgeLength: number };
    ergonomics: {
        targetOccupancy: number;
        minCardSize: number;
        maxColumns: number;
        refinementPasses: number;
    };
}

const DEFAULT_CONFIG: TuningConfig = {
    spacing: { windowGap: 16 },
    fontSize: { base: 13 },
    colors: { contrast: 1.0 },
    heuristics: { repulsion: 1.0, alignment: 0.5, edgeLength: 1.0 },
    ergonomics: { targetOccupancy: 0.62, minCardSize: 180, maxColumns: 4, refinementPasses: 2 },
};

async function captureDemoGraph(page: Page): Promise<{
    nodes: ErgonomicsNode[];
    edges: ErgonomicsEdge[];
    viewport: ErgonomicsViewport;
} | null> {
    try {
        const result = await page.evaluate(() => {
            // Strategies 1-2 read the graph through the public export() spec (string endpoints,
            // serializable data) instead of sg.graph internals. A loop (not an inner named
            // function) keeps the serialized callback free of transpiler __name helpers.
            const instances = (window as any).SpaceGraph?.instances;
            const candidates = [
                (window as any).__sgDemo?.sg,
                ...(instances && instances.size > 0 ? [Array.from(instances)[0]] : []),
            ];
            for (const sg of candidates) {
                if (!sg) continue;
                try {
                    const spec = sg.export();
                    const rect = sg.container?.getBoundingClientRect?.() ?? {
                        width: 1280,
                        height: 720,
                    };
                    return {
                        nodes: spec.nodes.map((node: any) => ({
                            id: node.id,
                            width: node.data?.width ?? node.data?.size?.[0] ?? 180,
                            height: node.data?.height ?? node.data?.size?.[1] ?? 72,
                        })),
                        edges: spec.edges.map((edge: any) => ({
                            source: edge.source,
                            target: edge.target,
                            weight: edge.data?.weight ?? 1,
                        })),
                        viewport: { width: rect.width, height: rect.height },
                    };
                } catch {
                    continue;
                }
            }
            // Strategy 3: Explorer demo via __sgDemo.api.explorer.model()
            const explorer = (window as any).__sgDemo?.api?.explorer;
            if (explorer && typeof explorer.model === 'function') {
                const model = explorer.model();
                if (model && model.nodes && model.edges) {
                    const nodes = model.nodes.map((node: any) => ({
                        id: node.id,
                        width: node.size?.[0] ?? 180,
                        height: node.size?.[1] ?? 72,
                    }));
                    const edges = model.edges.map((edge: any) => ({
                        source: edge.source,
                        target: edge.target,
                        weight: 1,
                    }));
                    // Get viewport from left-graph container
                    const container = document.getElementById('left-graph');
                    const rect = container?.getBoundingClientRect?.() ?? {
                        width: 1280,
                        height: 720,
                    };
                    return { nodes, edges, viewport: { width: rect.width, height: rect.height } };
                }
            }

            return { error: 'No supported graph instance found' };
        });

        if ('error' in result) {
            console.log(`  Graph error: ${result.error}`);
            return null;
        }

        return result as {
            nodes: ErgonomicsNode[];
            edges: ErgonomicsEdge[];
            viewport: ErgonomicsViewport;
        };
    } catch (e) {
        console.log(`  Graph capture failed: ${e instanceof Error ? e.message : String(e)}`);
        return null;
    }
}

function runErgonomics(
    nodes: ErgonomicsNode[],
    edges: ErgonomicsEdge[],
    viewport: ErgonomicsViewport,
    config: TuningConfig,
): ErgonomicLayout | null {
    const options: ErgonomicsOptions = {
        targetOccupancy: config.ergonomics.targetOccupancy,
        minCard: [config.ergonomics.minCardSize, 72],
        maxCard: [viewport.width, viewport.height],
        gap: config.spacing.windowGap,
        maxColumns: config.ergonomics.maxColumns,
        refinementPasses: config.ergonomics.refinementPasses,
    };

    const layout = solveErgonomicLayout(nodes, edges, viewport, options);
    if (!layout) return null;

    // Scale score to 0-100 range to match gates config and vision system
    return {
        ...layout,
        metrics: {
            ...layout.metrics,
            score: layout.metrics.score * 100,
        },
    };
}

function proposeAdjustments(
    metrics: ErgonomicsMetrics,
    config: TuningConfig,
): Partial<TuningConfig> {
    const adj: Partial<TuningConfig> = {};

    if (metrics.overlaps > 0) {
        adj.spacing = { ...config.spacing, windowGap: Math.round(config.spacing.windowGap * 1.15) };
        adj.heuristics = {
            ...config.heuristics,
            repulsion: Math.min(2, config.heuristics.repulsion * 1.2),
        };
    }
    if (metrics.score < 70) {
        adj.ergonomics = {
            ...config.ergonomics,
            targetOccupancy: Math.min(0.85, config.ergonomics.targetOccupancy + 0.05),
            refinementPasses: Math.min(5, config.ergonomics.refinementPasses + 1),
        };
        adj.heuristics = {
            ...config.heuristics,
            alignment: Math.min(1, config.heuristics.alignment + 0.1),
            edgeLength: Math.min(2, config.heuristics.edgeLength * 1.05),
        };
    }
    if (metrics.meanEdgeLength > viewport.width * 0.5) {
        adj.heuristics = {
            ...config.heuristics,
            edgeLength: Math.min(2, config.heuristics.edgeLength * 1.1),
        };
    }

    return adj;
}

function configToString(config: TuningConfig): string {
    return JSON.stringify(config, null, 2);
}

function generatePRDescription(
    demo: string,
    config: TuningConfig,
    metrics: ErgonomicsMetrics,
    baselineMetrics: ErgonomicsMetrics,
    baselineVision: VisionGrade | null,
    vision: VisionGrade | null,
): string {
    const scoreImprovement =
        baselineMetrics.score > 0
            ? (((metrics.score - baselineMetrics.score) / baselineMetrics.score) * 100).toFixed(1)
            : 'N/A';
    const overlapChange = metrics.overlaps - baselineMetrics.overlaps;
    const visionLine =
        baselineVision && vision
            ? `**Vision Score**: ${baselineVision.score.toFixed(1)} → ${vision.score.toFixed(1)} (strategy: ${vision.strategy})\n**Vision Overlaps / Legibility Failures**: ${baselineVision.overlaps}/${baselineVision.failures} → ${vision.overlaps}/${vision.failures}`
            : '**Vision Score**: unavailable in this run (vision record failed; ergonomics only)';

    return `## Demo Tuning: ${demo}

**Ergonomics Score**: ${baselineMetrics.score.toFixed(1)} → ${metrics.score.toFixed(1)} (**${scoreImprovement > 0 ? '+' : ''}${scoreImprovement}%**)
**Overlaps**: ${baselineMetrics.overlaps} → ${metrics.overlaps} (${overlapChange > 0 ? '+' : ''}${overlapChange})
**Mean Edge Length**: ${baselineMetrics.meanEdgeLength.toFixed(1)} → ${metrics.meanEdgeLength.toFixed(1)}
**Occupancy**: ${(baselineMetrics.occupancy * 100).toFixed(1)}% → ${(metrics.occupancy * 100).toFixed(1)}%
${visionLine}

**Proposed Configuration**:
\`\`\`json
${configToString(config)}
\`\`\`

**Rationale**: Automated tuning via ergonomics solver (overlap, edge length, occupancy, aspect fit).
Human review required before applying.`;
}

let viewport: ErgonomicsViewport = { width: 1280, height: 720 };

async function tuneDemo(demoId: string, iterations = 3): Promise<string | null> {
    const demo = DEMOS.find((d) => d.id === demoId);
    if (!demo) {
        console.error(`Demo not found: ${demoId}`);
        process.exit(1);
    }

    const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5173';
    const fullURL = `${baseURL}${demoHref(demo)}`;

    console.log(`\n🔧 Tuning demo: ${demoId} (${fullURL})`);
    console.log(`Iterations: ${iterations}\n`);

    const browser: Browser = await chromium.launch({ headless: true });
    const page: Page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

    let bestScore = 0;
    let bestConfig = { ...DEFAULT_CONFIG };
    let baselineMetrics: ErgonomicsMetrics | null = null;
    let bestLayout: ErgonomicLayout | null = null;
    let baselineVision: VisionGrade | null = null;
    let bestVision: VisionGrade | null = null;

    for (let i = 0; i < iterations; i++) {
        console.log(`\n--- Iteration ${i + 1}/${iterations} ---`);
        console.log(`Config: ${configToString(bestConfig)}`);

        await bootEntry(page, demo, { viewport: false, baseURL });
        await page.waitForTimeout(1500); // Give time for SpaceGraph to initialize

        const graphData = await captureDemoGraph(page);
        if (!graphData) {
            console.log('Skipping iteration - graph not available');
            break;
        }

        console.log(`Graph: ${graphData.nodes.length} nodes, ${graphData.edges.length} edges`);

        // Update viewport from actual renderer
        viewport = graphData.viewport;

        const layout = runErgonomics(graphData.nodes, graphData.edges, viewport, bestConfig);
        if (!layout) {
            console.log('Ergonomics solver returned no layout');
            break;
        }

        const metrics = layout.metrics;
        console.log(`Ergonomics Score: ${metrics.score.toFixed(1)}`);
        console.log(
            `Overlaps: ${metrics.overlaps}, Occupancy: ${(metrics.occupancy * 100).toFixed(1)}%`,
        );
        console.log(
            `Mean Edge Length: ${metrics.meanEdgeLength.toFixed(1)}, Aspect Fit: ${(metrics.aspectFit * 100).toFixed(1)}%`,
        );
        console.log(`Columns: ${metrics.columns}, Rows: ${metrics.rows}`);

        const { report: visionReport, reason: visionReason } = await visionRecordOrNull(page);
        const visionGrade: VisionGrade | null = visionReport
            ? {
                  score: visionReport.gate.score,
                  overlaps: visionReport.gate.overlaps,
                  failures: visionReport.gate.failures,
                  strategy: visionReport.strategy,
              }
            : null;
        if (visionGrade)
            console.log(
                `Vision Score: ${visionGrade.score.toFixed(1)} (overlaps ${visionGrade.overlaps}, failures ${visionGrade.failures}, ${visionGrade.strategy})`,
            );
        else console.log(`Vision unavailable this iteration: ${visionReason}`);
        if (i === 0) baselineVision = visionGrade;

        if (i === 0) baselineMetrics = metrics;

        if (metrics.score > bestScore) {
            bestScore = metrics.score;
            bestLayout = layout;
            bestVision = visionGrade;
            console.log(`✅ New best score: ${bestScore.toFixed(1)}`);
        }

        const adjustments = proposeAdjustments(metrics, bestConfig);
        if (Object.keys(adjustments).length > 0) {
            console.log(`Adjustments: ${JSON.stringify(adjustments)}`);
            bestConfig = { ...bestConfig, ...adjustments };
        } else {
            console.log('No adjustments needed');
            break;
        }
    }

    await browser.close();

    if (baselineMetrics && bestLayout) {
        const description = generatePRDescription(
            demoId,
            bestConfig,
            bestLayout.metrics,
            baselineMetrics,
            baselineVision,
            bestVision,
        );
        console.log('\n' + '='.repeat(60));
        console.log(description);
        console.log('='.repeat(60));
        return description;
    }
    console.log('\n❌ No baseline metrics captured');
    return null;
}

function writeDescription(path: string, content: string): void {
    mkdirSync(dirname(resolve(path)), { recursive: true });
    writeFileSync(path, content.endsWith('\n') ? content : `${content}\n`);
    console.log(`\nWrote tuning description to ${path}`);
}

async function tuneAll(iterations = 3, outputPath?: string): Promise<void> {
    const descriptions = new Map<string, string>();
    for (const demoId of TARGET_DEMOS_FOR_TUNING) {
        const description = await tuneDemo(demoId, iterations);
        if (description) descriptions.set(demoId, description);
    }
    if (!outputPath || descriptions.size === 0) return;
    if (outputPath.includes('{demo}')) {
        for (const [demoId, description] of descriptions)
            writeDescription(outputPath.replaceAll('{demo}', demoId), description);
    } else {
        writeDescription(outputPath, [...descriptions.values()].join('\n\n---\n\n'));
    }
}

const args = process.argv.slice(2);
const demoArg = args.find((a) => !a.startsWith('--'));
const iterationsArg = args.find((a) => a.startsWith('--iterations='));
const iterations = iterationsArg ? parseInt(iterationsArg.split('=')[1], 10) : 3;
const outputArg = args.find((a) => a.startsWith('--output='));
const outputPath = outputArg?.slice('--output='.length) || undefined;

if (demoArg === 'all') {
    await tuneAll(iterations, outputPath);
} else if (demoArg) {
    const description = await tuneDemo(demoArg, iterations);
    if (outputPath && description) writeDescription(outputPath, description);
} else {
    console.log(`
Usage: pnpm demo:tune <demo-id> [--iterations=N] [--output=path.md]
       pnpm demo:tune all [--iterations=N] [--output=path.md]

--output writes the PR description to a file instead of only printing it; with
"all", a {demo} placeholder in the path writes one file per demo.

Available demos: ${DEMOS.map((d) => d.id).join(', ')}
`);
    process.exit(1);
}
