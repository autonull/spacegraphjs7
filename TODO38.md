# TODO38 — About and docs shortcuts in Durable help

> Status: complete — T1–T3 landed in `ddbeb20` (2026-11-29), from `TODO23.survey.md` §17 (in-app
> help, docs links, version info). The existing `?` help overlay now shows the root manifest version
> and opens the in-app glossary, legend and insights drawers. No external URL, no copied docs and no
> second help surface was added.

## 0. Outcome

An operator can identify the running workspace version and reach its in-app documentation from the
same help overlay, without leaving the session or knowing the rail layout.

## 1. Invariants

1. **One help surface.** The About section lives inside `#help`; `?` and the rail button still open
   that one overlay.
2. **One docs source.** Buttons open existing drawers; no documentation text or URL is duplicated.
3. **One version source.** The version is read from the root `package.json` at build time, not copied
   into a constant.
4. **A11y parity.** Links are real buttons with accessible names, 44px targets, and focus returns to
   the opening rail control.

## 2. Design

- `app/pi-durable/index.html`: add an About section with a version slot and three drawer buttons;
  make the dialog scroll on short viewports.
- `app/pi-durable/src/client.ts`: fill the version from `package.json`; route the buttons through
  `toggleHelp(false)` and the existing `openDrawer()`.
- `app/pi-durable/tests/help-about.spec.ts`: prove the version and one docs shortcut.

## 3. Steps

- **T1 — About section and version.**
- **T2 — docs shortcuts through the existing drawer path.**
- **T3 — proof:** targeted E2E, full Durable E2E, root `check` and `test`.

## 4. Verification

- Root `check`, `test`, `check:plan-status`, full Durable E2E and Durable `verify`.
- Help overlay remains one dialog with focus return; version matches the root manifest.

## 5. Progress

- **2026-11-29 (opened):** scope recorded above. No code changed in this pass.
- **2026-11-29 (T1 landed in `ddbeb20`):** `#help` gains an About section with `v<span id="help-version">`;
  `client.ts` reads `version` from the root `package.json` (the test reads the same file rather than
  importing JSON through the Node ESM loader). The dialog scrolls on short viewports.
- **2026-11-29 (T2 landed in `ddbeb20`):** three buttons — Glossary, Legend, Insights — close the
  help overlay and call the existing `openDrawer()` with the matching rail icon as trigger. When a
  drawer section has no focusable control, focus falls back to that rail icon so it never remains on
  a hidden help button. No external docs URL is added: the docs live outside the Vite root, and the
  in-app surfaces are the canonical local entry points.
- **2026-11-29 (T3 proof):** new `help-about.spec.ts` proves the version matches the root manifest and
  that the Glossary shortcut opens the drawer with focus on its rail control (1 passed). Root `check`
  and root `test` (226 files / 1526 tests) pass; full Durable E2E passes (165 passed, 31 skipped;
  alternate ports because 5176 was occupied); `check:console-shots` (17), `check:session-shots` (7),
  `check:plan-status` and Durable `verify` pass. The help overlay is hidden in every capture, so no
  shot group changed; E2E story-shot rewrites were reverted.
- **Remaining work, outside this plan:** survey §6 turn undo/redo still needs a decision — in-place
  undo requires an append-only durable fact and server route, while fork-based undo creates a new
  conversation and should not be adopted silently. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 6. Closure

T1–T3 are committed in `ddbeb20` with the proof above. This plan does not add external documentation
links or a second help catalog; those stay outside the Durable app until a host owns them.
