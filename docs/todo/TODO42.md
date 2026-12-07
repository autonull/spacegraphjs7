# TODO42 — REPL fidelity in Pi Durable

> Status: complete — T1–T3 landed in `2bfc19b` (2026-11-30), from `TODO23.survey.md` §3 (transcript
> richness, live views and status line). Three already-committed fact families are currently
> discarded or hidden: assistant
> thinking parts, tool-call arguments/result/timing/diff details, and the agent identity document.
> This slice projects them into the existing detail cards and status strip. No new durable fact,
> server route, command grammar, store, provider or product default is added. Q5–Q7, U3–U5, C5/C6
> and F4–F11 keep their gates.

## 0. Outcome

An operator can inspect what the agent thought, which tool ran with which arguments and result, and
which run is active with which model and effort — from the same transcript and status strip, without
opening source or a second console.

## 1. Invariants

1. **Committed facts only.** Each new field comes from `DurableEntry.model` or `pi.agent` docs
   already in the stream; redacted thinking stays an opaque badge, never a decoded payload.
2. **One transcript.** Disclosure, tool details and diff live in the existing `#consoleDetail` card
   and terminal renderer; no second detail surface or component tree.
3. **One status channel.** Model, effort and run completion use the existing `StatusStrip` and
   `announce()`; no second toast, log or polling loop.
4. **Escape-first markup.** All new text goes through `escapeHtml`/`safeDocumentHTML`; no raw
   provider string reaches the DOM.
5. **A11y gate.** Disclosure uses a native `<summary>`, copy/focus behaviour stays intact, and
   repeated outcomes keep one keyed status row.
6. **Deterministic ops.** `check:op-shapes` digests and op ids stay unchanged; projection only adds
   data to already-stable nodes.

## 2. Design

- `app/pi-durable/src/translator.ts`: pure `thinkingOf(entry)` and `toolFactsOf(entry)` guards over
  `JsonValue` content parts; `translateView()` patches stable node data with thinking/redacted and
  args/result/timing/error/diff facts.
- `src/terminal.ts`: `TerminalDetail` gains optional `thinking`, `redacted` and `diff`;
  `terminalDetailHTML` renders a native disclosure and an escaped diff block.
- `app/pi-durable/src/host.ts`: `#consoleDetail` adds the projected fields; `renderStatus()` adds
  model and effort badges from the one agent config node.
- `app/pi-durable/src/agent-status.ts`: pure `agentIdentity(nodes)` parses the committed `pi.agent`
  JSON once at the boundary.
- `app/pi-durable/src/client.ts`: prompt completion announces one keyed `run` outcome with elapsed
  client time; existing message prefixes stay intact.
- `app/pi-durable/index.html`: CSS for the disclosure and diff; `tool-call` scenario carries mixed
  thinking/text/toolCall content and a toolResult with details.

## 3. Steps

- **T1 — thinking and tool fact projection.** Pure helpers, node patching and fixture.
- **T2 — detail cards and status line.** Disclosure, diff, fields, badges and run outcome.
- **T3 — proof:** unit and E2E cases, full suites, guards and affected shot groups.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports, `verify`, `check:console-shots`,
  `check:session-shots` and regenerated shot groups.
- Redacted thinking never shows an opaque signature; op-shape digests stay byte-identical.

## 5. Progress

- **2026-11-30 (opened):** survey audit found three high-value YES items with all facts already
  committed; no standing gate is opened. No code changed in this pass.
- **2026-11-30 (T1 landed):** `thinkingOf` and `toolFactsOf` are pure `JsonValue` guards over
  committed assistant/tool messages; `translateView` patches stable node data with thinking,
  redacted, tool args, result, duration, error and diff. The `tool-call` fixture now carries mixed
  content and a real tool-result message. `repl-fidelity.test.ts` proves extraction and that the
  opaque signature never becomes visible.
- **2026-11-30 (T2 landed):** `terminalDetailHTML` renders a native `<details>` disclosure plus an
  escaped diff block; `#consoleDetail` feeds it from projected node data. `agentIdentity` reads the
  one committed `pi.agent` document for model and effort badges, and prompt completion writes one
  keyed `run` outcome with elapsed client time. The existing message prefixes and announcer channel
  are unchanged.
- **2026-11-30 (T3 proof):** `repl-fidelity.spec.ts` (2) proves thinking, tool fields, diff, badges
  and the keyed run row; `repl-fidelity.test.ts` (3) proves the pure projection. Root `check` and
  `test` (227 files / 1530 tests) pass, Durable `check:fast` and full E2E (169 passed) pass, as do
  app `verify`, `verify:library`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `check:console-shots`
  (18) and `check:session-shots` (7). The source snapshot was regenerated for the new shared
  detail fields; every Durable shot group was recaptured for the new status badges. All four
  op-shape digests are unchanged.
- **Remaining work, outside this plan:** redacted thinking deliberately shows only an opaque badge;
  decoding provider signatures is not a library concern. File checkpoints, model picker and custom
  effort settings need durable facts or host policy. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 6. Closure

T1–T3 are implemented with the proof above. The REPL now exposes committed thinking, tool work and
agent identity in the one transcript and status strip; no new durable fact, command grammar, store,
provider or product default was added.
