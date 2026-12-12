# TODO11 — Zoom-terminal: finish the cleanup, then lift the reusable seams

Purpose: TODO10 closed shell-first startup, the smaller roots and the
fast loop. This plan finishes the remaining refactor register from the
2026-12-12 survey (duplicated text internals, press attribution, field
enumeration, shortcut knowledge) and then lifts the seams that other
SpaceGraph hosts can reuse. The app stays the reference consumer; the
library gains only what a second consumer or a renderer gap justifies.

Read `TODO9.md` §1/§2/§6/§7 for the principles, architecture map, DOM
island register and decision register; `TODO10.md` §Status log for the
startup/loop baseline. Judge against the same five words (usable,
useful, flexible, reliable, beautiful).

```sh
# app/zoom-terminal/
pnpm run dev            # pty host + vite
pnpm run typecheck
pnpm run test:e2e       # 75 tests, 8 spec files (~2.9 min)
pnpm run shot
pnpm run render-bench

# repo root
pnpm exec vitest run app/zoom-terminal/tests   # 52 tests, 12 files
pnpm run typecheck:root
pnpm run check
```

Playwright only matches `*.spec.ts`; unit tests are `*.test.ts`.

## Current state at handoff (2026-12-12)

- HEAD `0ef7c41e`; working tree clean except the pre-existing
  untracked `TODO.daemon.md` and the gitignored `app/zoom-terminal/shots/`.
- `app/zoom-terminal/src` is 6,668 lines across 39 files;
  `main.ts` is 531 lines; `frames.ts` 424, `notes.ts` 425,
  `terms.ts` 328, `docked.ts` 314, `shell-app.ts` 336,
  `server/pty-host.ts` 315.
- Checks: package `typecheck` clean; root `typecheck:root` clean;
  ESLint and Prettier clean on changed files; 52/52 unit tests;
  Playwright 75 tests in 8 files, 74 green + one `Page crashed` flake
  that passed on isolated rerun (8/8).
- Landed in `0ef7c41e` (the survey's first slice):
  sim terminals start in the focused cwd; world notes project above
  every terminal rank; stage captures ignore pinned notes, the minimap
  and the header; `__zt.screenBox` reuses `projectWorldRect` (bound);
  one terminal layout per projection; shared "no focus" report for
  duplicate/keyboard/panel chords; debug logs dropped; type-only Three
  imports; app typecheck now follows `src/terminal/*` source.
- A second survey (below) adds items 14–36: hot-path allocations,
  five small correctness gaps, test/CI drift, package hygiene and two
  lift candidates (`terminalCellMetrics`, a generic find bar).
- Remaining known duplication (all confirmed by the survey):
  host seams (~400 lines across 20 modules + `main.ts` literals);
  styled-row coalescing (`mirror.ts`, `tui.ts`, `pty-app.ts`);
  match markup (`render.ts` `composeText` vs `tui.ts`
  `terminalTuiRowHTML`); two ANSI palettes with a divergent base 16;
  two find scanners; two stage-press pipelines (`docked.ts`,
  `frames.ts`); terminal field enumeration (`duplicateTerminal`,
  `savedTermOf`, defaults); shortcut knowledge (`CHORDS`,
  `SHORTCUT_HELP`, README); 57 hand-maintained capability strings;
  duplicated test point helpers.
- Known gaps this plan addresses:
    - Measured in Phase 0 and now closed as triggers: frame chrome
      sync at 9–25 windows (1.55–2.35 ms) and the PTY find dump/scan
      (6.5–10.5 ms / 0.34–0.62 ms at 5,024 lines). The renderer page
      crash is still open: `workers: 1` is a mitigation, not a fix.
    - `main.ts` still builds eight literal host objects and re-supplies
      the same six seams per module.
    - The lift register below is a list of opportunities, not a
      contract. Nothing here is promoted without a named second
      consumer or a renderer leak.

## Status log

**2026-12-12 — this file drafted.** No phases landed. Baseline taken
at `0ef7c41e`: the counts above; the survey evidence is recorded in
the work register. The first implementation session starts at Phase 0
and updates this log with measurements and commit hashes.

**2026-12-12 — Phase 0 landed in `8bfff3b2` (baseline + measurement).**
Added the dev-only `__zt.stats()` surface (`src/stats.ts`, 73 lines,
plus `tests/stats.test.ts`): chrome syncs, projections, topmost sorts,
hover-link scans and dock remembers since the previous call, with mean
milliseconds. It is kept because its numbers below close five pending
triggers (14/15/16/17 and TODO10 Phase 4); a meter that stops moving a
decision goes with its cache.

Baseline re-confirmed at `0ef7c41e`: `app/zoom-terminal/src` 39 files
/ 6,668 lines; `main.ts` 531. After this phase: 40 files / 6,748
lines; `main.ts` 532 (+1, the stat wrappers' import).

- Unit: 52/52 in 12 files, 2.25 s; the 2 new stats tests pass. Root
  `typecheck:root`, package `typecheck` and `pnpm run check` clean.
- E2E at `workers: 2`: full runs were 74/75 twice (`persistence.spec`
  read a blank screen; `windows.spec:379` hit `Page crashed`) and
  75/75 once; a third run is void (source was edited mid-run and Vite
  reloaded every page). `satellites.spec` 3/3 isolated, and so are
  `windows.spec:379` and the persistence test. The crash follows
  full-run parallel load, not one test.
- `workers: 1` then ran 75/75 in 4.2 min (3.0 min at two), so
  `6b877a15` runs one worker; `retries: 0` stays and a leak fix is
  still owed as a Phase 0/7 trigger.
- `render-bench` at this HEAD: idle-4term p95 16.8 ms, camera-4term
  p95 50.1 ms (diagnostic), idle-8term p95 16.8 ms; heap 29.8 MB.
  Idle sits at headless SwiftShader's 60 fps cap, so it is a floor.
- Chrome sync on a quiet seed wall: 1 sync and 0.5 projections per
  second, sync mean 0.2–1.1 ms, projection mean 0.5–0.8 ms. Crowded
  wall at 9 / 17 / 25 windows: sync mean 1.65 / 2.35 / 1.55 ms,
  projection 1.6 / 2.0 / 1.0 ms — under the 4 ms trigger, so item 16
  stays closed and the full sync stays.
- One pointermove pays one `defsDesc` sort (0.007 ms mean) and one
  hover-link scan (0.018 ms mean); dock remembers 0 per hover and 4
  per projection (2 satellites × `nodes()`/`edges()`). Items 14, 15
  and 17 stay measurement-only; no cache is justified yet.
- PTY find at 5,024 retained lines: history dump round trip
  6.5–10.5 ms for a 30 KB / 5,024-line rebuild; one
  `terminalFindInLines` scan 0.34–0.62 ms; the in-app find update
  0.3–0.7 ms warm (1.3 ms cold, which pays the throttled dump
  request). Under the TODO10 Phase 4 budget → that trigger is closed
  with these numbers; no server-side search.
- Deleted the local gitignored `shots/debug-raise.ts` (broken
  `centerOf` import).

**2026-12-12 — 3.5 and Phase 1 batch 1 landed.** `b55f68b0` disposes
the session when `launch` refuses it (no space, or `addTerminal`
rejecting the key) and pins the refused path in `tests/terms.test.ts`;
unit is now 56/56 in 14 files. `dc19875b` adds `src/host.ts`
(`DefSeam`, `StatusSeam`, `SpaceSeam`, `ProjectionSeam`) and converts
the leaf modules: 41 files / 6,776 lines, `main.ts` still 532. The
chrome and interaction batches build the shared `seams` object and move
the `main.ts` budget. Next: Phase 1 chrome batch (`docked`, `satellite`,
`keyboard`, `frames`, `frame-host`, `geometry`, `page-sink`), then
interaction, then the budget.

## Work register (remaining, ranked)

Line estimates are from the 2026-12-12 survey; each phase re-measures
before landing. "Net" is host-app lines removed, not library lines
added.

| #   | Work                                                                      | Current locations                                                       |  Net | Risk                             | Phase |
| --- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---: | -------------------------------- | ----- |
| 1   | One seam vocabulary instead of 20 host types + `main.ts` literals         | `src/*.ts` host types; `main.ts` mounts                                 | ~300 | type-only, mechanical            | 1     |
| 2   | One styled-row coalescer + optional `rows()` on `TerminalTuiApp`          | `src/terminal/mirror.ts` 84–197; `tui.ts` 119–191; `pty-app.ts` 176–204 | ~120 | PTY screen parity, hot path      | 2     |
| 3   | One match-markup helper                                                   | `render.ts` 175–220; `tui.ts` 264–324                                   |  ~50 | escaping/markup parity           | 2     |
| 4   | One ANSI palette; xterm base 16 as canonical                              | `mirror.ts` 84–113; `tui.ts` 198–229                                    |  ~65 | visible sim colours              | 2     |
| 5   | One find scanner (or one hit generator)                                   | `text.ts` 221–240; `console.ts` 152–200                                 |  ~30 | review only if it grows          | 2     |
| 6   | One stage area-press pipeline                                             | `docked.ts` 172–253; `frames.ts` 189–266                                |  ~80 | press/click double-fire, parking | 3     |
| 7   | One duplicate-settings projection                                         | `terms.ts` 167–183; `layout.ts` 156–174                                 |  ~20 | copied-field drift               | 3     |
| 8   | One restore rule (`sim` restores, PTY no-op)                              | `initial-defs.ts` 38–42; `terms.ts` 202–205                             |   ~8 | none                             | 3     |
| 9   | One shortcut table for router + help card (+ README)                      | `shortcuts.ts` 194–209; `bars.ts` 11–38; `README.md` 88–120             |  ~25 | key/code/render drift            | 4     |
| 10  | Capability parity test (or derived list)                                  | `api.ts` 47–105                                                         |   ~5 | capability contract              | 4     |
| 11  | One test point helper                                                     | `tests/support.ts` 145–152, 166–182, 222–231                            |  ~20 | test-only                        | 4     |
| 12  | Local only: delete `shots/debug-raise.ts` (broken import, gitignored)     | `app/zoom-terminal/shots/`                                              |    — | none, not committable            | 0     |
| 13  | Measure chrome sync and PTY find; implement only when a budget is crossed | `frames.ts` `syncChrome`; `pty-app.ts` `requestHistory`                 |    — | measurement                      | 0/6   |

Already landed and not to be re-opened: sim cwd, note stacking,
DOM-chrome press guard, `screenBox` projection reuse, single layout
per projection, focus feedback, type-only imports, source typecheck,
debug-log removal, refused-session dispose (`b55f68b0`, item 19).

## Second survey (2026-12-12)

A second pass over the same tree found hot-path allocations, five
small correctness gaps, test/CI drift and two more liftable seams.
They are additions to the register above (new ids start at 14); none
re-opens an item already landed.

| #   | Work                                                                       | Evidence                                                                             | Kind      | Risk                              | Phase |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------- | --------------------------------- | ----- |
| 14  | Cache the topmost window order by a z signature                            | `geometry.ts` `defAt`/`defsDesc`; `pointer.ts` calls it on every move                | perf      | measure, order must follow raises | 3     |
| 15  | Remember docked plates once per projection, not in `nodes()` and `edges()` | `docked.ts` `remember` called twice per projection per dock                          | perf      | none                              | 3     |
| 16  | Per-window frame chrome sync (or a cheaper spec signature)                 | `frames.ts` `syncChrome`; `focus.ts` calls it on every screen push                   | perf      | measure first (TODO10 P5)         | 0/6   |
| 17  | Coalesce hover-link checks to one rAF                                      | `pointer.ts` scans the snapshot on every raw `pointermove`                           | perf      | hover must stay current           | 3     |
| 18  | Throttle the PTY cwd `readlink`; add OSC 7 fallback                        | `server/pty-host.ts` `push` reads `/proc/<pid>/cwd` every 16ms                       | perf/port | Linux-only today                  | 3     |
| 19  | Dispose a session the space refuses                                        | `terms.ts` `launch`: no `space` or `addTerminal` false leaks the session             | bug       | test the refusal path             | 3     |
| 20  | Reset drag/selection on `pointercancel`                                    | `pointer.ts` has no cancel cleanup; frames/docked/keyboard do                        | bug       | selection state                   | 3     |
| 21  | Hide the IME anchor when its rect is missing                               | `overlays.ts` `placeIme` returns and leaves the old caret position                   | bug       | IME popup                         | 3     |
| 22  | Update the minimap background on a live theme switch                       | `boot.ts` passes `MINIMAP_BG` once; `theme.ts` captures the initial scheme           | bug       | dark/light switch                 | 3     |
| 23  | Seed the welcome note when a legacy save sanitizes empty                   | `notes.ts` `restore`: a corrupt v1 set leaves a blank space                          | bug       | storage migration                 | 3     |
| 24  | Decide saved-layout vs interactive scale/grid bounds                       | `layout.ts` clamps scale to 0.4–2.5, grid to 400×200; UI bounds are 0.55–1.9, 180×60 | decision  | legacy saves                      | 3     |
| 25  | Generalize `setPressed` to `menuitemradio`; use it for the theme menu      | `util.ts` `setPressed`; `chrome-theme.ts` paints checks by hand                      | cleanup   | aria only                         | 4     |
| 26  | Document URL `?program`/`?args` vs a saved command                         | `initial-defs.ts` applies them only when the saved entry has none                    | docs      | surprising precedence             | 7     |
| 27  | Replace observable fixed waits in e2e                                      | 155 in `tests/*.spec.ts` plus 2 in support helpers (=157)                            | test      | keep gesture settle waits         | 4     |
| 28  | Triage the full-run `satellites.spec` page crash                           | 74/75 green, 1 `Page crashed`, isolated rerun 8/8                                    | test      | CI stability                      | 0     |
| 29  | Add a pinned-note-over-frame regression test                               | `0ef7c41e` guard has no e2e pin                                                      | test      | overlap case                      | 3     |
| 30  | Extract the tracked GL readback helper                                     | `scripts/shot.ts` `snap`; `tests/support.ts` `paintedIn`                             | ~30       | browser-side evaluate             | 4     |
| 31  | Declare `@spacegraphjs/shared` in the app package                          | `src/theme.ts` imports `shared/tokens`; `package.json` omits it                      | packaging | pnpm lockfile                     | 4     |
| 32  | Move `node:fs` shim from pi-repl to pi-kit                                 | `vite.config.ts` imports `../pi-repl/src/node-fs-shim.ts`                            | ~10       | two Vite configs                  | 4     |
| 33  | Audit README claims (cwd, minimap theme, URL program)                      | `README.md`; PTY cwd is `/proc`-only; minimap theme now bug 22                       | docs      | trust                             | 7     |
| 34  | Lift `terminalCellMetrics`                                                 | `render.ts` `cellWidth`/`cellHeight`; pi-repl `tui-render.ts` `gridFor`              | ~10 host  | second consumer                   | 5     |
| 35  | Lift a generic find bar (bar chrome, keys, count/step hooks)               | `find.ts` bar wiring; pi-repl `ui/find.ts`                                           | ~30 host  | two hosts, design needed          | 5/6   |
| 36  | Guard the duplicated theme bootstrap key                                   | `index.html` inline script; `chrome-theme.ts` `THEME_KEY`                            | check     | inline must run first             | 4/7   |
| 37  | One `TermsHost` test stub                                                  | `tests/initial-defs.test.ts`; `tests/overlays.test.ts`                               | ~15 test  | tests only                        | 4     |
| 38  | One affordance-overlay read in `windows.spec`                              | `tests/windows.spec.ts` repeats the canvas query 3×                                  | ~10 test  | tests only                        | 4     |

The point-helper item (#11) stays as written; #30 is the readback
helper, not the coordinate wrappers. Item #12 remains local-only.

## Success criteria

- `pnpm run check` clean at every phase boundary; package
  `typecheck` clean while iterating.
- The app's own ~6,670 source lines do not grow; the target after
  Phase 1–4 is **≤ 6,150 lines** with `main.ts` **≤ 420**.
- No duplicated block remains from the register: one styled-row
  coalescer, one match-markup helper, one palette, one find hit path,
  one stage press path, one shortcut table.
- Behaviour is pinned by tests, not timing: existing e2e stays green
  with at most the same count; every new pure rule lands with a unit
  test; every native gesture change lands with an e2e pin.
- Every lift is either (a) consumed by a second app in this repo, or
  (b) closes a renderer gap where a host reaches through
  `renderer.getSpaceGraph()`. A lift must delete more host lines than
  it adds library lines, and must ship with the consumer migration in
  the same change.
- Shots recaptured and reviewed whenever at-rest UI changes (palette,
  frame/dock labels, notes). A live theme switch leaves no chrome in
  the old palette, minimap backdrop included.
- Test waits wait on an observable condition unless a camera glide,
  typing or animation genuinely needs to settle; the full-run page
  crash has a recorded cause and fix, not a retry.

## Phase 0 — Baseline, measurement and local hygiene (S)

1. Record the line counts, test counts and timings above in the status
   log at the first implementation session.
2. Add a dev-only measurement surface (no production behaviour):
   `?stats=1` or `__zt.stats()` behind the existing test API, counting
   `frames.syncChrome()` calls and projections per second, plus the
   elapsed time of one `syncChrome` on the seed wall. Keep it only if
   the numbers are actionable; otherwise delete it in the same commit.
3. Measure PTY find on a 5,000-line history: one `requestHistory`
   round trip, one `terminalFindInLines` scan, and the repaint cost.
4. Delete the local `shots/debug-raise.ts` (it imports a `centerOf`
   helper `scripts/harness.ts` no longer exports) and note that
   `shots/` is gitignored.
5. Run `render-bench` once on the current HEAD and record the frame
   budget in the status log.
6. Triage the 2026-12-12 full-run page crash: keep the failing
   `test-results` trace/context, rerun `satellites.spec.ts` three times
   and record whether workers=2 triggers it. Decide between a leak fix,
   `workers: 1` or `retries: 1` only with evidence; do not mask it.
   Decided: `workers: 1` in `6b877a15` (2/3 full runs failed at two
   workers, 75/75 green at one); a leak fix is still owed.
7. Measure one pointermove: the `defsDesc` sort count, the hover-link
   scan time and the dock `remember` count per projection (items
   14/15/17). Record the numbers; change nothing yet.

Exit: numbers recorded; no production code changed beyond the optional
stats surface (the e2e worker count is the one test-infra change).

## Phase 1 — One seam vocabulary (M)

Batch 1 landed (leaf modules). Chrome and interaction batches are
next: `FocusSeam`, `ChromeSeam` and `SettleSeam` land with their first
consumer, not before.

The repeated host declarations are real coupling, but a single
`AppContext` would become a god object. Extract narrow grouped seams in
`src/host.ts` (`DefSeam`, `FocusSeam`, `SpaceSeam`, `ChromeSeam`,
`StatusSeam`, `SettleSeam`, `ProjectionSeam`) and let each module take
the groups it needs:

```ts
type FocusSeam = DefSeam & {
    focusedKey(): string | undefined;
    setFocused(key: string | undefined): void;
};
```

1. Add the seam module and convert the leaf modules first: `camera`,
   `clock`, `mode-chip`, `notes-lock`, `link-hover`, `metaframes`.
2. Convert the chrome modules: `docked`, `satellite`, `keyboard`,
   `frames`, `frame-host`, `geometry`, `page-sink`.
3. Convert the interaction modules: `shortcuts`, `pointer`, `overlays`,
   `find`, `bars`, `notes`, `terms`, `api`, `notes-lock`.
4. In `main.ts`, build one `seams` object and pass `{ ...seams, … }`
   as each mount's config; keep module-specific config separate
   (elements, geometry callbacks, bars/find state).
5. Delete every duplicated `defOf`/`focusedKey`/`status`/`settled`
   declaration that is now a `Pick`/intersection.

Budgets: `main.ts` ≤ 420 lines; host declarations ≤ 180 lines.
Gate: typecheck + unit tests; no e2e change is expected, but the full
suite runs once before the commit.

## Phase 2 — Renderer text internals (M)

All of this is library-internal (`src/terminal/*`); no new contract
capability is needed.

### 2.1 One styled row

- Add `src/terminal/style.ts` with the canonical
  `TerminalStyledRun`/`TerminalStyledRow` and
  `coalesceStyledRuns(cells)` (start/end/text + style key, adjacent
  equal styles merged). Export it through `src/terminal.ts`.
- `mirror.ts` builds its snapshot rows through it; the mirror palette
  resolves colours before coalescing (see 2.3).
- `tui.ts` `terminalTuiSnapshot` builds through it; keep `styleKey` as
  the resolved-run key only.
- `TerminalTuiApp` gains an **optional** `rows?()` returning already
  coalesced rows. `terminalTuiSnapshot` uses `app.rows?.() ?? cell()
scan`; `pty-app.ts` implements `rows()` from its mirror lines so a
  projection no longer walks 24×80 cells and their runs.
- Keep `cell()` as the compatibility surface; `rows()` is the new fast
  path.

Parity test: a mirror snapshot and a TUI snapshot of the same grid
must yield equal text/styles/fingerprints; a PTY adapter snapshot must
equal the cell-scan snapshot.

### 2.2 One match-markup helper

- Extract the segment→escaped-`<mark>` builder from `render.ts`
  `composeText` and `tui.ts` `terminalTuiRowHTML` into
  `src/terminal/markup.ts` (`segmentsMarkup(segments, options)`).
  It is library-internal: siblings import the file directly, not the
  public barrel.
- Both renderers call it; escaping (`&`, `<`, `>`, quotes), adjacent
  same-style merging and match splitting live in one place.
- Unit test: a row with adjacent runs, a match crossing a run boundary
  and a row containing markup characters round-trips identically.

### 2.3 One ANSI palette

- Add `src/terminal/palette.ts` with `terminalPaletteColor(index:
number)` and the canonical 256-colour table. Take the **mirror's**
  xterm base 16 (`#cd0000`, `#5c5cff`, …) as canonical: it matches the
  real PTY mirror; the sim table's `#800000`/`#0000ff` is the CSS
  basic set.
- `mirror.ts` and `tui.ts` both resolve palette indices through it;
  delete their private tables and colour math.
- This is a visible change for simulated shells: recapture shots,
  record the before/after in the commit body, and keep the PTY window
  visually unchanged.

### 2.4 Find scanner decision (measure)

- Measure `terminalFindInLines` (plain rows, non-overlapping) against
  `terminalSearch` (IDs/spans/regex/scope). If a shared hit generator
  removes the scan loop without adding an adapter, do it; otherwise
  keep both and record why in the status log. Do not grow the API just
  to satisfy a line count.

Exit: styled rows, markup and palette each have one implementation;
`render.ts`/`tui.ts`/`mirror.ts` shrink; PTY projections stop rescanning
cells; shots reviewed.

## Phase 3 — App gesture, field and hot-path helpers (L)

### 3.1 One stage area press

- Add `src/stage-press.ts`: records press points by pointerId
  (`trackPresses`), resolves a capture-phase pointerdown to the
  topmost `areaId` over the live node, skips DOM chrome/note cards
  (`onDomChrome`), and consumes the trailing synthesized click by a
  `(pointerId, nodeId, areaId)` stamp.
- `docked.ts` and `frames.ts` keep their own semantics (parking drag vs
  move/resize/scale) but share the press resolution and click-stamp
  consumption. Drop their private maps and duplicate capture guards.
- Gate: `satellites.spec` (parking, steppers, keyboard), `windows.spec`
  (grips, raise) and a unit test for stamp consumption.

### 3.2 One duplicate projection

- Add `duplicateSettingsOf(source, key)` in `layout.ts` beside
  `savedTermOf`: copy every `TermBase` field that a duplicate keeps,
  override the key/title/boot, and explicitly reset `panelOpen`,
  `worker` and scrollback. `terms.ts` `duplicateTerminal` uses it.
- Add a compile-time completeness check: a
  `Record<keyof TermBase, true>` field map (or a type-level `Exact`
  helper) so a new `TermBase` field cannot be silently forgotten.

### 3.3 One restore rule

- Add `restoreTerm(def, saved)` next to `savedTermOf`: sim sessions
  restore cwd/scrollback; PTY sessions are a no-op. `initial-defs.ts`
  and `terms.ts` `reopenClosed` call it; delete the two inline
  `kind === 'sim'` checks and the repeated comment.

### 3.4 Parking geometry (optional)

- If 3.1 leaves both dock geometry factories repeating the parked
  offset, add `parkedCentre(x, y, offset)` in `docked.ts`. Do not add it
  for its own sake.

### 3.5 Dispose refused sessions

- `terms.launch` creates a session in `makeDef`, then returns false
  when there is no space or `space.addTerminal` refuses the key. Both
  paths must `def.shell.dispose()` before returning; a refused PTY
  leaves its socket open and a refused sim keeps its app state alive.
- Unit test: a fake space refuses one key; `addTerminal` returns
  `undefined`, the definition is not kept, and a second attempt with a
  fresh key still works. The dispose is a one-line invariant; the
  refusal path is what the test pins.

### 3.6 Pointer cancel and IME fallback

- `pointer.ts` resets `mouseDragging`/selecting only on `pointerup`.
  Add a `pointercancel` path that ends the selection, releases the
  mouse button and clears the drag, matching frames/docked/keyboard.
- `overlays.placeIme` currently leaves the textarea at its previous
  position when a focused def has no projected rect. Hide it (the
  `-40px` fallback) like the no-def path.
- Test: pointercancel leaves no selection and no held mouse report;
  the IME anchor hides when its rect disappears.

### 3.7 Live theme, legacy notes and saved bounds

- **Minimap background:** `boot.ts` passes `MINIMAP_BG` once and the
  plugin keeps it. Return the plugin handle (or a `setMinimapBackground`
  callback) from boot and update `settings.bgColor` from the theme
  apply path; a dark→light switch must repaint the map light.
- **Legacy notes:** `notes.restore` returns early for any saved v2
  array (empty means none), but a corrupt v1 set sanitizes to zero and
  leaves a blank space. Keep "empty v2 means none"; seed the welcome
  when the _legacy_ source had entries and all were dropped. Unit test.
- **Saved bounds:** decide whether a loaded scale 2.5/columns 400 is
  deliberate legacy tolerance (document it) or must clamp to the
  interactive 0.55–1.9/180×60 bounds. Do not silently change the
  existing layout test; make the decision explicit in the status log.

### 3.8 Hot-path caches and pointer coalescing

- Cache the topmost terminal order in `geometry.ts` keyed by the live
  z list; reuse the cached array while z values are unchanged, so
  `cellAtPointer` stops sorting on every pointermove.
- `docked.ts` remembers its stack in both `nodes()` and `edges()`;
  remember once per projection (memo by defs identity + z signature, or
  a `projection` entry point that both use).
- Coalesce hover-link work in `pointer.ts` to one pending move per
  animation frame; skip it while selecting or dragging.
- `server/pty-host.ts` reads `/proc/<pid>/cwd` on every 16ms push.
  Throttle to at most once per 500ms and add an OSC 7 (`cwd`) handler
  as the portable source, keeping `/proc` as a fallback. A missing OSC
  7 must not clear a known cwd.
- Re-measure Phase 0's numbers; keep a cache only if the benchmark or
  counter shows it matters.

### 3.9 Pinned-note regression

- Add an e2e pin for `0ef7c41e`: pin a note, park it over a window
  head/grip, press its card, and assert the window neither moves nor
  starts a frame gesture. The existing overlap test covers a world
  note, not the pinned `.meta-widget` path.

## Phase 4 — Shortcut, capability and test knowledge (M)

### 4.1 One shortcut table

- Add `src/shortcuts-table.ts`: one entry per binding
  (`key`/`code`, help label, run action id, `app`|`gesture` kind).
  `shortcuts.ts` builds its command map from it (including the
  `Digit`/`Equal`/`Minus`/`Slash` code special cases), `bars.ts`
  renders `SHORTCUT_HELP` from it, and the README rows are checked
  against it (a test or `script/check-docs-commands.ts` style guard).
- This removes the two-route `?` drift (`CHORDS['?']` vs
  `event.code === 'Slash'`) and makes the help card the router's
  single source.

### 4.2 Capability parity

- Add a unit test that every capability naming an API method exists,
  with a small explicit allowlist for capability-only words (`api`,
  `zoom`, `pan`, `matrix`, `wall`, `menus`, `motion`, `disconnect`,
  `links`, `commands`, `themes`, …). Keep `capabilities` a superset;
  do not derive it from `Object.keys(api)` alone (those words are
  product claims, not methods).

### 4.3 One test point helper

- Replace `tests/support.ts` `framePointOf`/`dockAreaOf`/`dockPointOf`
  wrappers with one `ztPoint(page, name, …args)` helper and reuse the
  harness `cellCenter` for `rowBox` where the coordinate spaces agree.
  Tests only; no production change.

### 4.4 One checked-state writer

- `setPressed` mirrors `aria-checked` only for
  `role="menuitemcheckbox"`, so `chrome-theme.ts` paints
  `menuitemradio` by hand. Generalize it to both menuitem roles (still
  setting `aria-pressed` for ordinary buttons) and use it in the theme
  menu. One attr pair, one writer.

### 4.5 Test hardening

- 155 fixed waits in the specs (2 more in support helpers) dominate
  the e2e suite. Replace the ones whose condition is observable
  (`expected node exists`, text, status, selection, panel open) with
  `expect.poll`, `locator.waitFor` or `page.waitForFunction`; keep real
  settle waits around camera glides, typing and animation. Measure the
  suite time and the flake rate before/after; do not remove a wait that
  pins a visual settle.
- Keep `retries: 0`; the full-run page crash is triaged in Phase 0,
  not hidden by a retry.

### 4.6 One tracked GL readback

- The readback is tracked code, not scaffolding: `scripts/shot.ts`
  `snap` and `tests/support.ts` `paintedIn` both turn a GL canvas into
  a 2D image. Add `scripts/readback.ts` with a self-contained
  browser-side function (no Node imports) that draws a GL canvas into an
  offscreen canvas and returns its pixels; the shot helper keeps its
  hide/overlay/restore wrapper and calls the same readback.

### 4.7 Package and shim hygiene

- `app/zoom-terminal` imports `@spacegraphjs/shared/tokens` and
  `@spacegraphjs/shared/utils` but does not declare `@spacegraphjs/shared`.
  Add it as a workspace dependency and refresh the lockfile; a
  path-mapped typecheck hides the omission.
- `vite.config.ts` reaches into `../pi-repl/src/node-fs-shim.ts`.
  Move the shim to `app/pi-kit/src/node-fs-shim.ts` and update both
  Vite configs; `pi-kit` is already the shared app kit and exports
  `./*`.
- The theme key is duplicated in the inline `index.html` bootstrap and
  `chrome-theme.ts`. Inline code cannot import, so export `THEME_KEY`
  and add a small test that reads `index.html` and asserts the literal
  matches; that is the one guard the split allows.

### 4.8 One test fixture

- `tests/initial-defs.test.ts` and `tests/overlays.test.ts` repeat the
  same `TermsHost` stub. Move it to `tests/fixtures.ts` (or export it
  from `tests/support.ts` when it stays DOM-free) and keep the stub in
  one place.
- `tests/windows.spec.ts` repeats the same
  `canvas[data-sg-affordance-overlay]` query/getContext/readblock
  three times. Extract the overlay-pixel read used by those three
  assertions into `tests/support.ts`; keep the assertions themselves.

## Phase 5 — Lift A: the seams with a second consumer (M)

Lift rule: one library commit adds the seam + tests + docs; one host
commit migrates the consumers and deletes local code. A lift without a
consumer migration does not land.

### 5.1 `terminalTuiSink` + one zoom-band mapping

Evidence: `app/zoom-terminal/src/page-sink.ts` and
`app/pi-repl/src/tui.ts` carry the same `0.3`/`0.45` band thresholds
and the same click/band adapter. Lift
`terminalTuiSink(renderer, options?)` into `spacegraphjs/terminal`
(beside `TerminalSink`), with optional click-filter suffixes and the
one band mapping. Migrate zoom-terminal and pi-repl; delete both local
`onZoomBand` blocks and the duplicate `rendererEvent` helper.

### 5.2 Renderer hit-area queries

Evidence: `live-node.ts` reaches through
`renderer.getSpaceGraph()?.graph.queryEngine` for `areaIdAt` and
`areaWorldRect`. Add `renderer.hitAreaAt(nodeId, point)` and
`renderer.hitAreaRect(nodeId, areaId)` to `SpaceGraphRenderer`
(`packages/spacegraph-renderer`), with unit tests. Migrate
`frames.ts`/`docked.ts`/`api.ts`; delete `live-node.ts` or reduce it to
one line. This closes a renderer leak, not a lift with a second host.

### 5.3 One chrome colour type and builder

Evidence: `ChromeColors` is declared in `theme.ts` while
`FrameNodeData.colors` and `PlateNodeData.colors` repeat the same
shape. Export a named `ChromeColors` from `spacegraphjs/types`
(derived from the node data types) and `chromeColorsOf(theme)` from
`@spacegraphjs/renderer`. Migrate zoom-terminal's `theme.ts`; keep
`Surface` app-local (it is the app's palette, not the API).

### 5.4 Public API delta

Only these surfaces change in Phase 5; everything else stays
library-internal:

- `spacegraphjs/terminal`: `terminalTuiSink`, `TerminalStyledRow`,
  `TerminalStyledRun`, `coalesceStyledRuns`, the optional
  `TerminalTuiApp.rows()` method and `terminalCellMetrics`. All
  additive.
- `packages/spacegraph-renderer`: `SpaceGraphRenderer.hitAreaAt` and
  `.hitAreaRect` (additive).
- `spacegraphjs/types`: a named `ChromeColors` alias derived from
  `FrameNodeData`/`PlateNodeData` (type-only, additive).
- `@spacegraphjs/renderer`: `chromeColorsOf` (additive).
- No capability flag, no backend method, no package rename.

### 5.5 One cell-metrics helper

Evidence: zoom's `render.ts` `cellWidth`/`cellHeight` and pi-repl's
`tui-render.ts` `gridFor` compute the same `scale × em` and
`scale × leading × em` values. Add `terminalCellMetrics(scale)` (or
`terminalCellWidth`/`terminalCellHeight`) to `spacegraphjs/terminal`
next to `terminalGrid`; migrate both consumers and keep the one-em
source of truth.

## Phase 6 — Lift gates (only when the gate is crossed) (M each)

These are named opportunities, not promised work. Start a gate only
when the second consumer exists in this repo or a user asks for the
API.

| Candidate                | App home                                                   | Destination                                      | Gate                                          |
| ------------------------ | ---------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------- |
| Stage area-press helper  | `src/stage-press.ts` (after 3.1)                           | `@spacegraphjs/renderer` or `spacegraphjs/input` | a second native-frame host                    |
| Docked plate controller  | `src/docked.ts`                                            | `spacegraphjs/terminal/dock`                     | pi-repl feature panel or a second docked host |
| Frame chrome gestures    | `src/frames.ts`                                            | `spacegraphjs/frame-chrome`                      | a second native-window host                   |
| On-screen keyboard       | `src/keyboard.ts`                                          | `spacegraphjs/terminal/keyboard`                 | a second canvas text host                     |
| Transient bars + menubar | `src/bars.ts`, `src/menus.ts`                              | `@spacegraphjs/widgets`                          | pi-repl UI or a second host                   |
| Generic find bar         | `src/find.ts` bar chrome; pi-repl `ui/find.ts`             | `spacegraphjs/ui/find-bar`                       | the two bar shapes converge                   |
| Notes (world + pinned)   | `src/notes.ts`                                             | `spacegraphjs/notes`                             | a second note/annotation host                 |
| Simulated shell + fs     | `src/shell-app.ts`, `src/shell-fs.ts`                      | `spacegraphjs/terminal/sim`                      | a second demo that needs a fake shell         |
| PTY host + client        | `server/pty-host.ts`, `server/origin.ts`, `src/pty-app.ts` | new `@spacegraphjs/terminal-host`                | a second app that needs a local shell         |
| Camera fits              | `src/camera.ts`                                            | none                                             | thin over `renderer.fit`; do not lift         |
| Theme bootstrap key      | `index.html` inline, `chrome-theme.ts`                     | none                                             | must run before the stylesheet; keep inline   |

Rules for every gate:

- No new package for one app. The PTY host is the only candidate that
  is genuinely node-only; a new package must not put `node-pty` into a
  browser bundle.
- A new subpath needs a root `package.json` export entry, a
  `src/<subpath>.ts` barrel, typedoc coverage and a consumer import in
  the same change.
- Do not lift app policy (parking defaults, panel sides, shortcut
  chords) as library defaults; pass them in.
- Keep the browser library free of Node built-ins (`ws`, `node-pty`,
  `node:os`).

## Phase 7 — Polish, docs and shots (S)

- Update `README.md` "How it works" only for moved seams, not for
  internal renames. Keep the controls and themes tables exact.
- Audit the claims the second survey put at risk: the PTY working
  directory (Linux `/proc` today; OSC 7 makes it portable), the minimap
  following a live theme switch, and `?program`/`?args` precedence when
  a saved command exists. Align the code or the doc, not both ways.
- Recapture shots after the palette change (Phase 2.3) and after any
  dock/frame label change; review the seed wall, friendly theme,
  pinned notes and the keyboard satellite. Add a light-theme shot with
  the minimap open once bug 22 is fixed.
- Record the removed line counts and the new hot-path numbers in the
  status log.
- Close this file only when Phase 1–4 are done and the lift register is
  either landed or explicitly re-gated in a new `TODO12.md`.

## Sequencing and effort

```text
0 baseline + measure
  └─ 1 seams
       └─ 2 text internals
            └─ 3 press + field helpers
                 └─ 4 shortcut/capability/test knowledge
                      └─ 5 lift A (sink, hit areas, chrome colours)
                           └─ 6 gates (conditional)
                                └─ 7 polish/docs/shots
```

- Phase 1 precedes everything: the lift work re-uses the seam
  vocabulary and gets cheaper once `main.ts` is small.
- Phase 2 is library-internal and the largest single line win; it goes
  before the lift so the ANSI/palette duplication is gone before a
  second consumer arrives.
- Phase 3 stays app-local until Phase 6; do not lift the press helper
  early.
- Phase 5 has two confirmed consumers for 5.1 (zoom-terminal,
  pi-repl) and a renderer leak for 5.2/5.3; it can start after Phase 1
  without waiting for Phase 4.
- Phase 6 gates run only after their named consumer appears.

Effort: Phase 0 S, Phase 1 M, Phase 2 M, Phase 3 L, Phase 4 M,
Phase 5 M, Phase 6 M each, Phase 7 S.

## Decisions

- **Grouped seams, not one AppContext.** A single object with every
  host method would be the same coupling with a new name. Modules take
  the groups they use (`DefSeam`, `FocusSeam`, …).
- **Canonical palette is xterm's mirror table.** The PTY mirror is the
  real terminal; simulated shells move to it, not the reverse. The
  change is visible and gets shots + a commit-body note.
- **`rows()` is optional.** The existing `cell()` contract stays for
  any app that only implements cells; the bridge falls back to the
  scan. No capability flag: this is a performance seam, not a backend
  feature.
- **Stage press stays app-local until a second native-frame host.**
  Phase 3 dedupes it inside the app; Phase 6 decides promotion.
- **Lift with a consumer or not at all.** The precedent is the
  instrument kit (`src/widgets/instrument-kit.ts`, promoted after Graph
  IDE became the second consumer). The renderer hit-area query is the
  exception: it closes a host reach-through and belongs on the
  renderer regardless.
- **No new package for the PTY host yet.** When a second app needs it,
  create `@spacegraphjs/terminal-host`; never import `node-pty` into a
  browser entrypoint.
- **Measurement before chrome/find optimisation.** TODO10 Phase 4/5
  remain measure-first; Phase 0 supplies the numbers and this plan
  does not change those code paths without a crossed budget.
- **Correctness before caches.** Phase 3 fixes the session leak,
  pointer cancel, IME fallback, minimap theme and legacy-note restore
  before adding the z-order/dock/hover caches. A cache that does not
  move the Phase 0 counter is deleted in the same commit.
- **Per-window chrome sync is not assumed.** A `syncChrome(key)` split
  is a measured optimisation; the current full sync stays until the
  Phase 0 budget says otherwise.
- **The pinned-note press guard gets a test.** A fix without a test is
  not done; the new e2e must fail on the pre-fix code.
- **No retries to mask infra.** The page crash is triaged as a
  suspected leak/resource issue; `retries: 1` is a last resort with a
  recorded reason, not a silent suite setting.

## Standing triggers and deliberate non-goals

Carried from TODO8/TODO9/TODO10:

- **Pinned terminal** — only on a concrete daily-use miss; the pip and
  focus chords remain the answer.
- **PTY find efficiency** — measure; no server-side search unless the
  Phase 0 scan crosses a named budget.
- **Frame chrome sync** — measure; TODO10 Phase 5 stays a measurement
  gate.
- **Mode** — a plain URL asks for the system shell; `?mode=sim` is the
  only simulated mode; a dead host reports a disconnected transport,
  never a simulated substitute.
- **DOM islands** — the IME textarea, find/rename inputs, editable note
  bodies and the SR live region stay the sanctioned set (TODO9 §6); no
  new host measurement enters the app.

Deliberately not now:

- Lifting `frames`, `docked`, `keyboard`, `notes`, `bars` or `menus`
  without a named second consumer.
- A new `@spacegraphjs/terminal-ui` package for one app.
- Auto-upgrading live simulated windows to PTY after a retry.
- A pinned/HUD terminal mirror.
- New renderer contract surface: everything in Phase 2 is
  library-internal and every lift in Phase 5 is host-side API.
- Rewriting Playwright interaction tests as unit tests; keep both
  layers and add unit tests only for pure rules.

## Definition of done (per phase)

Same contract as TODO6 §6 / TODO9 / TODO10:

- `pnpm run check` clean (or the package-scoped equivalent while
  iterating); Playwright green with a behavioural test for new
  behaviour and no brittle timing.
- Shots recaptured and reviewed when at-rest UI changes (palette,
  chrome labels, notes).
- App source at rest smaller; `main.ts` ≤ 420; the register item's
  duplicate is gone, not just moved.
- The status log updated with evidence, line counts and commit hashes.
- A lift lands as two commits (library API + tests/docs; consumer
  migration + host deletion), and the consumer's e2e stays green.
- If this file closes, write `TODO12.md` for remaining triggers rather
  than appending wishes here.

## Next session — remaining triggers

- Phase 0 is landed (numbers in the status log). Re-run `__zt.stats()`
  only when Phase 3.8 or Phase 7 needs fresh numbers.
- Phase 1 batch 1 landed in `dc19875b` (`src/host.ts` + the leaf
  modules). Next is the chrome batch (`docked`, `satellite`,
  `keyboard`, `frames`, `frame-host`, `geometry`, `page-sink`), which
  adds `FocusSeam`, `ChromeSeam` and `SettleSeam` with their first
  consumer; then the interaction batch (`shortcuts`, `pointer`,
  `overlays`, `find`, `bars`, `notes`, `terms`, `api`), then the
  shared `seams` object and the `main.ts` budget. Keep each converted
  module batch a separate commit so a type regression is bisectable.
- The Phase 3 small fixes (session leak, pointer cancel, IME fallback,
  minimap theme, legacy notes) can land as individual commits before
  the Phase 1 seam sweep if a session wants quick wins; they do not
  depend on the seams. The refused-session dispose is done
  (`b55f68b0`).
- The Phase 3 caches wait for the Phase 0 pointer/sync counters; those
  numbers now show no trigger (items 14–17 stay measurement-only), so
  delete a cache that does not move them.
- E2E now runs one worker (4.2 min, `6b877a15`). Do not edit source
  while it runs: Vite reloads every page and the run fails.
- The renderer page crash is still open: `workers: 1` is a measured
  mitigation, and a leak fix is still owed before the suite runs two
  files again.
- Phase 2.3 (palette) is the only expected at-rest visual change;
  recapture shots and note the before/after. Bug 22 adds a light-theme
  minimap shot.
- Do not run the e2e suite on `:5188` while the app is in use: the
  suite owns the port and kills the tab's sockets mid-run.
- `app/zoom-terminal/shots/` is gitignored (the proof captures live
  there); `TODO.daemon.md` at the root is untracked and pre-existing.
