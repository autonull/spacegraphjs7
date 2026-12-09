# TODO3 — Zoom-terminal potential, revised architecture

**Status:** in progress (2026-12-09, revision 3). WS-0 foundations, WS-1 wall
status, WS-2 motion, WS-3 selection, WS-4 render gate, WS-5 cues/layout, WS-6 zoom range, and WS-7 pin are done and committed.

**Goal:** close the seven gaps without growing a parallel system for each one.
Every new behavior lands in an existing component that is **repurposed**:
`frames.ts` becomes the wall chrome, `notes.ts` becomes the panel host,
`worldRects` becomes the surface table, `matrixNode` becomes the DOM renderer,
`mountMetaWidget` is reused for a pinned terminal. New modules are limited to
`surfaces.ts`, `settings.ts`, `motion.ts`, `zoom.ts`, `minimap.ts` and
`render/`; there is no `wall.ts`, `pinned.ts` or `chrome.ts`.

### Progress

| Workstream       | State    | Notes                                                                                |
| ---------------- | -------- | ------------------------------------------------------------------------------------ |
| WS-0 foundations | **done** | `surfaces.ts`, `settings.ts`, `render/dom.ts`, panel helper, `capabilities()`, shots |
| WS-1 wall status | **done** | `settings.wall`, pip/edge/flash/summary in `frames.ts`                               |
| WS-2 motion      | **done** | `motion.ts`, `zoom.ts`, renderer `duration` contract, app flights/trail              |
| WS-3 selection   | **done** | buffer-anchored selection, `topOf` ready; survives output/wheel                      |
| WS-4 render gate | **done** | DOM path A passes budget; canvas (C) not needed; ADR 0019 recorded                   |
| WS-5 cues/layout | **done** | elevation, minimap, floor, guides, shelf, layout modes (grid/shelf/focus)            |
| WS-6 zoom range  | **done** | wall-owned zoom range, trail                                                         |
| WS-7 pin         | **done** | `surfaces.ts` screen home, `frames.ts` pin button, `main.ts` togglePin, settings   |

WS-0 deviations from revision 2, all deliberate:

- `cellWidth`/`cellHeight` stay in `pi-repl/src/tui-render.ts`: the em ratio is
  measured once from the DOM, so `surfaces.ts` stays pure and unit-testable.
  `Surface` carries `cellW`, `cellH`, `scale` and `label`, so the DOM renderer
  and the frame titles read them without computing geometry again.
- `surfaces.sync(seeds)` replaces per-key `set`/`remove` at call sites: one
  rebuild from the truth avoids a second state that can drift. `cellScreenRect`
  and the hit/cell math are the single implementation.
- `render.update(surface, snapshot)` is `invalidate(key)` plus a snapshot
  identity check in `nodes()`: a push already re-projects from the source
  snapshot, so building in `update` as well would serialize each terminal twice.
- `settings.subscribe()` waits for WS-1 wall config, its first live consumer.
- `render.body()`/`draw()` wait for WS-4/WS-7; the link/find/graphic hooks
  stay in the type contract but are not implemented.
- The panel `state`/`onChange` hook is used by a unit test; notes and pinned
  panels move onto it in WS-7, so existing pi-repl callers stay unchanged.

**Non-goals:** rung/LOD representation swaps (excluded), links,
find-in-scrollback, kitty images, exit-corpse/restart, server/PTY changes.
The render interface must preserve their fields so a later plan can add them.

**Rule:** no workstream may add a second geometry registry, a second pin
mechanism, a second persistence path, a second animation loop, or a second
renderer for the same content. If a feature seems to need one, extend the
component in §2 instead.

---

## 0. Baseline (done — do not redo)

- Matrix visible: the built core drops inline `display`; the node is a CSS flex
  column (`index.html:109`), so the cell and glyph layers fill the window.
  Regression test: `tests/zoom-terminal.spec.ts` "the matrix fills its node…".
- Per-terminal node cache + positions-only drag (`src/main.ts:215-260,
1323-1350`); a push rebuilds only the terminal that changed.
- Fixed advances and screen-space chrome: mono in the spec style,
  `geometricPrecision`, no kerning/ligatures/optical sizing; 1px cursor and
  window hairline via `--zt-scale`; 0.5 world-px cell bleed; head height
  measured once (`src/frames.ts`).
- **23 e2e tests pass**, `tsc --noEmit` passes, `shots/01…10` regenerate.

```bash
pnpm --dir app/zoom-terminal run test:e2e        # 34 passed (WS-0…2)
pnpm --dir app/zoom-terminal run shot            # shots/01…10
```

---

## 1. Capability inventory (survive or grow)

| #   | Capability (today)                           | After                                        | Component                                  |
| --- | -------------------------------------------- | -------------------------------------------- | ------------------------------------------ |
| 1   | real PTY per window, simulated fallback      | unchanged                                    | `session.ts`, `pty-app.ts`, `shell-app.ts` |
| 2   | click focus, `Esc`, broadcast, chords, paste | unchanged; `Alt+←/→` added                   | `main.ts` input                            |
| 3   | IME at the cursor cell                       | unchanged; follows world or pinned           | `surfaces.ts`, `main.ts`                   |
| 4   | selection + copy                             | **grows:** survives output and wheel scroll  | `surfaces.ts`, `main.ts`                   |
| 5   | wheel history, mouse reporting               | unchanged                                    | `pty-app.ts`, `main.ts`                    |
| 6   | move, grid resize, font resize               | unchanged; tweened                           | `frames.ts`, `motion.ts`                   |
| 7   | dive, fit, tile                              | **grows:** animated, zoom trail, shelf/focus | `zoom.ts`, `motion.ts`, `main.ts`          |
| 8   | notes (world/pinned, editable, movable)      | unchanged                                    | `notes.ts`                                 |
| 9   | pinned terminal                              | **done** (reuses `surfaces.ts` screen home)  | `surfaces.ts`, `frames.ts`, `main.ts`      |
| 10  | frames, metaframes, affordances              | unchanged; decorations grow                  | `frames.ts`                                |
| 11  | unread/busy/idle/scroll/size/scale           | **grows:** pip, edge, flash, header summary  | `frames.ts`, `main.ts`                     |
| 12  | layout and note persistence                  | **grows:** one store, migrated               | `settings.ts`                              |
| 13  | cwd, new terminal in cwd, close, exit        | unchanged                                    | `main.ts`, `session.ts`                    |
| 14  | header commands, `__zt` API                  | unchanged; new methods                       | `main.ts`                                  |
| 15  | camera zoom/pan                              | **grows:** global range, trail               | `zoom.ts`, renderer                        |
| 16  | per-cell DOM matrix                          | **grows:** DOM or one screen canvas          | `render/`                                  |
| 17  | —                                            | **new:** minimap, floor, alignment guides    | `surfaces.ts`, `frames.ts`, `main.ts`      |
| 18  | —                                            | hooks only: links, find, images, a11y        | `render/` contract                         |

Every capability in rows 1–14 has an existing e2e test or is covered by the
`__zt` API; §6 requires the full suite green after every workstream.

---

## 2. Architecture

### 2.1 Modules and one responsibility each

| Module                               | Responsibility                                                                                                    | Replaces / repurposes                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `src/main.ts`                        | composition root: `defs`, sessions, projection, input routing, boot                                               | keeps `defs`, leaves geometry/pin/persist to the modules below                     |
| `src/surfaces.ts`                    | **one** geometry table: world rect, screen rect, cells, hit test, elevation, fit bounds                           | `worldRects`, `worldRectToScreen`, `cellScreenRect`, `cellIn`, `keyAtPointer` math |
| `src/frames.ts`                      | **one** screen-space chrome for every window: plate/head/status/grip + pip/edge/flash/guides; mounts `minimap.ts` | grows; no new `wall.ts` or `chrome.ts`                                             |
| `src/notes.ts`                       | **one** panel host: note content and pinned terminal content, world ↔ screen pin                                  | grows; no new `pinned.ts`                                                          |
| `src/settings.ts`                    | **one** versioned persistence store: layout, notes, wall, render, pinned                                          | `LAYOUT_KEY`, notes `STORAGE_KEY`/`LEGACY_KEY`                                     |
| `src/motion.ts`                      | **one** rAF tween/fly helper, reduced-motion aware                                                                | `requestAnimationFrame` blocks in `tileAll`, pin, etc.                             |
| `src/zoom.ts`                        | **one** camera model: `fitAll`, `fitTerminal`, `dive`, range, trail                                               | fit/trail logic from `main.ts`                                                     |
| `src/render/`                        | **one** content strategy: `dom.ts` (matrix), `canvas.ts` (screen canvas), `index.ts` chooser                      | `matrixNode` moves to `render/dom.ts`; no `canvas.ts` at the app root              |
| `src/minimap.ts`                     | pure presentation of `surfaces.ts` (a view, not a system)                                                         | new, 80 lines, reads only the surface table                                        |
| `src/session.ts`                     | session contract (unchanged)                                                                                      | —                                                                                  |
| `src/pty-app.ts`, `src/shell-app.ts` | transports (unchanged)                                                                                            | —                                                                                  |
| `pi-repl/src/metaframe.ts`           | affordance overlay (unchanged)                                                                                    | reused for guides/pinned hit targets                                               |
| `pi-repl/src/tui-render.ts`          | metrics + `rgbaDataUrl` (unchanged)                                                                               | reused                                                                             |

### 2.2 Dependency direction

```text
main ──► surfaces, settings, frames, notes, render, zoom, motion, sessions
frames ──► surfaces, motion, settings
notes ──► surfaces, settings, motion, (meta-widget)
render ──► surfaces
zoom ──► surfaces, renderer contract
motion ──► (none: timers only)
settings ──► (none: storage only)
surfaces ──► (none: pure geometry + injected projection)
```

No module imports `main.ts`; no cycle. `render/` must not read `settings`;
`main` chooses the mode and passes it in.

### 2.3 One surface table

```ts
export type Rect = { x: number; y: number; width: number; height: number };
export type ScreenRect = { left: number; top: number; width: number; height: number };
export type Surface = {
    readonly key: string;
    readonly kind: 'terminal' | 'note';
    readonly home: 'world' | 'screen';
    readonly world?: Rect;
    readonly screen: ScreenRect;
    readonly columns: number;
    readonly rows: number;
    readonly cellW: number; // world units per cell
    readonly cellH: number;
};
```

- `mountSurfaces(host)` fills the table from the definitions, notes and pinned
  panels; `host` supplies `projectWorld`, `pxPerUnit`, `stageRect`.
- `surfaces` is a **derived index**, not a second state: `def.offset/scale`,
  note geometry and pinned state stay the truth; the table is refreshed when
  they change. Views never mutate it.
- `set(key, surface)`, `remove(key)`, `get(key)`, `keys()`, `worldKeys()`,
  `worldBounds()`, `screen(key)`, `cellAt(key, clientX, clientY)`,
  `hit(clientX, clientY)`, `elevate(key)`, `order(key)`.
- Pure helpers live here too: `cellWidth`, `cellHeight`, `cellScreenRect`,
  `topOf(session)` = `history.total - history.offset`.
- Every existing consumer moves onto this table: `frames.rectOf`,
  `frames.cellOf`, `main.cellAtPointer`, `main.placeIme`,
  `main.paintOverlays`, `main.selectionText`, `zoom.fitAll`, `minimap`,
  `tileAll`, guides.
- **Fit, hit-test, selection, IME and chrome never compute the same geometry
  twice.** They call `surfaces`.

### 2.4 One overlay stack

| z   | Layer                              | Owner                              |
| --- | ---------------------------------- | ---------------------------------- |
| 0   | floor dot grid (CSS background)    | `main`/`frames` via `--zt-floor-*` |
| 1   | CSS3D world nodes (DOM text/cells) | `render/dom.ts`                    |
| 3   | screen canvas (cells + glyphs)     | `render/canvas.ts`                 |
| 4   | selection blocks                   | `main`                             |
| 5   | window plates: surface, head, grip | `frames.ts`                        |
| 6   | pips, edge, flash, guides          | `frames.ts`                        |
| 7   | IME textarea                       | `main`                             |
| 8   | metaframe affordances              | `pi-repl/metaframe.ts`             |

The canvas is absent in `dom` mode. Pinned panels are at layer 5/6 through
`frames.ts`; they are not a separate stage.

### 2.5 One content strategy

```ts
export interface TerminalRender {
    /** World nodes for `project` (world surfaces only): visible matrix nodes (dom) or invisible bounds (canvas). */
    nodes(surfaces: readonly Surface[]): RenderModel['nodes'];
    /** A push changed this surface: update its html (dom) or mark it dirty (canvas). */
    update(surface: Surface, snapshot: TerminalTuiSnapshot): void;
    /** Pinned body: html (dom) or '' when the canvas draws it. */
    body(surface: Surface, snapshot: TerminalTuiSnapshot): string;
    draw(): void; // canvas: paint dirty surfaces; dom: no-op
    dispose(): void;
}
```

- `render/dom.ts` is the current `matrixNode` moved (cell bleed,
  1px cursor, `fontSize: scale em`, `FONT_FAMILY`). It preserves every style:
  bold, dim, italic, underline, strikethrough, inverse, cursor, link field,
  graphic placeholder. It keeps the per-terminal node cache, and geometry
  stays in `surfaces`; the renderer never writes a rect.
- `render/canvas.ts` draws the same `Surface` + `TerminalTuiSnapshot` into one
  2D canvas at `devicePixelRatio`; `fillRect` for backgrounds,
  `fillText` for runs, `fillRect` for underline/strikethrough, `globalAlpha`
  for dim, fg/bg swap for inverse, a 1px screen cursor. It returns invisible
  world nodes (transparent, `pointerEvents:'none'`) so `fit`/`hit` survive.
- Selection, copy and IME never read the DOM text; they read
  `surfaces` + `snapshot`, so both renderers share them.
- Growth hooks: `link` (DOM `<a>` / canvas link regions), `matches` (find),
  `graphic`/`imageUrl` (images). The interface must not drop these fields;
  implementing them is a later plan.

### 2.6 One panel host (notes + pinned terminals)

- `notes.ts` keeps the note list and the panel list; a pinned terminal is a
  panel whose body is the terminal matrix at a fixed em.
- `mountMetaWidget` is **reused** for drag, resize and font; its geometry is
  persisted through the settings store via the `state`/`onChange` hook.
  `notes.ts` already wraps it. The only new work is the body provider and the
  world↔screen conversion, which moves into one helper
  `pinToScreen`/`unpinToWorld` used by both notes and terminals.
- A pinned terminal's content comes from the active `TerminalRender`
  (`body()`); the same snapshot, selection and IME are used.
- No `pinned.ts`, no second drag/resize, no second persisted geometry.

### 2.7 One settings store

```ts
export type Settings = {
    version: 3;
    layout: readonly SavedTerm[];
    notes: readonly SavedNote[];
    wall: WallPreset | Partial<WallConfig>; // §WS-1
    render: 'dom' | 'canvas' | 'auto'; // §WS-4
    pinned: readonly string[]; // terminal keys
    panels: Readonly<Record<string, MetaWidgetState>>; // §WS-7
};
```

- `load()`, `save(patch)`, `subscribe()`; one key
  `zoom-terminal:settings-v3`.
- Migration: read `zoom-terminal:layout-v2` and `zoom-terminal:notes-v2` /
  `-v1`, merge, write v3, keep the old keys untouched for one release.
- `main`, `notes`, `frames` read/write through this store; no ad-hoc
  `localStorage` in a feature module. `mountMetaWidget` gains an optional
  `state`/`onChange` pair: with it, the panel uses the caller's state and does
  not read or write its own key; `notes.ts` supplies `settings.panels[key]`
  and saves through the store. Existing pi-repl callers omit it and keep
  their current behavior.

### 2.8 One motion helper

```ts
export const tween = (
    durationMs: number,
    update: (progress: number) => void,
    reducedMotion?: boolean,
): { cancel(): void };
```

- One rAF loop per tween, cubic ease-out; `durationMs: 0` or reduced motion
  runs `update(1)` once.
- `animatePositions(renderer, from, to, ms)` uses `tween` +
  `renderer.setPositions`; used by tile/add/remove/pin.
- Camera flight uses the renderer's `flyToViewport`/`fit({duration})`; no
  app-side camera rAF.
- Flash is CSS only (no timer loop); `prefers-reduced-motion` disables it.

### 2.9 One zoom model

- `wallFitZoom()` from `surfaces.worldBounds()` and
  `renderer.getViewport().extent`; `applyWallRange()` calls
  `renderer.setZoomRange(wallFitZoom())`.
- `fitAll`/`fitTerminal` pass `duration` and `zoomRangeFit`.
- Trail: `View[]`, cap 50, push once per gesture; `back`/`forward` through
  `renderer.flyToViewport`.
- The anchored wheel is already in the core (`zoomCameraOnWheel`,
  `src/SpaceGraph.ts:410`); do not intercept it.

---

## 3. WS-0 — Foundations first (no behavior change)

Extract before adding features. Each slice leaves the e2e suite and the
unit tests green and the screenshots unchanged.

- [x] **0.1 `surfaces.ts`.** One table (`sync`, `get`, `screen`,
      `cellScreenRect`, `cellAt`, `hit`, `worldBounds`) plus the pure `topOf`.
      `main.syncSurfaces` fills it from window offsets/scales and note geometry;
      `frames` reads `rectOf` and `cellOf` from it; selection, IME, the wheel,
      placement and tiling all resolve cells through it. No visual change.
      Tests: `tests/surfaces.test.ts` covers `topOf` and `cellAt` on a world and
      a screen surface, plus projection and bounds. Deviation: the em ratio stays
      in `tui-render` (it needs a DOM measurement), so `Surface` carries the
      computed `cellW`/`cellH`/`scale`/`label`.
- [x] **0.2 `settings.ts`.** `zoom-terminal:settings-v3` with
      `load`/`save(patch)`; migrates `layout-v2`, `notes-v2` and `notes-v1`
      (v1 becomes pinned notes), leaves the old keys untouched for a rollback.
      `main` saves layout through it; `notes` saves/restores through it. The
      welcome note still appears only when no notes key ever existed.
      Tests: `tests/settings.test.ts` reads v2 layout/notes and v1 pinned notes,
      keeps an explicit empty list distinct from no notes, and merges saves.
      Remaining: `subscribe()` when WS-1 adds wall settings; `SavedTerm`/`SavedNote`
      now live in `settings.ts`.
- [x] **0.3 `render/dom.ts`.** The matrix markup and its per-terminal cache
      moved; it takes a `Surface` + snapshot, and the HTML, metrics, bleed,
      cursor and CSS stay identical. `main.project` calls `render.nodes`; a push
      calls `render.invalidate`, and `nodes()` rebuilds only when the snapshot
      object or geometry changed. No double build on a push (the projection
      already rebuilt from the source snapshot). No visual change; the matrix
      tests pass. `body`/`draw` wait for WS-4/WS-7.
- [x] **0.4 Panel helper.** `pinToScreen`/`unpinToWorld` exported from
      `notes.ts`; `togglePin` uses them. `mountMetaWidget` accepts caller-owned
      `state`/`onChange` and then never reads or writes storage; existing
      pi-repl callers are unchanged. Tests: `app/pi-repl/tests/meta-widget.test.ts`
      covers injected state and the standalone key; the notes e2e test is unchanged.
- [x] **0.5 Capability guard.** `window.__zt.capabilities()` returns the
      baseline row names (pty, focus, broadcast, chords, paste, ime, selection,
      copy, wheel, mouse-report, move, grid-resize, font-resize, dive, fit, tile,
      notes, frames, metaframes, unread, busy, idle, scroll, size, scale, layout,
      persistence, cwd, close, exit, commands, api, zoom, pan, matrix). The e2e
      spec asserts it is a superset with no duplicates. Later workstreams append
      (`wall`, `motion`, `zoom-range`, `pinned`, `minimap`, `floor`, `guides`,
      `canvas`) only with tests.
- [x] **0.6 Baseline shots.** `shots/01…07` regenerated; the scene is
      unchanged (the shot script writes 01–07 for this app).

**Effort:** 1–1.5 d (spent). **Risk:** low. **Do not** start WS-1…7 before
0.1–0.3; now start WS-1.

---

## 4. WS-1 — Wall status (done)

**Goal:** the wall is readable at rest; no hidden head required.

- [x] Config in `settings.wall`, no `wall.ts`: `WallConfig` and
      `WallPreset` in `settings.ts`, with `wallOf(preset | partial)` resolving
      the minimal defaults.
- [x] Presets: `full` (all), `minimal` (pip, flash, summary), `off` (none).
      **Default `minimal`.**
- [x] `?wall=off|minimal|full` or `?wall=pip,flash` beats storage; header
      `wall` button cycles full → minimal → off and persists; CSS vars
      `--zt-pip-size` (6px), `--zt-pip-color`, `--zt-flash-ms` (320ms),
      `--zt-edge-alpha` (0.35); `TermDef.wall` merges a per-window override.
- [x] In `frames.ts`, not a new layer: the frame is always visible; only
      `.pane-head` and `.pane-resize` fade 0 → 1 on hover/focus (notes keep
      their head). The plate carries `data-edge`/`data-status`; the CSS draws the
      edge from them. `<span class="zt-pip">` sits inside the frame top-right,
      always visible; `pointerdown` grabs the window. No `.zt-pip-layer` or
      `.zt-edge` layer.
- [x] Flash: output in an unfocused window sets `data-flash` on the plate
      for `--zt-flash-ms`, then clears it; reduced motion suppresses the
      animation but the edge stays. The pip flashes when `edge` is off.
- [x] Summary: `<span id="wall-summary">` in the header, updated from
      `markOutput`/`setFocused`/the 100ms host clock; click focuses the next
      unread window. No `aria-live`; pips carry `aria-label`.
- [x] A scrolled-back window shows `↑` in its pip, so the wall never says
      the view is following the live screen when it is not.
- [x] `__zt.wall()` returns the resolved config; `capabilities()` adds
      `wall`.
- [x] Tests: 5 e2e (rest pip/no head, preset cycle, URL > storage, summary
      click, reduced motion) plus a unit test for preset/override resolution.
      The pre-existing capability superset test still passes.

**Deviations:** the minimap, floor and guides flags resolve, persist and
merge, but their rendering is WS-5. `?wall=full` therefore draws the edge,
pips and summary and no minimap/floor/guides yet. The summary counts
terminal windows, not note widgets.
**Effort:** ~1 d. **Risk:** low. **Depends:** WS-0.

---

## 5. WS-2 — Motion (done)

**Goal:** camera and windows move continuously; no hard cuts.

**Contract:**

- [x] `FitOptions.duration?: number` (`0` = instant). The contract default
      calls `applyFit` with the duration the host passed.
- [x] `ModelRenderer.flyToViewport(viewport, { duration })` and
      `GraphRenderer`; the default backend applies the viewport instantly.
      The SpaceGraph adapter calls the new core `sg.flyToViewport`, which
      converts normalized zoom with the renderer's raw zoom and flies
      `cameraControls.flyTo(center, radius, duration, rawZoom)`.
- [x] `applyFit` → `fitView(padding, duration ?? 0, ids, {...})`.

**App:**

- [x] `zoom.ts`: `fitAll`/`fitTerminal`/`fitKey` pass `duration: 0.45`; the
      trail stores `{center, zoom}` before each, cap 50, once per gesture;
      `Alt+←/→` calls `flyToViewport`; `__zt.back()/forward()`.
- [x] `motion.ts`: `animatePositions` for `tileAll` and `addTerminal`;
      220ms cubic ease-out; cancel on a new target; instant on reduced motion.
- [x] The anchored wheel stays in the core (`src/input/CameraWheel.ts:31`),
      the app never intercepts `Ctrl+wheel`; e2e covers the anchored cell.
- [x] Focus/selection never move the camera; only `dive`/`fit`.

**Acceptance:** a dive takes ~0.45s; `Alt+←` restores the pre-dive view;
`tile` final offsets equal today's `tileAll`; anchored wheel keeps the cell
under the pointer; reduced motion makes all instant.

**Tests:** intermediate viewports after `fitTerminal`; `Alt+ArrowLeft`
restores; tile final offsets; anchored wheel cell; `reducedMotion` single
jump. Renderer package tests cover the duration pass-through and the instant
fallback. The app capability list adds `motion`.

**Deviations:**

- The adapter does not reach `cameraControls` directly: the new core
  `SpaceGraph.flyToViewport` owns the normalized→raw conversion, so the
  renderer keeps one camera model. Same call, one more core seam.
- `removeTerminal` stays instant: a removed surface has no target position,
  and the contract has no opacity channel. Pin/unpin motion lands in WS-7 when
  a terminal becomes a panel; note pinning re-homes a widget without a node
  move. Both are recorded for WS-7 rather than inventing a vanish/position
  target here.
- Boot calls `fitAll(0)`: an entry flight would race the first suite hit
  targets, and the plan's motion starts after the wall is readable.

**Effort:** 1–1.5 d. **Risk:** medium (contract, other renderers). Defaults
keep every caller unchanged.

---

## 6. WS-3 — Buffer-anchored selection (done)

**Goal:** selecting text in a streaming log survives output and scrolling.

- [x] In `surfaces.ts`, `topOf(session)` = `history.total - history.offset`;
      `surfaces` exposes it for world and pinned surfaces.
- [x] `Selection` becomes `{ key; anchor: {x; bufferY}; focus: {x; bufferY} }`;
      start: `bufferY = topOf(key) + cellY`.
- [x] Paint/copy: `screenY = bufferY - topOf(key)`; visible rows only; keep if
      some rows remain, else `dropSelection()` + status; trailing blanks trim.
- [x] `wireScreen` no longer drops the selection on output; it repaints after the
      screen updates. Wheel scroll during selection moves the highlight with the
      buffer. Drop only on exit/close or when every row leaves the view.
- [x] `pty-app.ts` and `shell-app.ts` already report `history()`; no server
      change. If a session has no history, fall back to screen anchoring.
- [x] **Acceptance:** in sim, select a `logs` line while the heartbeat streams;
      the highlight stays on the text; wheel a page and it stays; copy yields it;
      scrolling fully off drops it with a status.
- [x] **Tests:** e2e marker + heartbeat + selection survives; wheel; copy; drop.
      Unit: `topOf` for both sessions; buffer↔screen conversion.

**Effort:** 1 d. **Risk:** low–med. **Depends:** WS-0.1.

---

## 7. WS-4 — Rendering: the measured decision

**Decision:** the highest-performance path is **C, one screen-space 2D canvas**
for cells + glyphs, with **A (current DOM)** as fallback. B is not a
performance fix (it keeps the text parse); D (WebGL) is not justified unless
C fails at 12 terminals. C is gated behind `?render=canvas` until the budget
passes; `?render=dom` stays.

| Id    | Path                          | Content update                      | Zoom                   | Text             | Complexity |
| ----- | ----------------------------- | ----------------------------------- | ---------------------- | ---------------- | ---------- |
| A     | DOM `<pre>` + `<i>` cell runs | full html parse per push            | CSS3D                  | crisp            | low        |
| B     | DOM `<pre>` + canvas cells    | text parse remains                  | pixelated cells        | crisp text       | medium     |
| **C** | one viewport 2D canvas        | O(runs) fillRect/fillText; no parse | redraw at screen scale | crisp every zoom | high       |
| D     | WebGL instanced atlas         | O(cells) quads                      | shader                 | atlas            | very high  |

**Gate:**

1. `app/zoom-terminal/scripts/render-bench.ts` (Playwright + rAF deltas):
   one 200×60 at 60fps; 4×200×60 all at 30fps; 8×120×40 all at 30fps;
   camera pan/zoom 60fps with 4. `?stress=1` sim scene fills styled runs.
   Record p50/p95 frame, script/push, DOM nodes, JS heap.
2. Budget: p95 ≤ 16.7ms (4-terminal), ≤ 8ms script/push, camera p95 ≤ 8ms,
   DOM < 2k, no text/selection regression.
3. If A passes, stop at A (record numbers). If A fails on the text path,
   implement C in `render/canvas.ts` behind `?render=canvas`.
4. Flip the default only after the budget and screenshots at 0.2/1/4. Keep
   `?render=dom` for one release. Record numbers in
   `docs/adr/0019-terminal-rendering.md`.

**C details:** one canvas at `devicePixelRatio`; sort by
`surfaces.order`; clip to each projected rect; `fillRect` backgrounds,
`fillText` runs, underline/strikethrough as `fillRect`, `globalAlpha` for dim,
inverse fg/bg, 1px screen cursor. `z-index:3`, `pointer-events:none`.
Invisible world nodes from `render.nodes` keep `fit`/`hit` unchanged.
Redraw once per rAF on `viewportChange`; on a push redraw that region (or all);
idle = no draw.

**Acceptance:** budget green; screenshots at 0.2/1/4 crisp and aligned;
selection/copy/IME unchanged in both modes; `render=dom` still boots.

**Effort:** 2 d gate + 2–3 d C. **Risk:** high; keep the flag, the DOM path
and the e2e suite intact. **Depends:** WS-0.3; start the bench early.

---

## 8. WS-5 — Spatial cues and layout

**Goal:** a front, a map, and a floor; mixed scales pack without waste.

1. **Elevation/z-order in `surfaces.ts` + `frames.ts`:**
   `surfaces.elevate(key)` on focus/grab; `order` sorts hit-test and canvas
   draw. `frames` sets the plate's `z-index`; overlapping windows read as a
   stack. Drop the entry on close.
2. **Minimap in `minimap.ts` (pure view):** 176×112 SVG from
   `surfaces.worldBounds()` + `renderer.getViewport()`; one rect per window +
   viewport rect; click centers, drag pans; hidden when `wall.minimap` is off;
   update on `viewportChange`/project.
3. **Floor** in `frames.ts`: `--zt-floor-size` = `70 * sx` px and
   `--zt-floor-x/y` from the camera origin, 1–2 writes in the existing
   `syncScreenScale` path; alpha `--zt-floor-alpha`; off with `wall.floor`.
4. **Guides** in `frames.ts`: while dragging, compare the dragged surface's
   edges to other surfaces within `4 / pxPerUnit` world units; snap and draw
   1px guides in the same frame; clear on release; off with `wall.guides`.
5. **Layout growth (repurpose `tileAll`):** `layoutWall(mode)` in
   `main.ts`; `tileAll` remains the `grid` preset. `mode: 'grid' | 'shelf' |
'focus'`.
    - `grid`: current uniform pitch (default, behavior preserved).
    - `shelf`: measured shelf packing by each surface's width/height, wrapping
      at the visible extent; mixed `def.scale` no longer wastes cells.
    - `focus`: the focused window at a readable cell size in the centre, the
      others around it at their own scale.
    - `?layout=grid|shelf|focus`; persist in settings; tests: final rects
      inside, non-overlapping, all keys present.
6. **Acceptance:** clicking an overlap focuses the front; minimap matches the
   wall; floor parallaxes; guide snaps; shelf packs small and large windows
   without overlap; `grid` output equals today's `tileAll`.
7. **Tests:** overlap click; minimap rect count + click; floor vars change;
   guide appears/snaps; shelf invariants; grid regression.

**Effort:** 1–2 d (items 1–3) + 1 d (shelf) + 0.5 d (guides).
**Risk:** low–med. **Depends:** WS-0.1, WS-1; minimap done (C not needed).

---

## 9. WS-6 — Global zoom range (done)

**Goal:** the wall owns the range; a dive does not shrink the reachable world.

- [x] `ModelRenderer.setZoomRange(fitZoom)` (default no-op);
      `SpaceGraphRenderer` → `sg.cameraControls.setOrthoZoomRange(fitZoom)` +
      `sg.requestFrame()`.
- [x] `FitOptions.zoomRangeFit?: number`; `applyFit` calls `fitView` then
      `setOrthoZoomRange(options.zoomRangeFit)`.
- [x] `zoom.ts`: `wallFitZoom()` = `sx * min(extent.width / wallW,
extent.height / wallH)` from `surfaces.worldBounds()`,
      `renderer.getViewport().extent` and `pxPerUnit`, with fit padding;
      `applyWallRange()` after boot, tile/add/remove/layout; `fitAll`,
      `fitTerminal` and the note dive (`zoom.fit(key)`) pass
      `zoomRangeFit: wallFitZoom()`.
- [x] Keep `fitAll` as the range anchor: `[wall/3, wall*2.5]`.
- [x] **Acceptance:** dive into the smallest window, `Ctrl+wheel` out → all
      windows visible; the limit is unchanged by the dive; tile/add/remove leave
      the limit unchanged.
- [x] **Tests:** wall fit zoom before/after dive; wheel out covers wall; limit
      within 1%; renderer package test for `zoomRangeFit`.
- **Effort:** 0.5 d. **Risk:** low. **Depends:** WS-2 (same contract).

---

## 10. WS-7 — Pin a terminal (reuse, do not duplicate)

**Goal:** one terminal stays readable at a fixed size; the same session.

- `notes.ts` panel list: `{ kind: 'note' | 'terminal'; key; … }`.
  `def.pinned` is stored in `settings.pinned`; geometry is
  `settings.panels[key]`, consumed by the meta-widget `state` hook.
- `togglePin(key)`:
    - **World → screen:** reuse `pinToScreen` (the exact `togglePin` math in
      `notes.ts:154`) to keep the window where the eye left it; hide its world
      model node; mount a panel via `mountMetaWidget`; body =
      `render.body(surface, snapshot)` (DOM matrix at `13px`, or canvas region).
    - **Screen → world:** `unpinToWorld`; remove the panel; restore the world
      node and surface; re-project.
- Pinned surface registers in `surfaces` with `home: 'screen'`; selection,
  IME, hit-test and copy use the same `surfaces`/`selection` code; `Esc` does
  not unpin.
- Head: title, activity, size, scroll, `⇱` unpin, `×` close; drag/resize from
  the meta-widget; no new `pinned.ts`.
- Persist `pinned` keys and panel geometry in `settings` under
  `settings.panels`; archive the pinned surface on reload. A pinned
  terminal whose program exits closes the panel and the key, exactly like a
  world window.
- **Acceptance:** pin `logs`; it stays 80×24 at 13px while the camera dives
  and pans; typing/selection/copy work; unpin restores the world node at its
  old offset; reload keeps the pinned state.
- **Tests:** pin → `:screen` node absent, `.zt-pinned`/meta body has text;
  type a marker; unpin → node returns; reload; capabilities still green.
- **Effort:** 2–3 d. **Risk:** high (two geometry homes, one of them
  screen). **Depends:** WS-0.4, WS-3, WS-5.

---

## 11. Growth (not this plan, but not blocked)

- **Links:** `run.cell.link` is preserved in the render contract; DOM can
  emit `<a>` again, canvas can store link regions; a click tries the link
  before the mouse report.
- **Find:** `matches`/`terminalSearch` (library) can highlight in the DOM or
  canvas; no model change.
- **Images:** `run.graphic` + `imageUrl`/`rgbaDataUrl` can draw over
  placeholder cells in both renderers.
- **A11y:** a hidden mirror or `aria-label` per surface can be added without
  changing the visible renderer; pips already carry labels.
- **Exit corpse:** keep an exited window as a read-only panel with a restart
  action; it reuses the panel host, not a new window type.

These are deliberately not in the seven workstreams; the architecture must
not preclude them, and `capabilities()` must not claim them yet.

---

## 12. Sequencing

| Order | Workstream       | Depends on            | Effort      | Risk    |
| ----- | ---------------- | --------------------- | ----------- | ------- |
| 0     | WS-0 foundations | —                     | 1–1.5 d     | low     |
| 1     | WS-1 wall status | 0                     | 0.5–1 d     | low     |
| 2     | WS-2 motion      | 0                     | 1–1.5 d     | medium  |
| 3     | WS-3 selection   | 0                     | 1 d         | low–med |
| 4     | WS-6 zoom range  | 0, 2                  | 0.5 d       | low     |
| 5     | WS-4 render gate | 0 (bench early)       | 1 d         | high    |
| 6     | WS-5 cues/layout | 0, 1; minimap after 4 | 2–3 d       | low–med |
| 7     | WS-7 pin         | 0, 3, 6               | 2–3 d       | high    |

WS-4 benchmark completed; DOM path A passes budget; canvas (C) not needed.
WS-5: elevation/z-order, minimap, floor, guides, shelf/focus/grid layouts done.
WS-7: terminal pin/unpin with screen/world toggle, persisted geometry, same session.
Commit one workstream at a time, only when asked. Each commit keeps the
`capabilities()` superset and the baseline tests green. WS-0, WS-1, WS-2, WS-3, WS-4, WS-5, WS-6 and WS-7
are done.

---

## 13. Verification (global)

```bash
pnpm --dir app/zoom-terminal run test:e2e
pnpm --dir app/zoom-terminal run shot            # shots/01…07 + new
pnpm exec eslint app/zoom-terminal/src app/zoom-terminal/tests
pnpm exec vitest run app/zoom-terminal/tests/surfaces.test.ts
pnpm exec vitest run app/zoom-terminal/tests/settings.test.ts
pnpm exec vitest run app/pi-repl/tests/meta-widget.test.ts
pnpm --dir app/zoom-terminal exec tsc --noEmit
pnpm --dir app/pi-repl exec tsc --noEmit
pnpm --dir packages/renderer exec tsc --noEmit
pnpm --dir packages/spacegraph-renderer exec tsc --noEmit
pnpm --dir app/zoom-terminal run render-bench     # WS-4 numbers
```

Acceptance: all green; `shots/` show a readable wall, a smooth dive (two
frames or a gif), a live selection on a printing log, minimap/floor, a pinned
terminal, shelf layout, and no cell seams at zoom 0.2/1/4. Every capability
row in §1 still has a passing test or a `capabilities()` entry.
`window.__zt` keeps every method it has today; it only adds (`back`,
`forward`, `wall`, `settings`, `render`, `capabilities`).

## 14. Decisions to record

- `docs/adr/0019-terminal-rendering.md`: WS-4 numbers, chosen path, fallback.
- This file: WS-0 tick, WS-1 preset default, WS-5 layout default, WS-7 pin
  geometry.
- Open: whether `render=canvas` becomes the default in this release or the
  next; whether shelf becomes the default `tile` (keep grid until measured).
