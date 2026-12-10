# TODO7 — Zoom-terminal: deferred remainder from TODO6

Status: **complete** — §1 (restore, all three surfaces) and §2 (light
theme) shipped; §3/§4 carry forward as standing triggers in `TODO8.md`.

Purpose: everything TODO6 deliberately did not finish, recorded so a fresh
session can resume without re-deciding it. Judge against the same five
words as TODO6 §0 (usable, useful, flexible, reliable, beautiful).
Read `TODO6.md` §0 (fresh-session protocol) and §4 (architecture map and
hard-won lessons) first; `TODO5.md` is closed history. Dev loop, test
commands and ports are unchanged (`app/zoom-terminal/`: `pnpm run dev`,
`pnpm typecheck`, `pnpm test:e2e`, `pnpm shot`; vitest:
`pnpm exec vitest run app/zoom-terminal/tests` from the repo root —
Playwright only matches `*.spec.ts`, unit tests are `*.test.ts`).

Current state at handoff: 44/44 e2e, 15/15 unit tests, typecheck clean,
shots recaptured and reviewed. TODO6 Phases A/B/C1/C2/D are done.

---

## 1. Restore re-enable, per surface (was TODO6 C3)

All restore surfaces are **on**: `LAYOUT_ENABLED = true` and
`RESTORE_ENABLED = true` in `src/main.ts` (`zoom-terminal:layout-v2`),
notes switch true in `src/notes.ts` (`zoom-terminal:notes-v2`). PTY
sessions relaunch fresh in their saved cwd (their `restore()` is a
no-op by design); sim scrollback round-trips. Notes load through a
sanitizer mirroring the layout one, and geometry saves are debounced.

Order, one surface at a time, each behind its own deliberate flip:

1. **Layout** (`layout-v2` in main.ts) — **done**: `LAYOUT_ENABLED = true`.
   Window grid/offset/font/side/parking/cwd boot back across reloads,
   sanitized by `sanitizeSavedTerms` (`src/text.ts`); every mutation path
   saves (add/duplicate/move/resize/scale/panel/rename/close/feature
   settle). `persistence` capability advertised. Scrollback lines are not
   written while step 3 is off. E2E: 'layout persists across reload' plus
   the legacy-value test now boots the sanitized entry for real.
2. **Notes** (`notes-v2` in notes.ts) — **done**: switch on; text, pin
   state and placement persist (debounced saves on typing/drag/resize);
   stored notes sanitized on load; the pinned welcome note is back for a
   first run. E2E: the note lifecycle test asserts text + world position
   across reload.
3. **Scrollback on reopen/boot** (sim only; PTY reopen already relaunches
   in cwd) — **done**: `RESTORE_ENABLED = true`; only sim lines are
   written (PTY lines are never read back). E2E: reopen test now asserts
   the echoed line returns, plus 'sim scrollback survives reload'.

## 2. Light theme — **done**

Second token set selected by `prefers-color-scheme`: `LIGHT_TOKENS` in
main.ts, a light `@media` override of the CSS vars in index.html, and
the three node-surface hardcodes threaded through `SURFACE` in util.ts
(matrix card, satellite panel, note card). Verified by screenshot in
both schemes (overview + satellite dive): both read as the same
minimalist object. Review shots stay pinned to dark (`colorScheme` in
scripts/shot.ts); Playwright's default light emulation now exercises
the light boot path in e2e.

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
