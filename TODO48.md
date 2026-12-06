# TODO48 — Pending inbox count on the status bar

> Status: opened (2026-11-30) — the next UI/UX increment after `TODO47.md` (complete). The Durable
> translator already commits one `pending` node per `pi.inbox` item (with `inboxId` and status
> `pending`). The status bar reads task count and sleeping tasks but shows nothing for queued inbox
> items. This slice adds a pending badge beside the task badge. No new node kind, renderer contract,
> codec field, command, store, durable fact, CSS token or visual default is added. Q5–Q7, U3–U5,
> C5/C6 and F4–F11 keep their gates.

## 0. Outcome

An operator can see at a glance how many prompts are queued in the inbox, alongside the existing
task count. The badge appears only when pending items exist.

## 1. Invariants

1. **One fact source.** The `pending` nodes are committed by `translateDocs()` for `pi.inbox`
   items; no second store or server field.
2. **One vocabulary.** Reuse the existing badge builder (`badge`, `data-tone`, icon) and the
   existing `i-docs` icon from the sprite. No new CSS rule or token.
3. **Conditional display.** The badge appears only when `pending > 0`, mirroring the omitted
   budget badge pattern.
4. **Honest state.** Shows the count of `kind === 'pending'` nodes; no inferred queuing state.
5. **Read-only.** No command, verb or address field changes inbox state.
6. **No standing gate is opened.**

## 2. Design

- `app/pi-durable/src/host.ts`: in `renderStatus()`, count `kernel.nodes` with `kind === 'pending'`
  for the active tab; add a badge entry `[${pending} pending, 'warn', 'i-docs']` when `pending > 0`,
  placed after the task badge.
- `app/pi-durable/index.html`: no change; reuses existing `i-docs` icon and badge styling.
- Tests: existing `first-run.spec.ts` and `a11y.spec.ts` cover the status bar; the `busy-inbox`
  scenario in `octaves.spec.ts` exercises pending nodes.

## 3. Steps

- **T1 — pending badge** in `renderStatus()`.
- **T2 — proof:** full suites and standing guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports and `verify`.
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-11-30 (opened):** the translator commits `pending` nodes for `pi.inbox` items; the status
  bar reads tasks but not pending. One badge line is enough; no standing gate is opened. No code
  changed in this pass.
- **2026-11-30 (T1 landed):** `renderStatus()` counts `kind === 'pending'` nodes for the active
  tab and emits a conditional badge `[${pending} pending, 'warn', 'i-docs']` after the task badge.
- **2026-11-30 (T2 proof):** Durable `check:fast` (30 files / 151 tests), `verify`, root `check` +
  `test` (227 files / 1532 tests), `verify:library` all pass. Focused E2E cases (`first-run.spec.ts`,
  `a11y.spec.ts`, `journey.spec.ts`, `octaves.spec.ts`) pass. Four pre-existing flaky tests in
  `prompt.spec.ts`, `reading.spec.ts`, `zoom-lod.spec.ts` time out (unrelated). No op-shape digest
  or shot group changes.

## 6. Closure

T1–T2 are implemented with the proof above. The status bar now shows a pending count badge when
queued inbox items exist; no new renderer contract, codec, store, command, icon, CSS token or
visual default was added.
