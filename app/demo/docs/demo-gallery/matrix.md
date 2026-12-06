# Matrix Capture

Parameterized tests for full cartesian capture of layout configurations.

## Matrix Dimensions

| Dimension             | Values                                                | Count  |
| --------------------- | ----------------------------------------------------- | ------ |
| Layout                | freeform, timeline, timeline-rows, lanes, tree, force | 6      |
| LOD (Level of Detail) | 0, 1, 2                                               | 3      |
| Projection            | perspective, orthographic                             | 2      |
| **Total**             |                                                       | **36** |

## Running Matrix

```bash
# Run all matrix tests
pnpm demo:matrix

# Run subset
pnpm exec playwright test --config playwright.config.ts --project=matrix --grep="force"
```

## Test Definition

Located at `app/demo/tests/tours/explorer.matrix.spec.ts`:

```typescript
const LAYOUTS = ['freeform', 'timeline', 'timeline-rows', 'lanes', 'tree', 'force'];
const LODS = [0, 1, 2];
const PROJECTIONS = ['perspective', 'orthographic'];

for (const layout of LAYOUTS) {
    for (const lod of LODS) {
        for (const proj of PROJECTIONS) {
            test(`explorer matrix: ${layout} lod=${lod} proj=${proj}`, async ({ page }) => {
                await page.goto(demoPath('explorer'));
                await page.evaluate(
                    ([l, ld, p]) => {
                        (window as any).__explorer.set({ layout: l, lod: ld, projection: p });
                    },
                    [layout, lod, proj],
                );
                await page.waitForTimeout(300);

                const vision = createVisionAssert(page);
                const report = await vision.record();

                // Ergonomics gates instead of pixel regression
                expect(report.gate.overlaps).toBe(0);
                expect(report.gate.score).toBeGreaterThanOrEqual(75);
            });
        }
    }
}
```

## Metrics Collected

Each matrix cell reports:

- **Ergonomics score** (0-100)
- **Overlap count** (target: 0)
- **Occupancy** (target: ≥40%)
- **Mean edge length** (minimize)
- **Aspect fit** (target: ≥80%)

## Parallel Execution

Playwright runs 36 tests in parallel across workers (~2 min total vs 10+ min sequential).

## CI Integration

Matrix runs on `main` branch and scheduled builds. Results posted as PR comment with metrics table.
