# TODO7 — Zoom-terminal: deferred remainder from TODO6

Purpose: everything TODO6 deliberately did not finish, recorded so a fresh
session can resume without re-deciding it. Judge against the same five
words as TODO6 §0 (usable, useful, flexible, reliable, beautiful).
Read `TODO6.md` §0 (fresh-session protocol) and §4 (architecture map and
hard-won lessons) first; `TODO5.md` is closed history. Dev loop, test
commands and ports are unchanged (`app/zoom-terminal/`: `pnpm run dev`,
`pnpm typecheck`, `pnpm test:e2e`, `pnpm shot`; vitest:
`pnpm exec vitest run app/zoom-terminal/tests` from the repo root —
Playwright only matches `*.spec.ts`, unit tests are `*.test.ts`).

Current state at handoff: 43/43 e2e, 15/15 unit tests, typecheck clean,
shots recaptured and reviewed. TODO6 Phases A/B/C1/C2/D are done.

---

## 1. Restore re-enable, per surface (was TODO6 C3)

Layout restore is **on** (step 1 below); scrollback and notes stay off
until their surfaces earn it: the space hosts arbitrary TUI apps, not
just shells, and snapshotting foreign state generically is the risk
TODO6 C3 recorded. Switches: `LAYOUT_ENABLED = true` /
`RESTORE_ENABLED = false` in `src/main.ts` (`zoom-terminal:layout-v2`),
and the notes switch still false in `src/notes.ts`
(`zoom-terminal:notes-v2`).

Order, one surface at a time, each behind its own deliberate flip:

1. **Layout** (`layout-v2` in main.ts) — **done**: `LAYOUT_ENABLED = true`.
   Window grid/offset/font/side/parking/cwd boot back across reloads,
   sanitized by `sanitizeSavedTerms` (`src/text.ts`); every mutation path
   saves (add/duplicate/move/resize/scale/panel/rename/close/feature
   settle). `persistence` capability advertised. Scrollback lines are not
   written while step 3 is off. E2E: 'layout persists across reload' plus
   the legacy-value test now boots the sanitized entry for real.
2. **Notes** (`notes-v2` in notes.ts): flip its switch only after layout.
3. **Scrollback on reopen/boot** (sim only; PTY reopen already relaunches
   in cwd): last, because it carries the most app-state assumption.

Done when (per surface): flipping that surface's switch passes e2e with
only intentional expectation changes (reopen test gains scrollback back
for surface 3); `persistence` is restored to `capabilities` in main.ts
**and** to the spec's superset list in the same commit; shots recaptured.

## 2. Light theme (TODO6 Phase D stretch, not attempted)

`themeFromDesignTokens` already abstracts colours on the renderer side,
but `index.html` CSS vars (`--bg`, `--panel`, …) and the `#16191d` matrix
hardcodes in main.ts/satellite.ts are dark-only. Add a second token set
selected by `prefers-color-scheme`, thread it through the three hardcoded
colours, and verify 01/06b/07 in both schemes. Ship only if both read as
the same minimalist object; otherwise delete the attempt.

## 3. Pinned terminal (TODO6 C4 — decided against, revisit trigger)

Decision at TODO6 close: do not ship a HUD terminal mirror; the pip
(busy/unread/scrolled-back) plus `Ctrl+Shift+0`/focus chords already
cover the log-tail-watcher job. Revisit **only** if daily use shows a
concrete miss (e.g. repeatedly diving to `logs` just to check the last
line). If revisited, prototype behind the satellite and be prepared to
delete it again.

## 4. PTY find efficiency (watch item, no action yet)

Find-in-history for PTY windows works by dumping the mirror buffer
(`history` message in `server/pty-host.ts`, throttled to 1/s by
`pty-app.ts`) and matching client-side over up to `ZOOM_TERMINAL_SCROLLBACK`
(default 5000) lines. That is fine locally today. Only if profiling
shows the dump (or the matches) hurting while find is open, move search
server-side (`{type:'search', query}` → absolute match indices) and keep
the client's absolute-index contract (`historyLines`/`viewTop` in
`src/session.ts`) unchanged.

---

## Definition of done (per increment)

Same contract as TODO6 §6: typecheck clean; e2e green with a behavioural
test for new behaviour (none brittle); shots recaptured and reviewed;
UI at rest unchanged or smaller; `capabilities` still a superset; this
file updated. Write `TODO8.md` successor when this file is checked off.
