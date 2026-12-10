# TODO6 — Zoom-terminal: from working demo to daily tool

Purpose: forward plan for `app/zoom-terminal` after TODO5 closed. A fresh
session should be able to resume from this file alone. Judge every increment
against the user's five words: **usable** (ergonomic UI), **useful**
(versatile applications), **flexible** (full control over the zooming space
and its contents), **reliable**, **beautiful** (ultimate minimalist hacker
aesthetic). If an item serves none of the five, it does not ship.

Note: `docs/todo/TODO6.md` is a different, older series (Pi flagship). This
file is the repo-root zoom-terminal series (TODO1–TODO6 at root).

---

## 0. Fresh-session protocol (developer, not the apps)

This section is how a new *coding* session resumes work on this repo. It is
not an in-app resume feature, and nothing here may assume the space hosts
only shells: `mountTerminalTuiSpace` can host arbitrary TUI apps, each with
its own state. **All restore is disabled for now** (see C3): the
persistence machinery exists in code but is gated off, and a fresh session
must not design anything that snapshots or restores another app's
pixels/state generically. Work within one page session.

1. Read this file, then `TODO5.md` (completed history — do not redo it),
   then `app/zoom-terminal/src/main.ts` structure and `TODO5` lessons below.
2. Dev loop (from `app/zoom-terminal/`):
   - `pnpm run dev` — PTY host + Vite together (`scripts/dev.ts`).
   - Fast visual loop: `?mode=sim` (no PTY host, simulated shells only).
   - `pnpm typecheck` — must stay clean.
   - `pnpm test:e2e` — 32 Playwright tests (~1.2 min). Ports 5188/5190 must
     be free first (`lsof -ti:5188,5190 | xargs -r kill -9` if stale).
   - `pnpm shot` — recaptures `shots/` (gitignored, local review only).
3. Workflow per increment: implement → typecheck → e2e → shot + eyeball
   `01-overview` and `06b-control-panel` → update §5 progress table here →
   commit when the user asks (they have been asking per increment; never
   push unasked). Tests must stay non-brittle: assert behaviour and loose
   bounds, never pixel/timing identity; delete a test rather than chase it.

## 1. Current state (verified 2026-12-10, commit a7752731+)

- 41/41 e2e passing (9 new for A/B/C below), 14/14 vitest unit tests in
  `tests/text.test.ts`, typecheck clean, shot script green.
- Terminals: one matrix HtmlNode per window (monospace, cell-exact),
  PTY-first with per-terminal sim fallback, click-to-type + Esc release,
  selection/copy/IME/paste, wheel history, chords (`Ctrl+Shift+…`),
  clickable URLs, duplicate/rename, raise-on-focus. A PTY transport that
  dies mid-session closes the window as disconnected (never a silent
  freeze) and stays reopenable via undo-close.
- Frames: fading head (move/resize/font-shift-drag), at-rest pip
  (unread/busy/scrolled-back), focus aerials via metaframes (solid, no dashes).
- Satellites (`src/satellite.ts`): per-terminal graph-node controls at
  38%×46% of terminal size (capped 248×176), steppers for font/cols/rows,
  side/fit/duplicate/reset/hide; dive-grown, hidden by default. Head-drag
  free-parks the satellite (offset follows its terminal; `Side` unparks).
- Find over the whole kept history (absolute matches; stepping scrolls the
  window to off-screen hits), `?` shortcut-help card, undo-close
  (`Ctrl+Shift+Z`, 10-deep),
  tile/fit/broadcast, notes (world + pinned HUD). Layout/notes/scrollback
  restore exists in code (`layout-v2`/`notes-v2` keys, `TermSession.restore`)
  but is disabled (`RESTORE_ENABLED = false` in main.ts + notes.ts):
  reload boots seeds fresh, nothing is written.
- `__zt` API in main is the test contract; `capabilities` is a superset
  list that may only grow (test-enforced).

Known gaps remaining after this pass (see TODO7): restore re-enable is
still deferred per surface (C3); satellite parking is in-session only
(persists with C3); no light theme (Phase D stretch, not attempted);
pinned-terminal HUD decided against for now (C4). Closed this pass: PTY
disconnect freeze, visible-only find, no duplicate/rename, no
raise-on-focus, side-toggle-only parking, tooltip-only discoverability.

## 2. Principles (how the five words apply)

- **Usable:** the common path needs no manual. Hover/dive reveals chrome;
  at rest only terminals + pips exist. Every gesture has a keyboard twin.
- **Useful:** real shells first (PTY), sim is fallback only. Features a
  daily driver reaches for beat showcase features.
- **Flexible:** everything in the space is movable, resizable, hideable,
  rescuable. Nothing screen-fixed except the menubar and transient tools
  (find bar). No cross-session restore for now (C3): one page load is one
  session, reload boots seeds fresh, undo-close relaunches fresh
  in-session. Restore code is retained behind `RESTORE_ENABLED` switches,
  not deleted.
- **Reliable:** disconnects and accidents degrade visibly, never silently
  freeze. Pure logic gets fast unit tests; e2e stays behavioural.
- **Beautiful:** dark graphite, one mono stack, hairlines, no decoration.
  Screenshots are the spec — an increment is not done until shots are
  recaptured and reviewed. When in doubt, remove chrome.

## 3. Roadmap

### Phase A — Reliability basics (do first)

| # | Item | Change | Done when |
|---|------|--------|-----------|
| A1 | PTY disconnect must not freeze | In `pty-app.ts`, a ws close/error after successful open marks the session exited (mirror the `exit` message path: `[pty disconnected]` line + notify). Decide capture semantics: disconnected windows should be reopenable via undo-close capture (they did not exit on their own). | Test: kill the PTY transport mid-session (deterministic seam of your choosing) → window closes/status reads disconnected; no silent typing into void. |
| A2 | Legacy layout compatibility test | Seed `layout-v2` localStorage in the pre-v2 shape (dead fields present, some missing) via init script; boot must succeed with sane defs. | New e2e passes; removing the guard would fail it. |
| A3 | Fast unit tests for pure logic | Extract pure helpers from main (`wordAt`, selection text/order, find matching) into `src/text.ts`; add `tests/*.test.ts` vitest cases (Playwright only matches `*.spec.ts` — verified when `settings.test.ts` coexisted). | `pnpm exec vitest run app/zoom-terminal/tests` green in seconds; e2e unchanged. |

### Phase B — Daily drivers (useful + usable)

| # | Item | Change | Done when |
|---|------|--------|-----------|
| B1 | Duplicate terminal | Satellite act + `Ctrl+Shift+D`: clone focused terminal (cwd, grid, font, side; satellite starts closed), offset staggered, focused. Reuse the `adoptReady` path. | E2E: duplicate → new def shares cwd/scale/cols, typing there works, original untouched. |
| B2 | Rename terminal | `Ctrl+Shift+R` (or satellite title click): small screen-space prompt (findbar-style HUD input, owns its keys like find). Title held in-session (layout persistence is disabled, C3); frame head + satellite header follow. | E2E: rename → `defs()` title + pane title updated in-session. |
| B3 | Clickable URLs | In `matrixNode`, linkify `http(s)://…` runs (per-run wrap in `<a target="_blank" rel="noopener">`; keep cell metrics untouched). | E2E: echoed URL renders an `<a>` with the href; non-URL text unchanged. |
| B4 | Scrollback find | Find matches over kept history, not just visible rows; stepping to an off-screen match scrolls that window (shell `scroll`/`history` seam) and highlights once visible. | E2E: match older than viewport → step scrolls window, current highlight on screen. |
| B5 | Shortcut help overlay | `?` button (and `Ctrl+Shift+?` if it binds cleanly) toggles a minimal screen-space card listing chords/gestures; Esc closes. Replaces the tooltip-only discoverability. | E2E: toggle shows/hides; lists font, find, reopen, satellite chords. |

### Phase C — Space control (flexible)

| # | Item | Change | Done when |
|---|------|--------|-----------|
| C1 | Raise on focus | Focusing a terminal raises its matrix node (project order) above overlapping neighbours; notes/satellites keep their rules. | E2E: overlap two windows, focus the behind one, its surface receives clicks first. |
| C2 | Satellite free-parking | Dragging a satellite (its head) stores a relative offset from its terminal; side-toggle resets to parked default. Keep `draggable:false` core behaviour compensated by host projection from stored offset. | E2E: moved satellite keeps its offset after its terminal moves; side-toggle restores the exact parked spot. Reload persistence waits on C3 (restore off). DONE. |
| C3 | Restore your apps? No: all restore disabled for now | Generic resume is deferred — the space hosts arbitrary TUI apps, not just shells, and snapshotting foreign state is complicated. Implemented-but-off today: layout save/load (`layout-v2`), notes save/load (`notes-v2`, incl. welcome note), sim scrollback restore on boot/reopen, all behind `RESTORE_ENABLED = false` (main.ts + notes.ts). While off: boot seeds fresh + `fitAll`, nothing written, undo-close relaunches fresh (capture still records cwd/command/geometry for if/when it returns). Re-enable deliberately per surface when ready; never assume shell semantics for other apps. | Flipping both switches on must pass e2e unchanged except the reopen test (scrollback back) + `persistence` capability restored in impl and test list. |
| C4 | Pin terminal to screen | Evaluate a HUD mode for terminals (like pinned notes) for a log-tail watcher while zoomed elsewhere. Prototype behind the satellite if it earns its place; delete if not. | DECISION (2026-12-10): do not ship. The pip already carries the log-tail signal at rest (busy/unread/scrolled-back), and `fit` reaches a `logs` window in one chord; a HUD mirror would duplicate matrix rendering and pointer routing for a signal that is already visible. Revisit only if daily use shows the pip is not enough (TODO7). |

### Phase D — Beauty review (minimalist hacker aesthetic)

Recapture all shots and review `01-overview`, `06b-control-panel`,
`07-deep-zoom` against this checklist; fix what jars, in small commits:

- Overview: windows readable as a wall (pips only), no stray chrome,
  menubar thin and mono, nothing clipped by the menubar insets.
- Dive: satellite small beside its terminal, head legible, no dashed or
  purple core outlines anywhere (host suppressions in `index.html`).
- Glyph audit: ⚙ ⤢ ⛶ ◧ × ↑↓ — keep only glyphs that read at 11px;
  prefer text where a glyph is ambiguous.
- Deep zoom: glyphs/cells seamless (existing matrix tests), cursor one
  screen pixel at any zoom.
- Stretch (only if the above is clean): light theme via a second token
  set + `prefers-color-scheme`, since `themeFromDesignTokens` already
  abstracts colours but `index.html` CSS vars are dark-hardcoded.

### Deliberately not now

- WebGL/CanvasNode terminal renderer — trigger and design recorded in
  TODO5 (profiling >16 windows or `render-bench` budget miss). DOM is
  load-bearing for selection/IME/a11y/tests.
- Wall modes / motion flights from higher-numbered docs plans — the pip
  covers the essential signal; revisit only if daily use misses them.
- Minimap — `fit` + cycle-focus cover wayfinding at current scale.

## 4. Architecture map and hard-won lessons

Files (`app/zoom-terminal/`):
- `src/main.ts` — host: defs (persistence code present but gated off, C3), projection (`project()` is the
  single source of the RenderModel), geometry, input routing, find,
  undo-close, boot, `__zt` API + capabilities.
- `src/satellite.ts` — per-terminal control nodes (projection, markup,
  acts, delegated listeners). Terminals are primary; satellites are capped
  attendants (see sizing constants there).
- `src/frames.ts` — overlay plates: head (move), corner (resize/font),
  pip, syncChrome. Screen-space positioning via `projectWorld` is the one
  sanctioned exception for terminal chrome.
- `src/notes.ts` — world notes (graph nodes) + pinned HUD widgets.
- `src/shell-app.ts` / `src/pty-app.ts` / `src/session.ts` — sim shell,
  PTY mirror, shared session seam. `server/pty-host.ts` — PTY host.
- `index.html` — all CSS (dark tokens, matrix, frames, satellite, findbar).
- `tests/zoom-terminal.spec.ts` — behavioural e2e (32). `scripts/shot.ts`.

Lessons (do not rediscover):
1. Core captures `pointerdown` on HtmlNodes and retargets `click` to the
   node element — buttons inside nodes must act on capture-phase
   `pointerdown` (satellite pattern); keyboard clicks (`detail===0`) on click.
2. HtmlNode replaces `innerHTML` when markup changes — live inputs
   (sliders) die mid-gesture. Steppers/buttons only inside graph nodes.
3. tui `settle()` is dirty-gated — external state changes need
   `frame.redraw()` first (see sim `restore()`).
4. `cellWidth()` measures `FONT_FAMILY`; the rendered stack must be exactly
   that (theme + node style + CSS), or cells drift.
5. Hosts must not position world-node DOM themselves — project RoundModel
   nodes and let SpaceGraph render. Pinned notes / find bar are HUD by design.
6. Core hover overlay duplicates metaframe affordances: our nodes set
   `metaWidget:false`; core dashed hover defaults were changed to solid.
7. Restore is gated off (`RESTORE_ENABLED = false` in main.ts + notes.ts;
   keys `zoom-terminal:layout-v2` / `zoom-terminal:notes-v2` retained in
   code). One page load = one session until deliberately re-enabled.
8. Selectors: `.pane-head[data-metaframe-move]`, `.pane-resize[data-metaframe-resize]`,
   `[data-node-id="<key>:screen"|"<key>:panel"]`, `[data-zt-key="<key>"]`.

## 5. Progress

| Phase | Status | Evidence | Remaining |
|-------|--------|----------|-----------|
| A — Reliability | done | A1: `severed PTY transport … disconnected, reopenable` e2e (`__zt.severPty` seam; `[pty disconnected]` line, capturable close). A2: `boot survives a legacy pre-v2 layout value` e2e + `sanitizeSavedTerms` unit tests (dead fields stripped, broken entries dropped). A3: `src/text.ts` + 14 vitest cases (`pnpm exec vitest run app/zoom-terminal/tests/text.test.ts`, ~1s) | — |
| B — Daily drivers | done | B1 `duplicate clones …` (chord + satellite act), B2 `rename updates …` (chord/`Ctrl+Shift+R`, satellite title click, Esc cancels), B3 `echoed URLs render as links`, B4 `find steps to a match older than the viewport …` (absolute history matches; PTY `history` dump throttled 1/s), B5 `shortcut help card toggles …` (`?` button, `Ctrl+Shift+?`, Esc) | — |
| C — Space control | done except C3 (deferred by design) | C1 `focusing an overlapped window raises it` (z-order projection + hit-test + frame restack; restack/reproject deferred a frame so focus-from-press never swallows the press). C2 `a satellite parks where dragged …` (head-drag offset; `Side` unparks to the exact parked spot). C3: restore still OFF behind both `RESTORE_ENABLED` switches (2026-12-10). C4: decided not to ship (see §3 C4 row) | C3 re-enable per surface → TODO7 |
| D — Beauty review | done (stretch not attempted) | Shots recaptured; 01-overview (pips-only wall, thin menubar, nothing clipped), 06b (satellite legible; foot row now text — `Side/Fit/Duplicate/Reset` replaces ambiguous ◧ glyph), 07-deep-zoom (seamless cells, 1px cursor), 02/05/09 checked (solid affordances, no dashes/purple). Red marks in 06b are the shot script's resting mouse/focus, not at-rest chrome | Light theme stretch → TODO7 |

Update this table as items land (status, evidence = commit + test names).

## 6. Definition of done (per increment)

Typecheck clean; e2e green (new behaviour has a behavioural test, none
brittle); shots recaptured and reviewed; UI at rest unchanged or smaller;
`capabilities` still a superset; this file's §5 updated; TODO5 untouched
(history). The plan is done when Phases A–D are checked off above — then
write the next TODO at root (TODO7.md), not by appending wishes here.

Status 2026-12-10: A, B, C1, C2, C4 (decision) and D complete; C3 remains
deliberately deferred. The deferred remainder lives in `TODO7.md`.
