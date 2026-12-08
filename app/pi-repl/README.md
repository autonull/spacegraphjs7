# pi-repl — Pi Durable rethink prototype

A fresh start for the Pi Durable UI, reusing the proven data layer from
`app/pi-durable` and discarding its view machinery.

## Demo

Tour video (~30s, DOM REPL → hybrid WebGL zoom → server round-trip):
[`proof/demo.webm`](proof/demo.webm)

Screenshots (Playwright captures, `SG_REPL_PROOF=1 pnpm -C app/pi-repl exec playwright test --config playwright.config.ts tests/proof-shots.spec.ts`):

| DOM REPL boot              | DOM graph lens             |
| -------------------------- | -------------------------- |
| ![Boot](proof/01-boot.png) | ![Lens](proof/02-lens.png) |

| Sleeping approval                  | Server-mode answer             |
| ---------------------------------- | ------------------------------ |
| ![Approval](proof/04-approval.png) | ![Server](proof/05-server.png) |

| Hybrid WebGL spine (card band, subgraph attached) | Hybrid dot band (macro glyph view)     |
| ------------------------------------------------- | -------------------------------------- |
| ![Hybrid](proof/06-hybrid.png)                    | ![Hybrid dot](proof/07-hybrid-dot.png) |

| Hybrid satellites (tiny fact chips per line)  | Hybrid segments (turn columns)            |
| --------------------------------------------- | ----------------------------------------- |
| ![Satellites](proof/11-hybrid-satellites.png) | ![Segments](proof/12-hybrid-segments.png) |

| Hybrid organic (force-directed settle)  | Hybrid orbit + cards/roomy density  |
| --------------------------------------- | ----------------------------------- |
| ![Organic](proof/13-hybrid-organic.png) | ![Orbit](proof/14-hybrid-orbit.png) |

| Hybrid salience by role (kind shapes)     | Hybrid turn groups at dot band        |
| ----------------------------------------- | ------------------------------------- |
| ![Salience](proof/18-hybrid-salience.png) | ![Groups](proof/19-hybrid-groups.png) |

| Hybrid lanes (role-indented)        | Hybrid radial (turn spokes)           |
| ----------------------------------- | ------------------------------------- |
| ![Lanes](proof/22-hybrid-lanes.png) | ![Radial](proof/23-hybrid-radial.png) |

| Hybrid focus layout                 | Hybrid ghost future                        |
| ----------------------------------- | ------------------------------------------ |
| ![Focus](proof/26-hybrid-focus.png) | ![Ghost future](proof/27-hybrid-ghost.png) |

| Hybrid context menu                          | Hybrid hover peek                 |
| -------------------------------------------- | --------------------------------- |
| ![Context menu](proof/28-hybrid-context.png) | ![Peek](proof/29-hybrid-peek.png) |

| Aurora + vivid paint (role-filled spine)          | Ember grid (turn blocks)                      |
| ------------------------------------------------- | --------------------------------------------- |
| ![Aurora vivid](proof/36-hybrid-aurora-vivid.png) | ![Ember grid](proof/37-hybrid-ember-grid.png) |

| Lagoon wash wave                                | Aurora cascade                          |
| ----------------------------------------------- | --------------------------------------- |
| ![Lagoon wave](proof/38-hybrid-lagoon-wave.png) | ![Cascade](proof/39-hybrid-cascade.png) |

| Ember vivid wave close-up                     | Lagoon grid overview                        |
| --------------------------------------------- | ------------------------------------------- |
| ![Ember wave](proof/40-hybrid-ember-wave.png) | ![Grid chip](proof/41-hybrid-grid-chip.png) |

| Paper wash                                    | Midnight vivid                                        |
| --------------------------------------------- | ----------------------------------------------------- |
| ![Paper wash](proof/42-hybrid-paper-wash.png) | ![Midnight vivid](proof/43-hybrid-midnight-vivid.png) |

## Three entry points

- `/` — the DOM transcript REPL (reference implementation, feature-complete:
  slash commands, undo, checkpoints, find, mentions, permission modes,
  context/tasks panels, palette, server mode).
- `/hybrid.html` — the hybrid model: the same transcript rendered as WebGL
  SpaceGraph nodes. It looks like a monospace REPL (role chips, fixed
  composer) but every line is a node — pan/zoom freely, click to select,
  double-click/`Enter` to expand it. Expansion presentation is switchable
  live (header **Expand** select, persisted): **Inline** (default — facts
  grow inside the row, following lines push down; same mental model as the
  DOM REPL), **Below line** (separate detail card node), **Side column**
  (facts aligned in a right column), **Bottom sheet** (overlay panel), and
  **Satellites** (tiny fact/neighbour chips clustered at the line —
  deliberately illegible until you zoom in). **Fade** dims older lines by
  age; a **chapter bar** jumps between turns; **All tabs** renders other
  conversations as ghost subgraphs fork-linked to the spine. Interactions
  unify across node types: right-click any node for its actions (attach,
  fork, checkpoint, copy, approve, pin), hover to peek without expanding,
  `p` pins nodes to a tray, Shift-click multi-selects for batch actions.
  The transcript itself is a movable/resizable **frame**: drag its header
  to reposition the whole spine in world space, drag the corner to scale
  it, and set its font size independently of graph zoom. Frame chrome is
  invisible until hovered, when a color-coded **metaframe** (`src/metaframe.ts`)
  outlines the target with a border-only highlight (no fill) and a one-icon
  chip — 👆 `select` on a line, 🔍 `zoom` on the canvas, ✋ `move` on a widget
  header, 🤏 `resize` on a corner grip, 🔘 `activate` on a control. Frames
  are pooled per pointer, so simultaneous cursors (mouse, pen, each touch
  finger) each light their own target instead of stealing one highlight.
  Graph nodes declare their affordances on the render model (`select` for
  lines, `zoom` for plates) and the metaframe resolver reads them from
  there — the same field the core `HoverMetaWidget` tints from.
  Floating panels (bottom sheet) share a generic **MetaWidget** frame —
  drag/resize/collapse with per-instance persisted geometry and font size.
  The transcript frame generalizes to **panes**: split the spine into
  contiguous windows (⧉ on a pane head splits after the selected line),
  drag/resize/font each pane independently in world space — composing them
  freely among the constellation nodes, edges still connecting lines across
  panes — and merge back with the next pane. The composition persists.
  Metaframes also become zoom gestures: double-clicking a composite turn
  plate zooms the camera into that subgraph, two touch pointers whose
  frames share a target pinch-zoom _toward that target_ (a line, a plate)
  rather than the screen centre — possible only because each finger owns
  its frame and they can be compared — the mouse wheel over any node dives
  toward it, and double-clicking a line dives + expands in one gesture.
  Multi-selected lines batch Fork/Approve alongside Copy/Checkpoint, and
  **Group** wraps any selection into a named subgraph: a plate appears
  around its members (even across panes), double-click zooms to it, Focus
  dims everything else, right-clicking the plate ungroups. The stage bar's
  🔗 button copies a link encoding the whole view (layout, panes, features,
  camera, selection); opening it restores the exact composition. Groups are
  movable too: dragging a plate (or any member line) carries the whole
  subgraph. Every dive/zoom records a **zoom trail** — ‹ › in the stage bar
  (Alt+←/→) walks back through your exploration path. Keyboard: arrows
  move, `g`/`G` jump to ends, `d` dives, `f`/`0` fits, `/` prompts,
  `Ctrl+F` finds. Zoom is fractal: dot band
  (glyphs) → chip (short labels) → card (full lines) → panel (lines with
  inline facts). The **Layout** select switches between the vertical Spine,
  **Segments** (turns clustered into horizontal columns with header nodes),
  **Organic** (an iterative force-directed settle — repulsion, springs
  along edges and the spine, soft anchors to the spine positions — animated
  into place on switch/expand), **Composite** (each turn is a subgraph on a
  dashed plate, settled by a warm-started iterative force-directed pass —
  tight intra-turn springs with uneven seeded rests, inter-turn repulsion —
  whose residual decays across renders instead of restarting, so clusters
  flow when disturbed), **Lanes** (role-indented columns), and
  **Radial** (turns as spokes around the conversation centre),
  **Grid** (turns as blocks in a 3-column masonry; singleton chapters fold
  into the next block), **Cascade** (each turn steps right like a staircase),
  **Wave** (a sinusoidal S-curve spine), and
  **Focus** (fisheye: lines near the selection get full spacing, distant
  lines compress). **Ghost future** keeps rewound-away lines faintly
  visible instead of removing them. Every node is expandable — tasks,
  config, and usage in the constellation unfold like lines do. **Edges**
  toggles Relations/All/None; **Theme** switches
  Midnight/Paper/Mono/Aurora/Ember/Lagoon across both chrome and canvas —
  every theme carries a semantic role palette (`--c-user/-asst/-tool/
-boundary/-note`) that recolours role chips, line rails, the legend,
  timeline segments, and per-kind constellation/detail cards (config cyan,
  task amber, artifact green, pending pink, signal violet). **Paint**
  layers over any theme: Flat (rails + chips only), Wash (a soft role-tinted
  gradient behind each line), or Vivid (rows filled with their role colour,
  solid chips, kind-tinted constellation). Theme + paint ride along in the
  🔗 share link. The camera fits the spine on load; `0`
  refits. The chrome is deliberately minimal: a one-row header (title, tabs,
  scenario) and everything else _inside_ the stage — a slim bottom-right bar
  (Layout, Expand, ⤢ Fit, ⧉ Split, ⚙ Features) and the Features panel.
  **Features** decomposes the whole surface into individually
  switchable parts — each metaframe affordance, pinch zoom, the transcript
  frame, every layout/expansion/presentation value, overlays (ghost, orbit,
  timeline…), and interactions (menu, peek, pins, multi-select) — persisted
  under `pi-repl:hybrid-features` and applied live via `src/features.ts` +
  `src/feature-panel.ts`. Disabled parts vanish from their selects (with
  safe fallbacks) and stop mounting. Mixer controls (all persisted, all live): **Density**
  (Compact/Comfortable/Roomy line spacing), **Nodes** (Rows/Cards/Minimal
  line surfacing), **Depth** (Facts/Neighbours/Deep subgraph disclosure),
  and **Orbit** (neighbours arc around the selected line). Lines are
  shaped by kind (chamfered tools, hexagonal boundaries, pill state) and
  tinted alternately per turn; **Salience** sizes slots by role; `@doc` /
  `@line:` mentions in text become `ref` edges to the named nodes; at dot/
  chip bands turns render as backdrop groups nesting their lines.
  Non-line facts
  (tasks, signals, config, usage) render as a persistent **constellation**
  column beside the spine; the op log has a scrubbable **timeline ruler**
  with replay; checkpoints (shared with the DOM REPL) mark the spine with
  diamonds; forks record a lineage strip. Hybrid v1 is offline-fixture
  based and shares the DOM REPL's persisted op state, so conversations
  carry between entry points.

## Design

- **One surface**: a DOM transcript spine is the app. There is no canvas-as-home,
  no `ViewName` state machine, and no mode catalogue.
- **Composer** is fixed at the bottom; sending appends committed user/assistant
  lines to the spine.
- **Selection** is a line. The side panel shows its committed facts and links.
- **Progressive disclosure**: foldable lines (those with attached neighbours —
  fork children, checkpoint targets, tool actions, other facts) expand inline.
  Fold state persists per line in `localStorage`.
- **Graph is a lens, not a view**: `e` / Graph lens mounts the real
  SpaceGraphJS renderer in the side panel with the selected line's kernel
  neighbourhood (pan/zoom, click a node to select it); `Esc` closes it. The
  spine never moves. Chapter chips (from `terminalChapters`) jump between
  turns of long transcripts.
- **Fork** copies committed ops up to the selected entry and adds recorded
  `fork`/`forkedFrom` edges — a new tab, never a view change.
- **Tasks** appear as a strip; approving a sleeping task commits a terminal
  task fact.
- **Time travel** is a slider over the committed op log (`seq`); earlier points
  fold only that prefix and are read-only. This is the kernel's own history,
  not a line-count slice.
- **Durable locally**: offline conversations (prompts, forks, approvals) persist
  as ops in `localStorage` and survive reload. Scenario switching (`?shot=`)
  always starts from the fixture.
- **Find & keys**: `Ctrl+F` find with highlights and match cycling, `↑`/`↓`
  move between lines, `Enter` expands, `/` focuses the prompt, prompt history
  on `↑`/`↓` inside the composer. The URL carries `tab`/`line`/`lens`/`seq`
  as a permalink.
- **Slash commands**: typing `/` in the composer opens a filtered menu —
  `/new /fork /undo /redo /checkpoint /compact /find /lens /export /sessions
/help /reset`. Undo restores the last user turn into the composer (server
  mode rewinds by fork instead, keeping the original). `/compact` commits a
  real boundary node linked by a `checkpoint` edge to the spine head.
- **Named checkpoints**: save/restore/fork from op-log points, persisted
  alongside conversations.
- **Status line**: model, token usage (and context budget in server mode),
  sleeping/total tasks, and prompt mode (Steer vs Queue, sent to the server).
- **`@` mentions**: typing `@` in the composer inserts committed references
  (`@pi.usage`, `@line:<entry>`) from the kernel — docs and lines, not guesses.
- **Permission modes**: Build / Plan / Read-only (persisted). Plan allows only
  prompts and auto-checkpoints before each one; Read-only blocks every
  mutation with a status explanation.
- **Context & tasks panels**: estimated tokens per fact kind (provider usage
  where reported) and a clickable list of every committed task with status.
- **Command palette** (`Ctrl+P`): every slash command plus focus/navigation
  actions in one fuzzy list. Selected lines can be copied; server sessions
  can be renamed or deleted from the browser.
- **Server mode** (`?server=1`): talks to the real Pi Durable harness server —
  sessions load as named tabs (Sessions browser lists previews/counts),
  prompts (steer/queue) go over HTTP with busy/cancel state, forks/approvals
  too, and committed ops stream back over SSE (`/events`). The server is the
  faux provider by default, so answers are deterministic canned by prompt.

State is deliberately small: tabs (ops + folded kernel), `selectedID`,
`expandedLines`, `lensOpen`, `asOf`.

### Metaframes in the wider SpaceGraphJS API (considered)

This prototype's metaframe layer (`src/metaframe.ts`) is app-level, but most
of the machinery already exists in the core/contract — it just isn't wired
into one affordance system yet:

- **Core already has a hover meta-widget**: `HoverMetaWidget`
  (`src/plugins/interaction/HoverMetaWidget.ts`) draws a dashed border with
  icon actions (⤢ focus, ✕ delete) over the hovered node. It is a
  singleton driven by `HoverManager`, whose `hoveredNode` is one slot and
  whose `node:pointerenter` emission drops the `event` its type declares.
  Generalizing it to a per-pointer pool — `Map<pointerId, frame>` fed by
  `InputManager`/`FingerManager`, which already track fingers per pointer —
  would give every host multi-cursor frames for free.
- **Affordance = the fingering that claims the gesture.** Core fingerings
  (`PinchZoomFingering`, `ResizeFingering`, `WidgetFingering`,
  `CameraFingerings`) already decide who owns a press. Exposing that
  decision as data (`RenderNode.affordances`, honoured via a
  `affordanceFrames` renderer capability, like `emphasis`/`widgetSlots`)
  lets hosts render consistent 👆/✋/🤏 chrome without each app inventing
  hit-testing. `nodeMoved`/`nodeResized` events already report the settled
  results of the ✋/🤏 gestures.
- **Contract gap: `hoverChange` has no `pointerId`.** Adding it (additive,
  optional) plus passing the originating pointer event through
  `HoverManager` is the one change that unblocks per-pointer frames in
  every adapter; SVG/Cytoscape backends that can't do multi-pointer can
  simply keep emitting it unset, per the capability pattern.
- **New zoom verbs fall out**: pinch-toward-frame (two fingers sharing a
  frame key zoom into that node/group), zoom-to-group via the existing
  `fit(ids)` contract (plus a scale factor — `fitView` recentres subsets
  without zooming), and rubber-band group frames from core
  `layout/group-frame.ts`. Composite subgraph layout likewise generalizes:
  core `layout/scope-simulation.ts` already runs damped springs chasing
  stable scope targets with sleep-on-settle — the warm-started iterative
  settle prototyped here is that idea at app level, and scope trees are its
  natural multi-level version (turn → session → workspace clusters).

## Reused from `app/pi-durable/src` (copied to `src/data/`)

- `translator.ts` — `DurableView → KernelOp` translation, `forkOps`
- `scenarios.ts` — deterministic scenario fixtures (+ `source-plan.ts`, `profile.ts`, `rungs.ts`)
- `local-feed.ts` — offline feeds built from scenarios

Dropped: `host.ts`/`client.ts` god objects, canvas camera as home, the eight
views + overlay pins, modes/lens/rungs/octaves/weave/labs/density/atlas/team
windows and their specs.

`app/pi-durable/src/server.ts` is reused as-is (not copied): `pnpm -C app/pi-repl dev`
starts it alongside Vite via `script/dev-runner`, and Vite proxies `/api` and
`/events` to it.

## Run

```bash
pnpm install            # from the workspace root, once
pnpm -C app/pi-repl dev # Pi server (8788) + http://localhost:5177
pnpm -C app/pi-repl typecheck
pnpm -C app/pi-repl test:e2e
```

Boot URLs:

- `/` — basic-turn fixture (offline, persisted locally)
- `/?shot=sleeping-approval` — other scenario fixtures
- `/?server=1` — real Pi server sessions over SSE
- `/hybrid.html?shot=basic-turn` — WebGL graph-spine entry point

## `/tui.html` — a vercel-labs/tui app inside a space

A [`tui`](https://github.com/vercel-labs/tui) app (Tabs, Listbox, Table,
Markdown transcript, sparkline, Input) runs headless via `createTestApp` and is
projected into SpaceGraph by the terminal bridge in `spacegraphjs/terminal`
(`mountTerminalTui`): every screen row becomes a line node, styled cell runs
become its markup, and keyboard/pointer input forwards back into the app.

![TUI in a space](proof/tui-space.png)

Click **Focus TUI** (or any row), then type, `Tab` between parts, arrows/Enter
to pick; `Esc` releases. The **Shape** select resizes the app's grid live.
`src/tui-app.ts` owns the tui view; `src/tui.ts` owns the space mounting.

### Gallery scenes

The **Scene** select swaps the running app without leaving the space
(`src/tui-scenes.ts`). Screenshots: `pnpm -C app/pi-repl exec playwright test --config playwright.config.ts tests/tui-gallery.spec.ts`
(writes `proof/gallery-*.png`).

| Scene     | Covers                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| Console   | Tabs, Listbox, Table, Markdown, ScrollArea, Input, sparkline                                                  |
| Controls  | RadioGroup, Switch, Slider, Select, CheckboxGroup, Button, Textarea, Dialog, custom `definePrimitive` Stepper |
| Prompts   | staged text/select/multiselect/confirm/spinner/progress flow from components                                  |
| Data      | Tree, Table with status colours, multi-series chart                                                           |
| Markdown  | long `createMarkdown` document, `createKeymap` + `drawHelp` footer                                            |
| Logs ×20k | `createFilter`/`drawMatches` over 20,000 lines                                                                |
| Graphics  | braille + blocks canvas, `drawShader`, chart, sparkline, meter (animated)                                     |
| Game      | tilemap, sprite, camera, fixed-step, held keys                                                                |
| Image     | `drawImage` kitty-graphics RGBA decoded onto an overlay node                                                  |
| Motion    | springs and transitions chasing sliders                                                                       |

Not bridged: `tui/prompt` and `tui/agent` are bound to `runApp`'s real
terminal (the Prompts scene rebuilds their UX from the same components),
and native `scriptc` builds are out of scope for a browser space.

The **Multi-terminal space** scene runs four terminals of different shapes
sizes (console, tall Markdown, wide logs strip, game) in one space, wired
into shared graph nodes (hub, agent, memory, tools, session). Click a
terminal to focus it — keyboard, paste and pointer input route per terminal.
Screenshot: `proof/gallery-multi.png` (`tests/tui-multi.spec.ts`).

Each terminal carries its own relative scale (advance and 1.3 leading are
em ratios, never absolute units): 0.85× Markdown, 1× console, 1.15× logs,
1.4× game in the multi space, and the **Font** select remounts single scenes
at those scales without losing typed state (`proof/gallery-font-large.png`).

Library additions behind the demos: `mountTerminalTuiSpace` (multi-terminal
spaces with focus routing), bridge-native kitty image overlays via the
`imageUrl` hook, and a session-event recording stub (`terminalTuiSessionSink`)
— capture only for now; durable persistence/replay is future work behind that
interface. The hybrid spine can host a live terminal node (Features panel →
**Terminal node**, opt-in; `src/hybrid-terminal.ts`). Scenes also cover a
180×54 stress terminal filtering 200,000 lines (`proof/gallery-stress.png`),
light-theme sync, and aria-live screen announcements.

The multi space gains/loses terminals at runtime (**+ Terminal** /
**− Terminal**, via `mountTerminalTuiSpace`); **Find** (Ctrl+F) highlights
matches in any terminal; single scenes remount at relative font scales.
The hybrid spine terminal executes real slash commands (`/checkpoint`,
`/fork`, `/fit`, `/tabs`, `/clear`) against the kernel.

Semantic zoom (`lod` hook + viewport-derived bands in the page sink) collapses
rows to glyphs/excerpts when far out; changed rows highlight briefly; the multi
space supports runtime add/remove, proximity broadcast typing, follow-active
camera, and content-driven edges from terminal text to graph nodes.
