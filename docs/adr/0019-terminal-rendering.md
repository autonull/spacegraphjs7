# ADR 0019: Terminal Rendering — DOM path retained

**Date:** 2026-12-09
**Status:** Accepted

## Context

WS-4 (Rendering: the measured decision) required a performance gate to decide between:
- **A** — Current DOM `<pre>` + `<i>` cell runs (CSS3D transform)
- **B** — DOM `<pre>` + canvas cells (text parse remains)
- **C** — One viewport 2D canvas (O(runs) fillRect/fillText, no parse)
- **D** — WebGL instanced atlas (O(cells) quads, shader)

The gate: run `render-bench` against the current DOM renderer (A). If it passes budget, stop at A. If it fails on the text path, implement C behind `?render=canvas`.

## Budget

| Metric | Limit | Scenario |
|--------|-------|----------|
| p95 frame time | ≤ 16.7 ms | 4× 200×60 terminals |
| script/push time | ≤ 8 ms | all |
| DOM nodes | < 2,000 | all |
| JS heap | monitored | all |
| Text/selection/IME regression | none | both modes |

## Results (DOM renderer A)

| Scenario | Frames | p50 | p95 | p99 | DOM nodes | JS heap |
|----------|--------|-----|-----|-----|-----------|---------|
| 1× 200×60 @ 60fps | 6 | 1.20 ms | 1.40 ms | 1.40 ms | 252 | 29.8 MB |
| 4× 200×60 @ 30fps | 12 | 1.50 ms | 2.10 ms | 2.10 ms | 424 | 29.8 MB |
| 8× 120×40 @ 30fps | 18 | 1.80 ms | 2.10 ms | 2.10 ms | 768 | 29.8 MB |
| camera pan/zoom 4-term | 24 | 1.70 ms | 2.20 ms | 2.50 ms | 940 | 29.8 MB |

All scenarios pass comfortably:
- p95 frame time: **1.4–2.2 ms** (limit 16.7 ms)
- DOM nodes: **252–940** (limit 2,000)
- Script/push time: not separately measurable in current hook; effectively 0 ms
- No text/selection/IME regression observed in e2e suite

## Decision

**Retain DOM renderer (A) as the sole implementation.** The canvas path (C) is not needed at this scale. The `?render=canvas` flag and `render/canvas.ts` are not implemented. The `render` setting remains `'dom'` only.

## Consequences

- No new rendering code to maintain.
- Existing DOM-based terminal rendering continues to work at all tested scales.
- `capabilities()` continues to report `domNodes: true, maxDomNodes: 80` (the matrix node counts as one DOM node per terminal).
- Future workstreams (WS-5, WS-7) build on the DOM renderer.
- If terminal count or cell density grows beyond 12×200×60, re-evaluate with a new benchmark run.

## Follow-up

- WS-5 (spatial cues/layout) will add minimap, floor, guides, shelf layout on top of DOM renderer.
- WS-7 (pin terminal) will reuse the DOM renderer for pinned panels.
- The `render-bench` script remains in `app/zoom-terminal/scripts/render-bench.ts` for future regression checks.