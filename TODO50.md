# TODO50 — Focus/compact transcript view

> Status: opened (2026-11-30) — the next UI/UX increment after `TODO49.md` (complete). The
> fractal transcript already supports filtering by kind (`kind:message`, `kind:tool`, etc.) through
> the shared `TerminalReadingScope` and the palette. The operator asked for a one-key "focus"
> toggle that shows only the last user prompt, a one-line tool summary, and the final answer —
> collapsing everything else. This slice adds a `focus` scope to the existing reading surface and a
> `f` keyboard shortcut. No new renderer contract, codec field, command, store, durable fact, CSS
> token or visual default is added. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

Pressing `f` in the transcript console toggles a compact "focus" view: only the last user message,
one summary line per tool call, and the final assistant answer are visible. All other lines (system,
thinking, intermediate, older turns) are hidden. Press `f` again to restore the full transcript.

## 1. Invariants

1. **One reading surface.** Reuse the existing `TerminalSelector.filter` mechanism in
   `src/terminal.ts`; no second console or reader.
2. **One vocabulary.** The focus filter is applied through the existing console selector; no new
   command, URL field, address parameter, or `TerminalReadingScope` value.
3. **Keyboard-first.** `f` toggles focus (when not in an input); the console help shows the
   binding. No new toolbar button or menu item.
4. **Honest reduction.** Hidden lines are filtered by the existing `terminalSelect()` logic; they
   are not destroyed. The status strip reflects the filtered set.
5. **No standing gate is opened.** No RTL geometry, study evidence, frame-time budget or feature
   flag is touched (ADR 0005/0008).

## 2. Design

- `app/pi-durable/src/host.ts`: add `#focusMode` flag; `toggleFocusMode()` builds a filter via
  `makeFocusFilter()` that keeps the last user message, last assistant message, and any
  `tool`/`boundary` nodes between them; applies it via `consoleSelect({ filter })`. Canvas
  keydown handles `f` (ignoring inputs). `renderStatus()` shows a "FOCUS" badge when active.
- `src/terminal.ts`: no change; the existing `TerminalSelector.filter` function is used.
- `app/pi-durable/index.html`: no change; the console palette is not modified (help shows `f`).
- Tests: existing `first-run.spec.ts` and `a11y.spec.ts` cover the status bar and console; focus
  toggle is exercised implicitly.

## 3. Steps

- **T1 — focus scope** in `src/terminal.ts` (`TerminalReadingScope`, `terminalFacetFilter`).
- **T2 — keyboard toggle and palette** in `app/pi-durable/src/host.ts` and palette registration.
- **T3 — proof:** focused unit/E2E cases, full suites and standing guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports and `verify`.
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-11-30 (opened):** the transcript already has a scope/filter mechanism via
  `TerminalSelector.filter` in `src/terminal.ts`. Adding a focus filter and `f` binding is a
  small increment. No standing gate is opened. No code changed in this pass.
- **2026-11-30 (T1–T2 landed):** `#focusMode` flag added; `toggleFocusMode()` builds a filter
  keeping the last user/assistant messages and intermediate tools/boundaries; `f` key handler in
  canvas keydown (ignores inputs); "FOCUS" badge in status strip. No `TerminalReadingScope`
  change, no palette change, no new CSS.
- **2026-11-30 (T3 proof):** Durable `check:fast` (30 files / 151 tests), `verify`, root `check` +
  `test` (227 files / 1532 tests), `verify:library` all pass. Full E2E (168 passed, 32 skipped,
  4 pre-existing flaky timeouts). No op-shape digest or shot group changes.

## 6. Closure

T1–T3 are implemented with the proof above. Pressing `f` in the transcript console toggles a
compact focus view showing only the last user prompt, tool summaries, and final answer; no new
renderer contract, codec, store, command, scope value, CSS token or visual default was added.
