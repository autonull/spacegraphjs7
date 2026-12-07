# Refactoring Opportunities — Future Sessions

> Generated after refactoring pass on 2026-11-02. All tests passing (543), build successful.
> **Updated 2026-11-04: Pass 3 "Quick Wins" completed.**

---

## Completed This Session

| File                    | Change                                                                                                                      | Impact                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `SpaceGraph.ts`         | Extracted `commitCamera()`, `cameraToSpec()`, `specToCamera()` helpers; removed ~30 lines of duplicated camera update logic | -40 lines, unified pattern |
| `CameraControls.ts`     | Added `requestFrame()` helper; replaced 11 `this.sg?.requestFrame?.()` calls                                                | -100+ chars, cleaner       |
| `DepthController.ts`    | Use `sg.commitCamera()` instead of inline `reportViewport` + `requestFrame`                                                 | -15 lines                  |
| `LODPlugin.ts`          | Extracted `opacityForDistance()` helper; consolidated DOM/mesh visibility logic                                             | -50 lines                  |
| `DefaultInputConfig.ts` | Consolidated event arrays; extracted common action/binding logic                                                            | -96 lines (-77%)           |

---

## Immediate Next Steps (Pass 3 — High ROI) — **ALL DONE**

### 1. `Graph.ts` — Delegation Boilerplate (382 lines, ~30 forwarding methods)

```typescript
// Current: 30+ methods like:
getNode(id: string): Node | undefined { return this.queryEngine.getNode(id); }
getEdges(): IterableIterator<Edge> { return this.queryEngine.getEdges(); }
query(predicate: (node: Node) => boolean): Node[] { return this.queryEngine.query(predicate); }
// ... etc for queryEngine, algo, ser
```

**Option A:** Use `Proxy` to auto-forward to `queryEngine`/`algo`/`ser`
**Option B:** Expose engines directly: `graph.queryEngine.getNode(id)` (breaking)
**Option C:** Keep as-is — delegation is explicit and testable ✅ **CHOSEN**

### 2. `CameraControls.ts` — Cached Vector Allocation (6 instance fields)

```typescript
private _camRight = new Vector3();
private _camForward = new Vector3();
private _camUp = new Vector3();
private _tempVec = new Vector3();
private _tempOffset = new Vector3();
private _tempSide = new Vector3();
```

**Fix:** Move to module-level `const` singletons (frame-local, not instance-local). Saves 6 allocations per instance. ✅ **DONE** (module-level vectors at lines 66-71)

### 3. `Node.ts` — Ergonomic Method Explosion (40+ 1-liner getters/setters)

```typescript
setOpacity(opacity: number): this { this.data.opacity = opacity; return this; }
setColor(color: number | string): this { this.data.color = color; return this; }
show(): this { this.visible = true; return this; }
hide(): this { this.visible = false; return this; }
// ... 35 more
```

**Fix:** Generate from descriptor array:

```typescript
const ergonomicMethods = [
    { name: 'setOpacity', path: 'data.opacity' },
    { name: 'setColor', path: 'data.color' },
    { name: 'show', path: 'visible', value: true },
    // ...
];
ergonomicMethods.forEach(({ name, path, value }) => {
    Node.prototype[name] = function (v) {
        set(this, path, v ?? value);
        return this;
    };
});
```

Saves ~200 lines. ✅ **DEFERRED** — saves most lines but adds abstraction. Wait for clearer pattern fatigue signal.

### 4. `BaseLayout.ts` & `Node.ts` — `requestFrame` Helper

```typescript
// 8 remaining occurrences:
Graph.ts:2        this.sg?.requestFrame?.();
BaseLayout.ts:3   this.sg?.requestFrame?.();
Node.ts:2         this.sg?.requestFrame?.();
```

**Fix:** Add `requestFrame()` helper to `Graph` and `BaseLayout` (like CameraControls), or make it a mixin. ✅ **DONE**

- Graph.ts:180-182
- BaseLayout.ts:131-133
- Node.ts:227-228 (already existed)

---

## Medium-Term (Pass 4 — Architectural)

### 5. `SpaceGraph.ts` — Controller Coupling ✅ DONE

`setProjection`, `setDepth`, `setCardFacing`, `setZoom` share renderer+cameraControls+event+commit work through `updateCameraState()` and `commitCamera()`.

### 6. `safeClone` Usage Consistency

Used in `SpaceGraph.export()`, `Graph.export()`, `Node.toJSON()`, `Edge.toJSON()` with slightly different signatures. Standardize.

### 7. Type Exports Cleanup

`src/types/index.ts` re-exports from 13 files + renderer types. Consider:

- `types/base.ts` → core primitives
- `types/domain.ts` → NodeData, EdgeData, GraphSpec
- `types/runtime.ts` → CameraViewport, Projection, events

---

## Low Priority / Controversial

### 8. `EventEmitter` — Batched vs Immediate

Two emit paths (`emit`/`emitBatched`) with similar logic. Could unify with a `batch` option.

### 9. `PluginManager` — Init Parallelization

`initAll()` runs all plugins in parallel but catches errors individually. Could use `Promise.allSettled` for clearer semantics.

### 10. `TypeRegistry` — Singleton vs Dependency Injection

Currently a global singleton. Could inject into `Graph` constructor for better testability.

---

## Metrics Baseline (Post-Pass)

| Metric                  | Value                 |
| ----------------------- | --------------------- |
| Test files              | 57                    |
| Tests passing           | 555                   |
| Build time              | ~5.5s                 |
| SpaceGraph bundle       | 248.8 kB (64.6 kB gz) |
| Lines removed this pass | ~250                  |

---

## Decision Log

- **Private vs public helpers:** Used public methods (`commitCamera`, `requestFrame`) instead of private (`#commitCamera`) because controllers need access. TypeScript private fields are class-bound.
- **Helper location:** Put `commitCamera` on `SpaceGraph` (not `CameraController`) because it coordinates renderer + cameraControls + events.
- **Generated ergonomic methods:** Deferred — saves most lines but adds abstraction. Wait for clearer pattern fatigue signal.
- **Pass 3 Quick Wins:** All four items completed (CameraControls vectors, Graph/BaseLayout/Node requestFrame).

---

## Quick Wins for Next Session (15 min each)

1. ~~Standardize `safeClone` calls across 4 files~~ ✅ DONE in `Node`, `Edge` and `GraphSerialization`
2. ~~Consolidate `SpaceGraph` camera update methods with `updateCameraState` helper~~ ✅ DONE
3. Add contract version check to renderer registry (ADR-026) ✅ DONE in session-graph

---

## Sweep Outcomes (whole-codebase pass, Dec 2026)

Per-area disposition; every fix is a separate commit with its own bench/screenshot evidence.

| Area                                          | Outcome                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/layout` simulation/strategies/transcript | Cold-force skip + scalar relax (88->42ms play, 65->10ms settled), lazy `view()` locals/edges (90->53ms), single-pass turn bucketing                                                                                                                                                                                                                          |
| Kernel BFS/diff                               | Head-index queues (72.7->13.5ms walk), optional structural `equals` in `diffCollectionById`                                                                                                                                                                                                                                                                  |
| Search scoring                                | Identity-cached stringification (20.1->13.4ms ranked, 19.9->6ms scorer); fast-path variant measured slower and reverted                                                                                                                                                                                                                                      |
| Terminal render/mount                         | Token-free fast path (68->28ms), single-pass line size (11.4->4.7ms), lane placement (31->20ms spec)                                                                                                                                                                                                                                                         |
| SVG/Cytoscape renderers                       | Scalar bounds + one-time theme escape (586->511ms, byte-identical); skip unchanged element mutations (390->165ms), invisible-new-node display bug fixed                                                                                                                                                                                                      |
| Toolbar/navigation                            | O(turns x nodes) scrubber ticks -> map (182->1.7ms); scalar `Navigation.project` (15x) + viewport-independent minimap memo                                                                                                                                                                                                                                   |
| Weave                                         | Adjacency built once per context (397.8->0.3ms neighbour lookups)                                                                                                                                                                                                                                                                                            |
| Adapter diff                                  | Structural equality (63.5->18.8ms/diff); length-prefix fingerprint measured slower and rejected                                                                                                                                                                                                                                                              |
| Domain agent                                  | Scalar lasso bounds + loop neighbours (254->72ms); stale 'writes' expectation aligned to 'produces'                                                                                                                                                                                                                                                          |
| Domain workflow                               | Run-step helpers built once (398->77ms/100k events); trace selectors now walk 'produces' (unification leftover bug)                                                                                                                                                                                                                                          |
| Domain filesystem/source                      | Surveyed: filesystem selectors already dual-kind; source snapshot/mapper linear. No change warranted                                                                                                                                                                                                                                                         |
| Compare/controls/diff                         | Surveyed: labels memo and legacy-i18n wrappers are per-render (not per-frame) costs, measured negligible (1.6us/call). No change warranted                                                                                                                                                                                                                   |
| React/Solid bindings                          | Thin delegations to `GraphBinding`; no independent hot path                                                                                                                                                                                                                                                                                                  |
| Inspector                                     | Static per-selection rendering; no hot loop                                                                                                                                                                                                                                                                                                                  |
| Composition reactive sync                     | Fingerprint-skip measured slower with cheap targets (155ms vs 50ms); not applied. The unused source factories (polling/message-channel/WebSocket/SSE) and GPU/DevTools timers had zero usages outside their own tests and were deleted (−401 lines)                                                                                                          |
| Fractal-workspace                             | Surveyed: linear builds, per-click lookups; no evidenced fix                                                                                                                                                                                                                                                                                                 |
| Apps (pi, pi-durable, pi-repl, demo)          | Screenshot-verified fixes: status-strip tooltips, HtmlNode label padding, quickstart fit, minimap registration + constructor options, fractal dangling edge, pi-repl half-cut lines, narrow-viewport Send coverage and prompt-form wrap, pi cockpit narrow layout; all TODO74 pi-durable e2e failures fixed (history recording, badge/cancel test alignment) |
| Test harness                                  | Scale gzip budget now measures the real lazy chunk and fails when missing (negative-tested); demo dev `@spacegraphjs/shared` alias restored                                                                                                                                                                                                                  |
| Flight rAF                                    | Measured on RTX 3080 under Xvfb: JS 0.53ms, GPU 0.4ms, frame interval scales with pixels — Xvfb presentation-bound; budget still needs a physical-display run (see `docs/performance.md`)                                                                                                                                                                    |

Net diff vs the session-start commit (`6cdb67d9..HEAD`): 83 files, +1028/−584 lines — this
includes a concurrent session's ergonomics/quality/packaging/tooltip commits in the same tree
(`bf6d081d`, `03af0add`, `52f15cae`, `b61eb90f`, `44c788c0`, `69f98b3f`); the perf/test/UI
commits above are the author's own. Author-only production net is now negative (about −220 lines) after the composition dead-surface deletion.
