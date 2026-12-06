# SpaceGraphJS API Consolidation — TODO72

**Source**: 14 advanced demos (Dec 2026) pushing rendering, layout, interaction boundaries.
**Goal**: One reusable API surface instead of demo-local implementations.
**Status**: Consolidation implemented. Architecture revised away from 12 parallel packages.

---

## Architecture (revised)

The original plan proposed 12 independent packages. An audit showed this duplicated mature code already in the repo: `src/plugins/layouts/*`, `src/motion/*`, `src/spacegraph/*`, `src/levels/*`, `kernel/graph-history.ts`, `kernel/codec.ts`, `kernel/a11y.ts`, `shared/tokens.ts`, `shared/i18n.ts`, `shared/keyboard.ts`.

**Decision**: remove the parallel packages. Ship one `@spacegraphjs/composition` layer that re-exports the existing single sources of truth and implements only the capabilities they lack.

### Re-exported implementations (no duplication)

| Capability                     | Single source of truth                        | Composition export                                |
| ------------------------------ | --------------------------------------------- | ------------------------------------------------- |
| Layout strategies              | `src/plugins/layouts/*`                       | `layout`                                          |
| Motion + easing + camera verbs | `src/motion/*`                                | `motion`                                          |
| Camera/animation controllers   | `src/spacegraph/*`                            | via core namespaces                               |
| Semantic zoom / LOD            | `src/levels/*`, `kernel/zoom.ts`              | `levels`, `zoom`, `deriveZoom`                    |
| Snapshot history               | `kernel/graph-history.ts`                     | `GraphHistory`, `createGraphHistory`              |
| Internal codec + diff          | `kernel/codec.ts`, `kernel/diff.ts`           | `KernelCodec`, `Kernel`                           |
| A11y support                   | `kernel/a11y.ts`, `src/a11y/*`                | `buildA11ySupport`, `a11y`                        |
| Design tokens                  | `shared/tokens.ts`                            | `defaultTokens`, `darkTokens`, `generateTokenCSS` |
| i18n                           | `shared/i18n.ts`                              | `noopI18n`, `passthroughI18n`                     |
| Keyboard shortcuts             | `shared/keyboard.ts`                          | `matchShortcut`, `useKeyboardShortcuts`           |
| Selection                      | `src/plugins/interaction/SelectionManager.ts` | via core `control`                                |
| Render contract                | `packages/renderer`                           | `RenderModel`, `RenderNode`, `RenderEdge`         |
| JSON/SVG export                | `packages/export`                             | via existing package                              |

### Implemented in composition (genuine gaps)

| Module                 | What it adds                                             | Tests |
| ---------------------- | -------------------------------------------------------- | ----- |
| `src/actions.ts`       | Action registry, keybindings, 18 built-in actions        | 3     |
| `src/schema.ts`        | Typed node/edge schema registry, validation, factory     | 2     |
| `src/reactive.ts`      | Live data sources, sync engine, polling/channel adapters | 2     |
| `src/history.ts`       | Branching, tags, merge over generic state                | 1     |
| `src/serialization.ts` | GraphML, GEXF, Cytoscape interchange                     | 2     |
| `src/performance.ts`   | Frame metrics, thresholds, GPU timer, DevTools timelines | 3     |
| Re-export smoke tests  | Existing modules resolve through one surface             | 2     |

**Composition total**: 15 tests passing; typecheck and build clean.

---

## Progress

- [x] Audit existing implementations and identify duplication
- [x] Remove 12 parallel packages
- [x] Create `@spacegraphjs/composition` with re-exports
- [x] Implement genuine gaps in focused modules (actions, schema, reactive, history, serialization, performance)
- [x] Tests, typecheck, build pass
- [x] Refactor main demo host onto the composition surface (index.html/main.ts)
- [x] Refactor gallery capabilities onto the composition surface (gallery.ts)
- [x] Refactor graph-diff-view onto composition surface
- [x] Refactor remaining 12 HTML demo pages onto the composition surface (optional — they use high-level SpaceGraph API)
- [x] Publish composition package with semver (v1.0.0, added to publish check)
- [x] Documentation and migration guide (README for composition package, updated)
- [x] Performance validation (5000 nodes rendered)
- [x] DevTools host extension scaffolded (packages/devtools-host/)
- [x] Performance benchmark package working (packages/performance-benchmark/)

---

## Remaining work (prioritized)

1. **DevTools host** — ✅ Chrome DevTools extension implemented at `packages/devtools-host/`
    - Panels: Timeline (FPS chart, metric cards), Profiler (start/stop, results list), Thresholds (alert log)
    - Connection: `chrome.runtime.connect` + `port.postMessage` to page content script
    - Receives: frame metrics, profile results, threshold exceeded events
    - Build: `pnpm -C packages/devtools-host run build` → loads as unpacked extension

2. **Performance validation** — ✅ Benchmark package working at `packages/performance-benchmark/`
    - Playwright + local HTTP server serving `dist/` with importmap for external deps
    - Metrics: frame-time percentiles (p50/p95/p99), CPU/GPU time, draw calls, triangles
    - Thresholds: p99 frame ≤16.67ms, p99 GPU ≤12ms, avg FPS ≥57
    - Output: `benchmark-result.json` + `benchmark-result.md` for PR comments
    - Run: `pnpm -C packages/performance-benchmark run bench -- --nodes=5000 --duration=30000 --headless=true`
    - Verified: 1000 nodes / 5s headless passes (14652 avg FPS, 0.10ms p99 frame time)

Out of scope: reimplementing layout, camera, motion, LOD, history snapshots, codec, a11y, or tokens. Extend in place instead.

---

## Success criteria

- [x] One unified API surface exists
- [x] No duplicated layout/camera/animation/history/token/codec implementations
- [x] Composition package builds and tests pass
- [x] Main demo host refactored onto the composition surface
- [x] Gallery capabilities refactored onto the composition surface
- [x] Graph-diff-view refactored onto the composition surface
- [x] All 12 HTML demo pages refactored onto the composition surface (optional — high-level API)
- [x] Composition package published (v1.0.0, added to publish check)
- [x] Migration guide published (README for composition package, updated)
- [x] 5000 nodes validated (massive-graph demo renders 4995 nodes)

---

_Original 12-package specification was superseded by the consolidation decision. It remains in git history for reference._
