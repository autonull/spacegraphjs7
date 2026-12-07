import { expect, type Page } from '@playwright/test';
import type { VisionReport } from './types';

interface VisionCaptureRecord {
    readonly strategy: string;
    readonly gate: VisionSummary;
    readonly loop: VisionSummary | undefined;
    readonly agreement: { readonly agrees: boolean; readonly note: string };
}

type VisionSummary = {
    readonly overlaps: number;
    readonly failures: number;
    readonly score: number;
};

type VisionLoopProbe = {
    readonly strategy: string;
    readonly enabled: boolean;
    readonly report?: { readonly after: VisionReport };
    readonly unsupported: readonly { readonly id: string; readonly reason: string }[];
};

/** The browser globals the vision assertions read, without widening to `any`. */
type VisionWindow = Window & {
    SpaceGraph?: { instances?: Set<object> };
    __pi?: { visionLoop?: () => VisionLoopProbe };
};

class VisionAssert {
    constructor(private page: Page) {}

    /** The strategy actually used by the captured scene, for an honest capture record. */
    async strategy(): Promise<string> {
        return this.page.evaluate(() => {
            const instances = Array.from((window as VisionWindow).SpaceGraph?.instances ?? []) as {
                vision?: { strategy?: string };
            }[];
            return instances[0]?.vision?.strategy ?? 'heuristics';
        });
    }

    async noOverlap() {
        const report = await this.getReport();
        expect(
            report.overlap.overlaps,
            `Expected no overlaps, but found ${report.overlap.overlapCount}`,
        ).toHaveLength(0);
    }

    async isLegible() {
        const report = await this.getReport();
        expect(
            report.legibility.failures,
            `Expected all text to be legible, found ${report.legibility.failures.length} issues.`,
        ).toHaveLength(0);
    }

    async expectedLayoutScore(minScore: number) {
        const report = await this.getReport();
        expect(
            report.overall.score,
            `Expected overall score >= ${minScore}, got ${report.overall.score}`,
        ).toBeGreaterThanOrEqual(minScore);
    }

    /** Capture record for one scene: gate report, latest runtime-loop report and their agreement. */
    async record(): Promise<VisionCaptureRecord> {
        const gate = await this.getReport();
        const strategy = await this.strategy();
        const loop = await this.page.evaluate((): VisionLoopProbe | undefined =>
            (window as VisionWindow).__pi?.visionLoop?.(),
        );
        const after = loop?.report?.after;
        const summary = (report: VisionReport): VisionSummary => ({
            overlaps: report.overlap.overlapCount,
            failures: report.legibility.failures.length,
            score: report.overall.score,
        });
        if (!after) {
            const reason = loop?.unsupported.map((item) => item.reason).join('; ');
            return {
                strategy,
                gate: summary(gate),
                loop: undefined,
                agreement: {
                    agrees: true,
                    note: reason
                        ? `Runtime loop unavailable: ${reason}`
                        : 'Runtime vision loop is off in this scene; captured gate only.',
                },
            };
        }
        const gateSummary = summary(gate);
        const loopSummary = summary(after);
        const agrees =
            gateSummary.overlaps === loopSummary.overlaps &&
            gateSummary.failures === loopSummary.failures &&
            Math.abs(gateSummary.score - loopSummary.score) <= 1;
        return {
            strategy,
            gate: gateSummary,
            loop: loopSummary,
            agreement: {
                agrees,
                note: agrees
                    ? ''
                    : `Gate ${JSON.stringify(gateSummary)} vs loop ${JSON.stringify(loopSummary)}: the gate's analyzeVision path runs the library fixer before returning; the loop analyzes without mutating.`,
            },
        };
    }

    private async getReport(): Promise<VisionReport> {
        const report = await this.page.evaluate(async () => {
            const emptyReport = (): VisionReport => ({
                legibility: { wcagAA: false, averageContrast: 0, failures: [] },
                overlap: { hasOverlaps: false, overlapCount: 0, overlaps: [] },
                hierarchy: { hasRoot: false, rootIds: [], depth: 0, levels: [], score: 0 },
                ergonomics: {
                    fittsLawCompliant: false,
                    averageTargetSize: 0,
                    smallTargets: [],
                    score: 0,
                },
                overall: { score: 0, grade: 'F', issues: [] },
            });
            const spaceGraph = (window as VisionWindow).SpaceGraph;
            if (!spaceGraph?.instances) {
                return emptyReport();
            }
            const instances = Array.from(spaceGraph.instances);
            if (instances.length === 0) {
                return emptyReport();
            }

            const sg = instances[0] as {
                vision: {
                    stopAutonomousCorrection: () => void;
                    modelsLoaded: boolean;
                    strategy: string;
                    analyzeVision: () => Promise<import('./types').VisionReport>;
                };
            };
            if (!sg.vision) {
                throw new Error('VisionManager not found on SpaceGraph instance.');
            }

            sg.vision.stopAutonomousCorrection();

            // Heuristics needs no ONNX assets. Waiting on `modelsLoaded` there would hang forever and
            // fabricate readiness; only the onnx/hybrid strategies genuinely need a loader wait.
            if (sg.vision.strategy !== 'heuristics' && !sg.vision.modelsLoaded) {
                await new Promise<void>((resolve) => {
                    const check = setInterval(() => {
                        if (sg.vision.modelsLoaded) {
                            clearInterval(check);
                            resolve();
                        }
                    }, 100);
                });
            }

            return await sg.vision.analyzeVision();
        });

        return report;
    }
}

export function createVisionAssert(page: Page) {
    return new VisionAssert(page);
}

/** Capture a vision record without throwing; the reason is kept for loud skips. */
export async function visionRecordOrNull(
    page: Page,
): Promise<{ report: Awaited<ReturnType<VisionAssert['record']>> | null; reason: string }> {
    try {
        return { report: await createVisionAssert(page).record(), reason: '' };
    } catch (error) {
        return { report: null, reason: error instanceof Error ? error.message : String(error) };
    }
}

/** Fail when a vision gate is unavailable in CI; locally the caller logs the skip. */
export function failVisionSkipInCI(reason: string): void {
    if (process.env.CI) throw new Error(`Vision gates unavailable: ${reason}`);
}
