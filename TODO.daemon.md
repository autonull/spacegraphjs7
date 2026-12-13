# TODO.daemon — Zoom-terminal: resident PTY host, reattachable sessions

Purpose: a graph window should survive a page reload, a second viewer and
an accidental close without giving up its real program or scrollback.
Today the browser tab owns the shell: `ws.on('close', shutdown)` kills the
PTY (`server/pty-host.ts:267`), so every reload relaunches the program
fresh and `Ctrl+Shift+Z` can only re-run the shell
(`src/terms.ts:264`).

The fix is not a multiplexer. The host already owns the durable screen —
the headless xterm mirror in `server/pty-host.ts:154` — and only the
process lifetime is thrown away. Outsource that to a **resident session
registry** inside the existing host. No new binary, no alternate screen, no
`Ctrl-b`/`Esc` conflicts, and `TermSession`, the WS frame and the
persisted layout stay as they are.

Verdict on tmux (decision D1): not the substrate. Keep it as a deferred,
per-window escape hatch for reboot survival and for attaching a plain
terminal. See §12.

This file is a specification. Nothing here is implemented yet.

## 0. Current seam map

| Seam | Where | Behaviour today |
| --- | --- | --- |
| One WS = one session | `server/pty-host.ts:83` | connection-local `proc`, `term`, `viewTop`, caches |
| Spawn | `server/pty-host.ts:154` | `pty.spawn` per connection; `spawn` msg is the only open |
| Push | `server/pty-host.ts:129` | 16 ms timer per connection, snapshot per connection |
| Teardown | `server/pty-host.ts:267` | WS close kills the PTY |
| Client open | `src/pty-app.ts:33` | `createPtySession` opens WS, sends `spawn` on open |
| Client loss | `src/pty-app.ts` | close → `markDisconnected`, `disconnected()` stays true |
| Close window | `src/terms.ts:271` | `removeTerminal` → `dispose()` kills the process |
| Reopen | `src/terms.ts:249` | capturable close only; PTY relaunches fresh in saved cwd |
| Session surface | `src/session.ts:41` | `TermSession`: `snapshotState`, `historyLines`, `sever`, … |
| Persisted layout | `src/layout.ts:156` | key, title, grid, cwd, command/args; no process state |

The frame the client renders is already a full snapshot of the screen
(`terminalMirrorSnapshot(term, viewTop)`), so a second attachment needs
only a replay, not a new transport.

## 1. Goals and non-goals

Goals

- Reattach a window after reload, disconnect, undo-close or a second tab.
- Survive the browser, never the host process (host restart = fresh
  sessions, as today).
- Keep scroll, history dump, find, cwd and title exact — no alt-screen
  scraping, no per-frame subprocess.
- No visible change for a single viewer.
- Fully backward compatible WS protocol: a client that sends `spawn` and
  nothing else still works.

Non-goals

- Surviving host restart or machine reboot. Deferred to the tmux hatch
  (§12) if ever needed.
- Panes inside a window. One session = one screen.
- tmux/zellij/abduco integration. See §12.
- Changes to the simulated shell path.
- Persisting anything new on disk or in localStorage.

## 2. Session model

`Session` is process-local to the host and keyed by the window key:

```ts
type Viewer = {
    ws: WebSocket
    /** This viewer's scroll position; undefined = follow live. */
    viewTop?: number
    cols: number
    rows: number
    alive: boolean // pong tracking
}

type Session = {
    key: string
    proc: pty.IPty
    term: Terminal // headless mirror, one per session
    viewers: Set<Viewer>
    cols: number // max over viewers
    rows: number
    cwd: string
    winTitle: string
    historyRev: number
    historyCache?: string[]
    historyCacheRev: number
    /** One push timer per session, not per viewer. */
    pushTimer?: NodeJS.Timeout
    /** Set when the last viewer detaches; unref'd. */
    killTimer?: NodeJS.Timeout
    detachedAt?: number
}
```

- `viewTop` moves from the connection to the viewer: scrolling is per
  viewer, the mirror buffer is shared.
- `historyCache` stays session-level (the dump does not depend on
  `viewTop`); `history` replies go to the requesting viewer only.
- `refresh` (cwd read via `/proc/<pid>/cwd`, `pty-host.ts:113`) runs once
  per push tick, not once per viewer.
- The 16 ms `schedulePush` timer moves to the session and broadcasts
  `terminalMirrorSnapshot(term, viewer.viewTop)` per viewer. One viewer
  costs exactly what it costs today.

Files: extract `server/sessions.ts` (registry, TTL, resize arbitration,
snapshot fan-out) so it is unit-testable with an injected clock; keep
`server/pty-host.ts` as the WS/HTTP adapter.

## 3. Protocol

Backward compatible. New messages are optional and additive.

```
client → {type:'attach', key}          // reattach, no spawn
client → {type:'spawn', key?, cols, rows, cwd?, command?, args?}
                                       // key present: attach-or-create
client → {type:'detach'}               // drop this viewer, keep the session
client → {type:'input'|'resize'|'scroll'|'bottom'|'history'|'kill'}  // unchanged

server → {type:'screen', key, cause, …snapshot}   // key added on every frame
server → {type:'exit', code, message?}            // program ended, unchanged
server → {type:'attach-failed', key}              // no live session for key
```

Rules

- `spawn` with no `key` behaves exactly as today (new session, fresh key
  generated server-side and reported in the first `screen` frame).
- `spawn` with a `key` is attach-or-create: attach when a live session
  holds the key, otherwise create one under that key.
- `attach` never creates. Missing → `attach-failed`; the client falls back
  to `spawn` with the same key.
- `cause` gains `'attach'`. The client treats it as a ready frame, not as
  output (`lastOutputAt` only advances on `'output'`).
- `kill` still ends the program and every viewer gets `exit`. `detach` and
  WS close keep the program.
- `screen.key` lets the client learn a server-generated key without a
  second message.

Client (`src/pty-app.ts`)

- On WS open send `attach {key}`. On `attach-failed`, send `spawn` with
  the same key (the existing payload).
- On a `screen` frame with a different `key`, adopt it.
- `detach`/close no longer bypasses `exited()`/`disconnected()`; a
  reattach clears `isDisconnected` and stamps the live mirror.

## 4. Lifecycle

| Event | Action |
| --- | --- |
| First attach / spawn | create session, viewer count 1 |
| Second viewer | join viewers, send replay frame, no new process |
| Viewer detach / WS close | remove viewer; last one starts TTL |
| TTL expiry | kill session, drop buffers, remove from registry |
| `attach` within TTL | cancel TTL, replay snapshot, resume |
| `kill` msg / program exit | kill session now, `exit` to all viewers |
| Window close (`Ctrl+Shift+W`) | **detach** + TTL, not kill |
| Undo-close (`Ctrl+Shift+Z`) | attach under the captured key within TTL |
| Closed stack overflows (>10) | kill the evicted session |
| Host shutdown SIGINT/SIGTERM | kill every session, no orphans |
| Host restart | empty registry; every attach fails → fresh spawn |

- Default TTL 15 min, `ZOOM_TERMINAL_SESSION_TTL` in ms; `0` keeps
  sessions until explicit close (service mode).
- `killTimer.unref()` so a detached session never keeps the dev host
  alive; `pushTimer` likewise.
- Explicit close is the only path that must not leak: eviction and host
  shutdown must clear timers and kill.
- `reopenClosed` (`src/terms.ts:249`) reuses the captured key when it is
  still free (`defOf(closed.key)`), which is exactly the reattach key;
  when the key was taken, reopen stays a fresh spawn and says so.
- Reopen status for a still-live PTY session becomes
  `reattached <title> — scrollback intact`; the README's
  "real PTY programs relaunch fresh" caveat is removed.

Edge cases

- Attach to a session whose program already exited: registry drops the
  entry on exit, so the reply is `attach-failed` → fresh spawn.
- Two simultaneous `spawn {key}`: the event loop serialises them; the
  second sees the live session and attaches.
- Close then reopen after TTL: fresh spawn, scrollback empty (documented).
- Duplicate window: fresh key (`freshTerm()`, `src/terms.ts:129`), no
  collision, no attach.
- Broadcast (`Ctrl+Shift+B`): unchanged; input fans out to every window's
  session, each with one viewer or more.

## 5. Replay

On attach, immediately send one `screen` frame with `cause: 'attach'`,
`top`/`history` from the viewer's (fresh, live) `viewTop` and the shared
buffer. No 60 ms "prime" delay is needed: the mirror already holds the
screen.

- Do not clear the client's `dump` on attach: the session's `historyRev`
  invalidates the memo in `src/find.ts` only when the buffer changed.
- Replay must not count as output (`busy`, `unread` unaffected).

## 6. Resize arbitration

- Session grid = max over attached viewers (the mirror can only be one
  size; a smaller viewer scales the cells, as the graph already scales a
  terminal node).
- Only resize when the max actually changes, so attach/detach cannot
  oscillate the PTY.
- Last viewer's size persists as the session's size.
- A `resize` message still carries the viewer's grid; the server stores it
  on the viewer, then recomputes.

## 7. Scroll, history, find

Unchanged code paths, per viewer:

- `scroll`/`bottom` set/clear `viewer.viewTop` and push one frame to that
  viewer only.
- `history` serves the session cache; `historyRev` invalidates on
  output/resize exactly as today.
- Find still runs on the client over the dump. Two viewers never share a
  scroll position or a find result.

## 8. cwd and title

- Same `/proc/<pid>/cwd` read, now once per session per push tick; every
  viewer in the frame gets it.
- Same OSC title tracking; `onTitleChange` pushes to all viewers.
- No tmux `display-message`, no control mode, no per-frame subprocess.

## 9. Persistence

- No new saved fields. `SavedTerm` (`src/layout.ts:156`) already carries
  the key, which is the session identity, plus cwd/command/args for a
  fresh spawn after host restart.
- No session ID in localStorage or on disk: sessions are host-lifetime
  only. This is the line between this spec and the tmux hatch.
- `zoom-terminal:layout-v2` stays the only persisted shape; keys already
  survive reloads, so no migration.

## 10. Service and diagnostics

- Dev: the Vite plugin starts the host as a child (`vite.config.ts`), so
  host restarts lose sessions — accepted, same as today's process loss.
- Reuse: `/pty-health` already lets the plugin reuse a running host;
  keeping that host resident (for example a user unit or a long-lived
  `pnpm run server`) makes reattach work across `vite` restarts too.
  No new script is required; document `pnpm run server` as the resident
  option.
- Port bind stays the single-instance lock (5190); a second host logs
  `EADDRINUSE` and exits.
- `/pty-health` gains `{ sessions, attached }` (numbers only).
- `GET /pty-sessions` (localhost only, JSON): `key`, `pid`, `cols`,
  `rows`, `viewers`, `idleMs`, `title`, `cwd`. For debugging and tests;
  not a UI surface.
- Heartbeat: `ws.ping()` every 15 s, terminate a viewer without a pong —
  a half-open tab must not hold a session alive forever.

## 11. Capabilities and API

- Add `'reattach'` to `CAPABILITIES` (`src/api.ts:55`).
- No `__zt` method is added: `/pty-sessions` covers tests, and the UI has
  no control for it.
- Status chip unchanged (`pty · <shell>`); `reattached` is a one-shot
  status line, not a chip state.

## 12. Alternatives considered

| Candidate | Verdict |
| --- | --- |
| Resident registry (this spec) | **Chosen.** Keeps mirror, find, scroll, cwd/title exact; no dependency, no key conflicts |
| tmux (backend or `-CC`) | Deferred hatch (D1). Best for reboot survival and plain-terminal attach; costs alternate-screen scroll/find, cwd/title scraping, sizing, TTL reaping |
| zellij | Nicer sessions (`attach --create`, `dump-screen`, resurrection) but no control-mode stream and no `capture-pane` equivalent; same alt-screen break |
| abduco / dtach | Smallest attach primitives; no panes, no history capture, no structured state |
| GNU screen | tmux minus the scripting surface |
| wezterm mux | `get-text --ansi` is close, but the protocol is private and GUI-coupled |
| ttyd / gotty | Shared web PTY, no replay or history; duplicates the existing transport |

Decision register

- **D1**: tmux is deferred, behind a per-window `persist` flag, only for
  reboot survival or attaching a plain terminal. The registry in §2 stays
  the front end either way, so a tmux backend is a later swap of
  `pty.spawn` + `capture-pane`, not a rewrite.
- **D2**: close is detach + TTL, never kill, so undo-close is a real
  reattach. Explicit kill happens on eviction, TTL expiry and shutdown.
- **D3**: max resize, not min; a mirror cannot scroll horizontally.
- **D4**: no on-disk session state; a host restart is a fresh start.
- **D5**: no attach token. The local trust boundary is unchanged: any
  localhost page can already spawn a shell as the user
  (`server/pty-host.ts:70`); attaching to another window adds no
  privilege. Token hardening is an open question, not scope.

## 13. Tests

Unit (`tests/*.test.ts`, vitest, no mocks): `server/sessions.ts` with an
injected clock and a fake spawn.

- attach-or-create: missing key creates, live key attaches, no second
  spawn.
- detach → TTL active → advance clock → killed and removed; reattach
  cancels the timer.
- max resize: 80×24 + 120×40 → 120×40; detach the large one → 80×24;
  repeated attach/detach does not resize when the max is unchanged.
- viewer counts, replay frame per viewer, per-viewer `viewTop`.
- eviction and shutdown kill; timers cleared, no leaked handles.

e2e (`tests/*.spec.ts`, Playwright, real host, `ZOOM_TERMINAL_NO_PTY`
off):

- **Survives reload**: shell `/bin/cat` (no prompt, deterministic), type
  `alpha`, reload, expect `alpha` still on screen; type `beta`, expect
  `alphabeta` — the process survived and kept its mirror.
- **Survives disconnect**: use the `sever?()` seam (`src/session.ts:73`),
  expect the disconnected status, reopen with `Ctrl+Shift+Z` within TTL,
  expect `reattached` and the old scrollback (this narrows or replaces
  the current "scrollback starts fresh" expectations in
  `tests/windows.spec.ts`).
- **TTL**: `ZOOM_TERMINAL_SESSION_TTL=50`, close, reopen after ~100 ms,
  expect a fresh shell.
- **Second viewer**: two pages, both attach to one key; typing in one
  appears in the other; scrolling one does not move the other.
- **Host restart**: stop the host, reload, expect the sim fallback and
  `pty host unreachable` (unchanged).

Gates for every phase: `pnpm exec vitest run app/zoom-terminal/tests`,
`pnpm test:e2e` (all zoom specs), `pnpm run typecheck`, `pnpm run check`.

## 14. Phases

**Phase 1 — registry refactor, no behaviour change.**
Move `proc`/`term`/caches/timer into `Session` in `server/sessions.ts`;
WS close still kills. All tests unchanged and green.

**Phase 2 — attach lifecycle.**
`attach`/`attach-failed`/`detach`, `spawn {key}` attach-or-create,
`screen.key`, close = detach + TTL, reopen reattach, heartbeat,
`/pty-health` counts. New unit + reload/disconnect e2e.

**Phase 3 — multi-viewer.**
Broadcast push, per-viewer `viewTop`, max resize, second-viewer e2e,
`GET /pty-sessions`.

**Phase 4 — docs and service.**
README: remove the relaunch caveat, add the resident-host note; add
`'reattach'` to capabilities; document TTL and the sessions endpoint.
`pnpm run check` gate, then the deferred tmux hatch is a separate plan.

Each phase is one PR, gated by the checks in §13; no phase touches the
simulated shell path or the persisted layout schema.
