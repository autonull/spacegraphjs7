# Self-Tuning Loop

Automated layout parameter optimization using ergonomics analysis.

## Overview

The tuning script (`app/demo/scripts/tune.ts`) uses Playwright to:

1. Load a demo and extract its graph structure
2. Run the `solveErgonomicLayout` solver to compute quality metrics
3. Propose parameter adjustments based on metrics
4. Iterate and output a PR-ready diff

## Running Tuning

```bash
# Tune a specific demo (2 iterations)
pnpm demo:tune layouts --iterations=2

# Tune all target demos
pnpm demo:tune all --iterations=3

# Available target demos
pnpm demo:tune --help
```

## Target Demos

| Demo           | Category    | Why Tuned                      |
| -------------- | ----------- | ------------------------------ |
| explorer       | core        | Complex multi-layout switching |
| showcase       | core        | Capability gallery             |
| source-graph   | core        | Code structure viz             |
| window-desktop | interaction | Multi-window management        |
| layouts        | layout      | 10+ layout algorithms          |
| graph-ide      | layout      | Code-like editor               |

## Tuning Parameters

### Ergonomics (solveErgonomicLayout)

| Parameter          | Range    | Effect                   |
| ------------------ | -------- | ------------------------ |
| `targetOccupancy`  | 0.4–0.85 | Space utilization        |
| `minCardSize`      | 140–240  | Minimum node card size   |
| `maxColumns`       | 2–6      | Grid columns             |
| `refinementPasses` | 1–5      | Swap optimization passes |

### Heuristics

| Parameter    | Range   | Effect                  |
| ------------ | ------- | ----------------------- |
| `repulsion`  | 0.5–2.0 | Node separation force   |
| `alignment`  | 0.0–1.0 | Grid alignment strength |
| `edgeLength` | 0.5–2.0 | Edge length penalty     |

## Adjustment Logic

```typescript
function proposeAdjustments(metrics, config) {
    const adj = {};

    if (metrics.overlaps > 0) {
        adj.spacing = { windowGap: config.spacing.windowGap * 1.15 };
        adj.heuristics = { repulsion: Math.min(2, config.heuristics.repulsion * 1.2) };
    }
    if (metrics.score < 70) {
        adj.ergonomics = {
            targetOccupancy: Math.min(0.85, config.ergonomics.targetOccupancy + 0.05),
            refinementPasses: Math.min(5, config.ergonomics.refinementPasses + 1),
        };
        adj.heuristics = {
            alignment: Math.min(1, config.heuristics.alignment + 0.1),
            edgeLength: Math.min(2, config.heuristics.edgeLength * 1.05),
        };
    }
    return adj;
}
```

## Output

````
## Demo Tuning: layouts

**Ergonomics Score**: 72.3 → 78.1 (**+8.0%**)
**Overlaps**: 2 → 0 (-2)
**Mean Edge Length**: 340 → 285
**Occupancy**: 45% → 52%

**Proposed Configuration**:
```json
{
  "ergonomics": { "targetOccupancy": 0.67, "refinementPasses": 3 },
  "heuristics": { "repulsion": 1.2, "alignment": 0.6 }
}
````

**Rationale**: Automated tuning via ergonomics solver.
Human review required before applying.

````

## Human-in-the-Loop

The script **never auto-applies** changes. It outputs a PR description for manual review.

## CI Integration

Run on schedule or manually:
```bash
# In CI workflow
- name: Tune demos
  run: pnpm demo:tune all --iterations=3
  env:
    PLAYWRIGHT_BASE_URL: ${{ steps.dev-server.outputs.url }}
````

Results can be posted as PR comments for team review.
