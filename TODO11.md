# TODO11 — Zoom-terminal: cleanup, product track and growth

**Closed 2026-12-13 — continued in `TODO12.md`** (P7's remainder and the
growth register).

Purpose: TODO10 closed shell-first startup, the smaller roots and the
fast loop. This plan has two tracks. **Cleanup** finishes the duplicate
register from the 2026-12-12 survey where it still pays. **Product**
turns the app into a daily driver: sessions that survive a reload,
workspace documents, a command palette, profiles, annotations, layout
craft, and finally a desktop shell. A **growth** section says how the
same card contract reaches review, agent and nested-space walls through
the SpaceGraph packages and the zooming-UI methodology.

The app stays the reference consumer; the library gains only what a
second consumer or a renderer gap justifies. Cleanup phases 0–7 keep
their numbers; the product track is P0–P7.

Read `TODO9.md` §1/§2/§6/§7 for the principles, architecture map, DOM
island register and decision register; `TODO10.md` §Status log for the
startup/loop baseline. Judge against the same five words (usable,
useful, flexible, reliable, beautiful).

```sh
# app/zoom-terminal/
pnpm run dev            # pty host + vite
pnpm run typecheck
pnpm run test:e2e       # 75 tests, 8 spec files (~4.2 min, one worker)
pnpm run shot
pnpm run render-bench

# repo root
pnpm exec vitest run app/zoom-terminal/tests   # 56 tests, 14 files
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
- A second survey (below) adds items 14–38: hot-path allocations,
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

## Design after the 2026-12-12 pass

The plan is one design, not a backlog. Four primitives carry every
feature, and one surface rule keeps the UI coherent.

| Primitive            | Owner    | Holds                                    | Consumers                           |
| -------------------- | -------- | ---------------------------------------- | ----------------------------------- |
| **Workspace**        | app      | terms, notes, camera, profiles, theme    | layout, notes, profiles, export     |
| **Session** registry | PTY host | id → pty, mirror, scrollback, title, cwd | every window, reattach, stats       |
| **Command** table    | app      | id, label, keys, run, when               | router, help, README check, palette |
| **Projection**       | app      | one `RenderModel` per document           | windows, notes, guides, satellites  |

**One command palette.** Command palette, window switcher, unread
digest, global find and jump are one overlay with prefixes (`>`
commands, `@` windows, `#` notes, `?` text in all windows). One muscle
memory, three UIs removed.

**Surface rule.** World things live in the world (windows, notes,
guides, labels). Chrome carries state (frames, pips, minimap). Text
entry lives in sanctioned DOM islands (find, rename, palette, IME,
SR). The menubar holds discovery and rare actions. A new feature picks
its surface before its design.

### Data model

- `TermDef` gains `sessionId?` and `profileId?`; `SavedTerm` gains
  `sessionId?`.
- `Workspace` = `{name, terms, notes, camera, profiles}` in one storage
  entry plus an index; `?workspace=<slug>`; export strips `sessionId`.
  No version field, no migration, no key suffix.
- `Annotation` (notes) = `{id, target, body, data}` using the generic
  `overlays/annotations` contract; `target` is the window key; `data`
  keeps placement, pin and read-only.
- `Command` = `{id, label, keys, chord, run, when?}` where `keys` is the
  display chord and `chord` the match; the router, help card, README
  guard and palette all derive from it.
- `Session` = host-side `{id, pty, mirror, rev, title, cwd, clients,
detachedAt}`; the page holds only the id and a client adapter.

### Session lifetime

`dispose` means the user closed the window (kill). Socket close means
the page went away (detach). The host keeps a detached session for
`ZOOM_TERMINAL_SESSION_TTL` (default 10 min, cap 8) and replays the
mirror on attach. One client per session; a second tab detaches the
first with a notice. `sever` is a detach; `reconnect` reattaches. A
failed attach launches the saved command fresh and reports
`session lost`. The suite sets the TTL to 0 and asserts `/pty-stats`
reports zero live sessions after each spec.

### Growth in one line

The app is a **card host**, not a terminal app: the terminal is its
first card kind, notes the second. A card kind declares its LOD
(dot = state, glyph = label + badge, card = live surface), its world
size, its hit areas, its persistence schema and its commands. That is
what lets the same wall become a review wall, an agent wall or a
nested project wall without a second architecture. See the growth
section after the product track.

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

**2026-12-12 — plan reshaped into cleanup, product and growth.** No
code. Records the four primitives, the one-palette consolidation, the
session-lifetime split (`dispose` = kill, socket close = detach), the
palette prefixes and the card-kind contract; reorders the sessions and
folds the remaining seam batches into the product modules. Landed in
`b51a04b0`.

**2026-12-12 — P0 landed: one session registry, reattach and the zero-session suite.**
`b5bbbde0` moves the PTY host behind `server/sessions.ts`: one unguessable
id per shell with its node-pty, mirror, retained scrollback, title and cwd,
the one attached client and the push loop. `server/pty-host.ts` is now only
the loopback HTTP + WebSocket front (113 lines, from 315), and
`src/pty-protocol.ts` is the wire both sides share. A socket close
detaches, `kill` ends, `ZOOM_TERMINAL_SESSION_TTL` (default 10 min) and
`ZOOM_TERMINAL_MAX_DETACHED` (8) retire idle sessions, and `/pty-stats`
reports `{sessions, detached, clients, shells}`.

- Client: `pty-app` reattaches on load (the host session id lives beside
  the layout in `zoom-terminal:sessions`), releases with `detach` (typing
  reattaches; the shell keeps running), relaunches with a `session lost`
  status when the host no longer knows the id, and ignores an `attached`
  reply or a screen frame already in flight when the release was asked
  for. A second client takes a session over: the first is told, cut, and
  keeps its last screen. `sever` is now a detach, and the persistence
  spec pins that; `?program` starts a new shell instead of reattaching a
  saved session (item 26 evidence).
- `a1f7d4a9` reads a prompt's own cwd report (OSC 7) and skips the
  `/proc` read while it has one (item 18's portable half: a shell with
  integration reports its cwd, a bare one still pays one syscall per
  push). The pure session rules (which idle session a sweep retires, the
  OSC 7 parse) live in `server/session-rules.ts`.
- App source: 42 files / 7,034 lines (39 / 6,668 at `0ef7c41e`);
  `main.ts` 532; server 588 lines across 4 files. The `main.ts ≤ 500`
  budget still belongs to P2, not to this phase.
- Unit: 61/61 in 15 files, 3.1 s (`tests/session-rules.test.ts` pins the
  reaper and the OSC 7 parse). E2E: 79/79 at one worker in 7.9 min at
  `b5bbbde0` and 7.7 min at `a1f7d4a9`, with no `Page crashed` in either.
  Root `pnpm run check` clean.
- The suite boots the host with `ZOOM_TERMINAL_SESSION_TTL=2500` and
  `tests/support.ts` closes the page, then polls `/pty-stats` to zero
  sessions after every spec. `tests/attach.spec.ts` pins reload reattach
  (same id and mirrored line), detach/reattach, the TTL relaunch with the
  `session lost` status, and the takeover notice. The init script clears
  `localStorage` once per browser context now, so a second tab (or a
  reload) keeps the layout a test saved.
- Deviation from "the suite sets TTL=0": a zero TTL retires a session on
  detach, which would break the reload reattach this phase exists for. A
  short window keeps both the leak assertion and the reload spec; TTL=0
  stays supported by the host and is covered by the reaper test.
- `README.md` (+`e80a8cf8`) names the registry, the front, the wire, the
  rules and `/pty-stats`; its transport paragraph now says reload
  reattaches, a tab close detaches, a second tab takes over, and a
  retired session relaunches with `session lost`.
- Crash triage (item 28) is not closed: the full suite ran 79/79 at one
  worker with no `Page crashed`, matching the earlier evidence that the
  crash follows parallel load (two workers, a different test each time).
  No `--disable-gpu` run is conclusive at this test volume, so the cause
  is still open; `workers: 1` stays and the next slot is a run with
  `--disable-gpu` plus per-worker servers and RSS/fd/child counts.

**2026-12-12 — P1 landed: one workspace document, its walls and its camera.**
`src/workspace.ts` (568 lines) is the one document: the windows,
the notes, the camera, the theme and the profiles, keyed by a slug, with
an index that names every wall and which one is current. `layout.ts` keeps
the live window shapes, the seed wall and the round-trip mapping (124
lines, from 295); `notes.ts` mounts the saved note layer and saves through
the document (382, from 425); `chrome-theme.ts` writes the theme into it;
`boot.ts` restores the camera.

- No version and no migration (decision after `e39f8525`): the document
  has no `v` field, the keys carry no suffix, and another build's keys are
  ignored. A first run seeds Welcome, a wall with no document starts from
  the seed wall, and a stored grid/scale clamps to the interactive bounds
  at the load boundary (24–180 columns, 8–60 rows, 0.55–1.9) as corrupt
  input handling, not a compatibility path. Item 23 is dropped; item 24 is
  boundary validation only.
- `?workspace=<name or slug>` selects a saved wall and makes it current;
  an unknown name keeps the current wall and reports it. The Workspace
  menu's trigger carries the wall's name: save as (a free slug; the copy
  drops session ids), switch to, reset to the seed Welcome, export JSON
  (no session ids: they are machine-local) and import JSON (a new wall).
  Save-as, switch, reset and import reload once, so the wall boots exactly
  as saved.
- A second tab writes the same wall: last write wins, and the other tab's
  menubar reports `workspace changed in another tab` until it reloads.
  Notes ids are per wall, because they live in its document.
- The camera restores as fit + stored view, and only after that does boot
  listen for `viewportChange`. The fit anchors the renderer's zoom range,
  so a stored normalized zoom maps back exactly; a plain fly before the
  fit landed at half scale, and a listener registered earlier saved the
  pre-fit default as a camera (both caught by `visual.spec.ts:65`,
  `visual.spec.ts:271` and `notes.spec.ts:114`).
- App source: 44 files / 7,594 lines (42 / 7,034 at P0); `main.ts` 566
  (532 at P0: the menu mount and the boot report).
  The `main.ts ≤ 500` budget still belongs to P2's one `seams` object.
- Unit: 72/72 in 16 files (`tests/workspace.test.ts` pins the seed wall,
  the ignored older keys, the index, save-as, switch, the URL select,
  export/import and the camera debounce). E2E: 83/83 at one worker in
  8.5 min, no `Page crashed`; `tests/workspace.spec.ts` pins save-as,
  switch, the URL boot, the export round trip, the camera restore, the
  second-tab notice and the reset.
- TODO11 items closed: 24 (boundary clamp). Item 23 is dropped, not
  landed: with no backward compatibility there is no legacy note shape to
  seed over. Item 22 (minimap background on a live theme switch) is still
  open, as are the other Phase 3.7/3.8 items.

**2026-12-12 — P2 batch 1 landed: one command table drives the router and the help card.**
`src/commands.ts` (371 lines) is the one command source: 22 entries
(`id`, `label`, `keys`, `chord`, `run`), covering the 20 Ctrl+Shift
chords plus palette-only copy-cwd/copy-note. `commandAt(commands, stroke)`
does the matching in one place (layout key, physical `Equal`/`Minus`/
`Slash`, `Digit1-9` with its focus index, arrows); `createCommands`
binds the host once; `helpRows()` builds the card from the table.

- `shortcuts.ts` is now routing only (178 lines, from 303): click
  focus, keydown/keyup, paste, the editable/bar/mirror guards. `bars.ts`
  drops `SHORTCUT_HELP` and fills the card from `helpRows()` (103,
  from 132). The chord special cases and the two action maps are gone.
- The README guard (`tests/commands.test.ts`, 6 tests) reads the
  `## Controls` table and fails both ways: every command key appears in
  it, and no Ctrl+Shift row names an unknown chord. It caught six chord
  rows the README never listed (`0`, `G`, `1-9`, `←`, `→`, `U`); the
  table now names them, and the font/cycle rows split per command.
- The card grows from one `font size` row to grow/shrink and from one
  `cycle focus` row to previous/next; the gesture rows stay as they were.
- Unit: 78/78 in 17 files, 2.5 s. `input.spec.ts` 14/14 green, including
  the help card and the chord router. Full e2e: 83/83 at one worker in
  8.2 min, no `Page crashed`.
- App source: 45 files / 7,811 lines (44 / 7,594 at P1); `main.ts` 566.
  The `main.ts ≤ 500` budget, one `seams` object and the palette are
  P2 batch 2, not this commit.
- Remaining P2 work (batch 2 landed separately): the one `seams` object
  in `main.ts`. `when` is deferred: a command without a focused window
  still runs and reports through `status`, so no row needs disabling yet.

**2026-12-13 — P2 batch 2 landed: the palette over the one command table.**
`src/palette.ts` (255 lines) is one overlay over the same `entries`:
`>` commands, `@` windows (cwd, unread, last line), `#` world notes
(first line plus the rest) and `?` text in all windows (sequential per
window, 30-row cap). `parseInput`/`fuzzyScore` are pure; rows render
into one listbox with `aria-activedescendant`, one focus trap, arrows,
Enter, Esc and a click-outside close.

- Chord: `Ctrl+Shift+Space` is one more entry in `commands.ts`; the help
  card and the README controls row derive from it. `shortcuts.ts` ignores
  `#palette` for click, keydown, keyup and paste, so the overlay owns
  its own keys.
- One creation point: `main.ts` builds `createCommands` after `bars` and
  passes it to `shortcuts` (whose host is now routing only: 193 lines) and
  to `palette`; the palette's forward seam lets the table's `palette`
  command open it. `camera.fitNote(key)` frames a note's graph node.
- `#` lists world notes only: pinned notes are always visible HUD
  widgets, so jumping to one has no world target. Notes remain a later
  generic annotation model (P4).
- Unit: 83/83 in 18 files (`tests/palette.test.ts` pins the prefixes
  and the fuzzy order). `tests/palette.spec.ts` 4/4 green: command →
  rename bar, `@` jump and fit, `?` across the wall, and the focus trap.
- App source: 46 files / 8,129 lines (45 / 7,811 at batch 1);
  `main.ts` 599 (566 at batch 1: the command mount and the palette
  mount).
- Remaining P2 work: the one `seams` object in `main.ts`, target ≤500.
  `when` stays deferred: a command without a focused window still runs
  and reports through `status`, so no row needs disabling yet.
- Full e2e: 87/87 at one worker in 8.7 min, no `Page crashed`.

**2026-12-13 — P2 batch 3 landed: one seam object in `main.ts`.**
`main.ts` builds one `seams` object (15 fields: `defs`, `defOf`,
`focusedKey`, `setFocused`, `status`, `space`, `reproject`, `fitAll`,
`fitTerminal`, `fitPanel`, `fitNote`, `settled`, `saveLayout`,
`relayout`) and every mount spreads it beside its own config.

- Net: `main.ts` 599 → 578 (−21). The target ≤500 is **not met**: the
  remaining 78 lines are module config (elements, action closures,
  per-module callbacks), not repeated seams. The survey's ~300 net
  assumed all 20 host types would convert; only the seam slice moved.
- The early seam object uses arrows for later bindings (`camera`,
  `settleLayout`), so it can sit before `terms` and serve every mount;
  `createTerms` and the palette spread it too.
- App source: 46 files / 8,108 lines (`main.ts` 578). No new module.
- Unit 83/83; root typecheck clean. First full e2e after the seams:
  86/87 in 8.3 min. `persistence.spec.ts:91` failed its
  `waitForTimeout(1000)` before python3 printed; the same test passed
  isolated in 9.7 s. Hardened that test to poll `>>>` (5 s) before and
  after duplicate/reload, so the fixed wait no longer gates a slower
  spawn. `persistence.spec.ts` 6/6 green; full suite 87/87 in 8.3 min.
- Carried: the `main.ts ≤500` budget now needs host config to move
  into modules (P4/P5), not another main-only spread. Record the next
  measurement there before promising the number.

**2026-12-13 — P3 landed: profiles, restart and one duplicate projection.**
`layout.ts` gains `profileOf(def)` and `duplicateSettingsOf(source, key,
title)`: one projection of a window's launch settings. Duplicate uses it
(no local field list), restart uses it, and a saved profile is the same
projection without a key or banner.

- `workspace.ts` gains `Profile` and `profilesOf` sanitization (bad
  title/grid drops an entry; grid/scale clamp at the load boundary).
  Profiles ride in the workspace document, so they survive reloads and
  travel with a wall copy/export.
- `src/profiles.ts` (119 lines): save the focused window under its
  title (same title replaces), list profiles in `#profilebar`, launch on
  click, restart the focused window in place. Terminal menu gains
  “Save as profile”, “New from profile” and “Restart focused”.
- `terms.ts`: `createFromProfile` spawns a fresh window from the
  projection; `restartTerminal` drops the session without capturing it,
  then relaunches with the same key, title, placement and titleCustom
  and a fresh shell; `removeTerminal` takes a `capture` flag.
- Unit: 86/86 in 19 files (`tests/profiles.test.ts` pins the
  projection and the resets). `tests/profiles.spec.ts` 2/2 green:
  save → reload → new from profile, and restart in place.
- App source: 47 files / 8,357 lines; `main.ts` 594 (578 before the
  profile mount and the three menu items).
- README gains a Profiles section and the Terminal menu row.
- Full e2e: 89/89 at one worker in 8.3 min, no `Page crashed`.

**2026-12-13 — P4 landed (`de8ca8d6`): annotations, glyph labels and a live minimap backdrop.**
`workspace.ts` `Note` is now the annotation shape: `{id, target, body,
data}`; `data` keeps `pinned`, the box, and the window-relative
`anchor`. The sanitizer keeps a note whose id is usable, defaults one
bad placement field, drops duplicate ids, and `setNotes` writes the
layer as-is (no field-by-field copy).

- `notes.ts`: `⚓` toggles the anchor to the window under the note's
  box; `syncAnchors` follows that window on every projection, frees an
  orphan where it was last seen, and a drag breaks the anchor at the
  new spot. `Ctrl+Enter` sends the selection, else the last non-empty
  line, to the anchored session (world and pinned notes).
- `frames.ts`: dot band draws nothing; glyph band draws a short title
  and the unread/busy dot with no buttons; the note head gains the
  `⚓` action. `page-sink.ts` exports the one `zoomBand`; `main.ts`
  re-syncs chrome only when the band crosses.
- `theme.ts`: `minimapBackground()` reads the live `THEME` and
  `onThemeChange` notifies after `applyTheme`; `MinimapPlugin` gains
  `setBackground` and a per-pass `markers` overlay (unread window
  centres in `main.ts`).
- Unit: 89/89 in 19 files; app typecheck clean. Targeted e2e:
  `notes.spec.ts` 5/5 (new anchor + send path), `workspace.spec.ts`
  5/5. Shots: `01b-glyph-band.png` captured at 0.35 zoom (the heads
  show short titles and the logs unread dot, no buttons).
- App source: 47 files / 8,632 lines; `main.ts` 623 (+29: boot seams
  and the band listener); `notes.ts` 541 (+116).
- Remaining from the P4 gate: chrome sync at 25 windows
  (`__zt.stats`), the light-theme minimap shot, and item 21 (hide a
  missing IME anchor). Item 22 is closed by this commit.

**2026-12-13 — P5 landed: snap, layout undo and the camera stack.**
`src/snap.ts` (106 lines): pure `snapTo(rect, others, {x, y})` pulls
a box to another box's edges and centres within 8 screen pixels
(converted through `pxPerUnit`) and returns the guide lines; `Alt`
skips the pull and `guideQuads` paints one screen pixel wide beside
the selection. Windows and notes are both targets; 6 unit tests, and
the frame gesture sets the guides live.
`src/history.ts` (58 lines): snapshot undo/redo with a 50-state cap
and a layout signature that drops a no-op commit. `saveLayout`
commits after a completed gesture; notes commit add/remove/pin/anchor
through `onNoteLayout`. A snapshot carries windows (`savedTermOf`),
notes and focus; restore applies placement, grid, font, parking and
notes and relaunches missing windows (`terms.restoreLayout`), with
sim scrollback restored and PTY fresh. 4 unit tests.
Camera: `remember` before a dive or palette jump (20-frame stack);
`back` flies to the last frame; `F`/`Shift+F` fit the last window or
the wall; `Backspace` goes back. They apply after `Esc` releases the
keyboard. `Ctrl+Z`/`Ctrl+Shift+Z` undo/redo there; with no redo
pending, `Ctrl+Shift+Z` still reopens, so the P0 chord keeps working.
The four actions are palette commands; capabilities add `snap`,
`undo`, `redo` and `back`.

- Follow-up fix (`78e092cb`): P4 dropped the whole frame below 0.45
  zoom and trimmed glyph heads to a title+dot, so the per-window
  menubar vanished with no hit areas left to hover or click. Every
  band now emits the frame: glyph keeps the short title with full
  actions, dot keeps a hidden head that hover/focus reveals, and a
  spec closes a window at 0.2 zoom.
- Unit: 99/99 in 21 files; root `pnpm run check` clean.
- Full e2e: 94/94 at one worker in 9.1 min, exit 0, no `Page crashed`.
  The new specs cover snap align + undo/redo, note undo, dive/back and
  the 0.2-zoom head; `persistence.spec` stays 6/6.
- App source: 49 files / 9,184 lines; `main.ts` 803 (+180: history
  capture/signature/restore, camera-mode keys, note layout seam).
- Deviation: `overlays/manual-positions` tracks node positions only
  and cannot undo existence, so layout undo snapshots the document.
  A restored close relaunches (sim scrollback, PTY fresh) and leaves
  its closed-stack entry; a pinned note's screen box is not restored
  (the widget owns it). The main budget moves to P6 as recorded.
- Commits: snap `76825871`, head fix `78e092cb`, undo/camera
  `607289ad`, camera-key guard `c67db361`.

**2026-12-13 — P6 landed in `1b8fa9b5`: hidden-tab notices, an a11y pass and item 21.**
`src/notify.ts` is the View → Notifications toggle: one permission ask,
one coalesced notice (`tag: 'zoom-terminal'`) for unread windows while
`document.hidden`, never the focused one, persisted as
`zoom-terminal:notify`; a stored on follows a browser denial down.
`focus.markOutput` announces `<title> has new output` to `#a11y-live`
without rewriting the menubar hint, and the live region is
`aria-atomic`. The palette toggles `aria-expanded` on open/close, so its
listbox/combobox state follows the overlay; `overlays.placeIme` hides the
anchor (`-40px`) when a focused def has no projected rect (item 21). The
zoom-band chrome sync moved from `main.ts` into `frame-host.ts`, beside
the frames it syncs. The capability list gains `notifications`.

- Global find was already the palette's `?` prefix (P2 batch 2); P6
  only pins its a11y attributes and keyboard path.
- Unit: 99/99 in 21 files. Full e2e: 97/97 at one worker in 9.1 min,
  no `Page crashed`. `tests/a11y.spec.ts` (3) pins the live mirror and
  the unread announcement, the palette listbox/`aria-expanded` state and
  the stubbed hidden-tab notice (one ask, one notice, none while the tab
  is visible); `attach.spec` now asserts the live region hears
  `session lost`.
- App source: 50 files / 9,324 lines; `main.ts` 810 (803 at P5: the
  notices mount, the announce seam and the capability; the band
  listener left). The `main.ts ≤500` budget is still not met: the
  remaining lines are module callbacks, not repeated seams.
- Remaining from P4's gate: chrome sync at 25 windows (`__zt.stats`)
  and the light-theme minimap shot; both wait for Phase 7.

**2026-12-13 — P7 batch 1 landed in `fcf146c4`: one host URL and a launch token.**
`src/pty-endpoint.ts` (51 lines): `?host=` takes `host[:port]` or a full
`ws`/`https` URL (its path is kept), and the default stays the dev proxy;
`?token=` rides the WebSocket handshake as the `zt`-then-token
subprotocol and the health `Authorization` header. `server/pty-host.ts`
binds `ZOOM_TERMINAL_PTY_HOST` (127.0.0.1 by default) and, with
`ZOOM_TERMINAL_PTY_TOKEN`, gates the handshake and health/stats (401
without it) and accepts its page's origin; without a token the
local-origin rule stays. `server/session-rules.ts` gains
`handshakeToken`/`bearerToken`.

- Unit: 108/108 in 22 files (`tests/pty-endpoint.test.ts`; token cases
  in `tests/session-rules.test.ts`). `tests/sidecar.spec.ts` spawns a
  second host on 5191 with a token and a fresh browser context: health
  answers 401 without it, a tokenless WebSocket is refused, and the page
  types `SIDECAR_MARKER` over the token handshake.
- Full e2e: 98/98 at one worker in 9.5 min, no `Page crashed`.
- App source: 51 files / 9,382 lines; server 647 across 4 files;
  `main.ts` 810. P7 batch 1 added no `main.ts` line.
- Remaining P7: the Tauri/PWA shell (hotkey summon, native
  notifications, tray, a workspace per window) and its shell smoke. No
  new package for one app; `node-pty` still never enters the browser
  entrypoint.
- Deviation: a `?host=` without `?token=` still dials the sidecar, but a
  token-protected host refuses the browser origin it does not know. The
  token is required beyond loopback, and the README says so.

**2026-12-13 — Phase 7 pass in `7f99f5f9`: square chrome, README audit and the light minimap shot.**
`setPressed` now covers `menuitemradio` (item 25), and `chrome-theme.ts`
paints its checks through it. The app's rounded chrome is gone: the
friendly 7/12px radii, the mode pill and the note radius (`0`) no longer
round a border, and docked plates set `radius: 0`. The README records the
`?program`/`?args` precedence and the live minimap backdrop.
`scripts/shot.ts` captures `13-minimap-light.png` with `prefers-color-scheme:
light`, friendly and the minimap on, and asserts that state; the capture
shows square cards and the light map backdrop. Unit 108/108; full e2e
98/98 at one worker in 8.6 min, no `Page crashed`; the shot run is
clean. P4's light-theme minimap shot is closed; the 25-window chrome
sync is still owed.

**2026-12-13 — P7 batch 2 landed in `bd08ea21`: the installable shell, its summon and its cache.**
`public/manifest.webmanifest` names the app, its square icons and
`display: standalone`; its shortcuts (`>` commands, `@` windows, `?` find)
and its `web+zt` protocol handler summon the palette with a query.
`scripts/icon.ts` writes `icon-192.png`, `icon-512.png` and a padded
maskable `icon-512-maskable.png` through `node:zlib`, so no image package
enters the app. `src/shell-pwa.ts` (115 lines) registers `public/sw.js`,
captures the browser's install prompt behind **View → Install app**, and
reads the summon from `?palette=`/`?summon` or Chrome's launch queue; the
launch is spent once (`history.replaceState`), and `shell.ready()`
consumes it after the boot. `sw.js` (32 lines) caches network-first, so a
dev edit is never stale, and never caches `/pty`. `palette.open(query)`
types the summon's query. `api.ts` capabilities gain `install` and
`summon`; the README gains the "Installed shell" section and the menubar
row.

- Unit: 110/110 in 23 files (`tests/shell-pwa.test.ts`, the summon
  parse). Full e2e: 102/102 at one worker in 9.3 min, no `Page crashed`;
  `tests/shell.spec.ts` (4) pins the manifest, its three icons and the
  theme colour, the shortcut summon and its spent URL, the affordance's
  status report, and the offline boot from the cache.
- App source: 52 files / 9,509 lines; `main.ts` 819 (+9: the import, the
  mount and `shell.ready()`).
- Deviation: a browser install has no tray and no OS-wide hotkey, so the
  manifest shortcuts, the protocol handler and the URL are its summon. A
  workspace per window is still open: every window shares one wall.
- Shots unchanged: the new item sits in a closed pulldown and the icons
  never appear on the wall.

**2026-12-13 — kept cleanup landed in `7413d300`: the browser shim moved, the theme key guarded.**
`app/pi-repl/src/node-fs-shim.ts` moved to `app/pi-kit/src/node-fs-shim.ts`
(#32): both Vite configs (pi-repl and zoom-terminal) alias `node:fs` to
it, so neither app reaches into another; `tui` 0.3.0 imports `node:fs`
only in its CLI entrypoints, so nothing calls the shim at boot.
`workspace.ts` exports `THEME_HINT`, and `tests/theme.test.ts` reads
`index.html`: the inline boot script's two `localStorage` keys must both
equal it, and the script must sit before the stylesheet (#36). #31 is
closed as stale: the app has declared `@spacegraphjs/shared` since
`3e4b346f`.

- Unit: 111/111 in 23 files. The app typechecks (pi-kit, pi-repl,
  zoom-terminal) and root `pnpm run check` are clean;
  `tests/boot.spec.ts` 8/8 at one worker.
- App source: 52 files / 9,509 lines, unchanged: the move carries the
  shim's 5 lines from pi-repl to pi-kit and the guard adds 8 test lines.
- Commits: shim `7413d300`, theme-key guard `9f32f37b`.

**2026-12-13 — the chrome-sync gate closed in `506576c1`: 25 windows stay under budget.**
`scripts/chrome-bench.ts` (and `run chrome-bench`) reads
`__zt.stats().syncChrome` on a quiet `?mode=sim` wall after a 3 s
settle at 1, 9, 17 and 25 windows: 2 syncs at 1.35 ms, 2 at 1.85 ms,
2 at 2.35 ms and 4 at 2.63 ms. The 4 ms budget holds with the glyph
and dot bands and the install row in place, so the full sync stays (item
16 and the P4 Phase 7 gate close). The bench exits non-zero above the
budget, so a chrome change that crosses it fails loudly instead of
waiting for a survey.

- The meter stays: these numbers, not a new cache, are the reason the
  full sync remains.

**2026-12-13 — this file closes.** Cleanup: #32 (the shared browser
shim) and #36 (the theme-key guard) landed; #31 was stale; #30 closes as
not extractable (only `toDataURL` is shared, and a module would add a
round trip per read); #37/#38 wait for their test files and #27 waits
for a flake. Phase 7: the README audit, the light minimap shot, item 25,
the square chrome, the PWA shell, its smoke and the chrome gate are all
landed. `TODO12.md` carries P7's remainder (a workspace per window, the
gated Tauri shell) and the growth register.

- The register below stays as the survey record; do not re-open its
  landed rows.

## Work register (remaining, ranked)

Line estimates are from the 2026-12-12 survey; each phase re-measures
before landing. "Net" is host-app lines removed, not library lines
added.

| #   | Work                                                                          | Current locations                                                       |  Net | Risk                             | Phase |
| --- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---: | -------------------------------- | ----- |
| 1   | One seam vocabulary instead of 20 host types + `main.ts` literals             | `src/*.ts` host types; `main.ts` mounts                                 | ~300 | type-only, mechanical            | 1     |
| 2   | One styled-row coalescer + optional `rows()` on `TerminalTuiApp`              | `src/terminal/mirror.ts` 84–197; `tui.ts` 119–191; `pty-app.ts` 176–204 | ~120 | PTY screen parity, hot path      | 2     |
| 3   | One match-markup helper                                                       | `render.ts` 175–220; `tui.ts` 264–324                                   |  ~50 | escaping/markup parity           | 2     |
| 4   | One ANSI palette; xterm base 16 as canonical                                  | `mirror.ts` 84–113; `tui.ts` 198–229                                    |  ~65 | visible sim colours              | 2     |
| 5   | One find scanner (or one hit generator)                                       | `text.ts` 221–240; `console.ts` 152–200                                 |  ~30 | review only if it grows          | 2     |
| 6   | One stage area-press pipeline                                                 | `docked.ts` 172–253; `frames.ts` 189–266                                |  ~80 | press/click double-fire, parking | 3     |
| 7   | ~~One duplicate-settings projection~~ (landed, P3)                            | `layout.ts` `duplicateSettingsOf`; duplicate and restart use it         |    — | landed                           | 3     |
| 8   | One restore rule (`sim` restores, PTY no-op)                                  | `initial-defs.ts` 38–42; `terms.ts` 202–205                             |   ~8 | none                             | 3     |
| 9   | ~~One shortcut table for router + help card (+ README)~~ (landed, P2 batch 1) | `src/commands.ts` drives `shortcuts.ts` and `bars.ts`                   |    — | landed                           | 4     |
| 10  | Capability parity test (or derived list)                                      | `api.ts` 47–105                                                         |   ~5 | capability contract              | 4     |
| 11  | One test point helper                                                         | `tests/support.ts` 145–152, 166–182, 222–231                            |  ~20 | test-only                        | 4     |
| 12  | Local only: delete `shots/debug-raise.ts` (broken import, gitignored)         | `app/zoom-terminal/shots/`                                              |    — | none, not committable            | 0     |
| 13  | Measure chrome sync and PTY find; implement only when a budget is crossed     | `frames.ts` `syncChrome`; `pty-app.ts` `requestHistory`                 |    — | measurement                      | 0/6   |

Already landed and not to be re-opened: sim cwd, note stacking,
DOM-chrome press guard, `screenBox` projection reuse, single layout
per projection, focus feedback, type-only imports, source typecheck,
debug-log removal, refused-session dispose (`b55f68b0`, item 19),
one command table (`src/commands.ts`, P2 batch 1, item 9), live
minimap theme (P4, item 22), annotations with anchor and send line
(P4).

## Second survey (2026-12-12)

A second pass over the same tree found hot-path allocations, five
small correctness gaps, test/CI drift and two more liftable seams.
They are additions to the register above (new ids start at 14); none
re-opens an item already landed.

| #   | Work                                                                             | Evidence                                                                 | Kind      | Risk                              | Phase |
| --- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------- | --------------------------------- | ----- |
| 14  | Cache the topmost window order by a z signature                                  | `geometry.ts` `defAt`/`defsDesc`; `pointer.ts` calls it on every move    | perf      | measure, order must follow raises | 3     |
| 15  | Remember docked plates once per projection, not in `nodes()` and `edges()`       | `docked.ts` `remember` called twice per projection per dock              | perf      | none                              | 3     |
| 16  | Per-window frame chrome sync (or a cheaper spec signature)                       | `frames.ts` `syncChrome`; `focus.ts` calls it on every screen push       | perf      | measure first (TODO10 P5)         | 0/6   |
| 17  | Coalesce hover-link checks to one rAF                                            | `pointer.ts` scans the snapshot on every raw `pointermove`               | perf      | hover must stay current           | 3     |
| 18  | Throttle the PTY cwd `readlink`; add OSC 7 fallback                              | `server/pty-host.ts` `push` reads `/proc/<pid>/cwd` every 16ms           | perf/port | Linux-only today                  | 3     |
| 19  | Dispose a session the space refuses                                              | `terms.ts` `launch`: no `space` or `addTerminal` false leaks the session | bug       | test the refusal path             | 3     |
| 20  | Reset drag/selection on `pointercancel`                                          | `pointer.ts` has no cancel cleanup; frames/docked/keyboard do            | bug       | selection state                   | 3     |
| 21  | Hide the IME anchor when its rect is missing                                     | `overlays.ts` `placeIme` returns and leaves the old caret position       | bug       | IME popup                         | 3     |
| 22  | ~~Update the minimap background on a live theme switch~~ (landed, P4)            | `theme.ts` `onThemeChange`; `MinimapPlugin.setBackground`                | bug       | closed                            | 3     |
| 23  | Seed the welcome note when a legacy save sanitizes empty (dropped)               | no legacy shape exists: no migration, no v1 notes                        | —         | closed as unnecessary             | —     |
| 24  | Saved-layout vs interactive scale/grid bounds (landed in P1)                     | `workspace.ts` clamps a stored grid/scale as corrupt input               | decision  | closed                            | 3     |
| 25  | Generalize `setPressed` to `menuitemradio`; use it for the theme menu            | `util.ts` `setPressed`; `chrome-theme.ts` paints checks by hand          | cleanup   | aria only                         | 4     |
| 26  | Document URL `?program`/`?args` vs a saved command                               | `initial-defs.ts` applies them only when the saved entry has none        | docs      | surprising precedence             | 7     |
| 27  | Replace observable fixed waits in e2e                                            | 155 in `tests/*.spec.ts` plus 2 in support helpers (=157)                | test      | keep gesture settle waits         | 4     |
| 28  | Triage the full-run `satellites.spec` page crash                                 | 74/75 green, 1 `Page crashed`, isolated rerun 8/8                        | test      | CI stability                      | 0     |
| 29  | Add a pinned-note-over-frame regression test                                     | `0ef7c41e` guard has no e2e pin                                          | test      | overlap case                      | 3     |
| 30  | Extract the tracked GL readback helper                                           | `scripts/shot.ts` `snap`; `tests/support.ts` `paintedIn`                 | ~30       | browser-side evaluate             | 4     |
| 31  | ~~Declare `@spacegraphjs/shared` in the app package~~ (closed: since `3e4b346f`) | `src/theme.ts` imports `shared/tokens`; `package.json` omits it          | packaging | pnpm lockfile                     | 4     |
| 32  | ~~Move `node:fs` shim from pi-repl to pi-kit~~ (landed)                          | `vite.config.ts` imports `../pi-repl/src/node-fs-shim.ts`                | ~10       | two Vite configs                  | 4     |
| 33  | Audit README claims (cwd, minimap theme, URL program)                            | `README.md`; PTY cwd is `/proc`-only; minimap theme now bug 22           | docs      | trust                             | 7     |
| 34  | Lift `terminalCellMetrics`                                                       | `render.ts` `cellWidth`/`cellHeight`; pi-repl `tui-render.ts` `gridFor`  | ~10 host  | second consumer                   | 5     |
| 35  | Lift a generic find bar (bar chrome, keys, count/step hooks)                     | `find.ts` bar wiring; pi-repl `ui/find.ts`                               | ~30 host  | two hosts, design needed          | 5/6   |
| 36  | ~~Guard the duplicated theme bootstrap key~~ (landed)                            | `index.html` inline script; `workspace.ts` `THEME_HINT`                  | check     | inline must run first             | 4/7   |
| 37  | One `TermsHost` test stub                                                        | `tests/initial-defs.test.ts`; `tests/overlays.test.ts`                   | ~15 test  | tests only                        | 4     |
| 38  | One affordance-overlay read in `windows.spec`                                    | `tests/windows.spec.ts` repeats the canvas query 3×                      | ~10 test  | tests only                        | 4     |

Cuts and closures after the design pass (2026-12-12):

- Closed by Phase 0 numbers: 14, 15, 16, 17 (no cache pays) and the
  TODO10 Phase 4 find trigger. Keep the rows as survey evidence; do
  not implement them.
- Cut: 2.3 (palette) keeps the sim table and shares only the colour
  math; no visible change and no shot delta.
- Deferred: 5.1 until pi-repl adopts `terminalTuiSink`; the remaining
  lift gates stay a list, not work.
- Re-scoped: 24 clamps corrupt stored values at the load boundary; there
  is no legacy save to preserve.
- Folded into the product track: 1 with P2/P4, 18 with P0, 20/21 with
  P0/P5, 22 with P4, 23 with P1, 25 with P2, 26/33 with P7, 29 with
  P4, 37/38 with the module that touches them.
- Items 2.1, 2.2, 6, 7, 8, 10 and 11 land when their file is touched.
- Kept as written: 19 (landed), 27 (flake-driven only), 34, 35
  (gated), 37/38 (when their files are touched). #30 closes with its
  analysis (only `toDataURL` is shared); #31 is stale (declared since
  `3e4b346f`); #32 and #36 landed.

The point-helper item (#11) stays as written; #30 is the readback
helper, not the coordinate wrappers. Item #12 remains local-only.

## Success criteria

- `pnpm run check` clean at every session boundary; package
  `typecheck` clean while iterating.
- Cleanup does not grow the app: the kept cleanup items land inside
  the product modules, `main.ts` ends **≤ 500**, and the source total
  is measured per session. Product modules may add lines by design;
  every one lands with the seam groups it needs.
- One source of truth per primitive: one workspace document, one
  session registry, one command table, one command palette, one
  projection.
- No duplicated block remains from the kept register: one styled-row
  coalescer when touched, one match-markup helper, one find hit path,
  one stage press path.
- Behaviour is pinned by tests, not timing: existing e2e stays green
  at one worker; every new pure rule lands with a unit test; every
  native gesture change lands with an e2e pin. The host reports zero
  live sessions after each spec (TTL 0).
- Every lift is either (a) consumed by a second app in this repo, or
  (b) closes a renderer gap where a host reaches through
  `renderer.getSpaceGraph()`. A lift must delete more host lines than
  it adds library lines, and ship with the consumer migration.
- Shots recaptured and reviewed whenever at-rest UI changes (glyph
  labels, annotations, frames, minimap). The terminal palette stays
  visibly unchanged.
- The renderer page crash has a recorded cause and fix, not a retry;
  `workers: 1` stays only until that cause is named.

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

Batch 1 landed (leaf modules). The rest does not run as its own
sweep: a seam group lands with the first product module that needs
it, and each converted module is a separate commit. That is what
keeps the plan free of refactor-only changes.

The repeated host declarations are real coupling, but a single
`AppContext` would become a god object. Narrow groups live in
`src/host.ts` (`DefSeam`, `FocusSeam`, `SpaceSeam`, `ChromeSeam`,
`StatusSeam`, `SettleSeam`, `ProjectionSeam`); a module intersects
the groups it reads:

```ts
type FocusSeam = DefSeam & {
    focusedKey(): string | undefined;
    setFocused(key: string | undefined): void;
};
```

1. Done: the leaf modules (`camera`, `clock`, `mode-chip`,
   `notes-lock`, `link-hover`; `metaframes` has no host seam).
2. P2 builds one `seams` object in `main.ts` and passes
   `{ ...seams, … }` as each mount's config; keep module-specific
   config separate (elements, geometry callbacks, bars/find state).
3. Convert each remaining module when its product phase touches it:
   `docked`, `satellite`, `keyboard`, `frames`, `frame-host`,
   `geometry`, `page-sink` in P2/P5; `shortcuts`, `pointer`,
   `overlays`, `find`, `bars`, `notes`, `terms`, `api` in P2/P4.
4. Delete every duplicated `defOf`/`focusedKey`/`status`/`settled`
   declaration that is now a `Pick`/intersection.

Budgets: `main.ts` ≤ 500 lines; host declarations ≤ 180 lines.
Gate: typecheck + unit tests; the full suite once per session.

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

### 2.3 One ANSI palette — cut (design pass)

- Cut: no visible palette change. The PTY mirror's xterm table and the
  sim table's CSS basic 16 both stay.
- Share only the colour math (`terminalPaletteColor(index)` and the
  index parsing) between `mirror.ts` and `tui.ts`; that removes the
  duplication without changing a pixel and needs no shots.
- Re-open only if a user reports a colour bug or the two tables need a
  new index (256-colour cube edges).

### 2.4 Find scanner decision (measure)

- Measured: one `terminalFindInLines` scan of 5,024 rows costs
  0.34–0.62 ms. Decided: both stay. No shared hit generator is
  justified; `terminalSearch` carries the richer contract and the
  plain scan is already below the frame budget. Re-open only if a
  scan crosses ~2 ms or a new matcher must reach scrollback.
- Do not grow the API just to satisfy a line count.

Exit: styled rows, markup and palette math each have one
implementation (2.3 shares math only); `render.ts`/`tui.ts` shrink when
touched; PTY projections stop rescanning cells; no shots change.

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
  apply path; a dark→light switch must repaint the map light. Lands in
  P4 with unread dots on the same pass.
- **Legacy notes:** dropped with the no-migration decision. There is no
  v1 shape to seed over: an empty note list stays empty, and a wall with
  no notes seeds the welcome note (`workspace.ts` `notes`).
- **Saved bounds:** landed in P1. A stored scale/grid clamps to the
  interactive bounds at the load boundary (0.55–1.9, 24–180 columns, 8–60
  rows); the layout test pins the clamp and the README documents it. A
  corrupt 2.5 shrinks once, and no interactive value is re-clamped.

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

### 4.1 One shortcut table — keystone (landed, P2 batch 1)

- Landed: `src/commands.ts` holds one entry per action (`id`, label,
  keys, chord, run); `shortcuts.ts` builds its router from it (including
  the `Digit`/`Equal`/`Minus`/`Slash` code special cases), `bars.ts`
  renders the help card from it, and `tests/commands.test.ts` checks the
  README rows against it. The palette (P2 batch 2) lists the same
  entries. This is the product's single command source, not a cleanup.
- It removed the two-route `?` drift (`CHORDS['?']` vs
  `event.code === 'Slash'`) by matching both on one entry; the help card
  and palette are the router's views.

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

### 4.6 One tracked GL readback — closed as not extractable

- The readback is tracked code, not scaffolding: `scripts/shot.ts`
  `snap` and `tests/support.ts` `paintedIn` both turn a GL canvas into
  a 2D image. The survey proposed `scripts/readback.ts`; reading both
  shows they share only `toDataURL` + an image load (≈10 lines) and
  differ in everything after it: `snap` overlays every GL canvas and
  restores it, `paintedIn` samples one box of one canvas against the
  matrix background. Playwright serializes each `page.evaluate` function,
  so a shared module would add a round trip per read and grow both call
  sites; the two readbacks stay as written.

### 4.7 Package and shim hygiene — landed

- `@spacegraphjs/shared` is declared in the app; the survey row was
  stale (declared since `3e4b346f`).
- The `node:fs` shim lives in `app/pi-kit/src/node-fs-shim.ts`, and both
  Vite configs (pi-repl, zoom-terminal) alias `node:fs` to it.
- The theme key is split between the inline `index.html` bootstrap and
  `workspace.ts` `THEME_HINT`. Inline code cannot import, so the key is
  exported and `tests/theme.test.ts` reads `index.html` and asserts both
  literals match and the script sits before the stylesheet.

### 4.8 One test fixture

- `tests/initial-defs.test.ts` and `tests/overlays.test.ts` repeat the
  same `TermsHost` stub. Move it to `tests/fixtures.ts` (or export it
  from `tests/support.ts` when it stays DOM-free) and keep the stub in
  one place.
- `tests/windows.spec.ts` repeats the same
  `canvas[data-sg-affordance-overlay]` query/getContext/readblock
  three times. Extract the overlay-pixel read used by those three
  assertions into `tests/support.ts`; keep the assertions themselves.

## Phase 5 — Lift A: renderer leaks and shared math (M)

Lift rule: one library commit adds the seam + tests + docs; one host
commit migrates the consumers and deletes local code. A lift without a
consumer migration does not land.

### 5.1 `terminalTuiSink` + one zoom-band mapping — deferred

Evidence: `app/zoom-terminal/src/page-sink.ts` and
`app/pi-repl/src/tui.ts` carry the same `0.3`/`0.45` band thresholds
and the same click/band adapter. Deferred until pi-repl actually
adopts the sink; the lift rule needs a consumer migration in the same
change, and pi-repl's chrome is not moving yet. If it lands, lift
`terminalTuiSink(renderer, options?)` into `spacegraphjs/terminal`
(beside `TerminalSink`) with optional click-filter suffixes and the
one band mapping, then migrate both apps.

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

Landed: the README claims are aligned (the OSC 7 cwd fallback, the live
minimap backdrop, `?program`/`?args` precedence), the light minimap shot
is captured, item 25 generalizes `setPressed`, the app chrome has
square borders, and the installable shell (manifest, service worker,
install affordance, summon) with its smoke, and the chrome-sync gate
(25 windows, mean 2.63 ms). Still open: #30's readback analysis (recorded
as not extractable), #37/#38 when their files are touched, and a workspace
per window (carried into `TODO12.md`).

- Update `README.md` "How it works" only for moved seams and new
  product surfaces (workspace, palette, annotations, session
  reattach); keep the controls and themes tables exact.
- Audit the claims the second survey put at risk: the PTY working
  directory (Linux `/proc` today; OSC 7 makes it portable), the minimap
  following a live theme switch, and `?program`/`?args` precedence when
  a saved command exists. Align the code or the doc, not both ways.
- Recapture shots after glyph labels, annotations, frame/dock changes,
  the light-theme minimap and the palette; review the seed wall, the
  friendly theme, pinned notes and the keyboard satellite. The terminal
  palette itself does not change (2.3 cut).
- Record the removed line counts and the new hot-path numbers in the
  status log.
- Close this file when the kept cleanup items and P0–P6 are done; carry
  P7 and the growth register into `TODO12.md`.

## Product track (P0–P7)

The product is the daily loop: open your wall → dive into the window
you need → reload does not kill it → the note beside it still applies
→ the palette finds the rest → the wall tells you what changed while
you were away. Each phase lands the seam groups its module needs; no
phase is a refactor-only commit.

### P0 — Session registry and lifetime (M) — done, see the status log

- Host: `server/sessions.ts` keyed by an unguessable id;
  `server/protocol.ts` for spawn/attach/detach/kill/resize/history;
  the push loop and mirror replay move behind it. `attach` replays a
  screen snapshot and the retained dump; `detach` keeps the session
  for `ZOOM_TERMINAL_SESSION_TTL` (default 10 min, cap 8 detached);
  `kill` terminates.
- Client: `pty-app` gains `attach(id)` / `detach()`; `dispose` kills;
  socket close detaches. A failed attach relaunches the saved command
  and reports `session lost`; a second client detaches the first with a
  notice; `sever` is a detach; `reconnect` reattaches. The session id
  lives beside the layout (`zoom-terminal:sessions`), never inside it —
  an export cannot carry a machine-local id.
- Stats: `/pty-stats` reports `{sessions, detached, clients, shells}`;
  the suite sets a short `ZOOM_TERMINAL_SESSION_TTL` (2.5 s; a zero TTL
  would break the reload spec), closes the page and asserts zero live
  sessions after each spec.
- Crash triage (Phase 0 item 6): one run with `--disable-gpu`, one
  with per-worker servers, RSS/fd/child counts. A recorded cause and
  fix; if the cause is client GL, keep `workers: 1` and say so. Do not
  claim the registry fixes it. Still open after P0: 79/79 at one worker,
  no crash; the parallel-load cause is not named yet.
- Gate: `persistence`, `satellites`, `find` and the new attach spec
  green; zero-session assertion green.

### P1 — Workspace document (M) — done, see the status log

- One `Workspace` document with terms, notes, camera, profiles and
  theme; an index key; `?workspace=<slug>`; save-as, switch, reset to
  the seed “Welcome”, export/import JSON with session ids stripped (they
  live in the document's `sessions` map). No `v` field and no migration:
  the document is this build's shape, and another build's keys are
  ignored (item 23 is dropped).
- A second tab on the same workspace is last-write-wins with a
  notice; the camera restores on switch; note ids are per workspace.
- Gate: seed/index unit tests; e2e switch/reload/export round trip.
  Landed: 72 unit tests, `tests/workspace.spec.ts`.

Profiles are in the document shape and stay empty until P3 saves the
first one; nothing reads them yet.

### P2 — Command table and palette (M) — batches 1–3 done, main budget remains

- `src/commands.ts`: one entry per action (`id`, label, keys, chord,
  run). The router, help card, README guard and palette derive from it.
  This is Phase 4.1, now a keystone.
- Palette: one DOM overlay (focus trap, listbox, fuzzy input) on
  `Ctrl+Shift+Space` (`Ctrl+Shift+P` is the panel), with prefixes:
  `>` commands, `@` windows (title, cwd, unread count, last line),
  `#` world notes, `?` text in all windows. Text streams per window on
  demand, no cache, no server search. `when?` stays deferred until a
  row must render disabled.
- Landed: one `seams` object in `main.ts`, spread by every mount;
  module-specific config stays separate.
- Remaining: `main.ts` is 578, not ≤500. The last 78 lines are module
  config, so the budget moves into P4/P5 with those modules; record a
  new measurement there before promising 500.
- Gate: unit tests for command matching; e2e palette jump, digest and
  find; help card and README still agree. Landed: 83 unit tests,
  `tests/palette.spec.ts`.

### P3 — Profiles and restart (S) — done, see the status log

- Landed: `profileOf` and `duplicateSettingsOf` in `layout.ts`; duplicate
  and restart use the projection, and profiles are the same settings
  without a key or banner. “Save as profile”, “New from profile” and
  “Restart focused” live in the Terminal menu; a clicked profile
  launches from `#profilebar`.
- Profiles sanitize on read in `workspace.ts` and ride the document, so
  they survive reloads and a wall copy.
- Gate met: 3 unit tests for the projection and its resets; 2 e2e specs
  for save → reload → launch and restart in place.
- Not done: the compile-time field map. A new `TermBase` field is still
  a review check; add the map with the next projection change.

### P4 — Annotations, labels and attention (S/M) — done, see the status log

- Notes are the generic annotation model dropped in a world card:
  `{id, target, body, data}` with `target` the window key; anchored
  notes follow their window and break free by dragging; an orphan
  stays at its last position. `Ctrl+Enter` sends the last line or the
  selection to the anchored terminal. Plain text only — no markdown
  editor.
- Landed: `⚓` anchors a note to the window under its box (or releases
  it); `data.anchor` holds the window-relative offset; a drag clears
  the anchor, and a closed window frees the note where it was last
  seen. Pinned notes send through the same last-line/selection path.
- Glyph-band labels: the frame spec draws a short title and the full
  head actions at the glyph band; at dot the head hides until hover or
  focus (`78e092cb`); `01b-glyph-band.png` shot at 0.35 zoom.
- Minimap background follows a live theme switch (item 22); unread dots
  ride the same thumbnail pass (`MinimapPlugin` markers).
- Gate: unit tests for annotation anchoring and send targets met
  (`tests/notes.test.ts`, `tests/theme.test.ts`); notes and workspace
  e2e green. Chrome sync at 25 windows (`__zt.stats`) is still owed;
  the light minimap shot is captured in Phase 7.

### P5 — Snap, undo and focus (M) — done, see the status log

- `snap.ts` (106 lines): pure `snapTo(rect, others, {x, y})` returns
  the nearest edge/centre pull and its guides; the gesture converts
  8 screen pixels through `pxPerUnit`, `Alt` skips it, and guides are
  overlay quads beside the selection. Windows and notes are targets.
- Undo: `src/history.ts` snapshots the layout document (windows,
  notes, focus), not `overlays/manual-positions`; that manager holds
  node positions only and cannot undo existence. 50 states, not
  persisted; one commit per completed gesture; close/add/restart,
  parking and note placement included; typing keeps the shell undo.
  `Ctrl+Z` / `Ctrl+Shift+Z` after `Esc`; with no redo pending,
  `Ctrl+Shift+Z` still reopens.
- Focus/back: a 20-frame camera stack for dive and palette jumps;
  `Backspace` goes back; `F` fits the last window and `Shift+F` all.
- Gate met: 6 pure snap tests, 4 history tests, and e2e snap/undo/
  back/head. No cache was added (no `__zt.stats` number).

### P6 — Global find, notifications and a11y (S) — done in `1b8fa9b5`, see the status log

- Landed: View → Notifications (`src/notify.ts`) asks permission once,
  posts one coalesced notice for unread windows while the tab is hidden,
  never for the focused window, and persists the toggle; the palette `?`
  find was already there, and its listbox/`aria-expanded` state now
  matches the overlay. The live region announces unread output and
  `session lost`; item 21 hides the IME anchor when its rect is missing.
- Gate met: `tests/a11y.spec.ts` (3) stubs permission and asserts one
  ask, one hidden notice and none while visible; `attach.spec` asserts the
  live region; the palette keyboard path stays in `palette.spec`.

### P7 — Host URL, token and desktop shell (M/L) — batches 1–2 landed

- Landed: `src/pty-endpoint.ts` reads `?host=` and `?token=`; the token
  rides the WebSocket handshake (`zt`, then the token) and the health
  header. `server/pty-host.ts` binds `ZOOM_TERMINAL_PTY_HOST` (loopback
  default) and, with `ZOOM_TERMINAL_PTY_TOKEN`, gates every handshake
  and health/stats. The default page still uses the dev proxy.
- Landed: the PWA shell — `public/manifest.webmanifest` (standalone, three
  icons, three shortcuts, the `web+zt` handler), `public/sw.js` (network
  first, `/pty` never cached), `src/shell-pwa.ts` (install prompt behind
  **View → Install app**, the summon from `?palette=`/`?summon` or the
  launch queue, spent once) and `palette.open(query)`. `node-pty` never
  enters a browser entrypoint.
- Remaining: a workspace per window (every window shares one wall), and a
  tray plus an OS-wide hotkey, which a browser install cannot give: they
  need a Tauri shell and stay out of this app.
- Gate met: `tests/sidecar.spec.ts` boots a token sidecar, proves the
  401 health, the refused tokenless handshake and a typed remote shell;
  `tests/pty-endpoint.test.ts` pins the URL forms; `tests/shell.spec.ts`
  is the shell smoke (manifest, summon, install report, offline boot).
- No new package for one app; the icons come from `scripts/icon.ts`.

## Growth: SpaceGraph packages and the zooming-UI methodology

The app is a **card host**. A card kind declares:

- **LOD contract**: dot = colour/shape state, glyph = short label +
  badge, card = live surface. World size and insets belong to the
  kind.
- **One projection**: state projects into the single `RenderModel`;
  DOM content exists only at the card band (sanctioned islands),
  never as a node per character.
- **Hit areas and commands**: areas resolve through the renderer
  (5.2); actions run through the command table (P2).
- **Persistence**: a schema fragment of the workspace document; no
  private storage.
- **Cost**: `__zt.stats` counters, not guesses.

Terminals are the first kind, notes the second. The registry is a
plain table in the app, not a plugin loader: a new kind lands only
with a named use-case, a schema fragment, an LOD spec and one test.

### Adopt what SpaceGraph already owns

| Need                                                   | Package API                                         | When  |
| ------------------------------------------------------ | --------------------------------------------------- | ----- |
| Notes and annotations                                  | `overlays/annotations` (`Annotation`, store)        | P4    |
| Layout undo                                            | `overlays/manual-positions`                         | P5    |
| Focus opacity                                          | `overlays/focus` (`getFocusOpacity`)                | P5    |
| Permalinks                                             | `navigation/deep-link`                              | P1/P7 |
| Global search                                          | `search` core                                       | P6    |
| Export                                                 | `export`, composition `serialization`               | P1    |
| Parking/window state                                   | `window-manager` core                               | gate  |
| Semantic levels and depth                              | `spacegraphjs/levels`, `/depth`, `/representations` | gate  |
| Graph history                                          | `spacegraph-composition` kernel `GraphHistory`      | gate  |
| Solid widgets (minimap, breadcrumbs, popover, toolbar) | `navigation`, `overlays`, `toolbar`, `controls`     | gate  |
| SR mirror                                              | `a11y`                                              | P6    |

Framework-agnostic cores are adopted now. The Solid components need a
Solid chrome layer; the app's chrome is hand-rolled DOM. Adopt them
only if the chrome moves to Solid — a real option, but its own
decision. Do not rewrite the app to Solid for a minimap.

No new library API lands in this plan except 5.2, 5.3 and 5.5, all
additive; the card-kind table stays app-local.

### Use-cases the same wall grows into

1. **Project wall** (today): shells, notes, profiles, workspaces.
2. **Review wall**: diff, compare and inspector cards (`diff`,
   `compare`, `inspector`); dive from a failing job to its log; the
   palette finds files and cards.
3. **Agent/task wall**: `turn-map` and the agent/workflow packages as
   card kinds; zoom levels are task → turn → tool call — semantic
   zoom applied to work, not pixels.
4. **Nested project wall**: `fractal-workspace` — a workspace card
   that zooms into another wall; breadcrumbs and the camera stack
   keep the nesting legible; one session registry per host still owns
   the shells.
5. **Multi-host wall**: a host registry beside the session registry;
   local and remote cards in one workspace; a launch token; the PTY
   host stays loopback-only.
6. **Shared read-only wall**: export or permalink plus annotations;
   never share a terminal session.
7. **Tablet/touch wall**: the on-screen keyboard satellite, touch
   pan/zoom/select, the palette; the host runs on the dev box.
8. **Desktop wall**: P7's shell.

### Zooming-UI rules

- Bands are the app's (0.3/0.45); a kind may add a band but cannot
  re-define the camera.
- At dot and glyph bands content must be meaningful without text
  layout: colour, badge, short label. Live content appears at card
  band only.
- One projection per document; a projection never walks cells per
  frame. The styled-row coalescer (2.1) and `rows()` serve every card
  that shares terminal text.
- Camera: fit, dive, back; deep links encode workspace, band and card.
- Spatial memory: the workspace document remembers camera, placement
  and notes; templates are seed walls.
- The palette is the universal entry; the menubar is discovery.
- DOM at card scale only; no host measurement beyond the sanctioned
  islands.

### Growth gates

- A new card kind needs a real use-case, a schema fragment, an LOD
  spec and one test; otherwise it is a wish.
- No new package for one app. The host becomes
  `@spacegraphjs/terminal-host` only when a second app needs a local
  shell; the registry is structured so that lift is mechanical.
- No Solid rewrite for one widget; move the chrome as its own
  decision.
- No shared terminals, no server-side find, no markdown editor, no
  plugin marketplace.

## Sequencing and effort

| Session | Work                                                                         | Exit                                                      |
| ------- | ---------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1       | P0 registry + lifetime + suite TTL/assert; crash flags, RSS/fd, smoke script | done: attach spec; zero sessions; crash triage carried    |
| 2       | P1 workspace document + switcher/export (no version, no migration)           | switch/round-trip e2e; seed wall                          |
| 3       | P2 command table + seams + palette (commands, `@`, digest)                   | palette finds/jumps; help/README agree                    |
| 4       | P3 profiles + restart                                                        | profile launch/restart e2e                                |
| 5       | P4 annotations + send line; glyph labels; minimap theme — landed             | glyph shot; notes/workspace e2e; chrome budget still owed |
| 6       | P5 snap + undo + focus/back — landed                                         | snap/undo/back e2e; head fix at every zoom                |
| 7       | P6 notifications + a11y; global find in the palette — landed                 | hidden-tab notice; listbox/keyboard path; live mirror     |
| 8       | P7 host URL/token — landed                                                   | sidecar handshake; 401 without token                      |
| 9       | P7 PWA shell (install, summon, offline) — landed                             | shell smoke; workspace per window + tray/hotkey carried   |

Cleanup runs inside these sessions, not as a track of its own: 3.6
with P0/P5, 3.9 with P4, 4.2–4.4 and 4.6–4.8 with the module that
touches them, 18 with P0, 25 with P2. Phase 1's remaining seam groups
land with their first product module; there is no separate seam
sweep, and `main.ts ≤500` is a side effect.

Cuts: 2.3 (no visible palette change), 2.1/2.2 until a file is
touched, 4.5 waits on flake only, lifts without a consumer. Effort:
P0 M, P1 M, P2 M, P3 S, P4 S/M, P5 M, P6 S, P7 M/L; cleanup is
absorbed, not scheduled.

## Decisions

- **Grouped seams, not one AppContext.** A single object with every
  host method would be the same coupling with a new name. Modules take
  the groups they use (`DefSeam`, `FocusSeam`, …), and a group lands
  with its first consumer.
- **One workspace document, not many keys.** Terms, notes, camera,
  profiles and theme travel together; export strips machine-local
  session ids.
- **No storage versions or migrations.** The document has no `v` field
  and the keys carry no suffix; another build's keys are ignored. A
  sanitizer at the load boundary is corrupt-input handling, not a
  compatibility path, and a decode shim for an old save is a bug.
- **Session lifetime is not socket lifetime.** `dispose`/`kill` is
  user intent; socket close is a detach; the host keeps the mirror for
  the TTL. One client per session.
- **A session id lives beside the layout, not in it.** It names a
  process on this host, so it is machine-local: the P1 workspace keeps
  it in a `local` fragment and export strips it.
- **The suite uses a short TTL, not a zero one.** A zero TTL retires a
  session on detach and would break the reload reattach the phase
  exists for; the reaper test covers TTL=0 and the host supports it.
- **Tests opt out of reattach.** The suite runs with
  `ZOOM_TERMINAL_SESSION_TTL=0` and asserts zero live sessions after
  each spec; a dedicated spec covers the TTL and attach path.
- **One command palette, four prefixes.** Commands, windows, notes and
  text in all windows are one overlay; the menubar stays discovery. No
  second switcher, digest or find panel.
- **The command table is the only command source.** Router, help card,
  README guard and palette read `src/commands.ts`.
- **The sim colour table stays.** Both tables remain; only the colour
  math is shared. A visible palette change needs a user-reported bug,
  not a line count.
- **Profiles share the duplicate projection.** Duplicate, restart and a
  profile use `duplicateSettingsOf`; saved layout keeps `savedTermOf`.
  The compile-time field map is still owed.
- **Undo is layout-only.** It snapshots the layout document, not
  `overlays/manual-positions` (node positions cannot undo existence).
  Text undo stays with the shell; one entry per completed gesture.
  The chords apply after `Esc` releases the keyboard, so a focused
  terminal keeps its keys and `Ctrl+Shift+Z` remains reopen until a
  redo is pending.
- **Notes are annotations, plain text.** Anchoring uses the generic
  annotation target; no markdown editor, no rich-text migration.
- **`rows()` is optional.** The existing `cell()` contract stays; the
  bridge falls back to the scan. No capability flag.
- **Lift with a consumer or not at all.** 5.1 waits for pi-repl; the
  renderer hit-area query is the exception (it closes a host
  reach-through).
- **No new package for the PTY host yet.** A second app triggers
  `@spacegraphjs/terminal-host`; never import `node-pty` into a
  browser entrypoint.
- **Measurement, then a cache — or no cache.** The Phase 0 numbers
  close 14–17 and the find trigger. A cache that does not move
  `__zt.stats` is deleted with the commit that adds it.
- **No Solid rewrite for one widget.** Framework-agnostic package
  cores now; Solid components only if the chrome moves as its own
  decision.
- **The pinned-note press guard gets a test.** A fix without a test is
  not done; the new e2e must fail on the pre-fix code.
- **No retries to mask infra.** `workers: 1` is a measured
  mitigation; the page crash gets a cause and a fix, and `retries: 1`
  is a last resort with a recorded reason.

## Standing triggers and deliberate non-goals

Carried from TODO8/TODO9/TODO10:

- **Pinned terminal** — only on a concrete daily-use miss; the pip and
  focus chords remain the answer.
- **PTY find efficiency** — closed by measurement: 0.34–0.62 ms per
  5,024-line scan, 0.3–0.7 ms per in-app update. No server-side search.
- **Frame chrome sync** — closed by measurement: 1.55–2.35 ms at 9–25
  windows, under the 4 ms trigger. The full sync stays; split it only
  if a new surface crosses the budget.
- **Mode** — a plain URL asks for the system shell; `?mode=sim` is the
  only simulated mode; a dead host reports a disconnected transport,
  never a simulated substitute.
- **DOM islands** — the IME textarea, find/rename inputs, editable note
  bodies, the SR live region and (P2) the palette input/listbox stay
  the sanctioned set (TODO9 §6); no new host measurement enters the
  app.

Deliberately not now:

- Lifting `frames`, `docked`, `keyboard`, `notes`, `bars` or `menus`
  without a named second consumer.
- A new `@spacegraphjs/terminal-ui` package for one app; the host
  becomes its own package only with a second app.
- Auto-upgrading live simulated windows to PTY after a retry.
- A pinned/HUD terminal mirror; a second client per session.
- Shared terminals, server-side find, a markdown note editor, a Solid
  rewrite for one widget, or a plugin marketplace. The card-kind table
  stays in the app.
- New renderer contract surface: everything in Phase 2 is
  library-internal and every lift in Phase 5 is host-side API.
- Rewriting Playwright interaction tests as unit tests; keep both
  layers and add unit tests only for pure rules.

## Definition of done (per phase)

Same contract as TODO6 §6 / TODO9 / TODO10:

- `pnpm run check` clean (or the package-scoped equivalent while
  iterating); Playwright green with a behavioural test for new
  behaviour and no brittle timing.
- One invariant per primitive holds: a workspace round-trips, the host
  reports zero live sessions after a spec, one command table feeds
  router/help/README/palette, and one projection serves the document.
- Shots recaptured and reviewed when at-rest UI changes (glyph
  labels, annotations, chrome labels, minimap); the terminal palette
  is unchanged.
- App source at rest smaller for cleanup; `main.ts` ≤ 500; a product
  module lands with the seams it needs, so no refactor-only commit.
- The status log updated with evidence, line counts and commit hashes.
- A lift lands as two commits (library API + tests/docs; consumer
  migration + host deletion), and the consumer's e2e stays green.
- If this file closes, write `TODO12.md` for P7 and the growth
  register rather than appending wishes here.

## Next session — start here

- This file is closed. Read `TODO12.md` instead: it carries P7's
  remainder (a workspace per window, then the gated Tauri shell), the
  growth register and the standing triggers.
- Sessions 1–6 (P0–P6), P7's host URL/token, its PWA shell and the
  chrome gate are done; the kept cleanup landed or closed with this
  file.
- Read the P7 deviation first: a `?host=` without `?token=` still dials
  the sidecar, but a token-protected host refuses an unknown browser
  origin. Beyond loopback the token is required, not optional.
- P4's Phase 7 gate is closed: `run chrome-bench` reads 2.63 ms mean
  chrome sync at 25 windows (budget 4 ms), so the full sync stays. Item
  21 and the light minimap shot closed earlier (P6 and the Phase 7 shot).
- P5 leaves: a restored close relaunches (sim scrollback, PTY fresh)
  and keeps its closed-stack entry; a pinned note's screen box is not
  restored (the widget owns it); the camera stack is 20 frames and not
  persisted. Fix one only with a user report.
- `main.ts` is 819 after P7 batch 2 (810 at batch 1: the import, the
  mount and `shell.ready()`). The ≤500 budget still waits: a desktop
  host config moves into modules rather than spreading further.
- Crash triage still owes one `--disable-gpu` run with per-worker servers
  and RSS/fd/child counts; keep `workers: 1` until it names a cause.
- Re-run `__zt.stats()` only when P4/P6 or Phase 7 needs fresh
  numbers; the Phase 0 numbers close 14–17 and the find trigger.
- E2E runs one worker (9.3 min, 102 tests). Do not edit source while
  it runs: Vite reloads every page and the run fails.
- The renderer page crash is still open: `workers: 1` is a measured
  mitigation; a cause and fix are owed before two files run again.
- The sim palette does not change (2.3 cut); the at-rest changes are
  glyph labels, annotations and the captured light minimap.
- Do not run the e2e suite on `:5188` while the app is in use: the
  suite owns the port and kills the tab's sockets mid-run.
- `app/zoom-terminal/shots/` is gitignored (the proof captures live
  there); `TODO.daemon.md` at the root is untracked and pre-existing.
- Carried into `TODO12.md`: P7's remainder (a workspace per window and
  the Tauri shell) and the growth register.
- P1 leaves the theme hint (`zoom-terminal:theme`) beside the document:
  the inline boot script paints it before the modules load, and
  `workspace.setTheme` writes both. `tests/theme.test.ts` fails if the
  two keys drift or the script moves after the stylesheet; do not remove
  it without moving that script into the document read.
- `workspace.ts` is 568 lines and `workspace-menu.ts` 142; the palette
  (P2) will call the menu's operations, so keep the document API as it is
  and move the prompt bar into the command palette rather than growing a
  second UI path.
