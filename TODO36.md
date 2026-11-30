# TODO36 — Honest states and visible help in Pi Durable

> Status: complete — T1–T3 landed in this pass (2026-11-29), from `TODO23.survey.md` §1 (loading/error
> states in the REPL core) and §17 (in-app help entry). The recovered-session list now states its
> loading, empty and no-match conditions, and the keyboard help overlay has a visible rail entry in
> addition to `?`. No durable fact, command, URL field, transport or renderer contract changed.
> Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their triggers.

## 0. Outcome

An operator can always tell whether the session browser is loading, empty, filtered to nothing or
populated, and can discover keyboard help without knowing the `?` shortcut.

## 1. Invariants

1. **One session list.** The existing `sessionRows()` projection stays the single source of rows;
   the state message is a sibling of the list, not a fake list item.
2. **One help surface.** The new rail button calls the same `toggleHelp(true)` as the `?` key.
3. **No new contract.** No durable fact, command, URL field, transport or renderer change.
4. **A11y parity.** The state is a polite live region, the list exposes `aria-busy`, and the button
   keeps a 44px target, accessible name and focus return.

## 2. Design

- `app/pi-durable/src/host.ts`: track a loading flag; render one status line for loading, empty and
  no-match; expose the setter on the host adapter for the client and E2E bridge.
- `app/pi-durable/src/client.ts`: mark the browser busy around the conversation fetch; clear the flag
  when records arrive or the request fails.
- `app/pi-durable/index.html`: add the state region beside `#session-list` and a `?` rail icon using
  the existing `#i-docs` symbol.
- `app/pi-durable/tests/session-states.spec.ts`: prove the four states and the help entry.

## 3. Steps

- **T1 — session-browser states** (loading, empty, no-match, populated).
- **T2 — visible help entry** with keyboard and focus behaviour.
- **T3 — proof:** full Durable E2E, all shot groups, root `check` and `test`.

## 4. Verification

- Root `check`, `test`, `check:plan-status`, `check:generated`, `check:paths`, full Durable E2E and
  Durable `verify`.
- State region is hidden when rows exist; `?` key and rail button share one overlay.

## 5. Progress

- **2026-11-29 (opened):** survey-backed scope recorded above. No code changed in this pass.
- **2026-11-29 (T1 landed):** `DurableHost` holds one `#sessionsLoading` flag. `renderSessionBrowser()`
  writes one `role="status"` line beside the list: "Loading recovered conversations…" while the
  fetch is in flight, "No conversations match “query”." when a filter excludes every row, and
  "No recovered conversations yet. Start one to see it here." for a genuinely empty browser. The
  line is hidden when rows exist, and the list carries `aria-busy`. `refreshSessions()` sets the flag
  before the request; arrival clears it through `setSessionBrowser()`, failure through the catch.
  Offline boots never enter the pending state.
- **2026-11-29 (T2 landed):** a 44px rail button named "Keyboard help" uses the existing `#i-docs`
  symbol and calls `toggleHelp(true)` — the same overlay and focus trap as `?`. No second help
  catalog, key binding or overlay was added. `a11y.spec.ts` now counts 14 rail controls.
- **2026-11-29 (T3 proof):** new `session-states.spec.ts` proves all four browser states and the
  rail help entry with focus return. Root `check` and root `test` (226 files / 1526 tests) pass;
  full Durable E2E passes (162 passed, 31 skipped; alternate ports because 5176 was occupied);
  `a11y.spec.ts` passes (13). `check:console-shots` (17 captures), `check:session-shots` (7),
  `check:generated`, `check:paths`, `check:plan-status` and Durable `verify` pass. `shots:all`
  recaptured every group after the rail change.
- **Remaining work, outside this plan:** `TODO23.survey.md` stays the master capability inventory;
  every further item needs its own recorded slice. Ungated, high-value candidates are survey §3
  tool-call detail and error recovery, §6 undo/redo of the last user turn and §17 docs/version
  links. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their existing gates; no default is promoted before
  published evidence.

## 6. Closure

T1–T3 are complete with the proof above. This plan does not reopen the other survey items; they
remain listed in `TODO23.survey.md` and `TODO23.md` §14 until a slice records them.
