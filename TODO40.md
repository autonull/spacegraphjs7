# TODO40 — About and docs shortcuts in Agent help

> Status: complete — T1–T2 landed in this pass (2026-11-30), from `TODO23.survey.md` §17 (in-app
> help, docs links, version info). Pi Durable closes this in `TODO38.md`; Pi Agent has the `?`
> command-surface help but no
> version entry and no shortcuts to its in-app Reference, Catalog and Navigate surfaces. This slice
> adds read-only help entries that open those existing surfaces. No external URL, copied docs,
> second help surface, command registry or durable fact is added. Q5–Q7, U3–U5, C5/C6 and F4–F11
> keep their gates.

## 0. Outcome

An operator can identify the running workspace version from `?` and reach the Agent's in-app
documentation surfaces without knowing the rail layout or leaving the command surface workflow.

## 1. Invariants

1. **One help surface.** The entries live in the existing `createCommandSurface(..., { help })`
   list; `/`, `:` and `?` keep their one catalog.
2. **One docs source.** Each shortcut calls the host's existing opener (`openRailPanel`,
   `openQuestions`); no documentation text or URL is duplicated.
3. **One version source.** The version is read from the root `package.json`, not copied into a
   constant.
4. **A11y parity.** Help rows keep the command surface's keyboard behaviour and focus return; the
   opener focuses the surface it opens, so focus never stays on a hidden dialog row.
5. **No durable facts.** Opening a surface records the existing `rail:open` / `catalog:questions`
   instrument event; no kernel op, URL field or command verb is introduced.

## 2. Design

- `app/pi/src/host.ts`: import `version` from the root manifest; extend `help()` with one `about`
  entry (`SpaceGraphJS Pi Agent · v<version>`) and two `docs` entries — Reference (`rail-learn`)
  and Catalog (five questions) — whose `run` calls the existing host openers. Navigate already has
  its own help entry, so it is not duplicated.
- `app/pi/tests/help-about.spec.ts`: read the same root manifest as the test fixture, open `?`,
  assert the version entry, then activate the Reference shortcut and assert the rail panel is
  open with focus on its summary and the command surface hidden.

## 3. Steps

- **T1 — version and docs entries in `help()`.**
- **T2 — proof:** new focused E2E, full Agent E2E, root `check` and `test`.

## 4. Verification

- Root `check`, `test`, `check:plan-status`; Agent `check:fast`, full `test:e2e` on isolated
  ports and `verify`.
- Help stays one dialog with focus return; the version matches the root manifest exactly.

## 5. Progress

- **2026-11-30 (opened):** scope and the one-help-surface constraint recorded above. No code
  changed in this pass.
- **2026-11-30 (T1 landed):** `PiHost.help()` imports the root manifest version and prepends one
  `about` entry plus two `docs` entries. Reference opens `rail-learn` through `openRailPanel()`;
  Catalog opens the canonical question list through `openQuestions()`. The entries carry no hint,
  so the shared keyboard/mouse reference maps stay unchanged; `?`, `/` and `:` still resolve one
  command surface.
- **2026-11-30 (T2 proof):** new `help-about.spec.ts` proves the manifest version and the Reference
  shortcut's panel, `aria-pressed` state and summary focus (1 passed). Agent `check:fast` and full
  E2E (152 passed) plus Agent `verify` pass; root `check`, root `test` (226 files / 1527 tests),
  `check:generated`, `check:paths`, `check:plan-status`, `check:survey-coverage`, `check:op-shapes`,
  `check:labs`, `test:exports` and `verify:library` pass. No shot group changed.
- **Remaining work, outside this plan:** survey §17 doctor, localisation and what's-new highlights
  still have no consumer; Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates. Pi Durable keeps its own
  About/drawer buttons from `TODO38.md`; this slice does not mirror them as new HTML controls.

## 6. Closure

T1–T2 are implemented with the proof above. The version has one manifest source and the docs
shortcuts reuse the host's existing openers; no second help surface, catalog or external URL exists.
