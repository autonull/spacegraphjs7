# The unified demo system

One catalogue lists every demo and app surface. Menus, labs, visual tests, tours and the
aesthetic-tuning loop all read it; no surface keeps a second hand-written list.

## The catalogue

`app/demo/src/registry.ts` is generated — never edit it. Two inputs produce it:

- **The folder tree** decides membership: hosts at `app/demo/*.html`, pages under
  `app/demo/html/<category>/`, module demos under `app/demo/demos/<category>/`. Adding a file
  and regenerating is the whole registration step.
- **`app/demo/src/demo-meta.ts`** records what a folder walk cannot know, keyed by path:
  stub status with a reason, tuning targets, boot flags, title overrides.

Regenerate with `pnpm exec tsx script/generate-demo-registry.ts` (then prettier-format the
output; `pnpm run check:generated` enforces both). `pnpm run check:demos` verifies that the
tree, the catalogue, the labs, the gallery stubs and the tuning targets agree.

## Metamodel

Every entry (`DemoEntry`) carries:

| Field               | Meaning                                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | Short name. Four ids exist twice (`fractal`, `edge-flow`, `performance`, `physics` are both a page and a module demo).                                                                                                                                  |
| `key`               | Unique `kind:category:id`. Prefer this over `id` when the kind matters.                                                                                                                                                                                 |
| `category`          | One of the six `CATEGORIES` (folder name for pages/modules).                                                                                                                                                                                            |
| `kind`              | `host` (top-level app page), `html` (standalone page/lab), `module` (programmatic demo run by Showcase), `app` (sibling app with its own server).                                                                                                       |
| `path`              | Source file, relative to `app/demo/` (`app` entries are repo-relative).                                                                                                                                                                                 |
| `title`             | Page `<title>` with the brand suffix stripped, or the prettified id for modules.                                                                                                                                                                        |
| `status` / `reason` | `implemented`, or `stub` with the reason rendered verbatim by every menu.                                                                                                                                                                               |
| `ready`             | Boot signal for capture scripts: `__ready`, `__DEMO_READY`, or `dom` (no flag; DOMContentLoaded + settle).                                                                                                                                              |
| `tune`              | Target of `app/demo/scripts/tune.ts`.                                                                                                                                                                                                                   |
| `smoke`             | Keeps one of the few pixel baselines (static hosts only); all other correctness is geometric/unit-tested.                                                                                                                                               |
| `live`              | Animated or nondeterministic source (`Math.random` / `Date.now` / `requestAnimationFrame` in the entry file + directly-loaded scripts, scanned by the generator; overridable in `demo-meta.ts`). Pixel baselines skip these; demo capture records them. |
| `external`          | Apps only: listed, not bundled into `dist-demo`.                                                                                                                                                                                                        |

Window protocol: every standalone demo page publishes `window.__sgDemo` —
`{ ready, entry, sg, api }` — via `app/demo/src/boot.ts` (script tag) or the TS hosts
(`publishApi` / `framework.publishDemo`). Tests and capture read `__sgDemo.api.<name>` for a
page's test surface and `__sgDemo.sg` for the live graph; `ready` is the boot flag the
catalogue `ready` field names (`__DEMO_READY` remains showcase-owned, `__ready` is the
legacy alias boot flips alongside). There are no other demo window globals — page debug
state publishes through `__sgDemo.sg` / `__sgDemo.api.*`. Pi apps keep their own page globals
(`__pi`, `__durable`) — out of scope here.

## Surfaces (all read the catalogue)

| Surface                                             | Reads                                         | Notes                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Catalogue (`catalogue.html`)                        | `DEMOS`                                       | The browsable index: every entry grouped by category with kind/status/tune/live badges and a filter. The one-page answer to “what demos exist?”.                                                                                                                                                                               |
| Showcase (`showcase.html`)                          | module demos + all kinds in its menu          | Modules run in-page; pages navigate; apps are named but disabled. Stub modules render a “Not implemented yet” panel.                                                                                                                                                                                                           |
| Capability gallery (`index.html`, `src/gallery.ts`) | `CAPABILITIES`                                | Each entry runs its module against the host model and shows evidence. Entries whose subject the pipeline model lacks are `status: 'stub'` with a reason; the menu badges them instead of running them.                                                                                                                         |
| Labs (`html/labs.html`)                             | `src/lab-catalogue.ts` joined to the registry | 18 experiments with JOB lines and lift targets; `pnpm run check:labs` guards the docs handoff.                                                                                                                                                                                                                                 |
| Learn (`learn.html`)                                | `CAPABILITIES`                                | Capability table with a Status column.                                                                                                                                                                                                                                                                                         |
| Visual tests                                        | `DEMOS`                                       | `app/demo/tests/demo-screenshots.spec.ts` (pixel-smoke baselines for `smoke` entries only, mirrored by demo path), root `test/e2e/demo-capture.spec.ts` (bulk evidence capture: html + showcase + capabilities, JSON manifests), `demo-errors.spec.ts` (console gate), `app/demo/tests/demo-geometry.test.ts` (unit geometry). |
| Tuning                                              | `tune: true` entries                          | `app/demo/scripts/tune.ts`; targets derive from catalogue `tune` flags (`demo-capture.config.ts` now only re-exports them).                                                                                                                                                                                                    |
| Explorer (`explorer.html`)                          | config axes + presets                         | Axis states are captures over the host, catalogued by `packages/config`, not demo entries.                                                                                                                                                                                                                                     |

## Stubs

A stub is a first-class entry, not a broken link: menus label it “Not implemented yet”, show
its reason, and never present a blank canvas as if it worked. Module stubs render the notice
in Showcase; a stub page/host must contain the words “Not implemented yet” in the page itself
(`check:demos` enforces this). Current stubs: two modules whose specs name node types the
library does not have (`particle-flow`, `webgl-particle-system` — no particle node type). The three former module
stubs (`quantum-circuit`, `time-travel`, `graph-diff-visual`) were unblocked by a library fix
(see “API improvements the demo system motivated” below) and promoted. The remaining stubs are
the 13 gallery capabilities (`particle-flow` … `animation-timeline`) — the pipeline model has
no nodes of the kind they measure. Their standalone module demos run in Showcase.

Promoting a capability stub: give the pipeline model nodes of the measured kind (or drop the
entry), delete its `status`/`reason` in `src/gallery.ts`, run `pnpm run check:demos`.

## API improvements the demo system motivated

Building the catalogue surfaced library defects that every demo host was working around. Fixed:

- **`loadSpec` validates before mutating** (`src/core/Graph.ts` `validateSpec`, called from
  `SpaceGraph.loadSpec`): unknown node/edge types, duplicate node ids and dangling edges throw
  one `ValidationError` listing every problem, instead of silently skipping nodes and failing
  later inside `render()` with an opaque message.
- **`wrapError` keeps the cause visible**: wrapped messages now append the cause text
  (`…create(): TypeRegistry: Unknown node type "X"`), so a caught `error.message` is enough to
  debug — the old text discarded it.
- **`Wire` honours the registry constructor contract**: it now accepts both port-style
  `new Wire(sourcePort, targetPort)` and registry-style `(sg, spec, source, target)`. The
  mismatch broke every `type: 'Wire'` spec. `test/registry-conformance.test.ts` constructs
  every default edge type through `createEdge` so the contract cannot regress silently.
- **Type aliases resolve in `Graph.addNode`** (`shape` → `ShapeNode`, …), matching
  `TypeRegistry.createNode`; previously the graph path rejected alias types the registry accepted.
- **`sg.on(event, cb)`** is sugar for the typed `sg.watch(...)` (returns unsubscribe) — the name
  hosts reach for first; demos dogfood it.
- **One seeded RNG**: demo scenes re-export `seededRandom` from `spacegraphjs/utils` instead of
  carrying a private LCG copy (`app/demo/framework.ts`).
- **Tuning reads `sg.export()`**: `scripts/tune.ts` extracts graphs through the public spec
  (string endpoints, serializable data) instead of `sg.graph` internals.
- **Node-type conformance**: every `DEFAULT_NODE_TYPES` entry constructs through
  `createNode(sg, spec)` in the conformance test (found and fixed `GroupNode` destructuring
  missing `spec.data` — constructor now defaults it). `sg.validateSpec(spec)` exposes the
  dry-run check on the instance; `validateSpec` is exported from `spacegraphjs/core`.
- **Catalogue-aware navigation/boot**: the tuning loop navigates via `demoHref` and waits on
  each entry's catalogue `ready` flag; the demo capture boot does the same. Demo modules
  subscribe through typed `sg.on(...)` (no `any` payload casts).
- **One harness, no 'atlas'**: boot/capture logic lives once in `test/e2e/demo-harness.ts`
  (`bootEntry` waits on catalogue ready flags); bulk capture and
  `verification/capture.ts` are thin drivers over it. Pixel baselines shrunk to the two
  static hosts (`smoke`); geometric correctness is unit-tested (`demo-geometry.test.ts`).
- **One boot signal for standalone pages**: `app/demo/src/boot.ts` sets `window.__ready` on
  load for every HTML page, so the catalogue `ready` flag is real for pages too (previously
  most were `dom` and capture scripts guessed with sleeps). Capture scripts wait on the flag.
- **Deterministic page fixtures**: standalone pages that placed nodes with `Math.random` now
  seed via the library `seededRandom`, which moved several pages out of the `live` set and
  back under the pixel gate. The tuning loop's dead `captureConfig` (imported, never read)
  was deleted; targets derive from the catalogue.

## Capture collections

Every shot list in the repo either reads the catalogue or is registered here; `check:demos`
asserts each declaration still exists.

| Collection            | Declaration                                                                                                             | Driven by                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Pixel-smoke baselines | catalogue `smoke` entries only (index, catalogue), mirrored at `<demo path>.png`; `check:demos` asserts the set exactly | `app/demo/tests/demo-screenshots.spec.ts`                                                     |
| Demo capture          | catalogue `DEMOS` + runtime `__demo.capabilities()`; PNGs mirror demo paths, JSON manifests beside them, no HTML report | `test/e2e/demo-capture.spec.ts`                                                               |
| Explorer captures     | axis shots over the explorer host (`demo-harness.ts` `Shot`/`BASE`)                                                     | `test/e2e/capture-matrix.spec.ts`, `explorer-captures.spec.ts`                                |
| Tours                 | per-surface specs (showcase, explorer, source-graph, window-desktop, hero-webgl)                                        | `app/demo/tests/tours/`                                                                       |
| Verification captures | catalogue ids/keys via `demoHref` + `ready`                                                                             | `verification/capture.ts`                                                                     |
| Pi shots              | `app/pi/src/shots.ts` (`SHOTS` from `SHOT_SPECS`)                                                                       | `app/pi` screenshot specs; `scripts/shot.ts` captures plain PNGs                              |
| Pi Durable shots      | `app/pi-durable/src/shots.ts` (`SHOTS`, `CONSOLE_SHOTS`, `HERO_SHOTS`), `session-shots.ts`                              | `app/pi-durable` specs; `pnpm run check:console-shots` / `check:session-shots` guard the PNGs |

## Host core (extraction spike)

Two different things are both called a host. `DemoHost` (`app/demo/src/host.ts`, 305 lines) is
pure: domain model → library layout strategies/representations → `ModelAdapter` → `RenderModel`,
plus a `GraphController` for selection/bands/trail. It owns no DOM, mounts no renderer, and has
nothing to resize or dispose. `SpaceGraphApp` (`src/core/SpaceGraphApp.ts`, 298 lines) is the
opposite seam: a live `SpaceGraph` (spec in, `Node`/`Edge` objects out) wrapped in DOM chrome —
HUD, minimap, hotkeys, interaction handlers, theme, dispose. They share no construction,
layout, render-model, controller-binding, mount or lifecycle surface beyond names.

The generic parts `DemoHost` uses are already library calls (`layout.Strategies`,
`Representations`, `ModelAdapter`, `GraphController`); what remains DemoHost-owned is the
build-pipeline domain (summary model, ribbon/matrix rows and columns, lane/axis labels,
scoping, capability context). The shared core now exists:
`createGraphHost({ model, adapter, controller?, layoutOf, view, level, bandsForView?,
laneLabels?, axisLabels? })` in `@spacegraphjs/composition` owns layout delegation,
render-model assembly and controller derivation/selection; `DemoHost` delegates to it
(public API unchanged, index smoke baseline unmoved). Explorer reuses `DemoHost` (its second
host is a renderer contract fixture, not a DemoHost copy), so no Slice-2 migration was
needed. Both pi consumers now delegate paint/model assembly to the core: `PiHost`
(ephemeral paint model + per-build `renderCard` override; its controller model stays the
full view, synced on refresh) and `DurableHost` (ephemeral presented models with
position/focus/label overrides through its single `#durableModel` path). See `TODO1.md` WS-F.

### Host surface inventory (TODO2 WS-A1, 2026-12-07)

Beyond model assembly, the remaining host surface splits as follows (`createGraphHost`
today: layout delegation, render-model assembly, controller derivation/selection,
ephemeral `setModel`/`renderModel`):

| Surface                   | PiHost (3,709 lines)                                                                         | DurableHost (9,090 lines)                          | Decision                                                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Renderer mount            | `renderer.mount` then vision/depth setup, then `controller.bind`                             | `renderer.mount`, badge/LOD, then event wiring     | Candidate seam (below); ordering differs, so extraction needs the shot oracle                                 |
| Controller binding        | `bind` at mount; full-view `setModel` synced in `refresh()` (paint model ≠ controller model) | Controller model via `#durableModel` path          | The divergence is pi-owned semantics; core gains an explicit controller-model override only if pi survives A3 |
| Resize                    | `window` resize listener → `onResize`                                                        | Renderer-driven viewport events                    | Stays app-owned (different triggers)                                                                          |
| Dispose                   | Partial (panels/motion)                                                                      | Partial (overlays, mixed renderer, context canvas) | Stays app-owned until a shared dispose order exists                                                           |
| Terminal/transcript sinks | Own terminal surfaces                                                                        | `TerminalController`/console kit, spine home       | Stays app-owned; no shared shape to extract                                                                   |
| Morph/emphasis pipeline   | —                                                                                            | `#setModel` morph + emphasis/regrade               | Stays DurableHost-owned                                                                                       |

Next core slice (landed for pi 2026-12-07): the renderer-binding seam on
`createGraphHost` — `mountRenderer(renderer, container, options)` runs the mount, the
host's `betweenMountAndBind` hook, then binds the controller and returns an unbind
(`bindOnMount: false` for mount-only hosts). `PiHost.mount` adopts it (vision/depth setup
moves into the hook; ordering preserved); `DurableHost` does not adopt it yet — its core
controller is unused (selection lives in tab state), so binding would change behavior,
and its `#setModel` morph/emphasis pipeline stays app-owned pending a shot-oracle pass.
This pass
migrated the one genuinely duplicated client mechanic instead: the fractal window-toggle
snippet, identical in both pi clients, now lives in pi-kit (`toggleFractalSurface`,
`fractalWindowHandle`). Client/server assessment: server helpers (`sendJSON`/`readRawBody`)
are already pi-kit-shared; the `EventSource` boot differs (pi: plain, durable: backoff) and
extraction is deferred to A3 — pi retires, so the durable backoff shape is the survivor and
there is nothing to converge yet. The durable session layer has no pi counterpart.

## Pi convergence (direction set)

Three apps, one domain. Host sizes today: `app/pi` `PiHost` 3,709 lines (reference),
`app/pi-durable` `DurableHost` 9,090 lines (durable workspace; console/session shots guarded by
`check:console-shots`/`check:session-shots`), `app/pi-repl` `main.ts`+`hybrid.ts` ≈5,266 lines
(rethink prototype, active WIP — untouched by the demo unification). Shared layer `app/pi-kit`
(dom, download, error, fractal, keyboard, ops, scopes, server, `durable/`) serves pi and
pi-durable; pi-repl largely stands alone. Shot systems: `app/pi/src/shots.ts` (418 lines, shot
specs from scenarios), `app/pi-durable/src/shots.ts` (71 lines over pi-kit scenarios), pi-repl
has none (proof specs instead).

Options:

- **(a) pi-durable canonical** — pi-repl concepts folded in, then pi-repl retired. Evidence:
  pi-durable is the only persistent/durable surface and carries the richest guarded shot set.
- **(b) pi-repl canonical successor** — the rethink becomes the main line; pi-durable folds
  into it. Evidence: pi-repl is where current exploration energy is, but it is WIP with no
  durable store and no shot guards.
- **(c) Keep both** — pi-durable production, pi-repl sandbox. Cost: two hosts to maintain for
  one domain indefinitely.

**Direction (2026-12-07, user): combine all Pi apps into one app** on the pi-durable base
(option (a)'s shape): pi-repl concepts fold into pi-durable as features, and the `app/pi`
reference retires once parity is established. Convergence steps already landed: the two
durable-model builds in pi-durable's host share one `#durableModel` path, and the pi /
pi-durable shot scripts share `script/shot-runner.ts` (spawn/watch/fingerprint mechanics;
catalogues stay per-app until the merge). The pi-repl `stubMetaframes` behind its feature
flag stays untouched until its concepts are folded in or dropped. Remaining convergence
work: host unification (`PiHost` 3,685 + `DurableHost` 9,059 lines on the shared
`createGraphHost` core), client/server duplication beyond pi-kit, and collapsing the
catalogue's three pi app entries to one.

App-internal menus follow the same stub rule inside their own apps: Pi and Pi Durable commands
carry a `disabledReason` (rendered as a disabled row with its reason), and Pi Durable's mode
catalogue (`VIEW_MODES`) is derived from the live view/layout/profile enums, so a listed mode
always has a handler.

## Tuning

`pnpm demo:tune <demo|all>` (`app/demo/scripts/tune.ts`) loads a `tune: true` catalogue entry,
extracts its graph through the public spec, runs `solveErgonomicLayout`, and proposes parameter
adjustments from the measured metrics (overlaps, score, occupancy, mean edge length, plus the
vision grade from `createVisionAssert`'s record — strategy, score, overlaps and legibility
failures, baseline vs best iteration; `unavailable` when the record fails). It never
applies changes — output is a PR-ready diff for human review. Tuned parameters:

| Parameter                     | Range    | Effect                   |
| ----------------------------- | -------- | ------------------------ |
| `ergonomics.targetOccupancy`  | 0.4–0.85 | Space utilization        |
| `ergonomics.minCardSize`      | 140–240  | Minimum node card size   |
| `ergonomics.maxColumns`       | 2–6      | Grid columns             |
| `ergonomics.refinementPasses` | 1–5      | Swap optimization passes |
| `heuristics.repulsion`        | 0.5–2.0  | Node separation force    |
| `heuristics.alignment`        | 0.0–1.0  | Grid alignment strength  |
| `heuristics.edgeLength`       | 0.5–2.0  | Edge length penalty      |

## Matrix capture

`pnpm demo:matrix` (`app/demo/tests/tours/explorer.matrix.spec.ts`) captures the explorer host
over the cartesian product of layout (6: freeform, timeline, timeline-rows, lanes, tree, force) ×
LOD (3) × projection (2) = 36 cells. Cells assert ergonomics gates (overlaps 0, score ≥ 75,
occupancy ≥ 40%) rather than pixels; per-cell metrics land in the run report. Vision gates
fail loudly in CI when the vision record is unavailable (`failVisionSkipInCI`); outside CI
the skip is logged with its reason and annotated on the test.

## Apps

`app/pi`, `app/pi-durable` and `app/pi-repl` (2 catalogue pages; a third WIP page is not yet
catalogued) are real applications with their own Vite servers, state and test suites, as is
`packages/devtools-host` (Chrome devtools panel + panel page, own Vite build). The catalogue
lists them (`kind: 'app'`, one disabled menu group in Showcase) so the demo system can point
at them, but they are not merged into the demo build. `app/pi-kit` is a library, not a demo,
and is intentionally absent.
