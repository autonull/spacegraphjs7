# TODO8 — Zoom-terminal: standing triggers carried from TODO7

Purpose: TODO7 is complete (§1 restore all surfaces, §2 light theme).
What remains is not a task list but two revisit triggers, recorded so a
fresh session can resume without re-deciding them. Judge against the
same five words as TODO6 §0 (usable, useful, flexible, reliable,
beautiful). Read `TODO7.md` for the completed history. Dev loop, test
commands and ports are unchanged (`app/zoom-terminal/`: `pnpm run dev`,
`pnpm typecheck`, `pnpm test:e2e`, `pnpm shot`; vitest:
`pnpm exec vitest run app/zoom-terminal/tests` from the repo root —
Playwright only matches `*.spec.ts`, unit tests are `*.test.ts`).

Current state at handoff: 46/46 e2e, 18/18 unit tests, typecheck clean,
shots recaptured and reviewed in both colour schemes. Layout, sim
scrollback and notes all persist across reloads; PTY sessions relaunch
fresh in their saved cwd by design.

---

## 1. Pinned terminal (TODO6 C4 — decided against, revisit trigger)

Decision at TODO6 close: do not ship a HUD terminal mirror; the pip
(busy/unread/scrolled-back) plus `Ctrl+Shift+0`/focus chords already
cover the log-tail-watcher job. Revisit **only** if daily use shows a
concrete miss (e.g. repeatedly diving to `logs` just to check the last
line). If revisited, prototype behind the satellite and be prepared to
delete it again.

## 2. PTY find efficiency (watch item, no action yet)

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
UI at rest unchanged or smaller; `capabilities` still a superset.
