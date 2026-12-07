# TODO41 — Copyable code blocks in Durable transcript

> Status: complete — T1–T3 landed in this pass (2026-11-30), from `TODO23.survey.md` §3 (code
> rendering and copy-block actions). Fenced code committed in message text now renders as an escaped
> `<pre><code>` in the console detail card with one Copy button. The text comes from the committed
> node; no server route, translator field, durable fact, write-to-file boundary or second renderer
> is added. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

An operator reading a Durable transcript can see a committed code block as code, copy it with one
control, and get one audible outcome — without leaving the existing detail card.

## 1. Invariants

1. **Committed text is truth.** The block is parsed from `TerminalLine.text`, which is the node's
   committed `data.text`; no second store or transcript rewrite.
2. **One document parser.** `parseDocument` owns fence parsing and `escapeHtml` owns escaping; the
   copy control is opt-in markup from the same `documentHTML` pass.
3. **One announcement channel.** Copy success and failure go through the host's one `announce()`;
   no second toast, status strip or hidden feedback.
4. **No new public node contract.** The detail card keeps its `HtmlNode` `data.html` seam; only
   existing `TerminalDetail` options gain a flag.
5. **A11y gate.** The control has an accessible name, visible focus, and works with both pointer
   and keyboard activation. Reduced motion and RTL are untouched.
6. **No product promotion.** No write-to-file action, external editor or syntax theme is added;
   Monaco stays behind its own F6 trigger.

## 2. Design

- `src/documents.ts`: `DocumentHTMLOptions.codeCopy`; `documentHTML`/`safeDocumentHTML` prepend a
  `data-code-copy` button inside `<pre>` only when asked. Output is unchanged by default.
- `src/terminal.ts`: `TerminalDetailOptions.codeCopy` forwards the flag to `safeDocumentHTML`.
- `app/pi-durable/src/host.ts`: `#consoleOverlays` detects a fenced block from committed line text,
  switches that detail card to `markdown` format and enables the copy control.
- `app/pi-durable/src/client.ts`: one delegated copy handler on `pointerdown` (capture) and on
  keyboard-generated `click` (`detail === 0`), because the detail card can be re-projected between
  pointerdown and mouseup. It copies the `<code>` text and announces the outcome.
- `app/pi-durable/index.html`: CSS for the `<pre>`, `<code>` and 24px copy button with a visible
  focus outline.
- `app/pi-durable/src/scenarios.ts`: the `code-mode` fixture answer carries a small fenced `ts`
  block; `console-shots.ts` adds `console-code-block` for the studio.

## 3. Steps

- **T1 — escaped code rendering and committed fixture.**
- **T2 — one copy path and announcement.**
- **T3 — proof:** new unit and E2E cases, full Durable E2E, root `check`/`test`, guards and the
  console shot group.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, `verify`, full `test:e2e` on isolated ports, `check:console-shots` and
  `check:session-shots`.
- The copied text equals the committed block; no op-shape digest changes; no other shot group
  changes.

## 5. Progress

- **2026-11-30 (opened):** survey §3 code rendering was the one remaining transcript item with no
  durable-fact or write-boundary dependency. Design fixed above; no second renderer or highlighter
  is introduced.
- **2026-11-30 (T1 landed):** `documentHTML`/`safeDocumentHTML` accept `codeCopy` and emit an
  escaped `<pre><code class="language-…">` with a copy button only when asked; `terminalDetailHTML`
  forwards the flag. The Durable host detects fenced blocks in committed line text and uses markdown
  detail for those cards. The `code-mode` fixture now carries a fenced `ts` answer, and
  `console-code-block` joins the console shots. `test/documents.test.ts` proves default output is
  byte-identical and opt-in markup stays escaped.
- **2026-11-30 (T2 landed):** `client.ts` copies the `<code>` text through one handler bound to
  `pointerdown` in capture and keyboard `click`; an unavailable clipboard and a rejection each get
  their own announcement. CSS gives the block a bounded scroll area and the button a focus outline.
  The E2E test proves the rendered block, the announcement and the clipboard contents.
- **2026-11-30 (T3 proof):** new `code-blocks.spec.ts` proves the fenced line, the rendered
  `<pre><code class="language-ts">`, the announcement and the clipboard contents (1 passed);
  `test/documents.test.ts` proves the default document output is unchanged (3 passed). Root `check`
  and root `test` (226 files / 1527 tests) pass; full Durable E2E passes (167 passed, 31 skipped;
  alternate ports because 5176 was occupied) and full Agent E2E passes (152 passed). Both app
  `verify` guards, `verify:library`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `check:console-shots`
  (18) and `check:session-shots` (7) pass. The source snapshot was regenerated for the new exported
  document options; `shots:console` recaptured the group and added `console-code-block.png`, while
  five byte-level capture-timing diffs were reverted. All four op-shape digests are unchanged.
- **Remaining work, outside this plan:** streamed tool arguments, tool results and elapsed duration
  still need committed Durable facts; write-to-file stays behind the F6 boundary. Q5–Q7, U3–U5,
  C5/C6 and F4–F11 keep their gates.

## 6. Closure

T1–T3 are implemented with the proof above. The block is the committed text, the copy path is one
delegated handler on one announcement channel, and no new durable fact, renderer contract or
product default was added.
