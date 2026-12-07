# TODO33 — Baseline Agent REPL loop

> Status: complete — T1–T3 landed in 7cd6186. Pi Durable now keeps a plain prompt→answer→repeat loop
> in the text view and projects the already-committed `pi.live` partial as a pending assistant line,
> replaced by the committed answer. No provider, store, command grammar, durable fact or renderer
> contract changed. Q5–Q7, U3–U5, C6 and F1–F11 keep their own triggers.

## 0. Outcome

An operator can use Pi Durable as a plain Agent REPL: type a prompt, see the user line and an
in-progress assistant line with growing text, then see the committed answer replace it. The same loop
works with no API key through the local feed and with a live provider. The graph, labs and operator
instruments stay exactly as they are.

## 1. Invariants (inherit `TODO23.md` §1 and `TODO24.md` §1)

1. **No new durable fact.** The in-progress line comes from the `pi.live` progress document; the
   assistant entry is still committed once, after the run settles.
2. **One transcript read model.** `translateView` projects the partial and the final answer into the
   same kernel id space; the console renderer needs no second stream or component.
3. **Idempotent and reversible.** Replaying a view with or without a partial yields the same final
   graph; a duplicate translation never leaves a stale in-progress row.
4. **Committed facts unchanged.** All four op-shape digests stay byte-identical and no command, key
   binding, URL field or provider path changes.

## 2. Design

- `app/pi-durable/src/translator.ts`: project `pi.live.message` into a non-final assistant
  `AgentEvent` while no final assistant entry exists. Give it one stable id
  (`d:<conversation>:live:answer`), status `pending`, and remove that node on the next view where the
  partial is gone. Final `pi.assistant` entries keep their existing ids and `complete` status.
- `app/pi-durable/tests/translator.test.ts`: prove the partial folds into one stable node, is removed
  when the run settles, and never duplicates a committed answer.
- `app/pi-durable/tests/repl.spec.ts`: one E2E proof of the plain loop in the text view — prompt,
  answer, second prompt and history — with no graph action.
- `app/pi-durable/README.md`: state the baseline REPL contract and its proof.

## 3. Steps

- **T1 — Live partial projection in `translateView`.**
- **T2 — Unit proof of idempotence and removal.**
- **T3 — E2E proof of the plain loop and docs.**

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`, `check:op-shapes`.
- Durable `check:fast`, `verify`, full `test:e2e` on isolated ports.
- Basic REPL journey passes offline with the faux provider; answer is committed once; no op-shape
  digest or existing surface changes.

## 5. Progress

- **2026-11-29 (opened):** the operator asked to keep a lowest-common-denominator Agent REPL in the
  system alongside the graph work. The durable prompt→answer loop, recovery, steering, fork and
  approval already exist; the missing REPL property is an incremental answer in the text transcript
  instead of one finished node after the run settles. No code changed in this pass.
- **2026-11-29 (T1–T3 landed in 7cd6186):** `translateView` now reads the partial assistant message
  from `pi.live` while the run has no committed answer, emits one stable `d:<id>:live:answer` message
  node with `pending` status, and removes that node on the next view after the answer commits. A
  committed `pi.assistant` always suppresses a stale partial, so the transcript has exactly one
  assistant answer. Unit tests cover the partial, its removal and the stale-partial case; E2E proves
  the plain offline loop in the text view with prompt recall and no graph interaction. Verified with
  root `check`, root `test` (1526), Durable `check:fast`, full Durable E2E (159 passed),
  `check:generated`, `check:paths`, `check:plan-status`, `check:op-shapes`, `check:survey-coverage`
  and Durable `verify`. All four op-shape digests are unchanged; no screenshot changed.
- **Remaining work, outside this plan:** the Q5 geometry decision, Q6 published study evidence and
  Q7 frame-time measurement keep their gates; F4 and F6–F8 keep their consumer triggers.

## 6. Closure

T1–T3 are committed in 7cd6186; each proof is recorded above. The baseline Agent REPL is closed; the
standing inventory stays in `TODO23.md` §14.
