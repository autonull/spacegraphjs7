# TODO9 — Zoom-terminal: from pixel chrome to a complete vector UI

Purpose: continue the direction established by the zoom-terminal
cleanup series and the metaframe-ownership change — SpaceGraph is a
vector UI (world units, continuous zoom), so no host/app code should
measure or position anything in pixels. This revision replaces the
first TODO9 draft with the grounded plan: it names the exact seams
(contract, adapter, core) each step lands in, based on what the code
already has. Read `TODO8.md` for the standing triggers that carry
forward unchanged (§1 pinned terminal, §2 PTY find efficiency).
Judge against the same five words as TODO6 §0 (usable, useful,
flexible, reliable, beautiful). Dev loop, test commands and ports
are unchanged (`app/zoom-terminal/`: `pnpm run dev`,
`pnpm typecheck`, `pnpm test:e2e`, `pnpm shot`; vitest:
`pnpm exec vitest run app/zoom-terminal/tests` from the repo root —
Playwright only matches `*.spec.ts`, unit tests are `*.test.ts`).

Current state at handoff: 57/57 zoom e2e, 13/13 app unit tests,
library tests green (`test/terminal-text.test.ts`,
`test/terminal-mirror.test.ts`, renderer 32/32), `pnpm run check`
clean. Landed on the way here: titlebar font steppers (`a148f009`),
camera extraction (`c748d11c`), cell-metrics lift into
`spacegraphjs/terminal` (`bbad71e3`), PTY mirror snapshot lift
(`edd46237`), `el()` lift into `@spacegraphjs/renderer`
(`b0e7180b`), slow-drag capture fix via z-index plate stacking
(`d3defca8`), grip-overhang clip fix (`0e9fd693`), renderer-owned
metaframe stylesheet (`0ff161e7`). Layout, sim scrollback and notes
persist across reloads; PTY sessions relaunch fresh in their saved
cwd.

---

## 1. Principles

1. **World units are the API.** Host/app code converts pointer input
   to world coordinates once (`geometry.worldAt`) and never measures
   pixels. Pixel conversion happens inside the renderer (projection)
   and nowhere else.
2. **Two spaces, both renderer-owned.** _World chrome_ (frames,
   grips, satellites, selection) lives in model space and scales
   with zoom. _Screen-space HUD_ (minimap, cursor affordances) is
   inherently screen-sized, but is owned by core/adapter in its own
   units — never by host CSS. The violation this plan removes is
   host-owned measurement in either space.
3. **DOM is for browser text services only.** Sanctioned islands,
   each registered in §6 with its reason and expiry: the IME
   composition textarea (`overlays.ts` — browsers compose only into
   editable elements), find/rename inputs, editable note bodies
   (`contenteditable`), the screen-reader live region, and — until
   Phase 6 — the terminal glyph matrix (DOM `<pre>` flow).
4. **Capabilities, not host CSS.** Chrome the space draws is owned
   by SpaceGraph behind the existing capability surface
   (`affordanceFrames`, `domNodes`, `widgetSlots` in
   `@spacegraphjs/renderer`); hosts declare metadata and theme vars.
   A backend that lacks a capability falls back down the ladder in
   §5 — hosts never detect or compensate.
5. **Every phase is net-negative in app code.** A phase that only
   moves lines into the renderer without deleting host
   measurement/routing code has not landed.
6. **No visual regression at rest.** Shots recaptured per phase;
   hover affordance parity is part of the contract (the metaframe
   e2e in zoom-terminal and pi-repl hybrid are the pins).

## 2. What exists today (the seams this plan builds on)

- **Core owns hover state already.** `HoverManager`
  (`src/plugins/interaction/`) tracks hover per pointer
  (mouse/pen/touch), refcounts node side effects, and emits
  `node:pointerenter/leave` with `pointerId`. Picking is a three.js
  `Raycaster` over node meshes (`RaycasterHelper`, BVH-accelerated).
  Nothing in Phases 1–5 needs new pointer state.
- **Two affordance-frame implementations exist and must converge:**
  core `HoverMetaWidget` (`src/plugins/interaction/`, DOM divs with
  action buttons — a _hover-actions_ feature) and contract
  `mountMetaframes` (`packages/renderer/src/metaframe.ts`, DOM divs
  fed by `elementFromPoint` + `getBoundingClientRect()` pinning).
  The adapter declares `affordanceFrames: true`
  (`packages/spacegraph-renderer/src/index.ts:41`) on the strength
  of the core widget, while zoom-terminal disables per-node
  `metaWidget` and mounts its own metaframes. Outline ≠ actions:
  this plan moves the _outline_ only; hover action buttons stay a
  core DOM feature until Phase 2's focus model covers them.
- **Native widget nodes exist in core but not through the
  contract.** `WidgetNode` and subclasses (`ButtonNode`,
  `SliderNode`, `PanelNode`, … in `src/nodes/`) render as WebGL
  meshes with canvas-texture labels and already carry
  `tabIndex`/`role`/`ariaLabel` in their data. The adapter's
  `mapping.ts` maps only HTML → `HtmlNode` and everything else →
  `ShapeNode`, dropping widget kinds. Exposing them is Phase 2.
- **Events already carry the needed granularity except areas.**
  The adapter forwards `nodeClick`, `hoverChange` (with
  `pointerId` under `multiPointerHover`), `nodeMoved`,
  `node:resizeend`. There is no hit-area concept: a click names a
  node, never a part of it (§4.2 fixes this).
- **The minimap is a px-settings HUD plugin**
  (`src/plugins/MinimapPlugin.ts`: DOM container, injected
  styles, `size`/`margin` in px). Under §1.2 that is legitimate
  screen space but wrong owner: settings move to world/HUD units
  owned by core in Phase 7, or the plugin registers as a permanent
  §6-register exception with the reason recorded.
- **Zoom-terminal already proves world-space routing.** Cell
  picking, drag deltas and satellite geometry are pure world math
  (`geometry.ts`, `frames.ts` drag math, docked parking). Only
  _rendering_ and _hit attribution_ are DOM (`place()`, px
  clip-path, `closest('[data-zt-act]')`, `elementFromPoint`).

Pixel-measurement inventory (Phase 0 keeps this list current with
file-level entries): `frames.ts` (`place()`, `offsetHeight` head
lift, px `clip-path`, plate CSS px sizes); `metaframe.ts` `pin()`
rect reads; `overlays.ts` selection/find px positioning (rects
already world-derived); `docked.ts`/`satellite.ts`/`keyboard.ts`
HTML markup + DOM act routing; `index.html` plate grammar px;
`MinimapPlugin` px settings + injected styles.

## 3. Target architecture

```
host (zoom-terminal, pi-repl)          declares: nodes + affordances + hit areas
        ▲ events (click/hover/drag, areaId)        │ RenderModel (contract)
        │                                          ▼
@spacegraphjs/renderer (contract)      capabilities, RenderNode.hitAreas,
                                       area events; DOM metaframe fallback
        ▲ capability-gated             │ mapping (widget kinds, §4.3)
packages/spacegraph-renderer (adapter) WebGL immediate overlay (outlines,
                                       selection quads) + widget meshes
        ▲ state                        │ draw calls from core state
spacegraphjs core (src/)               HoverManager (per-pointer state),
                                       Raycaster picking incl. hit areas,
                                       WidgetNode family, FocusManager
```

Rules that follow from the diagram:

- **Immediate vs retained is decided per feature.** Transient,
  per-frame chrome (affordance outlines, selection/find quads) is
  drawn immediately from core state — never as model nodes, so it
  cannot churn projection (the host already reprojects per drag
  move; overlay churn on top would compound it). Persistent
  content (frames, satellites, keyboard) is retained model nodes.
- **Hit areas belong to nodes, attribution belongs to events.**
  A frame is _one_ node with areas (move/resize/buttons), not six
  nodes — model churn on settle stays what it is today (one
  reprojection), and stacking stays the existing model order
  (`zAsc`), replacing CSS z-index entirely.
- **Text is the long pole.** Widget labels are canvas textures
  (`WidgetNode.createLabelContent`); at fractional zoom a fixed-res
  texture blurs — the same failure the DOM glyph matrix exists to
  avoid. Phase 2 must choose: regenerate textures per zoom band
  (bands already exist: the sink's `onZoomBand`), supersample,
  or defer the consumer. No consumer migrates on a hope.

## 4. Contract additions (all backward-compatible)

1. **`RenderNode.hitAreas`** — optional readonly
   `{ id, x, y, width, height (world, node-local), act?, role?,
ariaLabel?, tabIndex? }[]` on the contract node, mapped through
   `mapping.ts` into core node data. Areas hit-test before the node
   body; the topmost area at the point wins.
2. **Area attribution in events** — adapter `nodeClick` /
   `hoverChange` payloads gain optional `areaId` (and
   `pointerId` already rides along under `multiPointerHover`).
   Absent on backends without areas; hosts branch on capability,
   never on backend identity.
3. **Widget kinds through the contract** — `mapping.ts` maps
   declared widget kinds (`button`, `slider`, `panel`, …) to the
   core `WidgetNode` subclasses instead of `ShapeNode`, carrying
   label/color/state fields the spike (Phase 2) shows are needed.
   `maxDomNodes` pressure drops as kinds move native — report the
   count in the phase PR.
4. **Affordance capability honesty** — `affordanceFrames: true`
   must mean "the backend draws outlines natively" (Phase 1). Until
   then the adapter either drops the flag or the claim is recorded
   here as debt. No third state.

## 5. Phases

Each phase: scope → gate. Phases land as separate bisectable
commits (`refactor(zoom-terminal): …`, `feat(spacegraph-renderer):
…`, `feat(renderer): …`); rollback is one revert per phase because
each keeps the fallback path alive until its gate passes.

### Phase 0 — Audit (this file, maintained)

Re-verify the §2 inventory against the tree; add per-file px
measurement counts. Exit: inventory matches `grep` reality
(`getBoundingClientRect`, `offsetHeight`, `place(`, `clipPath`,
`elementFromPoint` in app + contract code).

### Phase 1 — Native affordance outlines (WebGL backend)

Core `HoverManager` state drives an immediate-mode outline draw in
the adapter (world-rect quads expanded by a world-space pad);
`mountMetaframes` remains the no-capability fallback. Spike
decisions first: border thickness in world units (default) vs
renderer-internal screen clamp; icon chips as shapes vs deferred
to Phase 2 text; overlay compositing above HTML nodes (second
alpha canvas vs accept occlusion until Phase 3 removes DOM
heads). Gate: zoom + hybrid metaframe e2e green on the backend
path; `pin()` rect reads gone from that path; shots parity.

### Phase 2 — Hit areas + widget kinds (contract + adapter spike)

Land §4.1–4.3 behind capability checks. Spike in the smallest
consumer (one pi-repl pane head or one zoom satellite): measure
canvas-texture label fidelity across zoom bands, decide the
band-regeneration policy, and settle the a11y story (native focus
ring + `tabIndex`/`role` from `WidgetNode` data, plus whether a
visually-hidden DOM mirror is needed for screen readers — default:
mirror buttons only, recorded either way). Go/no-go per consumer
(frames, satellites, keyboard, meta-widgets); a no-go keeps that
consumer DOM under the §6 register, reason recorded.

### Phase 3 — Frames as native nodes (zoom-terminal)

Plate/head/grip/chips/buttons per §3 rules (one node, hit areas,
model-order stacking). Deletes `place()`, px clip-path (world
rect subtraction — the geometry in `clipAgainstNotes` already
computes it), `offsetHeight` lift, plate CSS, CSS z-index.
Re-verify the slow-drag regression against renderer hit-attribution
(capture semantics move from DOM element to core drag state).
Gate: full zoom e2e (57), shots, `index.html` loses the plate
grammar.

### Phase 4 — Satellites + keyboard native

Steppers and keys as hit-area nodes on their docked bodies
(`docked.ts` geometry unchanged). Deletes HTML string building,
`closest()` act routing, and the pointerdown/click replay logic
that existed to survive DOM re-projection. Sticky modifiers and
hold-to-repeat are state — untouched. Gate: satellite park/follow/
side e2e, keyboard repeat, shots `06`/`12`.

### Phase 5 — Selection + find highlights native

Quads through the Phase 1 immediate overlay (world rects geometry
already computes); delete `.zt-selection-layer` divs. IME textarea
stays (§6) anchored by the same cell-rect math, converting to px
only at the DOM boundary. Gate: selection/copy + find e2e; assert
no selection-layer element at rest.

### Phase 6 — Terminal glyphs via renderer text (conditional)

Only when renderer text matches DOM fidelity at fractional zoom
(no row seams — the invariant the matrix-fill e2e pins). Bridge
work (`terminalTuiMatrixHTML` → glyph runs) is renderer scope,
gated on Phase 2's text verdict. Until then the DOM matrix is a
registered §6 island, reviewed on Phase 6's gate.

### Phase 7 — HUD and meta-widgets onto the same seams

`MinimapPlugin` settings to core-owned HUD units (or registered
exception); `meta-widget.ts` chrome (heads/resize) migrates to
hit-area nodes — pinned-note bodies stay `contenteditable` per
§6. Sequenced last so nothing migrates twice.

## 6. DOM-island register (exhaustive; anything not listed is a bug)

| Island               | Home                    | Reason                                       | Expiry                                       |
| -------------------- | ----------------------- | -------------------------------------------- | -------------------------------------------- |
| IME textarea         | `overlays.ts`           | browsers compose only into editable elements | none expected                                |
| find/rename inputs   | `find.ts`, `bars.ts`    | text entry + IME                             | Phase 2 focus model, if it covers text entry |
| note bodies          | `notes.ts`, meta-widget | `contenteditable` editing/undo/a11y          | none expected                                |
| glyph matrix         | `render.ts`             | fractional-zoom fidelity                     | Phase 6 gate                                 |
| live region          | `index.html`            | screen-reader announcements                  | none expected                                |
| DOM metaframes       | `metaframe.ts`          | fallback backend path                        | Phase 1 (per-backend)                        |
| hover action buttons | `HoverMetaWidget`       | core DOM feature, actions ≠ outlines         | Phase 2 focus model                          |
| minimap HUD          | `MinimapPlugin`         | screen-space by nature                       | Phase 7 decision                             |

## 7. Risks and decisions register

- **Grip/border sizing at overview** (Phase 1): world units make
  grips sub-pixel when fitted. Default: world units, zoom-to-
  interact. Revisit only on a recorded usability failure.
- **Text fidelity** (Phases 2, 6): canvas textures blur at
  fractional zoom. Default: band regeneration; DOM islands stay
  where fidelity fails, without apology.
- **A11y regression** (Phases 2–4): native buttons lose DOM focus
  semantics. Default: carry `role`/`tabIndex`/`ariaLabel` through
  the contract (§4.1) + hidden mirror for buttons if the spike
  shows SR need. No consumer migrates before its spike answers.
- **Compositing cost** (Phase 1): overlay canvas sync (DPR,
  resize, context loss) is a permanent adapter surface; if the
  spike prices it above the DOM fallback's cost for outline-only
  chrome, record that and stop at the reverted spike — the §5
  fallback ladder makes stopping safe.
- **Model churn** (Phases 3–4): retained-node migration must not
  add per-frame reprojection. Overlay features stay immediate
  (§3); frame _content_ changes (chips, readouts) ride the
  existing settle/clock sync points only.

## 8. Standing triggers carried from TODO8 (unchanged)

1. **Pinned terminal** — decided against in TODO6 C4; revisit only
   on a concrete daily-use miss (TODO8 §1).
2. **PTY find efficiency** — server-side search only if profiling
   find-in-scrollback shows the 1s-dump + client scan hurting
   (TODO8 §2).

## Definition of done (per phase)

Same contract as TODO6 §6 / TODO8: typecheck clean
(`pnpm run check` for contract/adapter phases); e2e green with a
behavioural test for new behaviour (none brittle); shots
recaptured and reviewed; UI at rest unchanged or smaller;
`capabilities` still a superset (flags only gain honest meanings,
§4.4); the §2 inventory shrinks by the phase's named items; DOM
node count for the migrated surface reported in the phase PR.
