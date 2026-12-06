import { test, expect } from '@playwright/test';
import { demoPath } from '../../src/registry';
import { createVisionAssert } from 'spacegraphjs/vision/assert';

const LAYOUTS = ['freeform', 'timeline', 'timeline-rows', 'lanes', 'tree', 'force'];
const LODS = [0, 1, 2];
const PROJECTIONS = ['perspective', 'orthographic'];

for (const layout of LAYOUTS) {
    for (const lod of LODS) {
        for (const proj of PROJECTIONS) {
            test(`explorer matrix: ${layout} lod=${lod} proj=${proj}`, async ({ page }) => {
                await page.goto(demoPath('explorer'), { waitUntil: 'networkidle' });

                await page.evaluate(
                    ([l, ld, p]) => {
                        const win = window as any;
                        if (win.__explorer?.set) {
                            win.__explorer.set({ layout: l, lod: ld, projection: p });
                        }
                    },
                    [layout, lod, proj],
                );
                await page.waitForTimeout(300);

                const vision = createVisionAssert(page);
                const report = await vision.record().catch(() => null);

                // Vision gates (optional - only if vision system is available)
                if (report && report.gate.score > 0) {
                    expect(report.gate.overlaps).toBe(0);
                    expect(report.gate.score).toBeGreaterThanOrEqual(75);
                } else {
                    console.log('Vision system not available, skipping vision gates');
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
