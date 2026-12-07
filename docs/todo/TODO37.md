# TODO37 — Honest tool and error detail in the Durable console

> Status: complete — T1–T2 landed in `793fccd` (2026-11-29), from `TODO23.survey.md` §3 (tool-call
> cards; error surfaces with recovery). Pi Durable transcript lines now show typed error reason and
> recovery, and the existing detail card carries committed tool name, path, doc, error, recovery and
> entry sequence/time. The Durable translator commits no argument stream or elapsed duration, so
> this slice surfaces only facts that exist. No new durable fact, transport, command, terminal-line
> type or renderer contract was added.

## 0. Outcome

An operator can read what a tool line did and what a failed run recorded, without leaving the console
projection or guessing from a glyph.

## 1. Invariants

1. **Committed facts only.** Never invent streamed arguments, result text or duration; show only
   node data and the committed entry log.
2. **One transcript projection.** The existing `TRANSCRIPT_KINDS` filter gains only typed error docs,
   not every config doc.
3. **One detail surface.** The existing `terminalDetailHTML` card renders the added fields in every
   mode; no second card or command is introduced.
4. **Existing recovery path.** Recovery text is surfaced; Retry/Steer/Approve stay on the existing
   status strip and orchestration controls.

## 2. Design

- `app/pi-durable/src/host.ts`: admit `pi.error` config nodes into `#consoleLines` and put their typed
  reason and recovery in the line text; add tool/path/doc/error/recovery and provenance fields to
  `#consoleDetail`.
- `app/pi-durable/tests/tool-detail.spec.ts`: prove a tool line carries committed detail and that a
  typed error is visible in the transcript with its recovery text.
- Recapture the console shot group after the detail field change.

## 3. Steps

- **T1 — tool and error facts in the transcript projection and detail card.**
- **T2 — proof:** targeted E2E, full Durable E2E, console shot check, root `check` and `test`.

## 4. Verification

- Root `check`, `test`, `check:plan-status`, `check:console-shots`, full Durable E2E and Durable
  `verify`.
- No invented argument, result, duration or recovery action appears in the UI.

## 5. Progress

- **2026-11-29 (opened):** scope recorded above. No code changed in this pass.
- **2026-11-29 (T1 landed in `793fccd`):** `#consoleLines` now admits `config` nodes whose `doc` is
  `pi.error` and caps their reason + recovery into the line text; other config docs stay out of the
  transcript. `#consoleDetail` adds `tool`, `path`, `doc`, `error`, `recovery` and a `commit` field
  read from `provenanceFor()` — committed sequence plus timestamp when the entry log has one. No
  translator, transport, command, `TerminalLine` or renderer-contract change was needed.
- **2026-11-29 (T2 proof):** new `tool-detail.spec.ts` proves the tool card fields and the typed-error
  transcript line with its recovery text (2 passed). Root `check` and root `test` (226 files / 1526
  tests) pass; full Durable E2E passes (164 passed, 31 skipped; alternate ports because 5176 was
  occupied); `check:console-shots` (17), `check:session-shots` (7), `check:plan-status` and Durable
  `verify` pass. `shots:console` recaptured all 17 console captures and `shots:stories` recaptured the
  seven composites, including the typed-error frame.
- **Remaining work, outside this plan:** survey §3 streamed arguments, tool results and elapsed
  duration cannot be shown until the Durable translator commits them; that needs its own slice and
  a durable-fact decision. Per-line recovery buttons are deliberately not added — the status strip
  and orchestration Retry/Steer/Approve remain the one recovery path. Survey §6 (undo/redo of the last
  user turn) and §17 (docs/version links) stay unclaimed; Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their
  gates.

## 6. Closure

T1–T2 are committed in `793fccd` with the proof above. This plan does not claim streamed tool data or
a second recovery surface; those items stay in `TODO23.survey.md` until a slice records them.
