# TODO9 — Zoom-terminal: from pixel chrome to a complete vector UI

Purpose: continue the direction established by the zoom-terminal cleanup
series and the metaframe-ownership change — SpaceGraph is a vector UI
(world units, continuous zoom), so no host/app code should measure or
position anything in pixels. Read `TODO8.md` for the standing triggers
that carry forward unchanged (§1 pinned terminal, §2 PTY find
efficiency). Judge against the same five words as TODO6 §0 (usable,
useful, flexible, reliable, beautiful). Dev loop, test commands and
ports are unchanged (`app/zoom-terminal/`: `pnpm run dev`,
`pnpm typecheck`, `pnpm test:e2e`, `pnpm shot`; vitest:
`pnpm exec vitest run app/zoom-terminal/tests` from the repo root —
Playwright only matches `*.spec.ts`, unit tests are `*.test.ts`).

Current state at handoff: 57/57 e2e, 13/13 app unit tests, library
tests green (`test/terminal-text.test.ts`, `test/terminal-mirror.test.ts`,
renderer 32/32), `pnpm run check` clean. Landed on the way here:
titlebar font steppers (`a148f009`), camera extraction (`c748d11c`),
cell-metrics lift into `spacegraphjs/terminal` (`bbad71e3`), PTY mirror
snapshot lift (`edd46237`), `el()` lift into `@spacegraphjs/renderer`
(`b0e7180b`), slow-drag capture fix via z-index plate stacking
(`d3defca8`), grip-overhang clip fix (`0e9fd693`), renderer-owned
metaframe stylesheet (`0ff161e7`). Layout, sim scrollback and notes
persist across reloads; PTY sessions relaunch fresh in their saved cwd.

---

## 0. Principles (the point of this file)

1. **World units are the API.** Host/app code converts pointer input to
   world coordinates once (`geometry.worldAt`) and never measures
   pixels. Pixel conversion happens inside the renderer (projection)
   and nowhere else.
2. **DOM is for browser text services only.** Sanctioned islands, each
   registered here with its reason: the IME composition textarea
   (`overlays.ts` — browsers compose only into editable elements), the
   find/rename inputs, editable note bodies (`contenteditable`), the
   screen-reader live region, and — until Phase 6 — the terminal glyph
   matrix (DOM `<pre>` flow, see Phase 6 gate).
3. **Renderer capabilities, not host CSS.** Chrome the space draws is
   owned by SpaceGraph behind the existing capability surface
   (`affordanceFrames`, `domNodes`, `widgetSlots` in
   `@spacegraphjs/renderer`); hosts declare metadata and theme vars.
4. **Every phase is net-negative in app code.** A phase that only moves
   lines into the renderer without deleting host measurement/routing
   code has not landed.
5. **No visual regression at rest.** Shots recaptured per phase;
   hover affordance parity is part of the contract (the metaframe e2e
   in zoom-terminal and pi-repl hybrid are the pins).

Known pixel-measurement inventory today (Phase 0 confirms and keeps
this list current): `frames.ts` — `place()`, `offsetHeight` head lift,
px `clip-path` in `clipAgainstNotes`, CSS grip/head px sizes;
`packages/renderer/src/metaframe.ts` — `pin()` reads
`getBoundingClientRect()` per frame; `overlays.ts` — selection/find
blocks positioned in px (rects themselves are already world-derived);
`docked.ts`/`satellite.ts`/`keyboard.ts` — HTML markup and
`closest('[data-zt-act]')` hit-testing; `index.html` — plate/head/grip
CSS in px.

---

## 1. Native affordance overlay in the WebGL backend

**Scope.** Replace the two DOM implementations of affordance framing —
core `HoverMetaWidget` (`src/plugins/interaction/`, DOM divs) and
`mountMetaframes` (`packages/renderer/src/metaframe.ts`, DOM divs fed
by `elementFromPoint`) — with one backend implementation in the WebGL
adapter (`packages/spacegraph-renderer`): the core keeps the
per-pointer state machine (pooling, `pointerId` tracking, release
rules — it is already target-agnostic in shape), the backend draws
outlines from projected world rects. `mountMetaframes` remains as the
fallback for backends without the capability and for DOM-target hosts
(pi-repl hybrid panes), behind the existing `affordanceFrames`
capability flag — no host changes beyond deleting nothing (CSS is
already renderer-owned per `0ff161e7`).

**Decisions to settle in the spike, before code:**

- _Border/grip sizing_: pure world units (consistent with §0.1; at
  fit-all overview outlines go sub-pixel — zoom-to-interact is the
  space's existing bargain) vs a renderer-internal screen-space
  minimum clamp (pixels exist, but only inside the renderer). Default
  to world units; reach for the clamp only with a usability failure
  in hand.
- _Icon chips_: world-sized text glyphs (needs Phase 2's text) vs
  shapes/paths per affordance. A triangle/quad language avoids the
  dependency; emoji labels are the DOM era's crutch.
- _Occlusion_: the overlay must composite above HTML nodes. Options:
  second alpha canvas above the DOM layer (DPR/resize/context-loss
  sync is the cost), or draw into the main canvas and accept HTML
  nodes occluding outlines that target them (unacceptable for
  heads/buttons, which are DOM today — moot once Phase 3 lands).

**Gate:** zoom hover/drag e2e and hybrid metaframe e2e green with the
backend path forced on; `pin()`'s `getBoundingClientRect` gone from
the WebGL path; shots show affordance parity.

## 2. Rich-content node primitive (the keystone)

**Scope.** Today a native node offers a shape + one label; anything
richer is HTML. Frames/satellites native (Phases 3–4) need, in the
WebGL adapter: multi-run text (title, chips, readouts), rectangular
hit areas that report acts in world space, a focus/keyboard model
for buttons, and truncation/elision. Spike first in the smallest
consumer (a pi-repl pane head or one zoom satellite), measuring
fidelity at fractional zoom — the DOM glyph matrix exists precisely
because text seams at fractional zoom (see the matrix-fill e2e);
head text must not regress that lesson.

**Decisions:** accessibility story for native buttons (DOM buttons
give focus + aria for free; native needs an equivalent or a recorded
exception); whether hit areas live in node `data` (host-routed, as
`geometry.ts` already does for cells) — preferred, keeps the
renderer dumb.

**Gate:** spike report with a go/no-go per consumer (frames,
satellites, keyboard, meta-widgets). No-go on a consumer keeps it DOM
under §0.2's register with the reason recorded — that is a valid
outcome, not a failure of the phase.

## 3. Frames as native nodes (zoom-terminal)

**Scope.** `frames.ts` plates become model nodes: outline plate,
head bar, corner grip, chips (activity/idle/size/scale/scroll) and
buttons from Phase 2. Deletes from the host: `place()`, the px
`clip-path` (note clipping becomes world-rect subtraction, which the
current `clipAgainstNotes` geometry already computes), the
`offsetHeight` head lift (head height is world geometry), CSS
z-index stacking (model order/`zAsc` already governs paint and
hit-test), and the pane CSS block in `index.html`. Dragging already
routes through world deltas; only the capture target changes
(renderer hit-test instead of element pointer capture — re-verify
the slow-drag regression test against the new path).

**Gate:** full zoom e2e green (57 tests, incl. slow-drag, grip-while-
clipped and stacking tests), shots recaptured, `index.html` loses the
plate grammar.

## 4. Satellites and on-screen keyboard as native nodes

**Scope.** `satellite.ts` steppers/foot buttons and `keyboard.ts`
keys become hit-rect nodes (`docked.ts` geometry is already pure
world math — only rendering and hit-testing change). Deletes:
HTML string building in both, `targetOf(...).closest(...)` act
routing, and the delegated `pointerdown`/`click` replay logic whose
only job was surviving DOM re-projection. Hold-to-repeat and sticky
modifiers are state, unchanged.

**Gate:** satellite park/follow/side-toggle e2e, keyboard repeat
behavior, shots (`06`, `12`).

## 5. Selection and find highlights as native quads

**Scope.** `overlays.ts` selection layer and find-match blocks are
already world-rect-derived; render them through the Phase 1 overlay
(or ephemeral model nodes if the spike prefers) and delete the
screen-space layer divs. The IME textarea stays (§0.2) — it is the
one sanctioned px-positioned element, anchored at the cursor cell.

**Gate:** selection/copy and find e2e green; no `.zt-selection-layer`
in the DOM at rest (assertable in e2e).

## 6. Terminal glyphs via renderer text (conditional)

**Scope.** Replace the DOM `<pre>` glyph matrix with WebGL text when
— and only when — renderer text matches DOM fidelity at fractional
zoom (no seams between rows: the invariant the current matrix and
its e2e pin). This is a renderer project (glyph atlas, shaping
policy matching `cellWidth`/`cellHeight` from `terminal/`),
independent of the app. Until the gate passes, the DOM matrix stays
under §0.2 with this section as its justification.

**Gate:** matrix-fill e2e and deep-zoom shots at parity; link
hit-testing and cursor outline preserved.

## 7. Meta-widgets (pinned notes) onto the same primitive

**Scope.** `packages/renderer/src/meta-widget.ts` (DOM widgets,
`mountMetaWidget`) is the last host-supplied-CSS surface in the
renderer contract. Pinned notes are `contenteditable` (§0.2 keeps
the body DOM), but head/resize chrome follows whichever of Phase 1/2
lands first. Revisit only after both; do not migrate the chrome
twice.

---

## Standing triggers carried from TODO8 (unchanged)

1. **Pinned terminal** — decided against in TODO6 C4; revisit only on
   a concrete daily-use miss (TODO8 §1).
2. **PTY find efficiency** — server-side search only if profiling
   find-in-scrollback shows the 1s-dump + client scan hurting
   (TODO8 §2).
3. **DOM-island register review** — each §0.2 exception expires when
   its gate passes (IME: browser constraint, no expiry expected;
   glyph matrix: Phase 6; note bodies: only if a native editing
   story exists).

## Definition of done (per phase)

Same contract as TODO6 §6 / TODO8: typecheck clean (`pnpm run check`
for renderer-touching phases); e2e green with a behavioural test for
new behaviour (none brittle); shots recaptured and reviewed; UI at
rest unchanged or smaller; `capabilities` still a superset; the §0
measurement inventory shrinks by the phase's named items. Phases land
as separate commits in the established style
(`refactor(zoom-terminal): …`, `feat(spacegraph-renderer): …` for
backend primitives), each bisectable on its own.
