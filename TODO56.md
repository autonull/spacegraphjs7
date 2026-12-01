# TODO56 — Locale opt-in for usage and doctor

> Status: closed (2026-12-01) — the next UX increment after `TODO55.md` (complete).
> The status strip and doctor render counts and cost with hard-coded `String()` and
> `toFixed(4)`. This slice adds a host-neutral locale formatter, resolves an opt-in `lang`
> URL value to a supported BCP 47 tag, and applies it to the status usage and the doctor
> count rows. No new node kind, renderer contract, codec field, command grammar, store,
> durable fact or CSS token is added. Q5–Q8, U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

`?lang=de` makes the status usage and doctor row numbers use that locale:
`2× · 260 tok · 0,0015 $` (German convention) instead of `2× · 260 tok · $0.0015`.
`doctorModel(health, 'de')` shows `1.234` where `doctorModel(health)` shows `1234`.
An unsupported or absent `lang` falls back to the legacy text, so no default changes.

## 1. Invariants

1. **One opt-in source.** The locale comes only from the `lang` URL value; the host
   resolves it through `Intl.NumberFormat.supportedLocalesOf` and falls back to `en`.
2. **One vocabulary.** Reuse `Intl.NumberFormat`/`Intl.DateTimeFormat`; no translation
   table, no second store and no new CSS token.
3. **Honest derivation.** A locale only changes number, cost and duration formatting.
   It never rewrites labels or invents translated copy.
4. **No default change.** Absent `lang` keeps the exact legacy text, so existing shots,
   tests and URLs are unchanged.
5. **No standing gate is opened.**

## 2. Design

- `src/a11y/locale.ts`: `FALLBACK_LOCALE`, `resolveLocale()`, `formatCount()`,
  `formatCost()`, `formatDuration()` and `formatTime()`.
- `src/a11y/index.ts`: export the new helpers through the existing `a11y` subpath, so
  the package's exports map and `test:exports` are unchanged.
- `src/a11y/usage.ts`: `formatUsage(summary, locale?)` — absent locale keeps the legacy
  text; a named locale formats requests, tokens, cost and duration.
- `app/pi-durable/src/doctor.ts`: `doctorModel(health, locale?)` formats counts with the
  named locale.
- `app/pi-durable/src/host.ts`: `#locale`, `setLocale()`, `formatUsage(usage, #locale)`,
  `doctorModel(health, #locale)` and `hooks()` entries.
- `app/pi-durable/src/client.ts`: forward `lang` through `setLocale`.
- Tests: `test/locale.test.ts`, a doctor locale case and `tests/locale.spec.ts`.

## 3. Steps

- **T1 — formatter** in `src/a11y/locale.ts` and `formatUsage`.
- **T2 — host** `setLocale()`, status and doctor wiring, hooks.
- **T3 — proof** unit, focused E2E and standing guards.

## 4. Verification

- Durable `check:fast`, focused locale E2E and `a11y`/`first-run` suites.
- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`,
  `verify:library`.
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-12-01 (opened):** status and doctor formatting is hard-coded. A locale helper
  and an opt-in `lang` are the honest localisation increment.
- **2026-12-01 (T1 landed):** `src/a11y/locale.ts` adds `resolveLocale()` with an `en`
  fallback, `formatCount`, `formatCost`, `formatDuration` and `formatTime`; `formatUsage`
  takes an optional locale and keeps the legacy text without one. Exported through the
  existing `a11y` subpath.
- **2026-12-01 (T2 landed):** `#locale` and `setLocale()`; the status strip and badge use
  `formatUsage(usage, #locale)`; the doctor uses `doctorModel(health, #locale)`; `hooks()`
  exposes `locale` and `setLocale`; `client.ts` forwards `?lang`.
- **2026-12-01 (T3 proof):** durable `check:fast` (32 files / 162 tests). Locale E2E (2
  passed); `a11y` + `first-run` + `doctor` (19 passed). Root `check`, `test` (230 files /
  1547 tests). `check:generated` (after `source:snapshot`), `check:paths`,
  `check:plan-status`, `check:survey-coverage`, `check:op-shapes`, `check:labs`,
  `test:exports` and `verify:library` pass. The only generated change is the source
  snapshot entry for the new locale module; no op-shape digest, URL field or shot group
  changed.

## 6. Closure

T1–T3 are implemented with the proof below. The `lang` URL opt-in localises status usage
and doctor counts through `Intl` only; absent `lang` keeps the legacy text exactly. No
translation table, durable fact, command grammar or CSS token was added.

## 7. Remaining work (queued, not authorised by this plan)

| Item                        | Blocker                                                                |
| --------------------------- | ---------------------------------------------------------------------- |
| U4 / O6 study evidence card | F10 published study and ADR 0008                                       |
| §1 remote handoff/sharing   | gated sign-off                                                         |
| §4 editable memory          | needs an explicit memory event and host policy                         |
| §8 MCP/shell consumer       | needs a real consumer                                                  |
| O8 plan-drift guard         | keep `check:plan-status` current; no new trigger                       |
| Localised copy              | needs a real translation source; the locale slice formats numbers only |
