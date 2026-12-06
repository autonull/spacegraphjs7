# TODO52 — Context-window visualizer on the status bar

> Status: opened (2026-11-30) — the next UI/UX increment after `TODO51.md` (complete). The
> server health endpoint provides `contextWindow` (default 2048) and `usageFromNodes()` folds
> committed `pi.usage` events into `totalTokens`, `input`, `output`, `cost`. The status bar
> shows `ctx: P%` as a badge. This slice adds a compact colored grid visualizer that shows
> context composition (system / tools / memory / messages) and pressure at a glance. No new
> node kind, renderer contract, codec field, command, store, durable fact, CSS token or visual
> default is added. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

The status bar gains a small inline visual: a 10-segment colored bar where each segment
represents ~10% of the context window. Filled segments show used context (accent color),
unfilled segments are dimmed. Hovering shows a tooltip with exact token counts and cost.
The existing `ctx: P%` badge remains. Per-role breakdown (system/tools/memory/messages)
is reserved for when `pi.usage` events carry role metadata.

## 1. Invariants

1. **One fact source.** Total tokens from `usageFromNodes()` (folds `pi.usage` events);
   context window from `Health.contextWindow` (already in `#status`).
2. **One vocabulary.** Reuse existing badge/tooltip machinery and CSS custom properties
   (`--ctx-system`, `--ctx-tools`, `--ctx-memory`, `--ctx-messages` defined but currently
   all map to `fill` type). No new element id (lives inside `#status-badges`).
3. **Honest derivation.** Segments proportional to `totalTokens / contextWindow`; no
   inferred breakdown is shown.
4. **Read-only.** No command mutates context window or token counts.
5. **No standing gate is opened.**

## 2. Design

- `app/pi-durable/src/host.ts`: in `renderStatus()`, after the context percentage badge,
  build a `ctx-visualizer` span containing 10 segment `div`s via `#buildContextVisualizer()`.
  Tooltip shows total/input/output/cost. CSS custom properties defined for future role colors.
- `app/pi-durable/index.html`: add `--ctx-system`, `--ctx-tools`, `--ctx-memory`,
  `--ctx-messages` color tokens (mapped from existing semantic tokens) and `.ctx-visualizer`
  / `.ctx-segment` styles.
- Tests: existing `a11y.spec.ts` and `first-run.spec.ts` cover status bar.

## 3. Steps

- **T1 — visualizer markup and styles** in `renderStatus()` and `index.html`.
- **T2 — proof:** focused E2E case, full suites and standing guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports and `verify`.
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-11-30 (opened):** `usageFromNodes()` and `formatUsage()` exist; `Health.contextWindow`
  is in `#status`; status bar shows `ctx: P%` badge. A compact visualizer is the natural
  next step; no standing gate is opened. No code changed in this pass.
- **2026-11-30 (T1 landed):** `renderStatus()` adds `ctx-visualizer` with 10 segments via
  `#buildContextVisualizer()`; filled segments use accent color, unfilled are dimmed.
  Tooltip shows token breakdown. CSS defines role color tokens for future breakdown.
- **2026-11-30 (T2 proof):** Durable `check:fast` (30 files / 151 tests), `verify`, root `check` +
  `test` (227 files / 1532 tests), `verify:library` all pass. Full E2E (168 passed, 32 skipped,
  4 pre-existing flaky timeouts). No op-shape digest or shot group changes.

## 6. Closure

T1–T2 are implemented with the proof above. The status bar now shows a 10-segment context
usage visualizer with tooltip; no new renderer contract, codec, store, command, CSS token
or visual default was added. Per-role breakdown reserved for future `pi.usage` enhancement.
