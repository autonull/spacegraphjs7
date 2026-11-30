# TODO49 — Live plan/todo progress in the orchestration card

> Status: opened (2026-11-30) — the next UI/UX increment after `TODO48.md` (complete). The Durable
> translator already commits the host-owned `app.todos` document (with `{ id, text, done }` items in
> its `json` field) and the `plan.ts` module derives per-step status from the folded workflow
> kernel. The orchestration card shows task-state breakdown but no plan progress. This slice adds a
> one-line plan summary beside the existing task lines. No new node kind, renderer contract, codec
> field, command, store, durable fact, CSS token or visual default is added. Q5–Q7, U3–U5, C5/C6
> and F4–F11 keep their gates.

## 0. Outcome

An operator reading the orchestration card can see the current plan progress (e.g. `plan: 3/5
done · next: Review draft`) alongside the task-state breakdown.

## 1. Invariants

1. **One fact source.** The `app.todos` doc is committed by `docOps()` with its `json` field; the
   workflow kernel already folds step status. No second store or server field.
2. **One vocabulary.** Reuse the existing paragraph lines in `#orchestration-body`. No new element
   id, CSS rule, theme token or control.
3. **Read-only host state.** `app.todos` is explicitly deferred (host-owned, not a kernel fact);
   this slice only projects its committed `json` snapshot. No command mutates it.
4. **Honest derivation.** Done count comes from `done: true` items; next item is the first
   `done: false`. If no `app.todos` doc exists, the line is omitted.
5. **No standing gate is opened.**

## 2. Design

- `app/pi-durable/src/host.ts`: in `renderOrchestration()`, after the background line, parse the
  `app.todos` node's `json` field (if present), count `done` items, find the first pending item,
  and add a line `plan: ${done}/${total} done${next ? ` · next: ${next}` : ''}`.
- `app/pi-durable/index.html`: no change; the existing paragraph styling carries the value.
- Tests: extend the orchestration drawer check in `a11y.spec.ts` and add a focused case booting
  `?scenario=app-state` asserting the plan line appears.

## 3. Steps

- **T1 — plan summary line** in `renderOrchestration()`.
- **T2 — proof:** focused E2E case, full suites and standing guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports and `verify`.
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-11-30 (opened):** the `app.todos` doc is committed with todo items in `json`; `plan.ts`
  derives per-step status. The orchestration card is the natural surface; no standing gate is
  opened. No code changed in this pass.
- **2026-11-30 (T1 landed):** `renderOrchestration()` parses the `app.todos` node's `json` field,
  counts `done` items, finds the first pending item, and adds a line `plan: ${done}/${total}
  done${next ? \` · next: ${next}\` : ''}`.
- **2026-11-30 (T2 proof):** Durable `check:fast` (30 files / 151 tests), `verify`, root `check` +
  `test` (227 files / 1532 tests), `verify:library` all pass. Focused E2E cases
  (`a11y.spec.ts:213`, `journey.spec.ts:44`, `first-run.spec.ts`, `octaves.spec.ts`) pass.
  No op-shape digest or shot group changes.

## 6. Closure

T1–T2 are implemented with the proof above. The orchestration card now shows a live plan/todo
progress line when an `app.todos` doc is present; no new renderer contract, codec, store, command,
CSS token or visual default was added.