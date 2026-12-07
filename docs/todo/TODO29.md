# TODO29 — Screenshot studio for the operator surfaces

> Status: complete — T1–T3 landed in `0ca6b77` (2026-11-29). Captures of the new Pi Durable operator
> surfaces are committed so the operator can give feedback against real states. This adds capture
> infrastructure and PNGs; it does not add a REPL capability. Q5–Q7, U3–U6, C6 and F1–F11 keep their
> own triggers.

## 0. Outcome

The screenshot studio shows the recovered-session operator surfaces: the browser list, full-text
search, one-line recap, inline rename and the RTL layout. Each capture boots against the real
isolated server with seeded committed conversations, so the images show the same facts an operator
sees, not a mock.

## 1. Invariants

1. **Committed state only.** Shots seed through existing POST routes and read the same GET fold; no
   fixture-specific UI path is added.
2. **One studio.** New cards join the existing `pi-durable-index.html`; no second review file.
3. **No behavior change for capture.** The only UI change is showing the already-derived recap text
   in every session row so the captured state is legible.
4. **Deterministic enough.** Fixed faux seed, isolated ports, and an explicit skip unless
   `SG_DURABLE_SHOTS` is set.

## 2. Design

- `app/pi-durable/src/session-shots.ts`: declarative session shot ids, titles and questions.
- `app/pi-durable/tests/session-screenshots.spec.ts`: seeds conversations, boots the app, opens the
  Sessions panel, applies the shot's search/action/RTL state and writes one PNG per shot.
- `app/pi-durable/scripts/shot.ts` and `package.json`: a `sessions` capture group and
  `shots:sessions` script; new cards enter the shared studio.
- `app/pi-durable/src/host.ts` and `index.html`: show the derived recap in a session row.

## 3. Steps

- **T1 — declarations and host recap line.**
- **T2 — capture spec and shot-script integration.**
- **T3 — generate and commit the PNGs plus the rebuilt studio.**

## 4. Verification

- Root `check`, `check:console-shots`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, Durable `verify` and the full Durable E2E suite.
- Each declared session PNG is a valid 1600×1000 PNG and appears in the studio.

## 5. Progress

- **2026-11-29 (opened):** operator asked for screenshots including the new Pi Durable functionality
  to give feedback. No code changed in this pass.
- **2026-11-29 (T1–T3 landed in `0ca6b77`):** five 1600×1000 captures now live in
  `docs/screenshots/pi-durable/sessions/` — `browser`, `search`, `recap`, `rename` and `rtl`. The
  capture spec seeds two committed conversations once per run through the real POST routes, then
  drives only existing UI; session rows now show the already-derived recap line and stack their 44px
  actions below it. `shots:sessions` and `check:session-shots` join the shared studio and guard set.
  Review the studio at `docs/screenshots/pi-durable-index.html` (generated locally, gitignored).
  Verified with root `check`, root `test` (1521), full Durable E2E (156 passed, 29 skipped), all Tier
  3 guards, `check:console-shots`, `check:session-shots` and Durable `verify`. Story PNGs regenerated
  by the full E2E run were restored; op-shape digests are unchanged.
- **Remaining work, outside this plan:** F6 still needs a durable source-write boundary, F7/F8 need
  concrete consumers, F4 needs two writable owners, and Q5–Q7 keep their sign-off, publication and
  hardware gates.

## 6. Closure

T1–T3 are committed in `0ca6b77`; each proof is recorded above. The screenshot studio covers the new
operator surfaces; remaining REPL work is listed in `TODO23.md` §14.
