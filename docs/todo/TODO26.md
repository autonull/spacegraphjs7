# TODO26 — Recovered session browser

> Status: complete — T1–T4 landed in `d0e7fcd` (2026-11-29). F5 is closed at the operator's
> direction — "whatever reaches a fully capable Agent REPL UI"; its trigger was operator demand plus
> the "no inferred edges" constraint (`TODO23.md:288`). This closes the §24 finding that a session
> browser needs a name field and had no consumer (`TODO23.md:630`). Q5–Q7, U3–U6, C6 and F1–F11 keep
> their own triggers; the ADR 0008 stop rule is unchanged.

## 0. Outcome

An operator can find, name and open every recovered conversation in Pi Durable, not just the
watched tabs. The server lists committed conversations with a derived name, first-prompt preview,
message count, last-update time and fork parent; the existing drawer exposes one searchable,
sortable Sessions panel with Open and Rename actions. Opening a recovered conversation adds it as a
normal writable tab on the owner server. No console verb, second store, auth, remote session or
hosted handoff is added.

## 1. Invariants (inherit `TODO23.md` §1, `TODO21.md` §3, `TODO24.md` §1)

1. **One store.** The browser is a read model over `scanConversations`/`scanEntries`; it adds no
   index, cache or second session record. Tabs remain the one client projection.
2. **Facts are committed, not inferred.** A name is a typed `pi.conversation-name` entry appended
   through `conversation.commit`. Preview, count, timestamp and parent come from committed entry
   records and `ConversationRecord.parent`; nothing is parsed out of assistant prose.
3. **One grammar and one drawer.** No `/session` verb or Lens keyword; actions are buttons in the
   existing `#drawer`, reached through the existing rail and keyboard bindings.
4. **One stream.** Opening starts the same `watchConversation` used by new/fork/observer paths;
   the SSE demux and `TabRegistry` stay untouched.
5. **Read-only stays read-only.** Observer and as-of views can browse but cannot open for writing
   or rename; the existing `readOnly()` gate owns that decision.
6. **A11y gate.** 44px actions, visible focus, logical properties for RTL, one announcer and no
   modal focus trap. Repeated outcomes use the keyed status strip.

## 2. Design

- `app/pi-durable/src/api.ts`: `SessionInfo` extends `ConversationInfo` with `name`, `preview`,
  `messages`, `updatedAt`, `watched` and `parentID`.
- `app/pi-durable/src/server.ts`: extend `GET /api/conversations` with a bounded
  `scanConversations`/`scanEntries` fold; add typed `NameEntry` and
  `POST /api/conversations/:id/name`, plus `POST /api/conversations/:id/open` that reuses
  `watchConversation`. Owner-only writes keep the existing observer 403 guard.
- `app/pi-durable/src/session-browser.ts`: pure `sessionBrowser(records, query, sort)` filter and
  sort, with one display name per row. No DOM and no host types.
- `app/pi-durable/src/client.ts`: load `SessionInfo[]`, derive offline rows from the registry,
  bind `openSession`/`renameSession` to the two routes, and refresh the list after a rename.
- `app/pi-durable/src/host.ts` and `index.html`: one `sessions` rail section with a search field,
  a sort select and one row per conversation. The host renders the read model and delegates actions
  through callbacks, exactly like fork/new.

## 3. Steps

- **T1 — server read model and routes.** Extend the list; add open and committed name routes.
- **T2 — pure browser model.** `session-browser.ts` plus `tests/session-browser.test.ts`.
- **T3 — client and drawer.** Fetch/rename/open, render rows, wire a11y and status outcomes.
- **T4 — proof.** `tests/sessions.spec.ts` on the online isolated server: list, search, rename
  across reload, open recovered conversation as a writable tab, observer read-only.

## 4. Verification

- Tier 1: root `pnpm run check`, root `pnpm test`, Pi Durable `pnpm test`, `verify:library`.
- Tier 2: `tests/sessions.spec.ts` and the existing `actions.spec.ts`/`a11y.spec.ts` on
  `SG_DURABLE_PORT=5196 PI_DURABLE_SERVER_PORT=8971`.
- Tier 3: `check:generated`, `check:paths`, `check:plan-status`, `check:survey-coverage`,
  `check:op-shapes`, `check:labs`, `test:exports`, `pnpm --filter pi-durable verify`.
- Four committed op-shape digests stay byte-identical; no golden fixture changes.

## 5. Progress

- **2026-11-29 (opened):** operator asked for the work that reaches a fully capable Agent REPL UI.
  The survey disposition in `TODO23.md` §24 leaves session browsing/naming as the largest ungated
  REPL gap; F5's named trigger is now met. This slice keeps the durable-state and one-store rules by
  deriving the browser from committed records and committing names as entries. No code changed in
  this pass.
- **2026-11-29 (T1–T4 landed in `d0e7fcd`):** `GET /api/conversations` now folds every recovered
  conversation from `scanConversations`/`scanEntries` into a name, first-prompt preview, message
  count, model timestamp and fork parent; `POST .../open` reuses `watchConversation`, and
  `POST .../name` appends a committed `pi.conversation-name` entry. `session-browser.ts` is the pure
  filter/sort read model; the existing drawer gains a Sessions panel with 44px Open/Rename actions,
  one announcer and disabled controls with reasons in observer mode. No grammar, auth, second store,
  golden fixture or durable type changed. Verified with root `check`, root `test` (1520), Durable
  unit tests (142), full Durable E2E (153 passed, 24 skipped), `session-browser.test.ts` (3),
  `sessions.spec.ts` (5, including a server restart that proves an unwatched conversation is
  browsable and opens writable), `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library` and
  Durable `verify`. The four committed op-shape digests are unchanged. Full E2E regenerated story
  screenshots; those test byproducts were restored before commit.
- **Remaining work, outside this plan:** Q5 still needs the C5 geometry decision; Q6 needs published
  F10 evidence; Q7 needs a display-backed frame-time measurement. U3–U5 need their own slices; C6
  and the C5 migration need explicit sign-off. F4, F6–F8 and F11 keep their consumer or publication
  triggers; no immersive default ships before F10.

## 6. Closure

T1–T4 are committed in `d0e7fcd`; each proof is recorded above. The session-browser gap from
`TODO23.md` §24 is closed; nothing here reopens a `TODO23.md` slice or changes the stop rule.
