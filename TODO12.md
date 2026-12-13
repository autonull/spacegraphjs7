# TODO12 — One wall per window, the desktop shell and growth

Successor to `TODO11.md` (closed 2026-12-13). This file carries the two
P7 remainders, the growth register and the standing triggers; the landed
work and its evidence stay in `TODO11.md § Status log`.

## Current state at handoff (2026-12-13)

- `app/zoom-terminal/src` 53 files / 9,665 lines; `main.ts` 843 (the
  ≤500 budget is still owed); `workspace.ts` 666; server 647 across 4
  files; the browser `node:fs` shim lives in
  `app/pi-kit/src/node-fs-shim.ts`.
- Unit 118/118 in 24 files; full e2e 107/107 at one worker in 10.2 min
  with no `Page crashed`. Shots captured to git-ignored `shots/`.
- `run chrome-bench` (new): 2 syncs at 1.35 ms, 1.85 ms and 2.35 ms at
  1/9/17 windows, 4 at 2.63 ms at 25 windows — the 4 ms budget holds,
  so the full chrome sync stays.
- Seeds are a saved wall: a workspace document carries windows, notes,
  camera, theme and profiles; `Welcome` is the seed.

## Status log

**2026-12-13 — Track P landed in `bb2de9a8`: a permalink per view.**
`src/permalink.ts` adopts the library's versioned `viewStateCodec` from
`spacegraphjs/view-state` (the re-scope: `navigation/deep-link` is not an
export subpath and its root drags Solid, while the view state is the
host-extensible compact `?at=` codec). It frames the wall, the band, the
camera zoom and centre, and the focused card, and clamps a hand-edited
zoom. `workspace.ts` selects `?at=`'s wall like `?workspace=`, and a
document operation drops the link, so an old view never pulls a switch
back. `boot.ts` replays the view instead of the saved camera; **Workspace
→ Copy link to this view** copies it (`link copied`).

- Fixed the bug its test exposed: a menubar click refocused the window
  under the header (the click-to-focus handler hit-tested the world
  first). The header, the palette, the minimap and the native chrome now
  own their clicks; `tests/input.spec.ts` pins it.
- Unit: 118/118 in 24 files (`tests/permalink.test.ts` 4: round trip,
  bands, a corrupt/future link, a clamped hand edit + the drop). Full
  e2e: 107/107 at one worker in 10.2 min, no `Page crashed`;
  `tests/workspace.spec.ts` 9/9 (the replay: wall, card, zoom and
  centre; and the drop after a switch).
- App source: 53 files / 9,665 lines; `main.ts` 843 (+23: the view apply
  and the permalink host); `permalink.ts` 67.
- The band comes from `page-sink`'s `zoomBand`: one band function, not a
  second copy (`1b42f363`).

**2026-12-13 — Track W landed in `714309e5`: one wall per window.**
`workspace.ts` pins each window's wall in `sessionStorage`
(`zoom-terminal:wall`): a boot selects `?workspace=` first, then the
pin, then the index's `current`; only an explicit URL moves `current`,
and a switch, save-as, reset or import pins its target before the
reload. The Workspace menu gains **Open in a new window** (`window.open`
of the current wall with its launch mode). The other-tab notice already
keys on the document, so a different wall in another tab stays quiet.

- Unit: 114/114 in 23 files (`tests/workspace.test.ts` 12/12: pinned
  reload, switch pin, stale pin, URL override). Full e2e: 104/104 at one
  worker in 9.5 min, no `Page crashed`; `tests/workspace.spec.ts` 7/7 —
  two windows keep two walls across their own reloads, a third takes the
  last used wall, and the menu opens the wall in its own window.
- App source: 52 files / 9,555 lines; `main.ts` 820 (+1: the new menu
  item); `workspace-menu.ts` 154 (+12).
- Re-scoped: a manifest "New window" shortcut is not used. A shortcut
  launch focuses or navigates the installed window, so it cannot open a
  second one; the menu item is the browser's version (the manifest keeps
  the palette summons).
- Shots unchanged: the new row sits in a closed pulldown, and the wall
  itself renders the same.

## Track W — a workspace per window (S/M) — landed

Today every window of the app shows the same wall: the index holds one
`current` pointer and one `localStorage` document per slug. A second
window can switch walls, but it moves the first one with it.

Design:

- The index keeps `current` as the **last used** wall: a new window
  seeds from it, and a switch writes it.
- Each window pins the wall it shows in `sessionStorage`
  (`zoom-terminal:wall`, the slug): a reload keeps it, a second window
  starts independent, and two windows can sit on two walls.
- `?workspace=<name>` still bootstraps a named wall and updates the
  pointer; an unknown name keeps the pinned wall and says so.
- Switching a wall reloads the page once (the existing rule), so the
  boot sees the new slug from the pointer.
- `wall.watch` keeps the "changed in another tab" notice for the same
  wall only: a different wall in another tab is not a conflict.

Gates:

- e2e (two pages in one context): page A switches to `two`, page B
  keeps `Welcome` and its own windows; both survive a reload of their
  own page; a third page opens `two` (the last used).
- One `zoom-terminal:workspace:<slug>` document per wall, no storage
  version, and export still strips session ids.
- The Workspace menu gains **Open in a new window** (`window.open` of
  the current wall). A manifest shortcut cannot do this (it focuses or
  navigates the installed window), so the menu is the summon.
- The suite still ends with zero live sessions per spec.

## Track D — the desktop shell (M/L, gated)

A browser install cannot own a global hotkey, a tray or native notices
outside the page. A Tauri shell would take those.

- Gate: a **daily-use report** that an installed PWA misses one of
  them. The PWA already covers install, standalone windows, offline
  boot and the summon (manifest shortcuts, `web+zt`, `?palette=`), so
  no shell work starts without that report.
- If it starts: load the same page in the shell, dial the sidecar with
  `?host=`/`?token=`, and never import `node-pty` into a browser
  entrypoint. The shell keeps the app's chrome; it adds a summon hotkey,
  a tray menu and native notices, nothing else.
- The manifest and service worker stay the install path for everyone
  who does not run the shell.

## Growth register (carried from `TODO11.md § Growth`)

The app is a **card host**. A card kind declares:

- **LOD contract**: dot = colour/shape state, glyph = short label +
  badge, card = live surface. World size and insets belong to the kind.
- **One projection**: state projects into the single `RenderModel`;
  DOM content exists only at the card band (sanctioned islands), never
  as a node per character.
- **Hit areas and commands**: areas resolve through the renderer;
  actions run through the command table.
- **Persistence**: a schema fragment of the workspace document; no
  private storage.
- **Cost**: `__zt.stats` counters, not guesses.

Terminals are the first kind, notes the second. The registry is a plain
table in the app, not a plugin loader.

Adopt what SpaceGraph already owns (carried):

| Need                  | Package API                                     | State       |
| --------------------- | ----------------------------------------------- | ----------- |
| Notes and annotations | `overlays/annotations`                          | landed (P4) |
| Layout undo           | `overlays/manual-positions`                     | landed (P5) |
| Focus opacity         | `overlays/focus` (`getFocusOpacity`)            | landed (P5) |
| Permalinks            | `navigation/deep-link`                          | owed        |
| Global search         | `search` core                                   | landed (P6) |
| Export                | `export`, composition `serialization`           | landed (P1) |
| Parking/window state  | `window-manager` core                           | gate        |
| Levels and depth      | `spacegraphjs/levels`, `/depth`                 | gate        |
| Graph history         | `spacegraph-composition` kernel `GraphHistory`  | gate        |
| Solid widgets         | `navigation`, `overlays`, `toolbar`, `controls` | gate        |
| SR mirror             | `a11y`                                          | landed (P6) |

Use-cases the same wall grows into: project wall (today), review wall
(diff/compare/inspector cards), agent/task wall (`turn-map`, agent and
workflow packages as card kinds), nested project wall
(`fractal-workspace`), multi-host wall (a host registry beside the
session registry; a launch token; the PTY host stays loopback-only),
shared read-only wall (export or permalink plus annotations; never a
shared session), tablet/touch wall, desktop wall (Track D).

Zooming-UI rules (carried): bands are the app's (0.3/0.45) and a kind
cannot re-define the camera; at dot and glyph bands content is
meaningful without text layout; one projection per document; the camera
is fit/dive/back and deep links encode workspace, band and card; the
document remembers camera, placement and notes; the palette is the
universal entry and the menubar is discovery; DOM only at card scale.

Growth gates (carried):

- A new card kind needs a real use-case, a schema fragment, an LOD spec
  and one test; otherwise it is a wish.
- No new package for one app. The host becomes
  `@spacegraphjs/terminal-host` only when a second app needs a local
  shell.
- No Solid rewrite for one widget; move the chrome as its own decision.
- No shared terminals, no server-side find, no markdown editor, no
  plugin marketplace.

## Decisions

Carried from `TODO11.md § Decisions` and unchanged here: one workspace
document (no versions, no migrations); session lifetime is not socket
lifetime; a session id lives beside the layout and export strips it; the
suite runs a short TTL and asserts zero live sessions; one palette with
four prefixes; the command table is the only command source; the sim
palette stays; profiles share the duplicate projection; undo is
layout-only; notes are plain text; lift with a consumer or not at all;
measurement before a cache; no Solid rewrite for one widget; no retries
to mask infra.

Added here:

- **A wall pointer is per window.** `sessionStorage` pins it; the
  document index keeps `current` as the last used wall for new windows.
  The pointer is machine-local, like a session id, and export never
  carries it.
- **The PWA is the install path; the shell is a gated upgrade.** A
  browser install covers install, standalone, offline and summon; a
  Tauri shell lands only on a daily-use miss and re-uses the same page.

## Standing triggers and deliberate non-goals

- Crash triage still owes one `--disable-gpu` run with per-worker
  servers and RSS/fd/child counts; keep `workers: 1` until it names a
  cause. Do not edit source during an e2e run (Vite reloads every page).
- `main.ts` ≤ 500 still waits: a desktop config (Track D) moves into
  modules rather than spreading further. `workspace.ts` is 568 lines and
  the P2 prompt bar has not moved into the palette.
- The sim palette does not change; the at-rest changes are glyph
  labels, annotations, the chrome and the captured light minimap.
- Fixed waits (#27) change only on a flake; #37/#38 land when their
  test files are touched. #30 (the GL readback) stays as written: only
  `toDataURL` is shared between the shot overlay and the pixel sample,
  and Playwright serializes each evaluate.
- P5 leaves: a restored close relaunches (sim scrollback, PTY fresh)
  and keeps its closed-stack entry; a pinned note's screen box is not
  restored; the camera stack is 20 frames and not persisted.
- P1 leaves the theme hint beside the document; `tests/theme.test.ts`
  fails if the two keys drift or the inline script moves.
- Do not run the e2e suite on `:5188` while the app is in use.
- Not now: pinned/HUD terminals, a second client per session, a
  markdown note editor, server-side find, shared terminals, a plugin
  marketplace, a Solid rewrite for one widget, a new package for one
  app.

## Definition of done (per session)

- `pnpm run check` clean; package `typecheck` clean while iterating;
  Playwright green with a behavioural test for new behaviour.
- One source of truth per primitive: one workspace document, one
  session registry, one command table, one palette, one projection.
- The host reports zero live sessions after a spec.
- `run chrome-bench` stays under 4 ms and `run render-bench` stays at
  its idle budget.
- Shots recaptured and reviewed when at-rest UI changes.
- The status log here gets evidence, line counts and commit hashes.

## Checks

```sh
pnpm run check
pnpm exec vitest run app/zoom-terminal/tests
pnpm --dir app/zoom-terminal run test:e2e   # one worker, ~9 min
pnpm --dir app/zoom-terminal run shot
pnpm --dir app/zoom-terminal run chrome-bench
pnpm --dir app/zoom-terminal run render-bench
```

## Next session — start here

- Tracks W and P are done; P7's product work is complete. The next item
  is Track D, and it stays dormant until a daily-use report names a
  missing tray, hotkey or native notice.
- Without that report, the work is the growth register and the standing
  triggers: the `main.ts ≤ 500` budget, the crash triage, #27/#37/#38 on
  their triggers. Pick one only with a named user-facing reason.
- Do not start with a seam sweep or a library lift; both land with the
  module that needs them.
