# TODO58 — Readable session timestamps

> Status: closed (2026-12-01) — the next usability increment after `TODO57.md`
> (complete). The session browser prints `${row.id} · N messages · HH:MM` from
> `toISOString().slice(11, 16)`: a UTC clock with no date. `formatTime()` already
> exists in the `a11y` subpath but has no consumer. This slice shows the committed
> session time as readable local text inside `<time datetime>`, which keeps the
> exact instant. No new node kind, renderer contract, codec field, command
> grammar, store, durable fact, CSS token role or dependency is added. Q5–Q8,
> U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

- The session meta shows a readable local time, e.g.
  `Dec 1, 2026, 4:12 AM`, inside `<time datetime="…">`.
- `?lang=de` shows `1. Dez. 2026, 04:12`.
- An absent or non-finite `updatedAt` still shows `no timestamp` as plain text,
  not a `<time>` element.
- The exact instant stays available in `datetime`; labels, ordering, state and
  durable facts are unchanged.

## 1. Invariants

1. **One formatter.** Reuse `formatTime()` and `Intl.DateTimeFormat`; no second
   formatter, table or locale store.
2. **Honest source.** The visible time comes from the committed `updatedAt`; the
   `datetime` attribute keeps the exact ISO instant.
3. **Display only.** No durable write, command, store, codec or state change.
4. **No new API.** `formatTime()` is already exported; no helper, token role or
   dependency is added.
5. **No standing gate is opened.**

## 2. Design

- `app/pi-durable/src/host.ts`: import `formatTime`; render the session meta as a
  `<time>` element with readable text and the ISO `datetime`.
- `test/locale.test.ts`: assert the formatter is readable and locale-aware.
- `app/pi-durable/tests/session-time.spec.ts`: default `en` and `?lang=de` rows,
  the `datetime` attribute and the `no timestamp` fallback.
- No screenshot, generated API, codec or shot-group change.

### 2.1 Deliberate non-goals

- No relative-time vocabulary (“2h ago”). It needs a clock and a second vocabulary.
- No timezone label. The `datetime` attribute already carries the exact instant.
- No provenance, task `wakes`/`until`, expanded-node or console-stamp change.
  Those are live-only or compact surfaces and need their own proof.
- No `app/pi` change.

## 3. Steps

- **T1 — formatter proof:** unit cases for `formatTime()` with `en-US` and `de`.
- **T2 — session row:** `<time datetime>` plus readable text and the
  `no timestamp` fallback.
- **T3 — standing guards:** durable `check:fast`, focused E2E and the root gates.

## 4. Verification

- Durable `check:fast`, focused `tests/session-time.spec.ts`.
- `sessions`, `session-states`, `a11y` and `first-run` E2E suites.
- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports` and
  `verify:library`.
- No op-shape digest, URL field, generated API entry or shot group changes.

## 5. Progress

- **2026-12-01 (opened):** the UTC `HH:MM` fragment is the last unreadable
  timestamp on the main navigation surface; `formatTime()` is already exported
  and unused.
- **2026-12-01 (T1 landed):** `test/locale.test.ts` asserts `formatTime()` keeps
  the year and a clock time and emits no `T`/`Z` for `en-US` and `de`.
- **2026-12-01 (T2 landed):** the session meta is a `<time>` element with the
  exact ISO `datetime` and readable `formatTime()` text, using `?lang` when
  present and `en` otherwise; a zero or non-finite `updatedAt` stays plain
  `no timestamp` text.
- **2026-12-01 (T3 proof):** durable `check:fast` (32 files / 162 tests); the new
  focused spec (3 passed); `sessions` + `session-states` + `a11y` + `first-run`
  (27 passed). Root `check`, root `test` (230 files / 1548 tests),
  `check:generated`, `check:paths`, `check:plan-status`, `check:survey-coverage`,
  `check:op-shapes`, `check:labs`, `test:exports` and `verify:library` pass. No
  op-shape digest, URL field, generated API entry or shot group changed.

## 6. Closure

T1–T3 are implemented with the proof above. The session browser now shows a
readable local committed time and keeps the exact instant in `datetime`; the
absent-time fallback is unchanged. No renderer contract, codec, store, durable
fact, command grammar, new helper, token role or dependency was added.

## 7. Remaining work (queued, not authorised by this plan)

| Item                        | Blocker                                                                      |
| --------------------------- | ---------------------------------------------------------------------------- |
| U4 / O6 study evidence card | F10 published study and ADR 0008                                             |
| §1 remote handoff/sharing   | gated sign-off                                                               |
| §4 editable memory          | needs an explicit memory event and host policy                               |
| §8 MCP/shell consumer       | needs a real consumer                                                        |
| Localised copy              | needs a real translation source                                              |
| Distinct gate token         | user and approval share `--selection`                                        |
| Provenance `at`             | committed `entry.at` is live-only; offline fixtures carry none               |
| Task `wakes`/`until`        | `detail.spec.ts` asserts the ISO card summary; needs a compact-time decision |
| Expanded-node `at`/`commit` | console detail is a machine-fact list; needs its own readable contract       |
| Console source stamp        | `<time datetime>` is the machine value; only the visible text could change   |
| Relative time               | needs a clock and a second vocabulary                                        |
| Timezone label              | the `datetime` attribute already carries the exact instant                   |
| Session captures            | opt-in fixtures; recapture when the session shot pipeline next runs          |
