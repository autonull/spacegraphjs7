# TODO24 — Operator-visible usage, context and replay surfaces

> Status: V1–V5 are implemented (uncommitted); no slice remains open in this plan. The survey in
> `TODO23.survey.md` was considered when `TODO23.md` was completed; this plan keeps only the items
> that are cheap against the foundations that plan already landed. Q5, Q6, Q7, U3–U5, C6 and the C5
> geometry migration keep their `TODO23.md` triggers and are **not** reopened here. The ADR 0008 stop
> rule is unchanged: no immersive default, release or hosted flagship before published evidence.

## 0. Outcome

An operator can see what the agent cost, what one turn could see, and how a recorded event stream
became committed ops — in the surfaces that already exist. Usage comes from the events the hosts
already capture; context comes from `turn-map` and `trace`; replay comes from the golden streams and
the op-shape digests. Every new view is a read model over the one event stream, projected into the
existing status strip, transcript spine or pinned HUD. No new store, command grammar, node kind,
renderer, registry or durable fact is introduced.

## 1. Invariants (inherit `TODO23.md` §1, `TODO21.md` §3, `TODO22.md` §1)

1. **One event stream.** Each projection reads the host's existing event or op sequence. No second
   event bus, capture layer or parallel history is created.
2. **One announcement channel.** Visible feedback goes through the Q4 announcer and the U2 status
   strip; passive counters stay `aria-live="off"`. Repeated outcomes keep one row with a count.
3. **One read model per projection.** A pure `events → view` function owns each new surface; the
   DOM layer only renders it. No component recomputes the same fold.
4. **Read-only observation.** Replay, context and usage never write to the kernel, never change the
   recorded stream and never become a durable fact. `check:op-shapes` digests stay byte-identical.
5. **One grammar and one catalog.** No new `/` verb, Lens keyword, key binding or host command is
   added; existing buttons and view switches expose the new surfaces.
6. **No product promotion.** These are operator instruments, not recommendations. No preset,
   immersive default or visual answer to an open `docs/not-decided.md` question is promoted.

## 2. Shared design

- `src/a11y/usage.ts`: `usageSummary(events)` folds a neutral shape
  `{ input?, output?, totalTokens?, cost?, durationMs? }` into one deterministic record. The
  library stays free of Pi/Durable vocabulary; both hosts already project their events into that
  shape (`app/pi/src/pi-events.ts:8-12,106-111`; `app/pi-durable/src/translator.ts:216-221`). A
  single passive row in the U2 status strip shows totals and last-call latency.
- `app/pi/src/transcript.ts` and `app/pi/src/anatomy.ts`: a focus/compact read model and a thinking
  disclosure reuse the existing row and card anatomy; captured thinking
  (`app/pi/src/pi-events.ts:41,103,166-195`) gets no new node kind.
- `packages/turn-map/src/turnMap.ts` already exports `turnGraphModel` and `buildTurnRenderModel`, and
  `packages/domain/agent/src/selectors.ts:11-20` exposes the `why`/`led-here`/`downstream` selectors.
  A Pi Durable `context-model.ts` beside `op-trace.ts` projects one turn with the same deterministic
  layout into the pinned HUD; label it as what the turn could see, not what the model necessarily saw.
- `SessionKernel.checkpoint/tag/checkout/fork` already give versioned checkpoints and read-only
  branches (`packages/kernel/src/session.ts:95-128`), and `snapshotsOf`/`asOfFeed` give one read-only
  view per committed entry (`app/pi-durable/src/time-travel.ts:5-25`). V4 extends those two seams with
  a `step()`/`branchAt()` read model over the golden streams; it writes no replay engine and shows the
  committed digest from `script/op-shapes.json` beside the projection.

## 3. Steps

- **V1 — Usage readout (survey §13, Tier 1).** Add `src/a11y/usage.ts` and feed one passive status row
  in both hosts. Proof: `test/usage-summary.test.ts`, `shell.spec.ts` (Pi), `surface.spec.ts`
  (Durable). Data already exists; no event field changes.
- **V2 — Focus/compact transcript and thinking disclosure (survey §3).** Pi Agent only: filter the
  existing transcript rows to one line per prompt with a tool summary and final answer, and reveal
  captured thinking in the existing expandable detail. Proof: `transcript.test.ts`, `shell.spec.ts`.
- **V3 — Turn context inspector (survey §4, §12).** Pi Durable: `context-model.ts` plus a HUD panel
  beside the source/op-trace panel, driven by `buildTurnRenderModel`; label it as what the turn could
  see, not what the model necessarily saw. Proof: `test/context-model.test.ts`, `source.spec.ts`.
- **V4 — Replay step and branch read model (survey §6, §12).** Extend `time-travel.ts` and the
  `SessionKernel` checkout/fork seam with a read model that steps a golden stream one event at a time
  and branches a projection without writing a kernel fact. Proof: `test/replay-model.test.ts`,
  `check:op-shapes` parity, `source.spec.ts`; reuse `app/pi-durable/tests/replay.test.ts` fixtures.
- **V5 — Survey coverage guard (makes the TODO23 revision permanent).** Commit `docs/capability-map.md`
  with the survey disposition (covered / host policy / gated / non-goal) and a
  `check:survey-coverage` script that fails if a covered row has no code citation. Proof: root
  `check`, `pnpm run check:survey-coverage`. Extends the O1/O8 guard pattern; no behavior change.

## 4. Verification

- Tier 1 (each slice): root `pnpm run check`, root `pnpm test`, affected package unit tests.
- Tier 2 (UI slices): both apps' a11y/shell/source E2E specs on isolated ports
  (`SG_PI_PORT=5195 PI_SERVER_PORT=8970`, `SG_DURABLE_PORT=5196 PI_DURABLE_SERVER_PORT=8971`).
- Tier 3: `check:generated`, `check:paths`, `check:plan-status`, `check:op-shapes`, `check:labs`,
  `test:exports`, `verify:library`, `pnpm --filter pi verify`; regenerate
  `public/source-graph/source-api.json` only when a shared module is added.
- V4 must leave all four committed digests unchanged (`data e58d3e77…`, `filesystem 247c95fe…`,
  `source 088f26b4…`, `workflow 4468e492…`).

## 5. Progress

- **2026-11-29 (opened):** `TODO23.survey.md` was surveyed against both apps and the library. Most
  checklist items are host policy, external-trigger work or explicit non-goals in `TODO23.md` §14.5;
  they are deliberately not planned here. The five slices above are the ones that become cheap only
  because Q1–Q4, Q8, U1–U2, U6 and the help entry already landed. V1 uses usage data that is captured
  but never displayed; V2 uses thinking text that is captured but never revealed; V3 and V4 reuse
  `turn-map`, `trace`, the golden streams and the HUD that U6 built; V5 keeps the survey disposition
  from drifting the way §14 inventory rows did. No code has changed in this pass.
- **2026-11-29 (V1 + V5 implemented — uncommitted):** `usageSummary`/`formatUsage`/`usageFromNodes`
  in `src/a11y/usage.ts` fold the usage both hosts already commit into one neutral record; both
  hosts write one passive `usage` row to the U2 status strip and expose a read-only `usage()` hook.
  `status-strip.ts` gains a `passive` option so a counter replaces its message without a `×N` repeat.
  V5 commits `docs/capability-map.md` with the 17-section survey disposition and
  `check:survey-coverage`, which fails when a covered or partial row loses its source citation; the
  two app dependency guards allowlist the map because it is a cross-app doc. No kernel fact, event
  field, command or renderer changed. Verified with root `check`, root `test` (1511), both app unit
  suites, `shell.spec.ts` (24), Durable `a11y.spec.ts` (13), `check:generated`, `check:paths`,
  `check:plan-status`, `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`,
  `verify:library` and both app `verify` guards. The source snapshot was regenerated for the new
  shared module. Add the commit hash here when the slice is committed.
- **Ordering:** V2 and V3 follow in either order. V4 follows V3 so both share one HUD read-model
  style.
- **Next:** land V2 (focus/compact transcript) and V3 (turn context inspector) as separate slices,
  then V4. Q5 still needs the geometry decision, Q6 published F10 evidence and Q7 a frame-time
  measurement; U3–U5 need their own slices; C6 and the C5 migration still need explicit sign-off.
  No immersive default ships before F10.

## 6. Closure

All five slices are implemented and await their commit hashes; each progress entry records its own
proof. Nothing in this plan reopens a `TODO23.md` slice, adds a durable fact or changes the stop rule.

- **2026-11-29 (V2 implemented — uncommitted):** `app/pi/src/compact-turns.ts` groups one unit's
  transcript facts into prompt, tool summary, answer and captured thinking. `TranscriptView` gains a
  compact mode that reuses its existing row, disclosure and overview anatomy; a `#transcript-compact`
  command-bar button toggles it through one `toggleTranscriptCompact()` path with `aria-pressed`, a
  44px target and one announcement. No new key binding, node kind or transcript store was added.
  Verified with Pi `typecheck`, `tests/compact-turns.test.ts` (2), Pi `shell.spec.ts` (25, including
  the new focus case and the 44px control list). Add the commit hash here when committed.
- **2026-11-29 (V3 implemented — uncommitted):** `app/pi-durable/src/context-model.ts` projects one
  turn's neighbourhood with `turnGraphModel`/`buildTurnRenderModel` and the ready-made attention
  selector. The pinned HUD appends a labelled turn-context panel beside the source and op-trace
  panels, and a read-only `turnContext()` hook exposes the same summary. `@spacegraphjs/turn-map`
  gains a pure `./turnMap` subpath so the read model does not pull the Solid overlay into node tests.
  Verified with Durable `typecheck`, `tests/context-model.test.ts` (2) and `source.spec.ts` (1).
  Add the commit hash here when committed.
- **2026-11-29 (V4 implemented — uncommitted):** `app/pi-durable/src/time-travel.ts` gains
  `replayModel(domain, at)`: it steps each golden stream into `SessionKernel` versions, forks the
  prefix read-only and returns the committed op-shape digest. The HUD shows one `Replay step / branch`
  row per domain and a read-only `replayModel()` hook exposes the projection. No fixture, mapper,
  digest, writer or kernel fact changed. Verified with Durable `typecheck`,
  `tests/replay-model.test.ts` (2), `source.spec.ts` (1) and `check:op-shapes` (four digests unchanged).
  Add the commit hash here when committed.
- **Ordering:** all five slices are implemented. V2 stayed app-local; V3 and V4 share one HUD
  read-model style and one op-trace source of truth.
- **Next:** no planned slice remains. Q5 needs the geometry decision, Q6 published F10 evidence and
  Q7 a frame-time measurement; U3–U5 need their own slices; C6 and the C5 migration still need
  explicit sign-off. No immersive default ships before F10.
