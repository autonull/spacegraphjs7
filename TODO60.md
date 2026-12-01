# TODO60 — Empty console overlay

> Status: landed (2026-12-01) — P0.2 of `TODO59.md` (P0.1 landed).
> A live server with no conversations loads a fixture (`client.ts`), so a new
> user lands in a fake `basic-turn` transcript with a stale `1 task` badge
> (E8). This slice stops the fixture leak and puts a welcome **over the same
> vector scene**: “Start with a question”, three examples, `Open a recovered
> session`, the keyboard hint, and the one composer focused. The first prompt
> creates the conversation, then commits the prompt. No DOM transcript, second
> store, renderer or mode is added.

## 0. Outcome

- `?` live boot with zero conversations: the line band shows the empty overlay
  over `#canvas`; the tab strip is empty; the status shows `0 task`; no
  `.sg-terminal-line` exists; the composer has focus.
- Three example questions sit in the overlay. Clicking one fills the one
  composer and submits it; a conversation is created first, then the prompt is
  committed and the overlay hides as the lines arrive.
- `Open a recovered session` opens the existing Sessions drawer. It does not
  create a store or a second list.
- `?shot=…`, `?scenario=…`, `?replay=…`, `?asOf=…` and `?offline=1` keep their
  fixtures. Only a reachable, empty owner server lands empty.
- Reduced motion and RTL keep the overlay static, mirrored and keyboard-safe.

## 1. Invariants

1. **Same scene.** The overlay is chrome over `#canvas`; the console remains
   the line band. No DOM transcript, no parallel list, no mode switch.
2. **One source of emptiness.** It is the committed line count (or no active
   tab), not a new flag store, cache or durable fact.
3. **Fixtures are opt-in.** A live owner server never fabricates a transcript;
   the offline/shot paths keep using `localFeed`.
4. **One composer.** Examples and the session button do not clone the composer
   or navigate away.
5. **Honest badges.** `0 task` comes from `/api/health`, not from a fallback
   fixture status.
6. **No new API.** The overlay reuses `newConversation`, `submitPrompt`,
   `openDrawer` and the existing health/session routes.

## 2. Slice

- `index.html`: the `#empty-console` overlay, its three example buttons, the
  recovered-session button and the hint; existing tokens only.
- `src/host.ts`: `#syncEmpty()` shows the overlay when the transcript has no
  committed lines or no active tab; focus the composer once per empty streak;
  hide it outside the line band.
- `src/client.ts`: only load `localFeed` when offline/shot; land live-empty in
  `transcript`; create a conversation before the first prompt; bind examples
  and the Sessions button.
- `tests/empty-state.spec.ts`: live empty landing, no fixture, `0 task`,
  example submit, recovered-session drawer.

## 3. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/empty-state.spec.ts`
- `tests/first-run.spec.ts`, `tests/sessions.spec.ts`, `tests/reading.spec.ts`
  (existing failures at `6f8d370` stay documented in `TODO59.md` §11).
- `check:plan-status`, `check:console-shots`, `check:paths`.

## 4. Non-goals

- No example catalogue, prompt history store, onboarding wizard or new route.
- No fixture, scenario or screenshot change.
- No marker on the canvas, no inferred node and no new node kind.
- No default-view change for live servers that already have sessions.

## 5. Progress

- **2026-12-01 (opened):** evidence E8, the empty journey §5.1 of `TODO59.md`,
  and the overlay slice above.
- **2026-12-01 (landed):** `#empty-console` is chrome over `#canvas`; it shows
  when the line band has no committed lines. A live boot no longer loads
  `localFeed`; the client opens `transcript` when the owner conversation is
  empty. `submitPrompt` creates the conversation first when there is no tab.
  The task badge now counts the active kernel's tasks, so an empty conversation
  shows `0 tasks`. Examples fill and submit the one composer; `Open a recovered
  session` refreshes the existing Sessions drawer. `PI_DURABLE_EMPTY=1` skips
  the demo seed and approval task so the isolated E2E can start genuinely
  empty. `tests/empty-state.spec.ts` starts its own server and Vite, asserts
  the welcome, `0 tasks`, no fixture, the example submit and the recovered
  session row. Existing `first-run`, `sessions`, `vector-zoom` pass; the three
  known `reading`/`zoom-lod` click/hover timeouts stay with P0.3/P0.4.
