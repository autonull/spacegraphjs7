# TODO44 — Legible edge kinds and subgraph frames in Pi Durable

> Status: complete — T1–T3 landed in this pass (2026-11-30), from operator feedback on the graph:
> edges read as near-identical
> lines and subgraphs do not distinguish the flow. This slice strengthens the existing committed-kind
> edge table and the existing recorded group frames in Pi Durable only. No new renderer contract
> field, renderer branch, command, store, durable fact, DSL or default visual promotion is added.
> Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

In the opt-in graph, causal edges are visibly heavier than transcript order, and group frames state
what kind of recorded subgraph they represent (owner, delegate, fork, signal or thread).

## 1. Invariants

1. **Committed kinds only.** Style and frame kind come from existing edge kinds; unknown kinds keep
   the neutral fallback and never invent a relation.
2. **One renderer contract.** Variation travels in existing `RenderEdge.emphasis`, `style`,
   `confidence`, `directed` and opaque `data`; no new field or renderer branch.
3. **One group source.** `#groupFrom()` derives frame kind from the same recorded edges that already
   derive membership. No second grouping store or inferred edge.
4. **Opt-in view.** The graph projection remains opt-in through `consoleGraph()`; no host default or
   product policy changes.
5. **Escape-first markup.** Frame captions keep the existing `escapeHTML` path; CSS uses
   direction-neutral border and colour changes only.
6. **Deterministic ops.** `check:op-shapes` digests stay unchanged; projection only adds render data.

## 2. Design

- `app/pi-durable/src/edge-style.ts`: `EdgeStyleSpec` gains `emphasis` in `[0, 1]`; `orders` loses its
  caption and drops to structural confidence so semantic captions and strokes stand out; causal kinds
  (`writes`, `delegates`, `retry`) gain emphasis; the unknown fallback stays neutral.
- `app/pi-durable/src/host.ts`: `extraEdgeData()` forwards `emphasis` from the one table and drops the
  unused `edgeWeight` field. `DurableGroup` gains a `kind` resolved from the recorded edge that formed
  it; `buildBands()` carries it into `data`, and `renderBandTemplate()` emits `data-group-kind`.
- `app/pi-durable/index.html`: CSS variants on `data-group-kind` for owner, delegate, fork, signal and
  thread frames; the existing dashed frame remains the fallback.
- `app/pi-durable/tests/octaves.test.ts`: prove the new emphasis/caption decisions and the neutral
  fallback. `app/pi-durable/tests/detail.spec.ts`: prove frame kind attributes come from recorded
  edges.

## 3. Steps

- **T1 — edge hierarchy and group kind projection.**
- **T2 — frame markup and CSS variants.**
- **T3 — proof:** focused unit and E2E cases, full suites and guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports, `verify`, `check:console-shots` and
  `check:session-shots`.
- No new edge kind, group membership change, op-shape digest change or unrelated shot group change.

## 5. Progress

- **2026-11-30 (opened):** the operator asked for stronger edge-type variation and subgraph
  organisation in Pi Durable. Both seams already exist; this slice only strengthens their host-side
  presentation. No code changed in this pass.
- **2026-11-30 (T1 landed):** `EdgeStyleSpec` carries renderer emphasis in `[0, 1]`. Transcript
  `orders` drop their caption to structural confidence and zero emphasis; causal kinds keep captions
  and gain emphasis. `extraEdgeData()` forwards emphasis through the existing `RenderEdge` field and
  drops the unused `edgeWeight` key; unknown kinds keep the neutral fallback.
- **2026-11-30 (T2 landed):** `#groupFrom()` records a frame kind from the same recorded edge that
  forms membership (owner, delegate, fork, signal or thread). `buildBands()` carries it in `data`,
  and the band template emits `data-group-kind`. CSS varies border style and colour by that kind;
  the dashed frame stays the fallback. No new group membership rule was introduced.
- **2026-11-30 (T3 proof):** `octaves.test.ts` proves the new edge decisions and neutral fallback;
  `detail.spec.ts` proves the frame kinds, that order edges no longer caption the view, and that
  sleeps-on captions remain. Durable `check:fast` (30 files / 150 tests), full E2E (170 passed,
  32 skipped), `verify`, focused edge/frame E2E (5), root `check` and `test` (227 files / 1531 tests),
  both app `verify` guards, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`,
  `check:console-shots` (18) and `check:session-shots` (7) pass. No op-shape digest or shot group
  changed; unrelated regenerated story PNGs were restored to `HEAD`.
- **Remaining work, outside this plan:** Pi Agent still uses a coarse inline edge rule and has its own
  scope frames; it stays out of this slice. A shared kind registry in the renderer contract would need
  its own gate review (ADR 0005/0014). Frame hit-testing stays rejected; any promoted visual default
  still needs a recorded comparison (ADR 0006/0008). Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 6. Closure

T1–T3 are implemented with the proof above. Causal edges now read as heavier than transcript order,
and subgraph frames state their recorded kind in the one opt-in graph; no new renderer contract,
renderer branch, command, store, durable fact, DSL or default was added.
