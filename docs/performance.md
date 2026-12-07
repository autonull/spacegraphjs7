# SpaceGraphJS Performance

## Performance Numbers (Measured, Not Estimated)

| Metric                                   | Budget   | Measured                                  |
| ---------------------------------------- | -------- | ----------------------------------------- |
| Model build (300 msg / 1201 nodes)       | < 50 ms  | ~27 ms                                    |
| Full pipeline (5,001 msg / 20,005 nodes) | < 400 ms | 91.5 + 59.8 + 78.7 = 230 ms               |
| Force layout (same stream)               | —        | 8.0 s uncapped; 0.2 s over 60-turn window |
| Lazy SpaceGraphJS chunk (gzip)           | < 400 KB | 282 KB (incl. `three`)                    |

## Folded-vs-Unfolded Dividend

Historical measurement — node/edge reduction when all groups are collapsed at the overview band versus the execution/detail band. The current scale harness is the flagship one (`pnpm --filter pi scale`):

| Messages | Total Turns | Window Turns | Unfolded Nodes | Folded Nodes | Node Reduction | Edge Reduction |
| -------- | ----------- | ------------ | -------------- | ------------ | -------------- | -------------- |
| 102      | 34          | 34           | 138            | 92           | **33.3%**      | **54.6%**      |
| 1,002    | 334         | 60           | 1,155          | 514          | **55.5%**      | **57.4%**      |
| 5,001    | 1,667       | 60           | 2,368          | 461          | **80.5%**      | **57.4%**      |

**Interpretation:** The 60-turn window caps drawn turns; collapsing all groups at overview band hides cluster members. At 5k messages (2368 unfolded → 461 folded), the dividend is 80.5% fewer nodes drawn. Edge reduction stabilizes at ~57% because phase-cluster edges dominate. This is the "fractal dividend" — the graph scales by showing structure, not every node.

## Benchmark Commands

```bash
# Full pipeline, windowed layout, permalink and zoom-ladder budgets (300 / 5,001 messages)
pnpm --filter pi scale

# Unit and boundary suites
pnpm test
pnpm run test:boundaries
```

Legacy commands (`packages/session-graph`, `graph:scale`, `packages/app perf`) no longer exist in
this repository.

## Flagship visual language — frame-time evidence (2026-11-22)

Baseline after commit `8fcbf0c` (registered `FluxEdge`, field halos, grid-packed scopes). Commands
were run on 2026-11-22 from the repository root unless noted:

- `pnpm run check` — green (31 workspace typechecks).
- `cd app/pi && pnpm run verify:fast` — green: 140 unit tests, 16 Chrome e2e (`shell`, `orchestration`).
- `cd app/pi && pnpm run scale` — green: `playSession120Bodies: { "ms": 0.822, "settled": true }`.
  This is the play-frame number produced by the Node-side scope-simulation harness
  (`app/pi/scripts/scale.ts:83`); budget < 8 ms, met.
- The full suites were **not re-run** here: e2e 104/104, `verify:visual` 21/21 and `shots:all` 23/23
  were green immediately before `8fcbf0c`; that result is the recorded baseline, not a new claim.
- `strobe status` — CachyOS, Ryzen 7 2700, Chrome 157, **no `DISPLAY`/`WAYLAND_DISPLAY`**,
  `SCHED_IDLE` priority, SwiftShader software GPU.
- `strobe record 'http://localhost:5175/?shot=cockpit' --probes timing --for 8s --json` — refused
  `NoPresentSource` (a headed page needs a display).
- `strobe record 'http://localhost:5175/?shot=cockpit' --probes timing --for 8s --headless --json`
  → `rec_04babf`; `strobe query rec_04babf summary --json`. All presented-frame metrics were refused:
  `frames_refused: Headless: the page ran headless, so nothing it drew reached a display`. Recorded
  values: `main.busy 22.45%`, `main.paint 19.36 ms`, 16 long tasks over 8 s. No presented-frame p95
  is measurable on this host.
- Fallback real-browser rAF measurement: `cd app/pi && node /tmp/opencode/frame-measure.mjs`
  (temporary Playwright script, not tracked). It boots `http://localhost:5175/?shot=cockpit` with
  `PI_LOCAL_FEED=1`, waits for `window.__pi.ready` and a settled simulation, calls `__pi.loadFixture()`,
  and samples `requestAnimationFrame` timestamps for 1.2 s at rest and during
  `__pi.traverseEdge(__pi.edges()[0].id)`. Run twice, identical results:

    | Sample                     | Frames | Median ms | p95 ms   | Max ms |
    | -------------------------- | ------ | --------- | -------- | ------ |
    | At rest (`?shot=cockpit`)  | 71     | 16.7      | 16.7     | 33.3   |
    | Camera flight (same route) | 18     | 66.7      | **99.9** | 99.9   |

    No page errors in either run.

### Verdict

| Metric                                | Budget  | Measured                                  | Result     |
| ------------------------------------- | ------- | ----------------------------------------- | ---------- |
| Play frame (`scale`, Node simulation) | < 8 ms  | 0.822 ms, settled                         | met        |
| Browser rAF p95 during a flight       | < 80 ms | 99.9 ms (headless Chromium, software GPU) | **missed** |
| Browser rAF p95 at rest               | —       | 16.7 ms                                   | —          |

The flight budget is missed. Likely host-side cause: `renderField()` (`app/pi/src/host.ts:1002`)
writes `data-kind`, `--field-kind`, `--field-size` and a transform for every visible node on each
paint, while the flux geometry buffers update on the same frames; the headless SwiftShader and
`SCHED_IDLE` environment amplifies that cost. Per TODO6 Phase 1.3 this is recorded as evidence only —
no code was changed. A display-backed GPU run is needed before attributing the 99.9 ms to the field
layer alone.

### Post-audit comparison (2026-11-22, after the four accepted TODO6 fixes)

Same host and commands as the baseline; the fixes changed CSS tokens, label typography and lens
placement, none of which are on the Node-side simulation path.

| Metric                                       | Baseline | After fixes | Budget             | Result       |
| -------------------------------------------- | -------- | ----------- | ------------------ | ------------ |
| Play frame (`scale`, Node simulation)        | 0.822 ms | 1.177 ms    | < 8 ms             | met          |
| 60-turn force layout (`scale`, isolated run) | ~200 ms  | 1476 ms     | < 1500 ms          | met, tight   |
| Browser rAF p95 at rest                      | 16.7 ms  | 16.7 ms     | —                  | unchanged    |
| Browser rAF p95 during a flight              | 99.9 ms  | 99.9 ms     | < 80 ms (gate 120) | still missed |

The rAF result is identical, so the audit fixes neither regressed nor improved flight cost. The
99.9 ms remains a headless SwiftShader / `SCHED_IDLE` measurement; a display-backed GPU run is still
needed before attributing it to `renderField()`.

`scale` is CPU-sensitive: runs while the Vite/op dev servers were alive reported 1519 ms and 1880 ms
and failed the 1500 ms budget; the run with those servers stopped passed at 1476 ms. CI runs `scale`
in an isolated job, as the harness comment requires.

Second follow-up (2026-11-22, scope tint + narrow HUD + chip names): `pnpm run scale` reported
`playSession120Bodies: 0.742 ms` with all budgets met. The rAF measurement was not repeated: these
changes affect edge color data, CSS and lens markup, not `renderField()` or the camera loop, so the
99.9 ms flight figure above remains the latest recorded browser measurement.

Verification note: the full Playwright suite was run with `--workers=2` because the host had ~2 GB
free RAM during the first attempt and fully parallel Chromium workers crashed with `Target crashed`
(16 failures, all crash-related). With two workers all 105 tests passed (2 flaky, green on retry);
`verify:visual` passed 21/21 separately. No crash was reproducible as an application error.

### Third follow-up — positions-only flight updates (2026-11-22)

The per-frame path was `tick()` → `advance()` → `renderPositions()` → `renderer.setModel()`. The last
call rebuilt every node and edge spec through `sg.loadSpec()` on each flight frame, although a flight
changes positions only. `ModelRenderer.setPositions()` now moves stored node positions and delegates
to an `applyPositions()` template method; `SpaceGraphRenderer` overrides it with `sg.setPositions()`.
Backends without an override keep the full `setModel()` fallback. The host uses the new path in
`renderPositions()`, and `paint()` still performs full structural refreshes. No contract field or
host-specific renderer branch was added.

- Presentation-backed attempt: `xvfb-run -a --server-args='-screen 0 1600x1000x24' node
/tmp/opencode/frame-measure-headed.mjs` (temporary script, headed Chromium on an Xvfb X server;
  software GPU, so still not a physical-GPU run). At rest p95 16.8 ms. Flight p95 216.6 ms before
  the change and 200 ms after (9 and 8 frames in the 1.2 s window). The sample is too small and the
  GPU is software, so this is evidence that the target hardware is still missing, not a speed claim.
- JS-cost isolation: 60 sequential `__pi.advance(1/60)` calls averaged **0.368 ms** each; 20
  `__pi.paint()` calls (full model rebuild) averaged **2.295 ms**. The flight path no longer pays the
  full rebuild cost per frame.
- Focused gates after the change: `packages/renderer` `pnpm exec vitest run src/index.test.ts` (7 passed),
  `cd app/pi && pnpm run check:fast` (141 passed) and `pnpm run e2e:chrome` (17 passed).

**Open:** the 80 ms flight target is still unverified on real hardware. The residual cost in the Xvfb
run is GPU presentation/camera motion under SwiftShader, not JS model rebuild. Run `strobe` with a
physical display-backed GPU before changing the renderer further.

## Follow-up — cold-simulation force skip and allocation-free spring step

`ScopeSimulation.integrate()` computed pairwise forces on every step even after settling: heat had
decayed to 0, and `relax()` multiplies every force by heat, so the work was pure waste on each
animation frame at rest. Forces are now skipped entirely while heat is 0, and the relax loop runs
on scalars instead of allocating a position, velocity and force object per body per step
(`Math.hypot` also replaced with `sqrt` in the pairwise loop). The pi host's per-frame position
pass no longer scans the node list, turns array and trace list once per node.

Best-of-7 microbench (120 bodies, this host, before → after):

| Scenario                                 | Before | After |
| ---------------------------------------- | ------ | ----- |
| Play session with forces (120 frames)    | 88 ms  | 42 ms |
| Spring only (120 frames)                 | 17 ms  | 12 ms |
| Settled advance with forces (120 frames) | 65 ms  | 10 ms |

`pnpm --filter pi scale` after the change: `forceLayout60Turns` 232 ms (was ~560 ms under load),
`playSession120Bodies` 0.32 ms/frame, all budgets met.

The scale harness's lazy-chunk budget previously measured the 78-byte `activity-*` re-export stub
(93 gzip bytes — and 0 when no pi build existed, as in CI), so it could never fail. It now follows
the stub's re-export to the chunk holding the SpaceGraph code (234,359 gzip bytes on the build
above) and fails when the chunk or its target is missing; the CI scale job builds the pi app first.

## Flight rAF on a real GPU (Xvfb, RTX 3080) — presentation-bound, not app-bound

The flight budget above was previously only measurable under SwiftShader. This host has an RTX 3080
but no display server, so Chromium was run headed under Xvfb; ANGLE selects the NVIDIA device
(`NVIDIA GeForce RTX 3080/PCIe/SSE2, OpenGL 4.5.0`). Cockpit shot, `traverseEdge` flight, rAF deltas:

| Viewport  | Rest p95 | Flight median |
| --------- | -------- | ------------- |
| 1600x1000 | 16.8 ms  | ~100 ms       |
| 800x500   | 16.7 ms  | 33.3 ms       |
| 400x250   | 16.7 ms  | 16.7 ms       |

In-page costs on the same page: `advance(1/60)` 0.53 ms, full `paint()` 1.87 ms, and an
`EXT_disjoint_timer_query_webgl2` window around `paint()` of 0.4 ms GPU time. The frame interval
scales exactly with pixel count while JS and GPU work stay sub-millisecond, so the ~100 ms flight
frames are the Xvfb virtual-framebuffer presentation path saturating on full-screen damage, not
application work. The <80 ms flight budget therefore remains unverified on a real display; the
measurement needed is a headed run on physical display hardware. No code change follows from this.

Physical-display attempt (same host): an HDMI display is connected (`card1-HDMI-A-1` reports
`connected` with EDID modes up to 1920x1080, RTX 3080 at `09:00.0`), but this session has no
logind seat, so it cannot drive it — `Xorg.wrap` refuses non-console users, the real Xorg binary
fails to take `/dev/dri/card1` via logind (`Operation not permitted`) and cannot open `/dev/tty0`.
`strobe status` agrees: no X11 display in this session. Closing the <80 ms flight budget therefore
needs an interactive seat session at the console (or a display-attached run by the user); the
Xvfb numbers above isolate the application side (JS 0.53 ms, GPU 0.4 ms) as not the bottleneck.

Decision (2026-12-07, TODO2 WS-G): `verification/flight-measure.mjs` stays manual/seat-gated
(`benchmark.yml` runs it only when `SG_PHYSICAL_DISPLAY` is set on a self-hosted runner);
`@spacegraphjs/performance-benchmark` likewise stays manual (`bench:ci` on demand) and does
not join scheduled CI. The <80 ms flight budget remains unverified until an interactive
seat-session run above is recorded here.
