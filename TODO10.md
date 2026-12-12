# TODO10 — Zoom-terminal: shell-first startup, smaller roots, faster feedback

Purpose: TODO9 closed the vector-UI migration (frames, satellites,
keyboard, selection, glyph matrix, HUD audit). This plan takes the next
slice of work: make the system shell the reliable default on every
launch, split the composition root, rebalance the test pyramid, and
measure the remaining watch items before changing them.

Read `TODO9.md` §1/§6/§7 for the architecture map, DOM-island register
and decision register; `TODO8.md` carries the standing triggers. Judge
against the same five words as TODO6 §0 (usable, useful, flexible,
reliable, beautiful). Dev loop, ports and test commands are unchanged:

```sh
# app/zoom-terminal/
pnpm run dev          # pty host + vite
pnpm run typecheck
pnpm test:e2e
pnpm shot

# repo root
pnpm exec vitest run app/zoom-terminal/tests
```

Playwright only matches `*.spec.ts`; unit tests are `*.test.ts`.

## Current state at handoff (2026-12-11)

- HEAD `1d643946`; working tree clean before this file.
- 66/66 zoom e2e (~4.1 min), 17/17 app unit tests (14 at handoff plus
  the readiness wait); package `typecheck`, ESLint and Prettier clean.
  `pnpm run check` last ran clean at `463cb65f` and is a gate for every
  phase below.
- Live `pnpm run dev` boots the system shell: mode `pty`, all four seed
  windows `kind: pty`, chip `pty · fish`, no page errors.
- Landed since TODO9:
    - `463cb65f` — topmost-first stack hit tests, projection-order caching,
      shared frame-spec diff, one note sanitizer, persisted sim worker,
      shell filesystem guards, PTY spawn/error hardening, keyboard
      punctuation, find case feedback, shortcut helper consolidation.
    - `1d643946` — clickable `sim` mode chip re-probes `/pty-health`;
      `probePty()` reports success; PTY host falls back to
      `os.userInfo().shell` when `$SHELL` is unset; chip repaints on
      window launch/close.
- Working tree at this revision (Phase 1 core, uncommitted): a dev-only
  Vite plugin starts the PTY host and waits for `/pty-health` before
  serving, so `dev` and `dev:ui` both boot the system shell and the
  `scripts/dev.ts` race is gone. Live evidence: host prints before
  `VITE ready`; page reads `pty · fish`; the full suite is 66/66 with
  the plugin owning the host. Unit tests are 17/17 (`waitForReady`).
- Known gaps this plan addresses:
    - Verify and commit the Vite-plugin startup path with ten cold
      starts; keep the browser probe for static/preview builds.
    - `src/main.ts` is 814 lines and still owns boot, frame callbacks,
      mode chip, sinks and every host wiring callback.
    - 66 e2e tests cost ~4.1 min in one file; only 14 unit tests cover
      pure logic. Feedback is integration-only for most rules.
    - PTY find still dumps the full mirror buffer at most once per second
      (`pty-app.ts`) and scans client-side (TODO8 §2 watch item).
    - No measurement exists for frame chrome sync under a crowded wall.
    - Shots were last reviewed before the mode-chip button, keyboard
      punctuation row and shell retry work.

## Status log

- 2026-12-11 — TODO10 created at HEAD `1d643946`.
- 2026-12-11 — Phase 1 core landed in the working tree: the dev-only
  Vite plugin starts/reuses the PTY host and waits for health before
  serving; `dev`/`dev:ui` share the Vite entry point; `waitForReady`
  has unit coverage; Playwright runs only Vite, so the suite exercises
  the plugin-owned host. Live check reads `pty · fish`; 66/66 e2e green
  (3.9 min). Ten-cold-start evidence and the spawn-failure status remain
  before the phase closes.
- 2026-12-11 — Phase 2 landed in the working tree: the e2e suite is split
  by topic (`boot`, `windows`, `input`, `notes`, `find`, `satellites`,
  `persistence`, `visual`) behind one `tests/support.ts` fixture (`page`
  clears storage once per tab and boots the seed windows); 66/66 e2e green
  at 2 workers in 2.5–2.9 min (target ≤2.5); 40 unit tests (was 31);
  `tests/support.ts` is 226 lines and the largest spec is 600 lines
  (was one 2237-line file).
  `src/cell-math.ts` now holds the pure grid math (cell, block, selection
  rows, wheel lines) with 9 unit tests; `src/live-node.ts` owns the live
  area lookups shared by `main.ts` and `api.ts`; the shortcut help table
  moved from `shortcuts.ts` to its only consumer, `bars.ts`; the `__zt`
  type is derived from `api.ts` instead of copied into `scripts/harness.ts`.
- 2026-12-11 — Cleanup pass on top of Phase 2: `src/node-ids.ts` owns the
  node-id scheme, `layout.ts` the stacking order, the DOM guard selectors
  live in `util.ts`, and the mirror frame moved to `src/terminal/mirror.ts`
  (the dev PTY host imports source, so a stale `dist/` cannot stop it).
  The e2e helpers wrap boot/reload/drag/node waits: 40 unit tests, 66/66
  e2e at 2 workers in 2.5–2.6 min.
- 2026-12-12 — Host-restart stability: a lost PTY transport no longer
  closes its window. The window keeps its last screen and
  `[pty disconnected]`, reports once, and is still captured for
  `Ctrl+Shift+Z` when closed deliberately, so a dev-server or PTY-host
  restart can no longer empty the space. Verified: app typecheck, ESLint,
  Prettier, 40 unit tests, 67/67 e2e at 2 workers in 2.6 min; a page with
  every `/pty` socket refused boots four visible sim windows.
- 2026-12-12 — Remote PTY access: with the dev page opened at the
  machine's LAN address, the browser's Origin is that address, the PTY
  host refused it with a 401, and every window fell back to the
  simulated shell (`zoom-shell`, not the system shell). The origin gate
  now admits loopback, every non-internal interface address and this
  host's name; other sites stay refused and port 5190 stays loopback.
  The stamped disconnect notice also paints now (one default-styled
  run plus a forced re-read on exit). Verified: app typecheck, ESLint,
  Prettier, 40 unit tests, 67/67 e2e at 2 workers in 2.4 min; the LAN
  URL boots `pty · fish` with the fish prompt
  (`shots/proof-pty-remote.png`). Tagged `zoom-terminal-working-2026-12-12`.

- 2026-12-12 — Refactor pass on top of the Phase 2 cleanup: overlays paint
  find matches through one quad sink (no module-level collector), docked
  plates keep one press stamp per pointer, the keyboard drops a closed
  window's sticky modifiers (a reopened window reuses the key), find closes
  the rename prompt (one transient bar at a time), PTY readiness has one
  boot/live adoption path, the PTY host owns one `spawn` start function,
  and the composition root, notes and focus shed single-use indirection.
  New e2e: stale modifiers after reopen, find closes rename. Verified:
  app typecheck, ESLint, Prettier, 40 unit tests, 69/69 e2e at 2 workers
  in 2.4 min.
- 2026-12-12 — Refactor pass on native chrome and host seams: frames
  resolve head/grip/pip hit areas and their anchors from the live core
  areas (one geometry, and the drawn pip width replaces the estimate that
  disagreed with it), docked plates build and match node ids through
  `node-ids.ts`, the `__zt` surface drops seven uncalled methods, 28
  single-file types leave the module surface, and scale labels,
  focus-and-frame, `cd` and the test canvas sampling each keep one seam.
  Verified: app typecheck, ESLint, Prettier, 40 unit tests, 69/69 e2e at
  2 workers in 2.7 min (an alternate port; the 5188 dev server kept
  running).
- 2026-12-12 — Mode reliability, after a plain-URL run silently booted
  zoom-shell windows: the boot probe no longer chooses the mode or swaps
  a slow PTY for sim. The URL (or the chip) picks `pty`/`sim`; plain
  pages always ask for the system shell, a missing host leaves its
  windows reporting a disconnected transport, and the dev plugin stops
  with the reason when its host cannot answer 5190. The root
  `pnpm run zoomterminal` is the supported entry point, and the boot
  readiness wait and both PTY-to-sim swap paths are gone. Verified:
  plain root-script run is `pty · fish` with four real shells; with
  `ZOOM_TERMINAL_NO_PTY=1` and a plain URL the chip reads
  `pty · connecting` and no `zoom-shell` window appears; a dummy 5190
  occupant stops the dev server with the port message. App typecheck,
  ESLint, Prettier, 40 unit tests, 69/69 e2e at 2 workers in 2.4 min.
- 2026-12-12 — Cleanup pass on the module seams: the saved layout and its
  sanitizer now share one field list, one `defAt` resolves pointer hits
  (plate only, or with the head strip), frame presses take one `beginAt`
  path, docked presses keep one stamp map and one parking end, notes
  pin/unpin and the welcome note share one mount path, `makeDef` builds
  its session inline, and the theme, satellite and page-sink tables lose
  their repeated shapes. `focusPart` lives in `util.ts` for focus and
  pointer. Verified: app typecheck, ESLint, Prettier, 40 unit tests,
  69/69 e2e at 2 workers in 2.5 min.
- 2026-12-12 — Resumed cleanup on top of the seam refactors: replayed
  the local fixes onto `origin/main` (`39803ff7..cde9e907`) without
  losing the durable-window, notice-paint or origin-gate fixes. The PTY
  origin policy now lives in `server/origin.ts` with unit coverage; a
  lost transport paints the notice even before its first frame; and
  one-shot motion cues cover chrome state, transient bars, pinned notes
  and status changes (off under `prefers-reduced-motion`). Verified:
  app typecheck, ESLint, Prettier, 45 unit tests, 69/69 e2e at 2
  workers in 2.6 min. Commits `4ef6f809`, `cd42580d`, `359542ad`.
- 2026-12-12 — Interaction enhancements: `Ctrl+Shift+U` jumps to the
  next unread window (wrapping, with an empty-state status), the mode
  chip shows a state dot, reports `pty · checking` with `aria-busy` and
  ignores repeat probes, a failed probe clears its stale shell name, and
  menubar buttons expose their chords through titles and
  `aria-keyshortcuts`. Verified: app typecheck, ESLint, Prettier, 45
  unit tests, 70/70 e2e at 2 workers in 2.6 min. Commits `d72904e3`,
  `95f665ff`.
- 2026-12-12 — Themes and notes control: `minimal` stays the base;
  `friendly` adds softer borders, static gradients, floating blur and
  one-shot blur entries, with matching canvas tokens and note cards.
  The menubar theme button persists the choice and reloads;
  `?theme=friendly` is a session override. Notes stay editable by
  default, with an optional global read-only mode that persists.
  Verified: app typecheck, ESLint, Prettier, 47 unit tests, 72/72 e2e at
  2 workers in 2.7 min. Commits `71849330`, `4ed731c2`.
- 2026-12-12 — Menubar pulldowns and live themes: the flat header is
  now Terminal/Notes/View/Theme menus with one-open state, outside and
  Escape close, and arrow navigation. The Theme menu applies tokens,
  frame heads, plates and note cards live, with no reload, and persists
  the radio choice. The Terminal menu adds duplicate, rename, close and
  reopen. Tests drive through the pulldowns and pin the live switch.
  Verified: app typecheck, ESLint, Prettier, 48 unit tests, 74/74 e2e at
  2 workers in 2.7 min; `pnpm run check` exit 0. Commit `ecffa411`.
- 2026-12-12 — Composition-root and seam cleanup: the URL inputs
  (`?mode`, `?program`, `?args`) moved from `main.ts` into `boot.ts`, so
  the composition root no longer parses the page's URL. One
  `withFocused` action answers the duplicate, close and font menu paths
  with one hint (`util.needFocus`), `overDomSurface` tests the live
  window rects without copying them, the mode chip paints straight from
  `terms`, and the boot status names the transport beside the camera
  hint instead of overwriting it before it ever painted (new e2e
  keeper). The theme surfaces share one light/dark `pick`, the frame
  close button is built once, `shortcuts.ts` focuses and frames through
  one helper, the docked plate content is the platform's
  `PlateNodeData` shape (no re-declared field list), the PTY host stops
  its pending push through one helper, and the simulated `mkdir`/`touch`
  link the path they already resolved. Verified: app typecheck, ESLint,
  Prettier, 48 unit tests, 75/75 e2e at 2 workers in 2.9 min;
  `src/main.ts` 570 → 531 lines.

- 2026-12-12 — Cleanup pass on live themes and the PTY mirror: the
  selection and find overlays read one live `tint` on each paint instead
  of capturing strings at mount, so a theme switch recolours them. The
  notes restore path separates saved adoption from the first-run
  welcome, the saved-layout sanitizer shares one `flagOf`/`sideOf`, and
  the menu Escape has one owner (the window handler). The PTY host
  disposes a replaced xterm mirror and ignores the killed program's
  late output, exit and mirror replies, so a respawn cannot write into
  the next session or leak its scrollback; the shot script drops its
  filter for debug logs that no longer exist, and `NotesLock` leaves
  the module surface. Verified: app typecheck, ESLint, Prettier, 49
  unit tests, 75/75 e2e at 2 workers in 2.6 min; `pnpm run check`
  exit 0.

## Revision notes

This second draft improves the first in five ways:

1. **Fast feedback moves before the composition-root split.** The
   largest refactor then runs against a ~2.5 min suite, not a 4.1 min
   one. The shell fix stays first because it is small and user-visible.
2. **Baseline is a short measurement pass, not a code phase.** It
   calibrates the retry budget and the find/chrome triggers, then
   records numbers.
3. **The dev gate lives in Vite, not in a per-app launcher.** A
   dev-only plugin starts or reuses the PTY host and waits for health
   before serving. `dev` and `dev:ui` therefore agree, and a standalone
   `run server` is still reused instead of duplicated.
4. **Test parallelism follows file splits, not `fullyParallel`.** Each
   file keeps its own storage reset and boot; PTY workers are capped.
5. **Find and chrome are measure-first with named triggers.** No
   protocol or spec-diff work unless the numbers cross the budget.

## Success criteria

| Area      | Baseline                             | Target                                                    |
| --------- | ------------------------------------ | --------------------------------------------------------- |
| Startup   | Slow host can silently become `sim`  | 10/10 cold launches are `pty`; `?mode=sim` stays explicit |
| Structure | `src/main.ts` 814 lines              | ≤550 lines; stretch ≤500; no behaviour change             |
| Feedback  | 66 e2e ~4.1 min, 14 unit tests       | e2e ≤2.5 min at 2 workers; ≥30 unit tests                 |
| Find      | Unmeasured full-buffer dump          | Numbers recorded; server search only if triggered         |
| Chrome    | Unmeasured crowded-wall sync         | Numbers recorded; optimization only if triggered          |
| Polish    | Shots pre-date chip/keyboard changes | Shots reviewed; keyboard-only pass; docs current          |

## Phase 0 — Baseline (P0, measurement only)

Goal: replace estimates with reproducible numbers before changing code.

1. **Cold start.** Stop all servers and run `pnpm run dev` ten times.
   Record time from process start to `/pty-health`, page
   `__zt.ready === true`, and the resulting mode. No committed harness
   yet; numbers go in the status log.
2. **E2E cost.** Run the app suite with the JSON reporter and record
   per-test durations, worker count and retry count:
   `pnpm exec playwright test --config playwright.config.ts --reporter=json`.
3. **Find cost.** One-off run at 5k and 25k retained lines: history
   dump bytes/time, first-match latency and step latency. Phase 4 owns
   the reusable script.
4. **Chrome cost.** One-off 4/8/16/24-window run: projection and
   `frames.syncChrome` time. Phase 5 owns the reusable bench.
5. **Thresholds.** Write observed numbers and the chosen budgets
   (probe window, find latency, chrome sync) in the status log.

Exit: every gap above has a number; Phase 1's probe budget comes from
the cold-start distribution.

## Phase 1 — Shell-first startup (P0)

Goal: a default launch never silently becomes simulated because the
PTY host was still booting.

1. **Gate Vite itself on PTY health.** `plugins/pty-host.ts` is a
   dev-only Vite plugin (`apply: 'serve'`): it reuses an already
   answering host, otherwise spawns `tsx server/pty-host.ts` on
   `ZOOM_TERMINAL_PTY_PORT` and waits for `/pty-health` before Vite
   serves. It kills the child on server close/process exit.
   `ZOOM_TERMINAL_NO_PTY=1` opts out for simulated-only runs.
2. **One Vite entry point.** `dev` and `dev:ui` both run the same Vite
   command; `scripts/dev.ts` is deleted. `run server` still runs the
   host alone for external/preview use, and the plugin reuses it. The
   shot/render harness sets `ZOOM_TERMINAL_NO_PTY=1`. Playwright starts
   only Vite, so the e2e suite exercises the plugin-owned host path.
3. **Make health honest.** `/pty-health` reports `{ ok, shell, ready }`.
   Resolve the shell as `ZOOM_TERMINAL_SHELL` → `$SHELL` →
   `os.userInfo().shell` (landed) → `COMSPEC` on Windows or `/bin/bash`
   elsewhere. If an absolute path does not exist, answer 503 instead of
   advertising a broken PTY; a bare command name is trusted to `PATH`.
4. **Keep the browser probe as the second line.** `probePty` remains
   the fallback for static builds, preview servers and
   `ZOOM_TERMINAL_NO_PTY=1`. Pick its retry budget from Phase 0.
   `?mode=sim` remains an explicit override.
5. **Keep the chip retry.** Clicking `sim` re-probes and makes new
   terminals use the system shell. Existing simulated windows stay
   simulated; auto-replacing them would discard state and is out of
   scope.
6. **Surface spawn failures.** A failed spawn already stamps the window
   with `[spawn failed: …]` and closes it. Carry the message through
   `TermSession.exitReason?()` so `removeTerminal` can put it in the
   menubar/live region once, instead of only a generic “exited”.

Tests and gate:

- Unit-test the readiness wait with an ephemeral `node:http` server
  (ready, malformed body, timeout, child exit). No global mocks.
- Keep the boot assert (`mode === 'pty'`, every seed window
  `kind === 'pty'`) and the chip-retry e2e.
- Extend the failed-spawn e2e to assert the reason reaches the status
  line.
- Cold-start evidence: 10/10 first page loads are `pty`; `?mode=sim`
  still starts sim; a `ZOOM_TERMINAL_NO_PTY=1` run still serves.
- Gate: 10/10 cold launches, no page load before `/pty-health`; a
  missing host still reaches the UI within the timeout with the chip
  remedy.

Risks and rollback:

- Gating delays the UI when the host is broken. Cap the wait, start Vite
  regardless on timeout, and keep the chip remedy.
- The plugin owns a child process. Verify close/exit cleanup and that a
  Vite restart reuses the answering host rather than spawning a second
  one. Revert is one plugin import plus the package scripts.
- `dev` and `dev:ui` now agree. Confirm the README and any deployment
  notes do not still describe a separate UI command.

## Phase 2 — Fast feedback loop (P1)

Goal: most rules fail in seconds; the browser suite covers integration
only and runs in parallel.

1. **Shared e2e fixture.** Move helpers (`boot`, `defsOf`, `typeIn`,
   `framePointOf`, `clickDock`, overlay/glyph probes) into
   `tests/support.ts` and export one `test` fixture that clears
   `localStorage` and boots the page. Keep the current five-second
   polls meaningful.
2. **Split by topic.** Files: `boot.spec.ts` (boot, capabilities,
   mode), `windows.spec.ts` (frames, drag, resize, raise, pips),
   `input.spec.ts` (focus, chords, paste, IME, selection),
   `notes.spec.ts`, `find.spec.ts`, `satellites.spec.ts`
   (panel/keyboard), `persistence.spec.ts` (layout, PTY, reload) and
   `visual.spec.ts` (DPR, glyphs, matrix, reduced motion). Keep the
   assertions; only move them.
3. **Parallel workers.** Playwright parallelizes files; add a `workers`
   option to the shared `browserSuite` helper (start at 2) and set it
   in the app config. Do not use `fullyParallel`; per-file isolation
   is the safety boundary. Cap workers if PTY load causes flakes.
4. **Extract pure logic for unit tests.**
    - `src/shell-fs.ts`: `resolvePath`, `parentAndName`, `linkEntry`,
      and the `mkdir`/`touch`/`cat` rules currently inside
      `shell-app.ts`.
    - `src/cell-math.ts`: cell-in-rect clamping, cell world rects,
      `wheelLines`, selection row spans.
    - Existing pure seams: note sanitizing, docked topmost stack order,
      frame spec diffing.
5. **Measure the split.** Record per-file durations and worker count.
   Target ≤2.5 min wall at 2 workers, zero retries. A flake is a bug:
   isolate shared state rather than adding retries.

Tests and gate:

- Unit tests ≥30, including a direct `createShellApp` path for the
  filesystem commands changed in `463cb65f`.
- Same behavioural suite, all green in parallel.
- No test deleted to hit the time target.

Risks and rollback:

- Parallel PTY sessions are real processes. Cap workers, close contexts
  per test, keep the host loopback-only.
- File splits can duplicate setup. One exported fixture, imported
  everywhere; no test-local copies.

## Phase 3 — Smaller composition root (P1)

Goal: `main.ts` remains where the host is assembled, not where boot,
frame actions and persistence policy live together. Phase 2 now makes
this refactor cheap to verify.

1. **`src/initial-defs.ts`** — pure
   `initialDefs({ saved, seed, makeDef, program, args })` moved from
   `main.ts:664`, plus `bootBanner` if it fits the save shape.
   Unit-test saved-vs-seed, first-window program/args and sim scrollback
   restore.
2. **`src/frame-host.ts`** — the `FramesHost` callbacks currently
   inline at `main.ts:562` (`onGrab`/`onMove`/`onResize`/`onScale`/
   `onAction`/`onNoteResize`). Keep the action switch as one table over
   `FrameAction`; pass the host context explicitly.
3. **`src/boot.ts`** — renderer mount, minimap opt-in, notes mount, PTY
   probe, initial defs adoption, space creation, clock and API install.
   It is a command, not a new public seam; pass live surfaces in one
   context object.
4. **Optional small seams if still over target:** `src/mode-chip.ts`
   (paint/retry) and `src/page-sink.ts` (renderer sink). Add only if
   they remove real coupling, not to chase a line count.
5. **Keep UI construction in `main.ts`** (overlays, find, focus, bars,
   shortcuts, pointer, frames, menu buttons). No generic container or
   second composition root.

Tests and gate:

- No behavioural change: full e2e, unit tests, typecheck and
  `pnpm run check` clean.
- `wc -l src/main.ts` ≤550; document any stretch to 500.
- No new `any`; no renderer/contract changes.
- A short module map in the README points at the new modules.

Risks and rollback:

- Circular imports. Pass functions through context types; never import
  `main.ts` from a helper. Move pure defs first, then frame host, then
  boot; each a revertible commit.
- Boot order is observable (notes before frame sync; the space after
  focus wiring). Keep the order in the test evidence.

## Phase 4 — Find-in-scrollback (P2, conditional)

Goal: decide TODO8 §2 with numbers, not speculation.

1. **Benchmark.** Add `scripts/find-bench.ts` (or extend
   `render-bench.ts`): PTY shell, `seq 1 20000`, open find, measure
   history-dump bytes/time, first-match latency and step latency at
   5k and 25k retained lines.
2. **Trigger.** If first-match p95 exceeds the Phase 0 budget (initial
   target ≤100 ms at 5k) or stepping exceeds ~50 ms, move search
   server-side:
    - client `{type:'search', query, insensitive}`;
    - server reuses the current buffer revision, matches with the same
      semantics as `terminalFindInLines`, returns absolute indices;
    - client paints from those indices and keeps the client scan for
      simulated sessions.
3. **Otherwise close the trigger** with the numbers in the status log.
   No protocol surface without evidence.

Tests and gate:

- Existing three find e2e tests stay green.
- Add a server-search unit test if the path lands; record a benchmark
  budget and a regression run.

## Phase 5 — Chrome sync budget (P3, measure only)

Goal: know whether a crowded wall pays for status churn.

1. Extend the render bench with 4/8/16/24 framed windows, one producing
   output and one scrolling.
2. Measure projection and `frames.syncChrome` time. Today every sync
   builds every spec and serializes it to detect changes.
3. Implement only on trigger (p95 frame miss or sync >4 ms): compare
   stable fields per spec, skip serialization for unchanged defs, or
   carry a revision counter from `terms`/`focus`.
4. Keep the at-rest model identical; frame patches remain changed-only.

Tests and gate: bench numbers for each window count; existing frame,
raise, drag and a11y tests remain the behavioural gate. Revert the
optimization if it does not beat the measured baseline.

## Phase 6 — Polish, accessibility and docs (P1)

1. **Shots.** Run `pnpm shot`; review `01-overview` (mode chip button),
   `02/03` (head/grip), `06b` (satellite) and `12-keyboard` (new
   punctuation row) at DPR2, plus the light scheme. At-rest UI changes
   are allowed only where a control gained a real affordance.
2. **Keyboard-only pass.** Tab/Enter/Space through the mode chip retry,
   find case toggle, help card, satellites and on-screen keyboard; check
   focus-visible and the a11y mirror. Add one e2e only if the pass finds
   a broken path. Give the mode chip a dynamic accessible name that
   includes the shell or the retry action.
3. **Docs.** Update `README` run/mode section (gate, retry semantics,
   shell fallback) and the TODO10 status log. Remove stale references
   to pre-TODO9 DOM paths.
4. **Dead-code audit.** Add `app/zoom-terminal` to `knip.json` entries
   (`tests/*.spec.ts`, `scripts/*.ts`, configs) and clear real findings;
   keep bench/review scripts even if unused from production.

Gate: `pnpm run check` clean; shots reviewed; no stale README claims;
`capabilities` still a superset.

## Sequencing and effort

```text
0 baseline
  └─ 1 shell-first startup
       └─ 2 fast feedback
            └─ 3 composition root
                 ├─ 4 find (measure; implement only if triggered)
                 ├─ 5 chrome (measure; implement only if triggered)
                 └─ 6 polish/docs
```

- Phase 1 is small and user-visible, so it goes first.
- Phase 2 precedes Phase 3 so the largest refactor gets the fast suite.
- Phases 4 and 5 are measurement gates; they can run in parallel after
  Phase 3 if both triggers are crossed.
- Each phase is one or more revertible commits, not one large drop.

Effort: Phase 0 S, Phase 1 M, Phase 2 M, Phase 3 M, Phase 4 S–M,
Phase 5 S, Phase 6 S.

## Decisions

- **Startup ownership:** the dev-only Vite plugin owns the PTY host, not
  a per-app launcher. This covers `dev`, `dev:ui` and any external Vite
  invocation with one mechanism; a healthy standalone `run server` is
  reused, never duplicated.
- **Test parallelism:** split by behaviour file and cap workers. This
  gives isolation for free; `fullyParallel` would put every PTY test in
  the same scheduling pool without a stronger safety boundary.
- **Performance work:** measure first. Find and chrome sync stay
  unchanged unless Phase 4/5 crosses a named budget.
- **Sim upgrades:** new terminals only. Replacing live simulated
  windows after a late host start is destructive and stays out.

## Standing triggers and deliberate non-goals

Carried from TODO8/TODO9:

- **Pinned terminal** — revisit only on a concrete daily-use miss
  (TODO8 §1). The pip and focus chords remain the answer.
- **PTY find efficiency** — Phase 4; measure before adding server
  search.
- **Frame chrome sync** — Phase 5; measure before optimizing.
- **Mode** — a plain URL always asks for the system shell and `?mode=sim`
  is the only simulated mode. A host that cannot start stops the dev
  server with the reason; a host that stops answering leaves disconnected
  windows, never simulated substitutes.

Deliberately not now:

- Auto-upgrading existing simulated windows to PTY after a retry. New
  terminals use the system shell; replacing live windows would discard
  sim state and needs a product decision.
- A pinned/HUD terminal mirror (TODO6 C4 / TODO8 §1).
- New renderer/contract surface. TODO9 closed the host migrations; this
  plan is app-scoped unless Phase 4 proves a protocol change is needed.
- Generic plugin/session abstractions for one demo app.

## Definition of done (per phase)

Same contract as TODO6 §6 / TODO9:

- `pnpm run check` clean (or the package-scoped equivalent while
  iterating); Playwright green with a behavioural test for new
  behaviour and no brittle timing;
- shots recaptured and reviewed when at-rest UI changes;
- UI at rest unchanged or smaller; `capabilities` still a superset;
- the status log updated with evidence and commit hashes;
- if the file closes, write `TODO11.md` for remaining triggers instead
  of appending wishes here.

## Next session — remaining triggers

- Local `main` is `origin/main` (`cde9e907`) plus the three stability
  fixes and this cleanup; the tag `zoom-terminal-working-2026-12-12`
  still points at `5643e588`.
- Phase 4 (PTY find) and Phase 5 (frame chrome sync) remain
  measure-first; do not touch them without a crossed budget.
- Phase 6 remains: review shots after the motion cues, audit the
  README claims, and keep `capabilities` a superset.
- Do not run the e2e suite on `:5188` while the app is in use: the suite
  owns the port and kills the tab's sockets mid-run.
- `app/zoom-terminal/shots/` is gitignored (the proof captures live
  there); `TODO.daemon.md` at the root is untracked and pre-existing.
