# TODO43 — Child attribution in the Durable transcript

> Status: complete — T1–T3 landed in this pass (2026-11-30), from `TODO23.survey.md` §3 (subagent
> output attribution: which child produced which tokens, with nesting). `DurableEntry.byTaskId` is
> committed and declared at the boundary but has no reader. This slice projects it into the existing
> detail card using the task facts already folded into the kernel. No new durable fact, edge,
> command, store, renderer
> contract or product default is added. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

An operator reading a Durable transcript can see which child task produced a message and which task
owns that child, from the same detail card that already shows thinking, tool work and provenance.

## 1. Invariants

1. **Committed facts only.** The child id comes from `entry.byTaskId`; the owner comes from the
   committed task that declares it. Neither is inferred from message prose.
2. **One transcript.** Attribution lives in the existing `#consoleDetail` fields; no second card,
   overlay or component tree is introduced.
3. **No new graph facts.** The projection patches data on the already-stable entry node and adds no
   op, edge or node id.
4. **Escape-first markup.** Values go through the same escaped field renderer as every other detail.
5. **A11y gate.** The card keeps its keyboard path, focus return and one keyed layout.
6. **Deterministic ops.** `check:op-shapes` digests stay unchanged; projection only adds data to
   already-stable nodes.

## 2. Design

- `app/pi-durable/src/translator.ts`: pure `attributionOf(entry, tasks)` guards `byTaskId` and
  resolves the owning task from the committed task list. `translateView()` patches the entry node
  data with `byTaskId` and `ownerTaskId` alongside the existing thinking/tool facts.
- `app/pi-durable/src/host.ts`: `#consoleDetail()` adds `child` and `owner` to the existing fields
  array, formatted from the projected ids.
- `app/pi-durable/src/scenarios.ts`: the `subagent-report` answer carries `byTaskId: '3'`; the
  scenario already declares task 3 with owner 2 and a `delegates` edge from task 2.
- `app/pi-durable/tests/repl-fidelity.test.ts`: prove the pure guard, the node patch and the absence
  of fields when no child is declared. `app/pi-durable/tests/attribution.spec.ts`: open the
  committed answer's detail and assert child and owner in the one card.

## 3. Steps

- **T1 — attribution projection and fixture.**
- **T2 — detail fields.**
- **T3 — proof:** focused unit and E2E cases, full suites and guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports and `verify`.
- An entry without `byTaskId` keeps its current detail; no op-shape digest or shot group changes.

## 5. Progress

- **2026-11-30 (opened):** survey §3 subagent attribution was the one remaining transcript item with
  a committed fact and no reader. The design fixes one pure guard and two detail fields; no standing
  gate is opened. No code changed in this pass.
- **2026-11-30 (T1 landed):** `attributionOf` reads committed `entry.byTaskId` and resolves the owning
  task from the committed task list; `translateView` patches the stable entry node with `byTaskId` and
  `ownerTaskId`. The `subagent-report` answer now carries `byTaskId: '3'` beside task 3's owner.
- **2026-11-30 (T2 landed):** `#consoleDetail` adds `child` and `owner` to the one fields array; they
  pass through the same escaped field renderer as the existing thinking, tool and provenance facts.
- **2026-11-30 (T3 proof):** `attribution.spec.ts` (1) opens the committed answer's detail and asserts
  `child Task 3` and `owner Task 2`; `repl-fidelity.test.ts` (4) proves the guard, the node patch and
  the no-child case. Root `check` and `test` (227 files / 1531 tests) pass; Durable `check:fast`
  (30 files / 150 tests), full E2E (170 passed, 32 skipped), `verify`, both app `verify` guards,
  `check:generated`, `check:paths`, `check:plan-status`, `check:survey-coverage`, `check:op-shapes`,
  `check:labs`, `test:exports`, `verify:library`, `check:console-shots` (18) and `check:session-shots`
  (7) pass. No op-shape digest or shot group changed.
- **Remaining work, outside this plan:** deeper owner chains and streamed subagent token attribution
  need new durable facts; file checkpoints, a model picker and custom effort settings need durable
  facts or host policy, and write-to-file stays behind F6. The geometry decision (Q5/C5/C7), published
  F10 evidence (Q6/P6–P9), frame-time measurement (Q7/F2/S7) and key-focus sign-off (C6) keep their
  gates. No new slice is authorised without its own progress entry.

## 6. Closure

T1–T3 are implemented with the proof above. A committed child id and its committed owner are now
readable from the one transcript detail card; no new durable fact, edge, command, store, renderer
contract or product default was added.
