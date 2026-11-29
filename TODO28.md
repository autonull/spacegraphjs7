# TODO28 — On-demand session recap

> Status: plan opened as the next REPL-capability increment after `TODO27.md` (full-text search)
> closed in `8157c5b`. It closes the survey §1 item "on-demand one-line recap" without adding the
> `/recap` verb (`TODO23.survey.md:28`). No new store, grammar, transport, durable fact or renderer
> is added. Q5–Q7, U3–U6, C6 and F1–F11 keep their own triggers; the ADR 0008 stop rule is unchanged.

## 0. Outcome

An operator can ask any recovered session for a one-line recap from the Sessions panel. The recap
names the first committed prompt and the last committed answer, and travels through the one
announcer and status strip. No slash command, model call or inferred summary is introduced.

## 1. Invariants (inherit `TODO27.md` §1)

1. **One store.** Recap text is derived in the same `scanEntries` fold that already produces the
   preview and searchable content; no second index is kept.
2. **Committed text only.** First prompt and last answer come from recorded `pi.user` and
   `pi.assistant` entries; no prose is parsed into new structure and no model is called.
3. **One grammar.** Recap is a button in the existing panel, not a new Lens keyword or `/` verb.
4. **One announcement channel.** The recap uses the shared announcer and keyed status row; no
   toast, dialog or second live region.
5. **A11y gate.** 44px targets, logical properties for RTL and visible focus stay intact.

## 2. Design

- `app/pi-durable/src/api.ts`: add `recap` to `SessionInfo`.
- `app/pi-durable/src/server.ts`: in `sessionInfos()`, fold the first user message and last assistant
  message into one bounded string beside the existing `content` digest.
- `app/pi-durable/src/host.ts`: add a 44px Recap action per row that announces
  `Recap for session <id>: <recap>` through `announce()` with a keyed outcome.

## 3. Steps

- **T1 — server recap projection** with a bounded first-prompt/last-answer pair.
- **T2 — host Recap action** and row layout for the third button.
- **T3 — proof** in `sessions.spec.ts`: recap of a prompt/answer pair, and a no-message session
  reporting that there is nothing to recap.

## 4. Verification

- Root `pnpm run check`, root `pnpm test`, Durable unit tests, full Durable E2E on
  `SG_DURABLE_PORT=5196 PI_DURABLE_SERVER_PORT=8971`.
- All Tier 3 guards from `TODO27.md` §4; op-shape digests stay byte-identical.

## 5. Progress

- **2026-11-29 (opened):** operator asked to continue toward a fully capable Agent REPL UI. F6 was
  examined: the source grain is a build-time snapshot re-folded on every read, and a durable edit
  would need a new entry/doc write path plus a no-compiler editor. A local-only save would mislead,
  so F6 stays gated. Session recap is the next survey item that is honest against committed facts.
  No code changed in this pass.

## 6. Closure

Open. T1–T3 are not yet landed; remaining work is listed in `TODO23.md` §14.
