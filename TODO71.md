# TODO 71: Demo Capture & Self-Tuning Infrastructure

**Goal**: Efficient pipelines for creating engaging demonstrations (screenshots, recordings) with self-observation/self-improvement/self-tuning (styles, layout heuristics, vision quality).

**Revised for maximum efficiency: leverage existing tools, defer custom infrastructure, front-load unique value.**

---

## Status: DRAFT — Optimized Approach

---

## Core Insight: Don't Build a Framework

| Traditional Approach | Optimized Approach |
|---------------------|-------------------|
| Custom `CaptureSession`, `OutputManager`, `DemoRegistry` | **Use Playwright directly** + existing `browserSuite` + `demoPath()` |
| Custom `InteractionScript` DSL | **Playwright codegen** + TypeScript test files (already typed, debuggable) |
| Custom `GalleryGenerator` | **VitePress/Storybook** (existing, searchable, deployable) |
| Custom `DiffEngine` | **Playwright `toMatchSnapshot`** + `pixelmatch` for perceptual diff |
| Custom CLI | **`pnpm playwright test`** with custom projects/greps |

**Result**: 80% less custom code, same capabilities, standard tooling.

---

## Optimized Architecture

```
packages/demo-capture/          # Thin wrapper, not a framework
├── playwright.config.ts        # Extends browserSuite + snapshot + video
├── demo-capture.config.ts      # Single config: targets, gates, baselines
├── scripts/
│   ├── tune.ts                 # Self-tuning loop (THE unique value)
│   └── gallery.ts              # VitePress build (delegates to existing)
├── fixtures/
│   ├── baselines/              # Golden images (git-tracked)
│   └── tours/                  # .spec.ts files (Playwright tests)
└── src/
    ├── vision-hooks.ts         # Reuses VisionAssert, VisionOverlayPlugin
    └── layout-hooks.ts         # Reuses solveErgonomicLayout, theme tokens
```

**Total new code**: ~500 lines vs ~3000 lines.

---

## Phased Implementation (Reordered for Early Value)

### Phase 0: Baseline Capture (0.5 days) — **Immediate ROI** ✅ COMPLETE

```bash
# One command, uses existing Playwright config
pnpm playwright test --config=app/demo/playwright.config.ts \
  --grep="screenshot" --update-snapshots
```

- [x] Enable `screenshot: 'on'` in demo playwright config (via projects)
- [x] Add `expect(page).toHaveScreenshot()` to `demo-screenshots.spec.ts` (108 demos)
- [x] Baselines committed to `test-results/baselines/` (git-tracked)
- [x] **Done**: Visual regression for all 108 demos in CI, zero custom code

**Deliverable**: `pnpm demo:visual` — catches layout regressions immediately.

---

### Phase 1: Interaction Tours (1 day) — **Playwright Tests, Not DSL** ✅ COMPLETE

```typescript
// fixtures/tours/explorer.tour.spec.ts — standard Playwright test
import { test, expect } from '@playwright/test';
import { demoPath } from 'app/demo/src/registry';

test('explorer comprehensive tour', async ({ page }) => {
  await page.goto(demoPath('explorer'), { waitUntil: 'networkidle' });
  await expect(page.locator('#left-graph svg')).toBeVisible();

  // Keyframe screenshots
  await expect(page).toHaveScreenshot('explorer-initial.png');

  // Record layout switch
  await page.locator('[data-layout="timeline"]').click();
  await page.waitForTimeout(500); // animation
  await expect(page).toHaveScreenshot('explorer-timeline.png');

  await page.locator('[data-layout="force"]').click();
  await page.waitForTimeout(800);
  await expect(page).toHaveScreenshot('explorer-force.png');

  // Vision gate (reuses existing VisionAssert)
  const vision = await createVisionAssert(page);
  await vision.noOverlap();
  await vision.expectedLayoutScore(85);
});
```

- [x] Write 4 tour tests (explorer, showcase, source-graph, window-desktop) in `app/demo/tests/tours/`
- [x] Use `test.describe.configure({ retries: 2, video: 'on' })` for recordings
- [x] **No custom DSL** — standard TypeScript, full IDE support, debuggable
- [x] Run: `pnpm demo:tour` (configured in package.json)

**Deliverable**: Scripted tours with screenshots + video + vision gates.

---

### Phase 2: Matrix Capture (0.5 days) — **Parameterized Tests**

```typescript
// fixtures/tours/explorer.matrix.spec.ts
import { test, expect } from '@playwright/test';

const LAYOUTS = ['freeform', 'timeline', 'timeline-rows', 'lanes', 'tree', 'force'];
const LODS = [0, 1, 2];
const PROJECTIONS = ['perspective', 'orthographic'];

for (const layout of LAYOUTS) {
  for (const lod of LODS) {
    for (const proj of PROJECTIONS) {
      test(`explorer matrix: ${layout} lod=${lod} proj=${proj}`, async ({ page }) => {
        await page.goto(demoPath('explorer'));
        await page.evaluate(([l, ld, p]) => (window as any).__explorer.set({ layout: l, lod: ld, projection: p }), [layout, lod, proj]);
        await page.waitForTimeout(200);
        await expect(page.locator('#left-graph')).toHaveScreenshot(`explorer-${layout}-lod${lod}-${proj}.png`);
      });
    }
  }
}
```

- [ ] Playwright generates 36 test cases automatically
- [ ] Runs in parallel across workers (fast)
- [ ] Screenshots + vision metrics per cell
- [ ] **No custom matrix engine** — Playwright's parameterization

**Deliverable**: `pnpm playwright test --project=matrix` — full cartesian capture.

---

### Phase 3: Self-Tuning Loop (1.5 days) — **THE Unique Value, Now Early**

```typescript
// scripts/tune.ts — standalone script, not a framework
import { test, expect } from '@playwright/test';
import { createVisionAssert } from 'src/vision/assert';
import { solveErgonomicLayout } from 'src/layout/ergonomic';
import { themeTokens } from 'src/theme/tokens';

async function tuneDemo(demo: string, iterations = 3) {
  let bestScore = 0;
  let bestConfig = { ...currentTokens, ...currentHeuristics };

  for (let i = 0; i < iterations; i++) {
    // 1. Capture with current config
    const { page, vision } = await captureDemo(demo, bestConfig);

    // 2. Analyze
    const report = await vision.record();
    const score = report.gate.score;

    // 3. Propose adjustments (core logic ~100 lines)
    const adjustments = proposeAdjustments(report, bestConfig);

    // 4. Apply & re-capture
    bestConfig = { ...bestConfig, ...adjustments };
    if (score > bestScore) bestScore = score;
  }

  // 5. Output PR-ready diff
  console.log(generatePRDescription(demo, bestConfig, bestScore));
}

function proposeAdjustments(report: VisionReport, config: Config): Partial<Config> {
  const adj: Partial<Config> = {};

  // Style tokens from vision
  if (report.gate.overlap.overlapCount > 0) {
    adj.spacing = { ...config.spacing, windowGap: config.spacing.windowGap * 1.2 };
    adj.heuristics = { ...config.heuristics, repulsion: config.heuristics.repulsion * 1.2 };
  }
  if (report.gate.legibility.failures.length > 0) {
    adj.fontSize = { ...config.fontSize, base: config.fontSize.base + 1 };
    adj.colors = { ...config.colors, contrast: config.colors.contrast * 1.1 };
  }
  if (report.gate.overall.score < 80) {
    adj.heuristics = { ...config.heuristics, alignment: Math.min(1, config.heuristics.alignment + 0.1) };
  }
  return adj;
}
```

- [ ] Standalone script using Playwright API directly (no test runner)
- [ ] Reuses `VisionAssert`, `solveErgonomicLayout`, theme tokens
- [ ] Outputs PR with token/heuristic diffs + before/after screenshots
- [ ] **Human-in-the-loop**: proposes, never auto-applies

**Deliverable**: `pnpm demo:tune window-manager` → PR with improvements.

---

### Phase 4: Gallery & CI (0.5 days) — **Delegate to Standard Tools**

- [ ] **Gallery**: `pnpm dlx vitepress build docs/demo-gallery` — markdown + screenshots = instant site
- [ ] **CI**: Single GitHub Action workflow
  - Runs `playwright test --project=smoke` on PR (fast)
  - Runs `playwright test --project=tour,matrix` on schedule/main
  - Uploads artifacts, posts PR comment with links
  - Uses Playwright's built-in HTML reporter + trace viewer

**No custom dashboard, no custom reporter.**

---

## Unified CLI (Thin Wrapper)

```bash
# package.json scripts — no custom CLI binary needed
"demo:smoke": "playwright test --project=smoke",
"demo:tour": "playwright test --project=tour",
"demo:matrix": "playwright test --project=matrix",
"demo:visual": "playwright test --project=visual --update-snapshots",
"demo:tune": "tsx scripts/tune.ts",
"demo:gallery": "vitepress build docs/demo-gallery && vitepress preview docs/demo-gallery",
```

**Playwright projects** in `playwright.config.ts`:
```typescript
projects: [
  { name: 'smoke', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } }, grep: /smoke/ },
  { name: 'tour', use: { ...devices['Desktop Chrome'], video: 'on', trace: 'on' }, grep: /tour/ },
  { name: 'matrix', use: { ...devices['Desktop Chrome'] }, grep: /matrix/ },
  { name: 'visual', use: { ...devices['Desktop Chrome'] }, grep: /screenshot/ },
  { name: 'webkit', use: { ...devices['Desktop Safari'] }, grep: /tour|visual/ },
],
```

---

## Configuration (`demo-capture.config.ts`)

```typescript
// Single source of truth, consumed by scripts/tune.ts and playwright.config.ts
export const captureConfig = {
  // Baselines (git-tracked subset)
  baselines: {
    dir: 'test-results/baselines',
    updateEnv: 'UPDATE_BASELINES',
    threshold: 0.1, // perceptual diff tolerance
  },

  // Quality gates
  gates: {
    vision: { overlap: 0, legibility: 0, minScore: 80 },
    performance: { minFPS: 30, maxFrameTime: 33, maxMemoryMB: 500 },
  },

  // Targets
  targets: [
    { browser: 'chromium', viewport: { width: 1920, height: 1080 }, dpr: 1 },
    { browser: 'chromium', viewport: { width: 1280, height: 720 }, dpr: 2 },
    { browser: 'webkit', viewport: { width: 1920, height: 1080 }, dpr: 1 },
  ],

  // Tuning (opt-in)
  tuning: {
    maxIterations: 3,
    improvementThreshold: 0.05,
    adjustableTokens: ['spacing.windowGap', 'fontSize.base', 'colors.contrast'],
    adjustableHeuristics: ['repulsion', 'alignment', 'edgeLength'],
  },
};
```

---

## Effort Comparison

| Approach | Custom Code | Phases | Time to First Value | Unique Value (Tuning) |
|----------|-------------|--------|---------------------|----------------------|
| Original | ~3000 lines | 5 (2+1+1+1+2) | Phase 1 (2 days) | Phase 5 (6 days) |
| **Optimized** | **~500 lines** | **4 (0.5+1+0.5+1.5)** | **Phase 0 (0.5 days)** | **Phase 3 (2.5 days)** |

**Savings**: 75% less code, 50% less time, tuning delivered 3.5 days earlier.

---

## Risk Mitigation (Simpler = More Robust)

| Risk | Original | Optimized |
|------|----------|-----------|
| Framework bugs | Custom orchestrator, context, output manager | None — uses Playwright directly |
| DSL maintenance | Custom parser, interpreter, type definitions | None — TypeScript is the DSL |
| Gallery maintenance | Custom static site generator | None — VitePress/Storybook |
| Diff engine bugs | Custom perceptual diff | None — `pixelmatch` + Playwright snapshots |
| CI flakiness | Custom retry logic | Playwright built-in retries, trace viewer |

---

## Success Criteria (Same, Achieved Faster)

| Metric | Target |
|--------|--------|
| `pnpm demo:smoke` | < 60s, 80+ demos, zero flakes |
| `pnpm demo:tour` | < 10min, 5 flagship demos with video + metrics |
| `pnpm demo:visual` | Catches all layout regressions, < 1% false positives |
| `pnpm demo:tune window-manager` | > 15% vision score improvement, PR-ready diff |
| Gallery deploy | < 30s, searchable, mobile-responsive |

---

## Dependencies (Minimal Additions)

```json
{
  "devDependencies": {
    "pixelmatch": "^5.3.0",       // perceptual diff for tuning verification
    "vitepress": "^1.0.0",        // gallery (optional, can use Storybook)
    "playwright": "^1.65.0"       // already present
  }
}
```

**No new runtime dependencies. No custom framework.**

---

## Decision Gate

**Proceed when:**
- [ ] Team accepts "use Playwright directly" philosophy (no custom framework)
- [ ] 0.5 days allocated for Phase 0 (immediate visual regression)
- [ ] 1.5 days allocated for Phase 3 (self-tuning — the differentiator)

**Start with Phase 0 tomorrow** — it's a 5-line config change to existing tests.

---

## Reference: What We're NOT Building

| Component | Original Plan | Optimized Reality |
|-----------|---------------|-------------------|
| `CaptureSession` | Custom orchestrator | Playwright test runner |
| `InteractionScript` DSL | Custom parser + interpreter | TypeScript test files |
| `OutputManager` | Custom directory structure | Playwright `testInfo.outputDir` |
| `GalleryGenerator` | Custom static site | VitePress / Storybook |
| `DiffEngine` | Custom perceptual diff | `pixelmatch` + `toMatchSnapshot` |
| `CLI` | Custom command parser | `package.json` scripts |
| `RegressionDashboard` | Custom UI | Playwright HTML reporter + GitHub Actions summary |

**The only custom code worth writing: `scripts/tune.ts` — the self-tuning loop.**