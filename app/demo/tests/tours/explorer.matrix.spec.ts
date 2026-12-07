import { test, expect } from '@playwright/test';
import { demoEntry } from '../../src/registry';
import { bootEntry } from '../../../../test/e2e/demo-harness.js';
import { failVisionSkipInCI, visionRecordOrNull } from 'spacegraphjs/vision/assert';

const LAYOUTS = ['freeform', 'timeline', 'timeline-rows', 'lanes', 'tree', 'force'];
const LODS = [0, 1, 2];
const PROJECTIONS = ['perspective', 'orthographic'];

for (const layout of LAYOUTS) {
    for (const lod of LODS) {
        for (const proj of PROJECTIONS) {
            test(`explorer matrix: ${layout} lod=${lod} proj=${proj}`, async ({ page }) => {
                await bootEntry(page, demoEntry('explorer')!);

                await page.evaluate(
                    ([l, ld, p]) => {
                        const explorer = (window as any).__sgDemo?.api?.explorer;
                        explorer?.set({ layout: l, lod: ld, projection: p });
                    },
                    [layout, lod, proj],
                );
                await page.waitForTimeout(300);

                const { report, reason } = await visionRecordOrNull(page);

                // Vision gates: loud skip outside CI, hard failure in CI.
                if (report && report.gate.score > 0) {
                    expect(report.gate.overlaps).toBe(0);
                    expect(report.gate.score).toBeGreaterThanOrEqual(75);
                } else {
                    const why = report ? 'zero gate score' : reason;
                    failVisionSkipInCI(why);
                    console.log(`Vision gates skipped (non-CI): ${why}`);
                    test.info().annotations.push({ type: 'vision-skip', description: why });
                    // Use basic checks instead
                    await expect(page.locator('#left-graph svg')).toBeVisible();
                }

                // Attach metrics for reporting
                test.info().annotations.push(
                    {
                        type: 'vision-score',
                        description: report ? String(report.gate.score) : 'N/A',
                    },
                    {
                        type: 'vision-overlaps',
                        description: report ? String(report.gate.overlaps) : 'N/A',
                    },
                    {
                        type: 'vision-failures',
                        description: report ? String(report.gate.failures) : 'N/A',
                    },
                    { type: 'layout', description: layout },
                    { type: 'lod', description: String(lod) },
                    { type: 'projection', description: proj },
                );
            });
        }
    }
}
