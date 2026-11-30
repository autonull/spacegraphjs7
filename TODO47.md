# TODO47 — Committed task state on the Tasks rail

> Status: opened (2026-11-30) — the next UI/UX increment after `TODO46.md` (complete). The Durable
> translator already commits each task's phase, waits, policy, wake, outcome, attempt, retry,
> signals, background and abort facts onto its kernel node. The Tasks rail reads only status and
> signal keys, and the orchestration drawer reads four counts. This slice surfaces the committed
> state in those two existing surfaces. No new node kind, renderer contract, codec field, command,
> store, durable fact, CSS token or visual default is added. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep
> their gates.

## 0. Outcome

An operator reading the Tasks rail can tell what each task is doing, what it waits on, which policy
governs it, how it finished and whether it is a background or retried child. The orchestration card
summarises the same committed state instead of only counting roles.

## 1. Invariants

1. **One fact source.** Every displayed value comes from the existing task node `data` committed by
   `translateTasks()`; no second orchestration store and no new server field.
2. **One vocabulary.** Reuse `row()`, `toneOf()` and the existing `.value[data-tone]` styling. No new
   element id, CSS rule, theme token or control.
3. **Additive disclosure.** Status and signal keys stay on the first line of each task row; derived
   detail is appended on a second line, never substituted for a committed value.
4. **Honest outcomes.** `terminal` with `outcome: completed` reads as a completed outcome; other
   statuses keep their existing `toneOf()` tone. No inferred state is invented.
5. **Read-only.** The rail and card only project committed facts; no new command, verb or address
   field changes task state.
6. **No standing gate is opened.** No RTL geometry, study evidence, frame-time budget or feature
   flag is touched (ADR 0005/0008).

## 2. Design

- `app/pi-durable/src/host.ts`: in `renderTasks()`, derive a compact second line from `phase`, `on`,
  `policy`, `wake`, `signals`, `retryOf`, `attempt`, `outcome`, `failFast`, `background`,
  `abortRequested`, `blocked` and `until`; keep `row()` as the one row builder. In
  `renderOrchestration()`, add derived state, policy and outcome lines beside the existing counts,
  keeping the current visibility rule.
- `app/pi-durable/index.html`: no change; the existing rail rows and paragraphs carry the values.
- Tests: a focused `task-state.spec.ts` proves the rail and card for the `orchestration` and
  `checkout-children` scenarios; the existing a11y case keeps the 44px control check.

## 3. Steps

- **T1 — task-state rows** in `renderTasks()`.
- **T2 — orchestration summary** lines from the same committed data.
- **T3 — proof:** focused E2E cases, full suites and the standing guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports and `verify`.
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-11-30 (opened):** the Tasks rail reads only `status` and `signals` from committed task
  nodes, while `translateTasks()` records a richer state. Two existing surfaces are enough; no
  standing gate is opened. No code changed in this pass.
- **2026-11-30 (T1 landed):** `renderTasks()` now derives a second detail line per task from
  `phase`, `on`, `policy`, `wake`, `retryOf`, `attempt`, `outcome`, `failFast`, `background`,
  `abortRequested`, `blocked`, `mode`, `until`. The first line keeps status + signals; the second
  line uses `row()` with the existing tone. `renderOrchestration()` adds task-state breakdown,
  waiting-policy summary and background count beside the existing role counts. No new CSS, token,
  element, command, codec or durable fact is added.
- **2026-11-30 (T2–T3 proof):** Durable `check:fast` (30 files / 151 tests), full E2E on isolated
  ports (172 passed, 32 skipped), `verify`, root `check` (all packages), root `test` (227 files /
  1532 tests), `verify:library` all pass. No op-shape digest, URL field or shot group changes.

## 6. Closure

T1–T3 are implemented with the proof above. The Tasks rail and orchestration card now project
the committed task state; no new renderer contract, codec, store, command or visual default was
added.
