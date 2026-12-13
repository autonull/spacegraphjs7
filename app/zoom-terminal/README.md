# Zooming Terminal

Several real shells/programs in one zoomable SpaceGraph. Every window is a
live terminal: drag its head (amber ✋ metaframe) to move it, pull its corner
(green 🤏) to resize the grid, click inside to type, `Esc` releases the
keyboard to the camera, double-click its title bar dives in. The wheel scrolls that window's
history (`↑123` in its head returns to the live screen); the program keeps the
wheel when it tracks the mouse or runs full-screen; `Shift`+wheel always
scrolls history. `Ctrl`+wheel zooms the camera.

It is a general-purpose terminal, not a demo shell: drag inside a window to
select text (the program keeps the pointer when it asked for the mouse, so hold
`Shift` there), `Ctrl`+`Shift`+`C` copies it, and an IME or dictation composes
straight into the shell at the cursor cell. Pasted text is bracketed only when
the program negotiated bracketed paste, and clicks are reported only when the
program asked for the mouse — a plain prompt never sees either.

Notes are part of the same space: **Notes → New note** drops one beside
whatever you are looking at, ready to type into. Drag its head to move it,
pull its corner to resize it, `⚓` anchors it to the window under its
centre — the note then follows that window, and dragging it breaks free —
`Ctrl`+`Enter` sends its last line (or selection) to the anchored
terminal, `⧉` copies its text, `⇲` pins it over the screen as a fixed
widget, `⇱` drops it back into the space. Notes persist
across reloads — text, pin state and placement — and a pinned welcome note
greets a first run. They are always editable by default; **Notes →
Read-only notes** makes the whole layer read-only, and it stays off until
you ask for it.

Terminals also carry an on-screen keyboard satellite (the `⌨` head button, or
`Ctrl+Shift+K`): a keybed docked beneath the window whose keys type into that
terminal — sticky `⇧`/`⌃`/`⌥` modifiers included (tap `⌃`, then `C`, for
Ctrl+C), a navigation row (Home/PgUp/PgDn/End/Del), a punctuation row
(Shift reaches `|`, `{}`, `:`, `"` and `~`), and hold-to-repeat on every
non-modifier key — for mouse and touch use. Drag its head to park it, `×`
hides it.

Every terminal also carries a pop-out control satellite (the `⚙` head button, or
`Ctrl+Shift+P` for the focused window): a docked world surface beside the
window with steppers for font size, columns and rows, plus buttons for
panel side, fit, duplicate and reset. The satellite is part of the space,
so it packs tight at overview zoom and spreads comfortable up close;
dragging its head parks it where you leave it, and toggling `Side` returns
it to the parked spot beside its window. `⛶ Fit` frames the terminal and
its satellite together, `Duplicate` clones the window with its settings,
`Copy cwd` puts the window's working directory on the clipboard, and
`Reset` restores the default font and grid. Sizes are per-window and
persist across reloads, along with each window's position, title,
program/arguments and working directory (simulated shells also keep their
scrollback; real PTY programs relaunch fresh in their saved directory). A
stored size clamps to the interactive bounds when it loads (0.55–1.9 scale,
24–180 columns, 8–60 rows), so a corrupt value cannot paint outside them.
The seeded windows deliberately span scales and shapes (a wide large-print
banner, a tall dim log column) to show it.

## Workspaces

A workspace is one wall: its windows, its notes, its camera, its theme and
its saved profiles. The button beside **Theme** names the current one —
`Welcome` on a first run. Its menu keeps more than one wall around:

| Item             | Effect                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------- |
| Save as…         | copy the current wall under a name and switch to the copy (the copy opens fresh shells) |
| Switch to…       | switch to an existing wall by name; it restores its windows, notes, theme and camera    |
| Reset to Welcome | replace the Welcome wall with the seed wall and switch to it                            |
| Export JSON      | copy the current wall to the clipboard (no session ids: they are machine-local)         |
| Import JSON…     | paste an exported wall; it lands as a new workspace and becomes current                 |

`?workspace=<name>` boots straight into a saved wall (`?workspace=two`, or
its display name). An unknown name keeps the current wall and says so. The
document lives in `localStorage` under `zoom-terminal:workspace:<slug>`,
with an index of every wall. It carries no version and there is no
migration: a first run seeds `Welcome`, and keys from another build are
simply ignored.

Two tabs on the same wall both write it: the last write wins, and the other
tab's menubar says it changed in another tab until you reload it. Switching
walls, saving a copy and importing reload the page once, so the wall boots
exactly as it was saved.

Each window pins the wall it shows, so two windows can sit on two walls:
a switch writes the last used wall (a new window opens it), a reload keeps
the window's own wall, and `?workspace=<name>` still selects one
explicitly. **Workspace → Open in a new window** opens the current wall in
a window of its own with the launch mode it had. The other-tab notice
fires only for the same wall: a different wall in another tab is not a
conflict.

**Workspace → Copy link to this view** copies a permalink: the compact
`?at=` form of the library's view-state codec (versioned and URL-safe)
names the wall, its band, the camera zoom and centre, and the focused
card. Opening it replays that view instead of the saved camera, and a
wall switch drops the link from the URL so an old view is never pulled
back.

## Run

```sh
pnpm run zoomterminal                       # from the repo root
pnpm --dir app/zoom-terminal run dev        # the same server
# → http://localhost:5188
```

`run dev` starts Vite; its dev-only plugin starts the PTY host and waits
for `/pty-health` before serving, so the first page load already has the
system shell. If the host cannot answer, the dev server stops with the
reason instead of serving a page that cannot run the shell. `run dev:ui`
is the same Vite entry point. `run server` runs the host alone
(127.0.0.1:5190) for an external Vite or preview; the plugin reuses a
host that is already answering. Set `ZOOM_TERMINAL_NO_PTY=1` for
simulated-only runs with `?mode=sim` (the shot and render benches do
this).

The PTY host spawns `$SHELL` (override `ZOOM_TERMINAL_SHELL`) per window, so
every window is your real shell with real programs: `vim`, `htop`, `ssh`,
anything. Arbitrary program per first window: `?program=/usr/bin/python3`.
`?mode=sim` asks for the built-in simulated shells; it is the only way to
get them. A plain URL always asks for the system shell. If the host stops
answering, its windows report a disconnected transport and the chip reads
`pty · connecting` — it never substitutes simulated shells. Clicking the
chip re-probes the host; from `sim`, a live host makes new terminals use
the system shell again.
Keep more or less history per window
with `ZOOM_TERMINAL_SCROLLBACK` (default 5000 lines), and shorten or end
the reattach window with `ZOOM_TERMINAL_SESSION_TTL` (milliseconds; `0` ends
a shell as soon as its tab detaches). Arguments ride along as
a JSON array: `?program=/usr/bin/python3&args=["-u"]`. A custom program that
sets a window title (an editor naming its file) names the window head too —
until you rename it yourself; a manual rename always wins. Plain shell
windows keep their given names (shells like fish retitle on every prompt).
`?program`/`?args` fill the first window only when the saved entry has no
command; a saved custom program wins, and a reload does not re-apply them.
**Host URL and token.** `?host=127.0.0.1:5191` points the page at a
sidecar host (a full `ws://`/`https://` URL works too), and
`?token=<token>` offers the token in the WebSocket handshake (`zt`, then
the token) and in the health request. Start the sidecar with the same
token: `ZOOM_TERMINAL_PTY_TOKEN=<token> pnpm --dir app/zoom-terminal run
server`. It binds loopback unless `ZOOM_TERMINAL_PTY_HOST` names another
address. Without `?host=`, the page uses the dev proxy exactly as before.

## Installed shell

**View → Install app** asks the browser for its install prompt; a browser
that cannot install says so in the status line instead of failing. The
installed app opens as its own standalone window, with the wall it saved.

- `manifest.webmanifest` names the app, its square icon (`scripts/icon.ts`
  writes the PNGs), `display: standalone` and its shortcuts. Each shortcut
  summons the palette with a query: **Commands** (`>`), **Windows** (`@`)
  and **Find text** (`?`). A `web+zt:<query>` link does the same through
  the protocol handler.
- The same summon is a URL: `?palette=%40` opens the palette on windows
  and `?summon=1` opens it empty. The launch is spent once, so a reload
  does not re-open it. A running window takes a shortcut launch through
  Chrome's launch queue.
- `sw.js` caches what the shell fetched, network first, so an edit is
  never stale and an offline reload boots the saved wall. `/pty` is
  transport and is never cached.

A browser install has no tray and no OS-wide hotkey; those need a desktop
shell (Tauri) and are not part of this app. The manifest shortcuts, the
protocol handler and the URL summon are the browser's version of a summon.

## Controls

| Input                            | Effect                                                                                                           |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| click inside a window            | focus it and type there                                                                                          |
| drag inside a window             | select text (`Shift` when the program owns the mouse)                                                            |
| `Ctrl`+`Shift`+`C`               | copy the selection                                                                                               |
| `Esc`                            | clear the selection, then release the keyboard                                                                   |
| wheel over a window              | scroll its history                                                                                               |
| `Shift`+wheel                    | scroll a page at a time, even over a full-screen program                                                         |
| `Ctrl`+wheel                     | zoom the camera                                                                                                  |
| drag a title bar                 | move the window in the space; edges and centres snap to neighbours (hold `Alt` to place freely)                  |
| pull the corner                  | resize the grid (notes: resize the note)                                                                         |
| `Shift`+pull the corner          | change the font size, leaving the grid alone                                                                     |
| `−`/`+` titlebar buttons         | change the font size, leaving the grid alone                                                                     |
| `Ctrl`+`Shift`+`=`               | grow the focused window's font size                                                                              |
| `Ctrl`+`Shift`+`-`               | shrink the focused window's font size                                                                            |
| `⚙` head button / `Ctrl+Shift+P` | pop out (or away) the focused window's control panel                                                             |
| `⌨` head button / `Ctrl+Shift+K` | pop out (or away) the focused window's on-screen keyboard                                                        |
| double-click a title bar         | dive the camera into that window                                                                                 |
| double-click inside a window     | select the word under the pointer                                                                                |
| triple-click inside a window     | select the whole line                                                                                            |
| `Ctrl`+`Shift`+`T`               | new terminal, in the focused window's directory                                                                  |
| `Ctrl`+`Shift`+`D`               | duplicate the focused terminal (also its satellite)                                                              |
| `Ctrl`+`Shift`+`R`               | rename the focused terminal (or click its satellite title)                                                       |
| `Ctrl`+`Shift`+`W`               | close the focused terminal                                                                                       |
| `Ctrl`+`Shift`+`Z`               | reopen the last closed terminal, fresh                                                                           |
| `Ctrl`+`Shift`+`0`               | fit all windows                                                                                                  |
| `Ctrl`+`Shift`+`G`               | tile all windows into a grid                                                                                     |
| `Ctrl`+`Shift`+`1-9`             | focus window N                                                                                                   |
| `Ctrl`+`Shift`+`←`               | focus the previous window                                                                                        |
| `Ctrl`+`Shift`+`→`               | focus the next window                                                                                            |
| `Ctrl`+`Shift`+`U`               | focus the next unread window                                                                                     |
| `Ctrl`+`Shift`+`F`               | find in the focused terminal, through its whole history (`Aa` in the find bar toggles case-insensitive matching) |
| `Ctrl`+`Shift`+`?`               | shortcut help card (`Esc` closes)                                                                                |
| `Ctrl`+`Shift`+`Space`           | command palette: commands, windows (`@`), notes (`#`) and text in all windows (`?`)                              |
| `Esc`, then `Ctrl`+`Z`           | undo the last layout change (windows, notes and parking)                                                         |
| `Esc`, then `Ctrl`+`Shift`+`Z`   | redo the last layout change                                                                                      |
| `Esc`, then `F`                  | fit the last focused window                                                                                      |
| `Esc`, then `Shift`+`F`          | fit every window                                                                                                 |
| `Esc`, then `Backspace`          | go back to the view before the last dive or palette jump                                                         |
| drag a satellite's head          | park the satellite; `Side` toggles back to the parked spot                                                       |
| click a URL                      | open it (the window keeps focus)                                                                                 |
| `Ctrl`+`Shift`+`N`               | new note                                                                                                         |
| `⚓` note head button            | anchor the note to the window under it, or release it                                                            |
| `Ctrl`+`Enter` (in a note)       | send the note's last line (or selection) to its anchored terminal                                                |
| `Ctrl`+`Shift`+`B`               | toggle broadcast (keys to every terminal)                                                                        |
| Notes → Read-only notes          | make every note read-only, or editable again (off by default)                                                    |
| Theme → Minimal / Friendly       | switch the chrome theme live; the choice persists                                                                |

## Profiles

A profile saves the focused window's command, grid, font, panel side and
working directory under its title (**Terminal → Save as profile**). Saving
the same title again replaces it. **New from profile** lists the saved
profiles and launches a fresh window from one; **Restart focused**
relaunches the focused window in place, keeping its key, title and
placement but starting a fresh session. Profiles ride in the workspace
document, so they survive reloads and travel with a copied wall.

## Layout undo and camera

Undo is layout-only: window placement and existence, grid and font size,
parking, notes and their anchors. An entry lands once per completed gesture
(drag, resize, close, tile), never per pointer frame and never per keystroke;
typing keeps the shell's own undo. `Ctrl+Z` / `Ctrl+Shift+Z` apply after `Esc`
releases the keyboard to the camera, so a focused terminal still receives its
own keys. The stack holds 50 changes and is not persisted. `Backspace` in the
same camera mode steps back through dives and palette jumps; `F` fits the last
focused window and `Shift+F` fits the wall. The same actions are in the
command palette.

## Menubar

The menubar groups actions in pulldowns: **Terminal** (new, duplicate,
rename, close, reopen, save as profile, new from profile, restart,
broadcast), **Notes** (new, read-only), **View** (fit, tile, minimap,
notifications, install app), **Workspace** (save as, switch, reset, open
in a new window, copy link, export, import) and **Theme** (minimal,
friendly). The Workspace trigger carries
the current wall's name. The `pty`/`sim` pill retries the PTY host; `?`
opens the shortcut card. One menu opens at a time; outside presses, `Esc`
and choosing an item close it.

**View → Notifications** posts one desktop notice for unread windows
while the tab is hidden: the prompt asks for browser permission once,
output from several windows coalesces into the latest unread set, the
focused window never notifies, and the choice persists. The status line
and the live region announce unread output and a lost session for screen
readers.

## Themes

`minimal` is the base: one hairline palette and no dedicated chrome texture.
Pick `friendly` from the **Theme** menu for warmer surfaces, translucent
top-to-bottom gradients on the header, pulldowns and transient bars, softer
borders, 12px blur on floating chrome, square notes, and one-shot blur-in
entries for bars and pinned notes. The switch applies live — CSS, canvas
tokens, frame heads, plates and note cards update together, with no reload.
Both keep the same layout and motion rules. The friendly variation adds no
looping animation and no extra scene pass; under `prefers-reduced-motion`
its one-shot entries are disabled. The choice persists across reloads.
`?theme=friendly` opens the friendly variation for one session; choosing
it from the menu makes it the saved choice.

The bottom-right corner carries the core minimap: a thumbnail of the whole
wall with a viewport rectangle. Drag it to pan the camera, scroll over it
to zoom, double-click it to fit everything, or `×` it down to a `Map` chip
(click the chip to bring it back). Its backdrop follows the live theme
switch, and unread windows ride the same thumbnail pass as accent dots.
**View → Minimap** opts in and remembers the choice across reloads — it
costs a second scene pass per throttled tick, so it stays off until asked
for. Camera fits (dive, fit-all, focus chords) glide; under a
reduced-motion preference they land instantly.

## Reading the wall at a glance

Each terminal's title bar carries its own state, so you can tell from the
overview which window needs you:

- `●` (filled, accent) — it printed something since you last focused it
- `○` (hollow) — it is printing right now
- `12s` / `3m` / `1h` / `2d` — how long it has been quiet
- `↑123` — the view is 123 lines back through history; click to return
- `64×18` — the grid size

A title bar hides while the camera is far out, but it never goes away: hover
or focus the window and its head (and buttons) reveal at every zoom, and its
frame keeps the move and resize areas live.

A window whose program exits (`exit`, Ctrl-D) closes itself and says so. Its
scrollback is gone with it, as it would be with a closed terminal. A window
whose PTY transport dies keeps its last screen and says so; it stays
reopenable with `Ctrl+Shift+Z`, because the program never ended on its own.

A reload reattaches the same shell: the host keeps the session, and the
window replays its retained screen and dump. Closing the tab detaches; the
shell keeps running until the reattach window ends, and typing there
reattaches it. A second tab that attaches the same session detaches the
first, which keeps its last screen and says so. When the host no longer
knows an id (it retired, or the host restarted), the window relaunches its
saved command and reports `session lost`.

## Security

`server/pty-host.ts` binds **127.0.0.1 by default** and spawns commands as
the user who launched it. It is a local development tool — never expose the
port (or the vite proxy) beyond localhost. Browser WebSocket handshakes
must carry this machine's own `Origin` — loopback, its host name, or one
of its LAN/tailnet addresses (`server/origin.ts` rejects any other site) —
but non-browser local processes can still connect without one, so the port
itself remains the trust boundary.

A sidecar can bind beyond loopback only with `ZOOM_TERMINAL_PTY_HOST` and
`ZOOM_TERMINAL_PTY_TOKEN`. The token then gates every WebSocket handshake
and the health/stats endpoints, and the origin list no longer applies: the
token is the capability. The page carries it in `?token=`; a wrong or
missing token is refused (health answers 401, the handshake closes).

## How it works

- `server/sessions.ts` — the session registry: one unguessable id per shell,
  its node-pty process, the headless-xterm mirror and retained scrollback, the
  one client attached right now, and the push loop that streams styled screens
  (a viewport window plus the reason it was sent) to it. It also reports the
  program's working directory, so a new window opens where the focused one
  is: the prompt's own OSC 7 report when it has one, a `/proc` read
  otherwise. A socket close _detaches_ (the shell keeps running for
  `ZOOM_TERMINAL_SESSION_TTL`, default 10 min, with at most
  `ZOOM_TERMINAL_MAX_DETACHED` idle sessions); `kill` ends it, and
  `/pty-stats` reports `{sessions, detached, clients, shells}`.
  `server/pty-host.ts` is the HTTP + WebSocket front (loopback by
  default, token-gated when a sidecar binds beyond it), the wire lives
  in `src/pty-protocol.ts`, the pure session rules (which idle session a
  sweep retires, the OSC 7 cwd parse) in `server/session-rules.ts`, and
  `server/origin.ts` holds the origin gate.
  The mirror frame comes from library source (`src/terminal/mirror.ts`), so a
  stale `dist/` build cannot break this dev host; the browser still resolves
  `spacegraphjs` from `dist`, so run `pnpm run build:lib` after library
  changes (`pnpm install` does it from a fresh clone).
- `src/pty-app.ts` — client `TerminalTuiApp` adapter over that mirror
  (`screen()`/`cell()` reads, input/resize/scroll writes, history position),
  plus attach/detach/reattach over `src/pty-protocol.ts`.
- `src/pty-endpoint.ts` — where the page reaches its host: the dev proxy
  by default, `?host=` for a sidecar, and the `?token=` subprotocol plus
  health header.
- `src/shell-pwa.ts` — the installed shell: registers `public/sw.js` (a
  network-first cache that never caches `/pty`), holds the browser's
  install prompt behind **View → Install app**, and consumes the summon a
  launch carries (`?palette=`/`?summon`, or Chrome's launch queue) once
  the wall booted. `public/manifest.webmanifest` names the app and its
  shortcuts; `scripts/icon.ts` writes its icons.
- `src/main.ts` — the host assembly root: renderer, space, notes and every
  UI module (bars, find, focus, frames, menus, overlays, pointer,
  satellites, shortcuts, theme, notes lock) plus the menubar items. Boot
  lives in `src/boot.ts` and frame gesture/action routing in
  `src/frame-host.ts`.
- `src/boot.ts` — URL inputs (`?mode`/`?program`/`?args`), renderer mount,
  the minimap opt-in, notes, the PTY probe, initial definitions and the
  clock; `src/frame-host.ts` — frame gestures and
  actions over `src/frames.ts`.
- `src/initial-defs.ts` — saved-vs-seed window definitions (first window
  program/args, sim scrollback restore); `src/mode-chip.ts` — the header
  mode chip (`pty`/`sim`, probing state, retry); `src/menus.ts` — the
  menubar pulldowns, keyboard movement and one-open-at-a-time state;
  `src/chrome-theme.ts` — the live minimal/friendly theme selection;
  `src/notes-lock.ts` — the global notes read-only toggle.
- `src/cell-math.ts` — pure grid math: point→cell, cell block→world rect,
  selection rows, wheel lines. `src/live-node.ts` — frame and plate hit
  areas resolved on the live projected node. `src/node-ids.ts` — the
  `key:suffix` / `note:<id>` node-id scheme: builders, suffix constants and
  parsers, written once for every host module.
- `src/page-sink.ts` — the renderer sink and event seam; `src/link-hover.ts`
  — the hovered bare URL in a window; `src/metaframes.ts` — live hover
  affordances over the frames.
- `src/frames.ts` — native `frame` graph nodes over each window's rect,
  patched into the renderer as they change: head = move grip, corner =
  resize grip, activity/scroll chips, backend-drawn affordance outlines.
- `src/find.ts` — find-in-terminal over kept history: matches, stepping,
  scrolling to off-screen hits, painted through the overlay layer.
- `src/layout.ts` — terminal definition shape, seed windows, and layout
  persistence; `src/theme.ts` — the dark/light minimal and friendly
  SpaceGraph token sets shared by CSS and canvas.
- `src/terms.ts` — terminal lifecycle: live definitions, sessions, and
  the add/duplicate/reopen/tile/remove paths over the host's space.
- `src/geometry.ts` — world↔screen projection math: pixels per unit,
  cell coordinates, and pointer-to-cell resolution over model rects
  (the pure arithmetic lives in `src/cell-math.ts`).
- `src/camera.ts` — camera fits over exactly the live node ids (matrices,
  open satellites, notes), so stale nodes never inflate the framed box.
- `src/keys.ts` — the one key-sequence table behind the on-screen keyboard
  and the PTY bridge (special keys, Ctrl letters, application-cursor mode).
- `src/notes.ts` — notes as graph nodes (editable by default, moved by
  their frame) or pinned screen widgets, one toggle between the two; one
  optional global read-only mode for both homes.
- `src/satellite.ts` — per-terminal control satellites: world surfaces docked
  beside their window (left or right, or parked where dragged), projected
  with the space like every other node, so the stepper stack scales with
  the camera. All writes go through the same host paths as the frame grips.
- `src/keyboard.ts` — the on-screen keyboard satellite docked beneath its
  window: sticky Shift/Ctrl/Alt, hold-to-repeat, same docked wiring.
- `src/docked.ts` — the shared docked-plate shape behind the control
  satellite and the keyboard: parked-by-drag offsets, press/click
  attribution, DOM-interception resolution over matrix cards.
- `src/render.ts` — projection: definitions + snapshots become the graph
  model (one native canvas matrix node per terminal, in per-window z bands),
  so the library's glyph runs as one canvas texture over exact cell rects and
  no per-row box can seam, alias or drift at fractional zoom. Font size
  (`def.scale`) and grid size (`columns`×`rows`) stay independent controls;
  selection and composed input are screen-space surfaces (see
  `src/overlays.ts`), so the terminal grid stays the model's business.
- `src/session.ts` — the one session surface both backends implement
  (simulated shell and PTY mirror): screen pushes, history, scroll, cwd.
- `src/shell-app.ts` — simulated shells for `?mode=sim` (same session surface).
- `src/bars.ts` — the rename prompt and shortcut help card: transient
  screen-space bars like find, owning their elements and keys.
- `src/notify.ts` — hidden-tab notices: one coalesced desktop
  notification for unread windows, one permission ask, and the persisted
  View toggle.
- `src/clock.ts` — the host clock: the 100ms sweep advancing apps, draining
  shell jobs, shipping clipboard output and closing dead windows.
- `src/focus.ts` — focus and presence: the keyboard-bound window (or
  broadcast to all), frame status, and per-session screen wiring.
- `src/api.ts` — the `__zt` window API (defs, focus, text, fits, copies,
  satellites, notes) and its capability list, over the host's own seams.
- `src/shortcuts.ts` — keyboard and click routing: click-to-focus, the
  `Ctrl+Shift` chords, key/paste forwarding to the focused (or broadcast)
  sessions, and clipboard copies.
- `src/pointer.ts` — pointer gestures over the space: press-to-focus,
  drag-select, mouse reports to programs that asked for them, wheel history,
  and double-/triple-click word/line selection.
- `src/overlays.ts` — selection and find-match quads plus the
  caret-anchored IME textarea (composition lands in the focused shell).

## Checks

```sh
pnpm --dir app/zoom-terminal exec tsc --noEmit
pnpm exec vitest run app/zoom-terminal/tests  # unit (repo root)
pnpm --dir app/zoom-terminal run test:e2e    # boots pty host + vite
pnpm --dir app/zoom-terminal run shot        # screenshots/*.png
pnpm --dir app/zoom-terminal run render-bench  # rAF frame budget (software GL headless)
pnpm --dir app/zoom-terminal run chrome-bench  # chrome sync at 1/9/17/25 windows (≤ 4 ms)
```

Fresh-clone note: `node-pty` builds natively on Linux; pnpm-workspace
`allowBuilds` approves it, and the install script compiles via node-gyp
(requires python3 + a C++ toolchain).
