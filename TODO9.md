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
clean.
Landed on the way here: titlebar font steppers (`a148f009`),
camera extraction (`c748d11c`), cell-metrics lift into
`spacegraphjs/terminal` (`bbad71e3`), PTY mirror snapshot lift
(`edd46237`), `el()` lift into `@spacegraphjs/renderer`
(`b0e7180b`), slow-drag capture fix via z-index plate stacking
(`d3defca8`), grip-overhang clip fix (`0e9fd693`), renderer-owned
metaframe stylesheet (`0ff161e7`). Layout, sim scrollback and notes
persist across reloads; PTY sessions relaunch fresh in their saved
cwd.

**Status after the Phase 0–2 foundation change (2026-12-10):**
Phase 0 done (counts in §2). Phase 2 foundation landed (§4.1–4.4):
contract hit areas + `areaId` events + `widgetKinds`, core post-pick
area resolution (`hitAreaAt`, `HoverManager`, raycaster,
`InteractionPlugin` click/dblclick), adapter widget-kind mapping
(`button`/`slider`/`toggle`). Phase 1 landed in the adapter only:
native affordance outlines on a 2D overlay canvas for
declared-affordance nodes; zoom-terminal and pi-repl stay on the DOM
metaframe fallback via their existing `metaWidget: false` opt-out
(their targets are DOM sub-elements / cursor+chip semantics a
node outline cannot express yet — see Phase 1/3 below). Text spike
verdict: **NO-GO for label-heavy consumers** (frames, satellites,
keyboard) until widget labels regenerate per zoom band; discrete
button/slider/toggle consumers are GO at near-1:1 zoom. No consumer
migrated this change, so at-rest UI and shots are unchanged by
construction. Evidence: `pnpm run check` clean; renderer 34/34,
adapter 28/28, root 1742/1742 (244 files); zoom e2e 58/58 (57 + new
backend-outline/hit-area test); pi-repl hybrid metaframe subset 9/9.

**Status after the Phase 2 remainder change (2026-12-10):** widget
label band regeneration landed (quantized texture supersample,
always ≥ screen resolution up to caps, on `zoom:change`); the
initial-label bug it exposed is fixed (subclass constructors now
re-init labels/colours after their fields exist — widget labels
never drew before). Focus traversal honours `tabIndex`/`disabled`;
focused widgets activate on Space/Enter and sliders adjust on
arrow keys. `nodePointerDown`/`nodePointerUp` events landed
(contract + core + adapter), and non-move hit-area `act`s pre-empt
drag/box-select/pan. Still open: the hidden a11y mirror (decision:
deferred — focus ring exists, SR mirror does not, so button
consumers stay NO-GO for a11y-critical surfaces), outside-mesh
areas, and the visual spike (screenshot fidelity at fractional
zoom) that must pass before any consumer migrates. Evidence:
`pnpm run check` clean; root 1753/1753 (246 files); renderer 34/34,
adapter 28/28; zoom e2e 58/58; pi-repl hybrid subset 6/6.

**Status after the Phase 5 change (2026-12-10):** Phase 5 landed —
the seam decision is made (host-pushed `setOverlayQuads`, not
core-owned selection state; see §7). The contract gains
`OverlayQuad` (world rect + `fill`/`stroke`), an optional
`GraphRenderer.setOverlayQuads`, and the `overlayQuads` capability
(+ `supports()` query); the adapter stores the quads and paints
them on its existing 2D overlay canvas, under the affordance
outlines, redrawn on camera/drag/resize so the host never
re-measures. Zoom-terminal's selection and find highlights now
push world cell rects (`geometry.ts` `cellWorldRect`) through that
seam; the `.zt-selection-layer` DOM divs and their CSS are deleted
(`overlays.ts` `place(`×0). The IME textarea stays (§6), anchored
by the same cell math converting to px only at the DOM boundary.
This phase did not wait on Phase 2's text/a11y spike: quads are
not buttons, have no label or SR semantics, and Phase 5's gate is
independent of Phases 3–4's blockers. Evidence: `pnpm run check`
clean; root 1753/1753 (246 files); renderer 35/35, adapter 28/28;
zoom e2e 58/58 (selection/copy + all three find tests now probe
overlay-canvas pixels and assert no selection-layer element);
shots recaptured (`10-selection.png` shows the quad on its cell).

**Status after the outside-mesh change (2026-12-10):** hit areas
may now extend past a node's mesh. In-mesh resolution is
unchanged (post-pick `hitAreaAt` on the winning node); when the
mesh misses, `Node.hitTest` falls back to a content-plane test —
ray ∩ local z=0 plane, front face only, local point tested
against the areas — and the result competes by distance like any
mesh hit, so an occluding node in front still wins. Widget and
slider nodes share the fallback. This unblocks Phase 3's grip
overhangs specifically. Evidence: `test/hit-area.test.ts` 11/11
(plane hit past the mesh, behind-plane and invisible misses,
widget overhang); zoom e2e probe clicks a `tab` area hanging past
its sphere's edge and names it on click/press events.

**Status after the a11y-mirror change (2026-12-10):** the mirror
decision is made and landed — extend `AccessibilityLayer`, owned
by the adapter, not per-widget hidden buttons. Contract:
`a11yMirror` capability (+ `supports()`); adapter declares it and
mounts the mirror only when the host opts in (`a11yMirror: true`
mount option, the `reducedMotion` precedent). Items derive purely
from the render model (`a11yItems` in `mapping.ts`): native
`button`/`slider`/`toggle` widgets and `role: 'button'` hit areas;
disabled / negative-`tabIndex` items are listed but not
traversable; invisible nodes skipped. Activation re-emits the
node click (with `areaId` for areas); core focus syncs the
mirror's roving tabindex (`bindA11yFocus`); toggle/slider state
rides the item text (`on`/`off`, `value N`). Honest limit: in the
mirror, arrows navigate the list, so slider adjustment there is
activation-only — arrow-adjust stays the canvas-focus path
(core keyboard ownership, §7). Zoom-terminal does not opt in yet
(its model has no native widgets; the lane is for Phase 3/4
consumers). Evidence: mapping derivation tests + e2e (second
renderer, mirror item click/Enter → `nodeClick`/`areaId`), root
1756/1756, renderer 36/36, adapter 30/30, zoom e2e 59/59, check
clean.

**Status after the text-spike change (2026-12-10):** the visual
spike is measured and the verdict is GO for label consumers
(discrete widgets, frames/satellites/keyboard heads): native
button labels captured at 0.73×/1.37×/2.61× screen px-per-unit
(local captures via the gitignored `shots/spike-text.ts`, the
`shot.ts` convention) are legible at every magnification, with
only mild bilinear softness on small text at 1.37× — comparable
to DOM text rasterised at fractional positions, no seams (single
label textures). The spike also found and fixed a real bug:
`refreshLabelForZoom` reset its baseline on every `zoom:change`,
so smooth flights of small steps never crossed the ≥40% gate and
textures would never have regenerated during pinch/wheel zoom;
the baseline now resets only on re-measure (cumulative trigger),
with a smooth-flight regression test. **Phase 2 is complete, and
Phases 3–4 are unblocked** (spike GO + a11y mirror + outside-mesh
areas). The glyph matrix stays NO-GO/conditional (Phase 6): the
spike measured single labels, not continuous-flow text.

**Status after the Phase 3 change (2026-12-10):** Phase 3 landed
— zoom-terminal window frames are native `frame` nodes (core
`FrameNode` canvas plates with layout-generated hit areas),
model-order stacking, patch-synced chrome state; the DOM plate,
`place()` pinning, px note clipping, `offsetHeight` lift, and
~170 lines of plate CSS are deleted. Evidence: zoom e2e 59/59
(slow-drag regression re-verified against renderer hit
attribution), root 1763/1763, adapter 32/32, `pnpm run check`
clean, shots recaptured/reviewed. Details and findings in the
Phase 3 section.

**Status after the Phase 4 change (2026-12-10):** Phase 4 landed
— control satellites and the on-screen keyboard are native
`plate` nodes (core `PlateNode` canvas plates with layout-generated
hit areas: head/title/stepper/key/foot buttons over a body backdrop
area); HTML string building, `closest()` act routing, the
pointerdown/click replay, and the satellite/keyboard CSS grammar
are deleted. Acts land on renderer press (`nodePointerDown`
areaId); the trailing click is consumed by pointerId — which
`nodeClick` now carries (core + contract + adapter) — while
synthesized clicks (a11y-mirror activation, no pointerId) act
once, with no hold-to-repeat. Park-drag and sticky modifiers stay
host state; header tap renames at pointerup. Presses over a DOM
card (a plate parked over a matrix) resolve host-side from the
live node's areas, the frame grip seam. Zoom-terminal opts into
the a11y mirror, so plate buttons (toggle keys as on/off) keep SR
semantics. Evidence: zoom e2e 60/60 (new parked-over-matrix test;
sticky-modifier + mirror-activation assertions migrated), root
1769/1769, adapter 34/34, renderer 36/36, `pnpm run check` clean;
shots recaptured/reviewed (`06b` satellite, `12` keyboard;
at-rest overview unchanged). Details and findings in the Phase 4
section.

**Status after the Phase 7 change (2026-12-10):** Phase 7 landed
in audited form. `MinimapPlugin` is recorded as a permanent §6
exception (screen-space by nature, §1.2; already core-owned in its
own units). The meta-widget audit found both consumers — zoom's
pinned notes and pi-repl's sheet — are screen-space HUD widgets
whose bodies are §6 DOM text services, not graph nodes: converting
their chrome to hit-area nodes needs a HUD node layer that does
not exist, or world nodes that would break pinned/bottom-sheet
semantics. The seam §1.2 actually sanctions is already the
renderer's: `mountMetaWidget` (in `@spacegraphjs/renderer`) owns
the HUD units. What remained was host-side measurement: zoom's
`notes.ts` read the pinned card's rect itself (Phase 0 inventory
rect×2); it now reads `MetaWidgetHandle.rect()` and the host reads
are deleted. DOM-node count for the surface: unchanged by
decision (the cards stay DOM HUD; no host measurement remains).
Backend parity also landed this change: the adapter overlay now
draws the DOM metaframe's icon chip and zoom wash and routes the
affordance cursor through core's `CursorManager` (new `zoom-in`
mode, reason `affordance`), so node-level targets have full
DOM-metaframe parity on the backend path. Evidence: `pnpm run
check` clean; root 1772/1772 (249 files), renderer 36/36, adapter
34/34; zoom e2e 60/60 (backend probe now asserts chip pixels +
cursor); pi-repl meta-widget unit 3/3 and hybrid subset (spine +
pooled/tracking metaframe tests) green; shots recaptured/reviewed
(at-rest unchanged by construction). Details in the Phase 7
section.

**Status after the Phase 1 pi-repl flip (2026-12-10):** pi-repl
flipped to backend affordance outlines. Design taken: pane chrome
as native `frame` nodes (Phase 3 pattern) below the lines/plates
(z=-2; cards keep picks, head/grip live in the pad zone), backend
area-affordance outlining (`activate` outlines the area rect,
gestures outline the node — core stamps FrameNode areas, contract
`RenderHitArea.affordance`, adapter effective-affordance draw),
capture-side grip resolution for presses the composer HUD
intercepts, a hover tracker replacing the DOM `active()` surface,
and feature gating at declaration time (declared-empty
`affordances` clear stale merged core data; overlay repaints on
model apply). The DOM metaframe mount is deleted from pi-repl;
the sheet keeps MetaWidget drag/resize/font and loses hover
outlines (accepted: HUD DOM has no backend surface). Evidence:
`pnpm run check` clean; root 1772/1772, adapter 35/35, renderer
36/36; zoom e2e 60/60; pi-repl hybrid 23/23 + repl 12/12 +
remaining specs green; shots reviewed (zoom at-rest unchanged;
pane chrome is hover-revealed like the DOM frame was).

**Status after the zoom flip + titlebar fix (2026-12-10):** zoom
flipped too — matrices/notes declare `select`, frames declare
`move` (area affordances pick resize/activate), `metaWidget:false`
opt-outs removed, `mountMetaframes` deleted (it was already inert
for graph nodes: no declarations resolved), window `metaframes()`
is a hover tracker. No in-repo host uses the DOM metaframe now;
the renderer keeps it as the no-capability fallback. Also landed:
the fucked-up titlebar captures (hover-revealed FrameNode heads
rendered half-drawn in screenshots) traced to headless SwiftShader
compositor tiles going stale on WebGL-layer content change — the
GL backing store was always correct. FrameNode now paints its
head as a separate visibility-toggled mesh (no texture repaint on
hover crossings), and shot captures overlay a GL readback `<img>`
so PNGs show the backing store. Square chrome: all
`border-radius` removed from zoom/pi-repl app CSS, note cards,
core node defaults, group/band surfaces (standing rule: no
rounded borders). Evidence: `pnpm run check` clean; zoom e2e
60/60; pi-repl hybrid 23/23 + repl 12/12; shots/proof PNGs
regenerated and reviewed (02/03 backend outlines + chips correct,
06b/12 plates square).

**Status after the Phase 6 change (2026-12-11):** Phase 6 landed —
the gate is measured and passed. Spike first (local
`shots/spike-glyphs.ts`, same script/framing both sides): DOM
baseline at 0.73× fit / 1.37× deep, then canvas at the same
framings — legible at both, no row seams (one texture; the
structural invariant holds by construction), cursor cell and
hairline correct. The first canvas pass exposed a tone bug the
baseline comparison caught at once: canvas textures lifted to
grey without `SRGBColorSpace` decode; the screen node now
decodes sRGB and matches the DOM card/ink/link tones exactly.
Bridge: `terminalTuiMatrixRuns` + `terminalTuiLinkAt` in
`src/terminal/tui.ts` (runs carry resolved colours incl. the
inverse-default `var(--tg-*)` sentinels the node resolves
against its fg/bg; `terminalTuiMatrixHTML` stays for
markup hosts). Core: `TerminalScreenNode` — one canvas texture,
exact cell rects, band regeneration like plate/frame, plane in
front of its frame plate. Adapter: kind `tui-screen`
(capability + mapping + a non-interactive a11y listing). Zoom:
`render.ts` emits runs; the matrix CSS (~86 lines) and every
`zt-matrix`/`tg-tui-*` reference are deleted (4 HtmlNode matrix
cards → 0 DOM nodes); bare-URL links are host-resolved
(press opens a new tab, hover underlines — §7 for the accepted
cursor/SR deltas). Two latent bugs fixed on the way: the
shortcuts click-focus branch lacked the `inFrameChrome` guard
its sibling branch had (the DOM rebuild used to swallow the
click; the parked-plate e2e pins it), and core picking now
lets a near area claim its point over a closer area-less hit
(the grip corner overlapping the screen — §7). Evidence:
`pnpm run check` clean; root 1784/1784 (250 files), renderer
36/36, adapter 37/37; zoom e2e 60/60 (matrix/monospace/link
tests rewritten on model + GL-readback probes; parked-plate
and pip tests pin the two fixes); pi-repl e2e 63 passed + 6
skipped (one reload-timing flake, passes 2/2 isolated);
shots recaptured/reviewed (01 at-rest unchanged, 07 deep zoom
legible). Details in the Phase 6 section.

**Status after the post-Phase-6 user test (2026-12-11):** the
user reported dead terminals and misaligned metaframes on a
real (DPR≠1) display; every DPR1 headless suite was green.
Root cause was pre-existing core minimap code, not a TODO9
phase: `MinimapPlugin` handed THREE physical pixels to
`setViewport`/`setScissor`, which multiply by the pixel ratio
internally — at DPR 2 the restored main viewport doubled, so
the GL scene rendered shifted/scaled while CSS-space picking
and outlines stayed correct (clicks on the visible cards
missed, outlines framed empty space). Fixed to logical pixels
(`src/plugins/MinimapPlugin.ts`); Phase 7's "already
core-owned in its own units" was wrong for this pass (§7).
Evidence: DPR2 GL-readback alignment probe + input test in
the zoom spec (fails pre-fix, passes post-fix); zoom e2e
60/61 (one idle-timing flake, passes isolated); root minimap
tests 7/7; typechecks clean. Verified live at DPR 1.5 and 2.
Review shots recaptured at DPR2 (`shot.ts` now captures
`deviceScaleFactor: 2` so this class stays visible):
01/02/04/07 inspected — heads, outlines and minimap aligned,
typing lands; before/after pair kept in `shots/`.

**Status after the second user test (2026-12-11):** five
reports, all fixed. (1) "Doesn't run my system shell":
the PTY host spawns `$SHELL` correctly (verified: fish), but
a missed health probe silently fell back to simulated shells
— probe now retries (cold tsx/pty-host startup), records the
host's shell, and a header chip shows `pty · fish` vs `sim`
with the remedy in its title. (2) Zoom-to (⤢ / double-click
head) also opened the control panel — that was deliberate
dive behaviour in `onAction`; zoom-to now only frames and
focuses, panel opens from ⚙ alone. (3) Minimap flicker:
the main clear erased the GL thumbnail between throttled
passes; the pass now blits into a DOM thumbnail canvas that
survives clears (throttle kept). (4) Minimap visible by
default: zoom mounts it disabled; header `map` toggles it.
(5) Click-raise z-order: screens sat at z=0 with paint order
frozen at creation and a raised frame head could sit behind
a neighbour's screen plane; windows now own per-rank z bands
(frame rank, screen rank+0.5, satellites rank+0.9) so the
whole window restacks on focus. Evidence: zoom e2e 63/63
(new pins: DPR2 alignment, minimap default-off/toggle/thumb,
zoom-to-no-panel, band raise — each fails pre-fix); root
minimap/chrome tests 22/22; `pnpm run check` clean; live
PTY+DPR2 verified (chip reads `pty · fish`, thumb stable
under camera motion, raised window paints whole); shots
recaptured (01 shows chip, no minimap).

**Remaining work:** none. Phase 6 landed; the DOM metaframe
fallback in `@spacegraphjs/renderer` is retained by decision
(public API on the §3 fallback ladder; no in-repo host —
§6/§7). Standing triggers (§8) unchanged.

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
   (`contenteditable`) and the screen-reader live region. (The
   terminal glyph matrix graduated from this list at Phase 6.)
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
  Correction to the original draft: `HoverMetaWidget` is registered
  nowhere by default and never runs in the adapter path
  (`chrome: false` at mount), so `affordanceFrames: true` rested on
  nothing. It is now honest (§4.4 landed): the adapter draws native
  outlines itself (§5 Phase 1). Outline ≠ actions: this plan moves
  the _outline_ only; hover action buttons stay a core DOM feature
  until Phase 2's focus model covers them. Hosts that draw their own
  chrome opt out of the backend outline with the existing
  `data.metaWidget === false` (both existing hosts do).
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
  screen space owned by core in its own units. **Phase 7 decision:
  permanent §6-register exception** (recorded in §6) — settings
  move only on a concrete host need.
- **Zoom-terminal already proves world-space routing.** Cell
  picking, drag deltas and satellite geometry are pure world math
  (`geometry.ts`, `frames.ts` drag math, docked parking). Only
  _rendering_ and _hit attribution_ are DOM (`place()`, px
  clip-path, `closest('[data-zt-act]')`, `elementFromPoint`).

Pixel-measurement inventory (Phase 0 keeps this list current with
file-level entries): `metaframe.ts` `pin()` rect reads (zoom
surface path only since the pi-repl flip);
`meta-widget.ts` chrome rect reads (renderer-internal HUD
conversion; host-side rows deleted by Phase 7 — see Phase 0
counts); `MinimapPlugin` px settings + injected styles
(permanent §6 exception, Phase 7). (`frames.ts` and plate CSS rows
deleted by Phase 3; `docked.ts`/`satellite.ts`/`keyboard.ts` HTML
markup + DOM act routing deleted by Phase 4 — zero `zt-satellite`/
`zt-keyboard`/`zt-kbd` references remain in app src or
`index.html`.)

Phase 0 counts (2026-12-10, `grep` over app + contract + interaction
code; renderer-internal canvas-rect reads in core picking are
sanctioned §1.1 conversions, not host measurement): `notes.ts`
`getBoundingClientRect`×2 (meta-widget drag); contract
`metaframe.ts` rect×3 + `elementFromPoint`×1, `meta-widget.ts`
rect×5 + `offsetHeight`×2; `MinimapPlugin.ts` rect×1 + px settings.
(Deleted rows: `overlays.ts` `place(`×1 by Phase 5 — verified
`place(`×0 and no `zt-selection` references; `frames.ts`
`place(`×1/`offsetHeight`×2/`clipPath`×1 by Phase 3 — frames are
native nodes now, no plate pinning/measuring remains there.)
Phase 7 deleted `notes.ts` rect×2 (pinned-note rect now read from
`MetaWidgetHandle.rect()`; verified rect×0) — the `meta-widget.ts`
reads themselves are renderer-internal HUD conversion (§1.2),
retained by audit. (Phase 4 deleted
the satellite/keyboard rows: `grep data-zt-act|data-zt-kbd` over
app src is 0 outside a doc comment, and the ~120-line
satellite/keyboard CSS grammar is gone from `index.html`.)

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
   **Landed.** Convention pinned: `x`/`y` are the minimum corner in
   the node's centred local frame (the `HitResult.localPoint` frame,
   x∈[−w/2,w/2]); last declared wins. In-mesh resolution is
   post-pick on the winning node (`hitAreaAt`); areas outside the
   mesh resolve through the node's content plane (local z=0,
   front face) as a distance-competing pick, so grip overhangs hit
   (landed). `act`-based pre-emption of
   drag/box-select/background-pan **landed** with the pointer
   events below: a press on an area whose `act` is set and not
   `move` starts no drag/box/pan (click synthesis on release still
   names the area).
2. **Area attribution in events** — adapter `nodeClick` /
   `hoverChange` payloads gain optional `areaId` (and
   `pointerId` already rides along under `multiPointerHover`).
   Absent on backends without areas; hosts branch on capability,
   never on backend identity.
   **Landed** for `nodeClick`, `nodeDoubleClick`, and `hoverChange`
   (core `node:click`/`node:dblclick`/`node:pointerenter|leave` +
   contract + adapter, incl. the `{node}` widget payload id
   fallback). **Pointerdown/up landed** (`nodePointerDown`/
   `nodePointerUp` in contract, core `node:pointerdown|up`, adapter
   forwarding), so Phase 4's hold-to-repeat and park-drag can start
   at press time with area attribution.
3. **Widget kinds through the contract** — `mapping.ts` maps
   declared widget kinds (`button`, `slider`, `panel`, …) to the
   core `WidgetNode` subclasses instead of `ShapeNode`, carrying
   label/color/state fields the spike (Phase 2) shows are needed.
   `maxDomNodes` pressure drops as kinds move native — report the
   count in the phase PR.
   **Landed for `button`/`slider`/`toggle`** (the true core
   `WidgetNode` family; `widgetKinds` capability + `supportsWidgetKind`).
   `panel` and friends are DOM `HtmlNode` subclasses in core, so they
   are deliberately excluded — mapping them would reintroduce DOM
   nodes. Callbacks cannot cross the contract: state goes in via
   `data`, out via click/change events. `maxDomNodes` pressure:
   unchanged this change (no consumer migrated yet).
4. **Affordance capability honesty** — `affordanceFrames: true`
   must mean "the backend draws outlines natively" (Phase 1). Until
   then the adapter either drops the flag or the claim is recorded
   here as debt. No third state.
   **Landed.** The flag now means: the adapter draws a tinted outline
   around hovered nodes with declared `affordances`, unless the node
   sets `data.metaWidget === false` (host draws its own chrome).
5. **Plate kind + click pointerId** — a retained docked panel kind
   whose core node draws rows of declared items and generates its
   areas (Phase 4), and `nodeClick.pointerId` so press-acting hosts
   can consume the trailing click while synthesized (mirror)
   clicks still act. **Landed.** Kind `plate` maps to core
   `PlateNode` (`widgetKinds` lists `plate`); mirror items derive
   from declared title/head/row/foot items, `pressed` items as
   toggle on/off. `nodeClick` carries the press pointerId when the
   click followed a real press (absent on mirror activation).
   DOM-node count for the migrated surface: satellites/keyboards
   went from one `HtmlNode` card plus a DOM button per control
   (60+ keys on a keyboard) to zero DOM nodes.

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
**Done** — counts recorded in §2 (2026-12-10).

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
**Landed in the adapter; hosts not flipped.** Spike decisions:
second alpha **2D canvas** above the CSS3D layer (same-scene WebGL
paints under `HtmlNode` cards — rejected; second WebGL canvas is
the upgrade path only if perspective fidelity fails); screen-constant
2px stroke + 2px pad on the projected bounds (world-unit pad goes
sub-pixel at overview — rejected); resize nub at parity; icon chips
deferred to Phase 2 text. Redraws on hover/camera/drag/resize only
(no per-frame loop). `pin()` is gone from the backend path; hosts
that declare affordances and do not opt out get outlines natively.
**Flip status: complete.** pi-repl flipped first (pane frame
nodes carry sub-element framing natively, area affordances
outline buttons, `active()` is a host hover tracker), then zoom
(declaration-only: its DOM metaframe resolved nothing for graph
nodes — surfaces declared no affordances anywhere — so the mount
was deleted outright, matrices/notes declare `select`, frames
declare `move`). No in-repo host mounts `mountMetaframes` now;
the renderer keeps it as the no-capability fallback path. Gate
evidence: zoom probe (outline + chip + cursor + area
affordance), zoom 60/60, pi-repl hybrid 23/23.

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
**Foundation + band regeneration landed; spike screenshot
measured: GO.** Contract/core/adapter pieces are in (§4 status).
Text:
`WidgetNode` labels now regenerate per zoom band — on `zoom:change`
the widget re-measures its on-screen pixels-per-unit (projection,
inside core) and redraws its texture at the smallest quantized
supersample (2/4/8/16×, canvas capped at 2048px) that covers the
screen size, so texture resolution never trails the display except
at the caps. The work exposed an older bug: subclass label/colour
fields do not exist yet during `super()` label init, so widget
labels (and button colours) never drew at all; constructors now
re-init after their fields are set. Focus/a11y core bits landed:
traversal honours `tabIndex` (negative = programmatic-only) and
`disabled`, `WidgetNode.focusable` follows `disabled`, focused
widgets press/release on Space/Enter and sliders adjust on arrow
keys (Space keeps its legacy hover-zoom meaning only when no
widget handles it). The two `WidgetNodeData` definitions are
unified (one in `types/node-data.ts`). **A11y mirror landed:**
extend `AccessibilityLayer` in the adapter behind the
`a11yMirror` capability and an opt-in mount flag (see the status
block above); SR semantics now exist for widget/area buttons, so
the a11y-critical NO-GO is lifted for mirror-covered controls.
**Spike measured: GO.** Native button labels at 0.73×/1.37×/2.61×
screen px-per-unit (captures via gitignored
`shots/spike-text.ts`) are legible at every magnification; small
text at 1.37× is mildly softer than DOM (bilinear downsample of a
≥screen-res texture) but comparable to DOM raster at fractional
positions, with no seams. Per-consumer verdicts: discrete
widgets GO; frames/satellites/keyboard/heads GO (small nodes, so
the 2048px canvas cap does not bite); glyph matrix remains
Phase 6's separate question. The spike also fixed the
band-regen baseline bug (cumulative ≥40% trigger; smooth-flight
regression test in `widget-labels.test.ts`).

### Phase 3 — Frames as native nodes (zoom-terminal)

Plate/head/grip/chips/buttons per §3 rules (one node, hit areas,
model-order stacking). Deletes `place()`, px clip-path (world
rect subtraction — the geometry in `clipAgainstNotes` already
computes it), `offsetHeight` lift, plate CSS, CSS z-index.
Re-verify the slow-drag regression against renderer hit-attribution
(capture semantics move from DOM element to core drag state).
Gate: full zoom e2e (57), shots, `index.html` loses the plate
grammar.
**Landed.** Core gains `FrameNode` (registered in defaults): a
transparent canvas-texture plate (window + 24-unit head strip)
that draws title/chips/buttons/pip/grip from data and generates
its hit areas from the same layout (`move` strip, button areas
with `role: 'button'`, `resize` grip extending past the mesh,
`pip`); labels regenerate per zoom band like widgets, and spec
updates that change nothing skip the redraw (output bursts must
not pay for five plate paints). Contract kind `frame` maps to it
(`widgetKinds` lists `frame`); the a11y mirror derives frame
button/pip items from the declared head items. Zoom: frame specs
ride the projection (after matrices/satellites/keyboards/notes,
z-stepped by stack index so raised frames win overlap picks);
syncChrome patches changed specs instead of re-projecting.
Gestures start from renderer press events (`areaId` + pointerId,
client coords from the stage capture record) and drive world
deltas via `worldAt`; grip/pip presses are also resolved
host-side in world rects because they sit over the matrix DOM,
which intercepts the press before the canvas/core sees it.
Body fallthrough: cell picking is geometry's world-rect test
with `inFrameChrome` replacing the retired pane selectors.
Deleted: `place()` plate pinning, px clip-path vs notes (note
cards are DOM above the WebGL plate now), `offsetHeight` head
lift (head strip is a world constant; the near-viewport-edge
`head-inside` tuck went with DOM), plate CSS (−170 lines), CSS
z-index stacking (the metaframe refresh cue at old
`frames.ts:388` is gone — hover state is core node state).
Findings landed along the way: `scalesOnHover=false` on
FrameNode (hover scaling shrank hit coordinates); frame clicks
filtered out of the terminal-space sink (they blurred typing
focus); click routing prefers raise-aware geometry over DOM
ancestry for screen nodes (DOM order is creation order, not
raise order); sim prompt part re-asserted after mouse-down
forwarding + in the reproject frame (the sim app's click
focuses the log viewport). Gate evidence: zoom e2e 59/59
(incl. slow-drag regression re-verified), root 1763/1763,
adapter 32/32, check clean; shots recaptured and reviewed
(at-rest overview unchanged; hover/dive heads native). One
artifact: in headless SwiftShader captures the just-revealed
head can lag a compositor tile (backing store verified
correct in-page) — shot.ts nudges the camera to invalidate.

### Phase 4 — Satellites + keyboard native

Steppers and keys as hit-area nodes on their docked bodies
(`docked.ts` geometry unchanged). Deletes HTML string building,
`closest()` act routing, and the pointerdown/click replay logic
that existed to survive DOM re-projection. Sticky modifiers and
hold-to-repeat are state — untouched. Gate: satellite park/follow/
side e2e, keyboard repeat, shots `06`/`12`.
**Landed.** Core gains `PlateNode` (registered in defaults): an
opaque canvas plate drawing a head strip (title + head buttons),
body rows (labels, outputs, buttons — fixed or flex-weighted, so
CSS flex ratios became node-local area rects), and an optional
foot row, generating hit areas from the same layout over a
full-plate `body` backdrop area; labels regenerate per zoom band
like widgets/frames, redraws are spec-memoized, and hover/pressed
shading rides core pointer events. Contract kind `plate` maps to
it (`widgetKinds` lists `plate`); the a11y mirror derives
title/head/row/foot items from declared data, `pressed` items as
toggle `on`/`off`. Zoom: `docked.ts` declares plate content per
def instead of HTML strings; acts land on press, hold-to-repeat
starts at press, and sticky modifiers/satellite acts stay host
state untouched. Park-drag still stores a world offset from the
docked spot (head area, buttons exempt as later-declared areas);
the satellite title tap renames at pointerup when the drag never
moved. Findings landed along the way: trailing clicks are
consumed by pointerId (`nodeClick` now carries it — press-acted
areas ignore their synthesized click, pointerId-less mirror
activations act once and never start repeat); a plate parked over
a matrix DOM card resolves presses host-side from the live node's
areas (the frame grip seam), with the same world-rect exclusion
from terminal cell picking that frames use; zoom-terminal opts
into the a11y mirror so migrated buttons keep SR semantics (its
keydown guard now keys off the mirror host, not satellite DOM).
Deleted: HTML string building in `satellite.ts`/`keyboard.ts`,
`closest('[data-zt-act]')` routing, the pointerdown/click replay,
the DOM node cards, and ~120 lines of satellite/keyboard CSS.
Gate evidence: zoom e2e 60/60 (satellite park/follow/side,
keyboard sticky/repeat/reload, new parked-over-matrix stepper
test, mirror toggle + mirror-activation assertions), root
1769/1769, adapter 34/34, check clean; shots recaptured and
reviewed (`06b-control-panel.png`, `12-keyboard.png`; at-rest
overview unchanged).

### Phase 5 — Selection + find highlights native

Quads through the Phase 1 immediate overlay (world rects geometry
already computes); delete `.zt-selection-layer` divs. IME textarea
stays (§6) anchored by the same cell-rect math, converting to px
only at the DOM boundary. Gate: selection/copy + find e2e; assert
no selection-layer element at rest.
**Landed.** Seam decision: host-pushed quads, not core-owned
selection state (the former is smaller and matches the Phase 1
adapter overlay; the host owns selection/find state either way).
Contract: `OverlayQuad` (world rect, y-up min corner, optional
`z`/`fill`/`stroke`), optional `GraphRenderer.setOverlayQuads`,
`overlayQuads` capability + `supports()` query. Adapter: quads
stored and painted on the existing 2D overlay canvas under the
affordance outlines, redrawn on camera/drag/resize — the host
re-pushes only when the rects themselves change. Zoom-terminal:
`cellWorldRect` in `geometry.ts` (world rects the cell math
already computes), selection and find push quads through
`overlays.ts`'s `quad` seam in the theme tints the deleted CSS
used, and the `.zt-selection-layer` divs + CSS grammar are gone.
IME textarea stays (§6), anchored by the same cell-rect math,
converting to px only at the DOM boundary. Gate evidence: zoom
e2e 58/58 — selection/copy and all three find tests assert
overlay-canvas pixels over the covered cells and zero
selection-layer/find-block elements; shots recaptured
(`10-selection.png`). A backend without `overlayQuads` simply
never receives the push (capability-gated in `main.ts`); the
fallback ladder holds.

### Phase 6 — Terminal glyphs via renderer text (conditional)

Only when renderer text matches DOM fidelity at fractional zoom
(no row seams — the invariant the matrix-fill e2e pins). Bridge
work (`terminalTuiMatrixHTML` → glyph runs) is renderer scope,
gated on Phase 2's text verdict. Until then the DOM matrix is a
registered §6 island, reviewed on Phase 6's gate.
**Landed — gate measured GO (2026-12-11).** Spike method mirrors
Phase 2's: DOM baseline captures first (local
`shots/spike-glyphs.ts`: shell at 0.73× fit and 1.37× deep zoom,
GL-readback overlay), then the canvas implementation at the
identical framings. Verdict: legible at both magnifications
(small text mildly softer at 1.37×, the Phase 2 finding);
no row seams — one texture has no row boxes to seam, and the
matrix-fill e2e now pins painted glyph pixels per row band via
GL readback instead of DOM box heights. Fidelity conditions
the spike enforced: exact cell rects (backgrounds fill
row-height rects from run bounds), run-start positioning at
cell columns (the font advance the cell math measures), and
sRGB texture decode (first pass lifted grey against the DOM
baseline; fixed in the node). Bridge
(`terminalTuiMatrixRuns`, `terminalTuiLinkAt`): snapshot runs
→ structured glyph runs with resolved colours (inverse-default
`var(--tg-fg)`/`var(--tg-bg)` sentinels preserved for the
drawing node to resolve against its tokens), bare URLs split
into `link` segments at cell offsets under the same rule the
markup path linkifies by. Core `TerminalScreenNode`: canvas
texture over exact cell rects, zoom-band regeneration exactly
like plate/frame (quantized supersample, cumulative ≥40%
gate, 2048 cap — the cap does not bite at screen sizes), redraw
skipped on the snapshot fingerprint, square corners, plane in
front of its frame plate. Adapter kind `tui-screen`
(`widgetKinds` + mapping). Zoom-terminal: `render.ts` emits
runs + cell metrics + fingerprint; matrix CSS deleted;
`matrixOf` in the harness reads the model rect projected
(`__zt.screenBox`, no DOM node to measure). Accepted deltas
vs the DOM matrix (§7): links are host-resolved (click opens
a new tab; hover underlines the segment; no pointer cursor —
affordance cursor arbitration), and screen text is not
SR-mirrored row-by-row (the mirror lists the screen
non-interactively; content stays reachable via host
find/copy). DOM-node count for the surface: 4 HtmlNode matrix
cards (card + cells layer + pre + per-run spans) → 0.

### Phase 7 — HUD and meta-widgets onto the same seams

`MinimapPlugin` settings to core-owned HUD units (or registered
exception); `meta-widget.ts` chrome (heads/resize) migrates to
hit-area nodes — pinned-note bodies stay `contenteditable` per
§6. Sequenced last so nothing migrates twice.
**Landed (audited form).** (1) `MinimapPlugin`: permanent §6
exception recorded — screen-space by nature (§1.2) and already
core-owned in its own units; settings move only on a concrete host
need. (2) `meta-widget.ts` audit: both consumers (zoom pinned
notes, pi-repl sheet) are screen-space HUD widgets, not graph
nodes. Their chrome (head drag, corner resize, font/collapse) is
inseparable from DOM bodies that are §6 text-service islands
(`contenteditable` notes, transcript sheet). Hit-area migration
would need a HUD node layer (none exists) or world nodes (breaks
pinned/bottom-sheet semantics: always-readable/fixed). Per §1.2
the sanctioned seam is the renderer-owned mounter —
`mountMetaWidget` lives in `@spacegraphjs/renderer` and its px are
HUD units. Landed: `MetaWidgetHandle.rect()` so hosts never
measure the card themselves; zoom `notes.ts` host rect reads
deleted (×2 → ×0). Revisit trigger: a concrete need for
programmatic HUD chrome beyond DOM cards (e.g. a third HUD widget
family, or mirror coverage the DOM buttons cannot give) — then
build the HUD layer deliberately, not by converting these two.
Unpinned zoom notes already ride Phase 3 `FrameNode` chrome; core
`HoverMetaWidget` action buttons are unchanged (§2: actions ≠
outlines, not this phase's named scope). DOM-node count for the
surface: unchanged by decision — the deletion is host
measurement, not DOM nodes. Gate evidence: zoom e2e 60/60 (notes
pin/copy green), pi-repl meta-widget unit 3/3 + hybrid
sheet/spine subset green, `pnpm run check` clean, shots
recaptured/reviewed (at-rest unchanged).

## 6. DOM-island register (exhaustive; anything not listed is a bug)

| Island               | Home                           | Reason                                       | Expiry                                                                                         |
| -------------------- | ------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| IME textarea         | `overlays.ts`                  | browsers compose only into editable elements | none expected                                                                                  |
| find/rename inputs   | `find.ts`, `bars.ts`           | text entry + IME                             | Phase 2 focus model, if it covers text entry                                                   |
| note bodies          | `notes.ts`, meta-widget        | `contenteditable` editing/undo/a11y          | none expected                                                                                  |
| HUD widget cards     | `mountMetaWidget` (renderer)   | screen-space pinned/sheet widgets; bodies are DOM text services, chrome inseparable (§1.2 renderer-owned HUD) | none expected; revisit only on a concrete HUD-layer need (Phase 7 trigger) |
| live region          | `index.html`                   | screen-reader announcements                  | none expected                                                                                  |
| DOM metaframes       | `metaframe.ts`                 | fallback backend path                        | no in-repo host (both flipped); retained by decision (§7) for external hosts |
| hover action buttons | `HoverMetaWidget`              | core DOM feature, actions ≠ outlines         | Phase 2 focus model                                                                            |
| a11y mirror          | adapter (`AccessibilityLayer`) | SR semantics for native widgets/areas        | none expected (capability-gated, opt-in at mount)                                              |
| minimap HUD          | `MinimapPlugin`                | screen-space by nature                       | none — permanent exception recorded (Phase 7)                                                         |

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
- **Overlay shape decided** (Phase 1): 2D alpha canvas in the
  adapter, screen-constant stroke. Same-scene WebGL outlines paint
  under `HtmlNode` DOM cards, so they cannot frame cards; a second
  WebGL canvas remains the upgrade only if 2D quad fidelity fails
  in perspective. The canvas is a permanent adapter surface (DPR,
  resize) per the compositing risk above — hosts selecting bare
  `canvas` elements must exclude `[data-sg-affordance-overlay]`.
- **Overlay quads seam decided** (Phase 5): host pushes world
  rects + tints via `setOverlayQuads`; the adapter projects and
  tracks the camera. Core-owned selection state was rejected —
  selection/find state is already host-owned, and the adapter
  overlay canvas exists. Quads paint under the affordance
  outlines on the same canvas. Hosts gate the push on the
  `overlayQuads` capability, never on backend identity.
- **Host chrome opt-out** (Phase 1): `data.metaWidget === false`
  suppresses the backend outline (existing core semantics, now
  shared). This is what keeps zoom/pi-repl pixel-identical on the
  DOM fallback; flipping a host means removing the opt-out only
  after its targets are nodes.
- **Hit-area convention pinned** (§4.1): centred-local min-corner,
  last-declared-wins, post-pick resolution on the winning node for
  in-mesh areas. Outside-mesh areas resolve against the content
  plane (local z=0, front face only) and compete by distance.
  Distance-wins picking (not model order) remains core behaviour
  for whole nodes; areas inherit that divergence under tilt —
  revisit only on a recorded overlap misclick.
- **Widget-kind scope** (§4.3): only the true `WidgetNode` family
  (`button`/`slider`/`toggle`) maps native. DOM widget subclasses
  (`PanelNode` etc.) stay on the shape/html paths.
- **Text spike verdict** (Phase 2, measured 2026-12-10): GO for
  discrete widgets and label-bearing frames/satellites/keyboard/
  heads at fractional zoom (0.73×/1.37×/2.61× captures legible;
  small text mildly softer at 1.37×, comparable to DOM fractional
  raster). The earlier NO-GO was pre-band-regeneration. Glyph
  matrices stay Phase 6's separate gate (continuous flow was not
  measured here). Spike side-find: the band-regen baseline reset
  per event, so smooth flights never regenerated textures —
  fixed to a cumulative baseline with a regression test.
- **Band regeneration policy decided** (Phase 2): core-owned, on
  `zoom:change` (not `zoomband:change` — the bands plugin need not
  be loaded in the adapter path). Supersample is quantized
  (2/4/8/16×, 2048px canvas cap) and re-measured only after a ≥40%
  cumulative normalized-zoom move (baseline resets on re-measure,
  so smooth flights of small steps still trigger), bounding
  redraw churn during zoom flights. Texture resolution therefore
  never trails screen resolution below the caps; the visual
  question (rasterisation at fractional zoom) is answered by the
  spike: GO for labels, §7 above.
- **Keyboard ownership** (Phase 2): a focused widget that handles
  activation owns Space/Enter; sliders own arrow keys while
  focused. With no focused handler, legacy bindings are unchanged
  (Space zooms the hovered node). `tabIndex < 0` excluded from
  traversal only; disabled excluded from traversal and activation.
- **Press-act click consumption** (Phase 4): a host that acts on
  `nodePointerDown` consumes the trailing click by `pointerId`
  (`nodeClick` carries it when the click followed a real press);
  pointerId-less clicks are synthesized (mirror activation) and
  act once — mirror activation never starts hold-to-repeat, since
  there is no held pointer. Plate areas also include a full-plate
  `body` backdrop (`act: 'body'`, declared first) so any press on
  the plate is owned by it instead of panning/falling through.
- **DOM-interception resolution** (Phase 4): a native plate parked
  over a DOM card (matrix/note) never sees the press — the card
  intercepts it above the canvas. The host resolves the press
  stage-capture-side from the live node's areas when the point is
  over a DOM surface (the frame grip/pip seam generalized), and
  excludes docked rects from terminal cell picking. Recorded
  limit: resolution needs the live node lookup, so it follows the
  same host-geometry pattern as frames rather than core picking.
- **A11y mirror landed** (Phase 2 decision): extend
  `AccessibilityLayer`, adapter-owned behind the `a11yMirror`
  capability, opt-in at mount (`a11yMirror: true`). Per-widget
  hidden buttons were rejected: one listbox mirror with roving
  tabindex + focus sync (`bindA11yFocus`) covers widgets and
  button areas uniformly, and activation re-emits the ordinary
  node click. Limit recorded: mirror arrows navigate, so slider
  adjustment in the mirror is activation-only; arrow-adjust stays
  the canvas-focus keyboard path.
- **Cursor arbitration** (Phase 7): the backend affordance cursor
  routes through core `CursorManager` as reason `affordance`
  (`zoom-in` mode added to the union at hover priority). A direct
  `domElement.style.cursor` write fights the manager: core sets
  the `hover` reason on every pointermove after the adapter's
  enter-draw, and `grabbing`/box-select priorities must keep
  winning during gestures.
- **Meta-widget chrome stays renderer-owned HUD** (Phase 7 audit):
  pinned notes and the pi-repl sheet are screen-space widgets
  whose bodies are §6 DOM text services; there is no HUD node
  layer to migrate chrome onto, and world nodes would break
  pinned semantics. `mountMetaWidget` in `@spacegraphjs/renderer`
  is the §1.2 seam; hosts consume `handle.rect()` instead of
  measuring. Revisit only on a concrete HUD-layer need.
- **Backend area affordances** (pi-repl flip): a hovered area's
  declared affordance selects colour/chip/cursor over the node's;
  `activate` outlines the area rect, gestures outline the node
  (DOM metaframe parity: buttons framed themselves, move/resize
  framed the owner). Requires a node-level declaration (existing
  opt-in), so undeclared hosts draw nothing new.
- **Pane frame stacking** (pi-repl flip): frame plates sit BELOW
  lines and turn plates (z=-2 under their -1) so card/plate picks
  win by distance; head/grip live in the pad zone outside cards.
  Above-lines placement (zoom's shape) would steal every pick
  inside the frame rect — zoom copes via DOM surfaces + capture
  resolution, pi-repl's backend-only hover cannot.
- **Declared-empty affordances** (pi-repl flip): core spec updates
  merge node data, so removing a key never clears it. Mapping
  emits `affordances` whenever declared (including `[]`); hosts
  gate by declaring `[]`. The overlay also repaints on model
  apply so gating/removal under a live hover clears at once.
- **Accepted hover limits** (pi-repl flip): sheet HUD hover
  outlines are gone (no backend surface); pointer over non-node
  HUD DOM leaves backend hover stale until the next canvas move
  (canvas-only input source — same in zoom); frame heads under
  HUD bars are unreachable until the pane moves (capture-side
  grip resolution covers the grip only).
- **Titlebar capture artifact** (zoom flip change): hover-revealed
  FrameNode heads captured half-drawn in headless screenshots —
  GL backing store correct (readback-verified), SwiftShader
  compositor tiles stale after WebGL-layer content changes.
  FrameNode's head is now a separate visibility-toggled mesh (no
  repaint/realloc on hover crossings; grip is a static body mark,
  the backend nub carries the resize affordance), and shot
  scripts capture via a GL-readback `<img>` overlay. Real-GPU
  browsers were never affected.
- **Square chrome** (standing rule): no rounded borders — app
  CSS, note cards, core node defaults, and adapter group/band
  surfaces are all `border-radius: 0` since this change.
- **Phase 6 gate GO** (measured 2026-12-11): renderer canvas
  text matches DOM fidelity for continuous glyph flow at
  fractional zoom — DOM baseline and canvas captures at
  identical framings (0.73× fit, 1.37× deep) both legible, no
  row seams (single texture by construction), exact cell
  rects and run-start positioning carry the metrics. Two
  spike-enforced conditions: texture `SRGBColorSpace` decode
  (without it the surface lifts grey vs the CSS tones) and
  the screen plane in front of its frame plate (body picks
  belong to the screen; head/grip live outside its rect,
  grippy corner overlap resolved by the picker claim below).
- **Picker area claims** (Phase 6): a hit carrying an area at
  the point outranks a closer area-less hit within 1 world
  unit (`InteractionRaycaster.raycastNode`). Concrete need:
  the frame grip corner overlaps the screen corner, so
  closest-only picking either steals the whole body for the
  frame (z tie) or loses the grip (screen in front). Areas
  are explicit interactive claims, so near-coplanar stacks
  resolve to the claim; a deliberate stack farther apart
  still picks front. Revisit only on a recorded misclick
  through an occluding surface.
- **Links host-resolved** (Phase 6): canvas glyphs carry no
  anchors, so the host resolves bare-URL segments at press
  (new tab) and hover (underline via projection state,
  repaints only on range change). Accepted deltas vs DOM
  anchors: no pointer cursor over links (the affordance
  cursor arbitration owns the stage cursor) and no native
  link context menu. OSC-8 cell links stay unrendered, as
  in the matrix path.
- **Screen text not SR-mirrored** (Phase 6): the a11y mirror
  lists each `tui-screen` non-interactively (title known);
  row-by-row glyph content is not mirrored — it would churn
  the mirror on every output frame. Content stays reachable
  through host find/copy; revisit only on a concrete SR
  reading need.
- **Click-focus chrome guard** (Phase 6 fix): the shortcuts
  document-click handler's focus branch lacked the
  `inFrameChrome` guard its clear-focus branch had. The DOM
  matrix rebuild used to swallow the trailing click and mask
  it; with canvas screens the click lands, so parked-plate
  presses refocused the terminal underneath. Guarded now;
  window focus on chrome grabs still happens via `onGrab`.
- **DOM metaframe fallback retained** (decision, 2026-12-11):
  `mountMetaframes` stays in `@spacegraphjs/renderer` as the
  no-capability fallback on the §3 ladder. No in-repo host
  mounts it (both flipped to backend outlines), but it is
  public renderer API for external/backend hosts without
  native affordance frames; deleting it would break them
  with no replacement. Revisit only if the renderer drops
  its DOM backend or a capability-complete replacement
  exists for external hosts.
- **Minimap viewport units** (post-Phase-6 fix, 2026-12-11):
  THREE `setViewport`/`setScissor` take logical (CSS) pixels
  and multiply by the pixel ratio internally.
  `MinimapPlugin` passed physical pixels (`* pr`), so at
  DPR≠1 the minimap pass rendered at the wrong scale and the
  restored main viewport doubled — the GL scene shifted while
  CSS-space picking/outlines stayed put, which read as dead
  terminals and misaligned metaframes on hi-DPI displays
  (invisible in every DPR1 headless suite). Fixed to logical
  pixels; pinned by a deviceScaleFactor-2 e2e probe in the
  zoom spec. Lesson recorded with the Phase 7 audit above:
  "core-owned units" must be checked against the three.js
  contract, not assumed.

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
