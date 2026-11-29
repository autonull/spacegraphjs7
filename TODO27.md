# TODO27 — Full-text session search

> Status: plan opened as the next REPL-capability increment after `TODO26.md` (F5) closed in
> `d0e7fcd`. It closes the survey §1 item "Full-text search across session content"
> (`TODO23.survey.md:24`). No new store, grammar, transport, durable fact or renderer is added.
> Q5–Q7, U3–U6, C6 and F1–F11 keep their own triggers; the ADR 0008 stop rule is unchanged.

## 0. Outcome

An operator can find a recovered conversation by anything any committed message said, not just its
name or first prompt. The Sessions panel searches the same derived read model the browser already
uses; a message-only match is labelled as such so the operator knows where the hit came from. No
separate index, socket or search service is introduced.

## 1. Invariants (inherit `TODO26.md` §1)

1. **One store.** Search text is derived from `scanEntries` alongside the existing summary; no
   second index is kept.
2. **Bounded projection.** Each session carries a capped transcript digest so the list stays cheap;
   full transcripts remain on the export route.
3. **One grammar and one panel.** Search stays in the existing `#session-search` field; no new
   Lens keyword, slash verb or command registry entry.
4. **Committed text only.** Matches come from recorded user and assistant messages; nothing is
   inferred from prose into structure.
5. **A11y gate.** One announcer, one status row, 44px targets and logical properties stay intact.

## 2. Design

- `app/pi-durable/src/api.ts`: add `content` to `SessionInfo`, a bounded projection of committed
  message text.
- `app/pi-durable/src/server.ts`: fold `entryText()` over all message entries in `sessionInfos()`,
  cap the digest, and leave the existing preview/name/count fields unchanged.
- `app/pi-durable/src/session-browser.ts`: include `content` in the filter, and expose a per-row
  `matchSource` so the host can label a message-only hit.
- `app/pi-durable/src/host.ts`: show the match source in each row's metadata; keep the search input
  and its existing `input` binding.

## 3. Steps

- **T1 — server content projection** with a bounded digest.
- **T2 — pure filter and match source** plus `session-browser.test.ts` cases.
- **T3 — host row label** and search-field copy.
- **T4 — proof** in `sessions.spec.ts`: search a phrase present only in an answer, verify the row
  and its message-only label; keep the existing list/rename/open/restart cases green.

## 4. Verification

- Root `pnpm run check`, root `pnpm test`, Durable unit tests, full Durable E2E on
  `SG_DURABLE_PORT=5196 PI_DURABLE_SERVER_PORT=8971`.
- All Tier 3 guards from `TODO26.md` §4; op-shape digests stay byte-identical.

## 5. Progress

- **2026-11-29 (opened):** operator asked to proceed toward a fully capable Agent REPL UI after the
  session browser landed. Full-text session search is the next survey item that is cheap against the
  committed-entry fold and has no external trigger. No code changed in this pass.

## 6. Closure

Open. T1–T4 are not yet landed; remaining work is listed in `TODO23.md` §14.
