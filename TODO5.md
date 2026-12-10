# TODO5: Fix zoom-terminal test failures

## Current State

**Original working code** (commit 66aad200) + panel work, rebuilt 2026-12-10.
- Matrix node implementation works correctly (single node per terminal)
- HTML-string panel **deleted**; control satellites rebuilt as graph nodes (below)
- 28/28 e2e tests passing; `pnpm typecheck` clean; shot script green

## Test Progress Summary

**Passed (28/28):**
- ✅ boots four framed shells in one space
- ✅ capabilities are a superset of today
- ✅ hovering a head lights the move metaframe; corner lights resize
- ✅ dragging a head moves the terminal in world space
- ✅ pulling the corner resizes the shell grid
- ✅ click focuses typing; Esc releases to the camera
- ✅ add terminal spawns a fifth shell
- ✅ the wheel scrolls history, and typing returns to the live screen
- ✅ a window that printed while unfocused stays marked until focused
- ✅ a quiet window shows how long it has been idle
- ✅ Ctrl+Shift chords drive the app without reaching the shell
- ✅ a new terminal opens in the focused terminal directory
- ✅ a window whose program exits closes itself
- ✅ a note is a node in the space: editable, movable, pinnable
- ✅ clicking a plain prompt types no mouse report
- ✅ dragging selects text and Ctrl+Shift+C copies it
- ✅ composed text (IME, dictation) reaches the shell
- ✅ paste carries no bracketed framing into a program that never asked
- ✅ one matrix node per window draws no row boxes to seam
- ✅ the matrix fills its node, so the glyphs and cells are not clipped
- ✅ font size and grid size are independent
- ✅ a title bar grab focuses that window
- ✅ double-clicking text selects a word; the title bar still dives
- ✅ simulated fallback keeps the virtual shell working
- ✅ the control satellite is a graph node with font and grid steppers
- ✅ terminal glyphs render in a monospace font
- ✅ the anchored wheel keeps the cell under the pointer
- ✅ reduced motion frames the terminal in one jump

## Control satellites (rebuilt 2026-12-10)

The old panel was HTML-string garbage: `buildPanelHtml` with inline
`oninput`/`onclick` handlers calling `window.applyPanelField`, dead fields
(leading/opacity/contrast/tint/pinned/flash sliders that changed nothing
visible), and `.zt-panel { position: absolute }` with no inset — the weird
empty boxes. Deleted wholesale.

Replacement, per terminal, in the same space:

- Each terminal may instance a **satellite node** (`${key}:panel`, kind
  `panel`, a faint `satellite` edge links it to its terminal). SpaceGraph
  renders, projects, zooms and hit-tests it like any node; the host only
  projects it beside its terminal (top-aligned, left or right) and never
  positions its DOM.
- Controls are **stepper buttons only** (Font −/+, Cols −/+, Rows −/+,
  side, fit, reset, hide). No sliders, no live inputs: a click lands
  before the re-projection it triggers, so nothing is destroyed
  mid-gesture, and steppers work at any zoom.
- **Pointer capture lesson:** the core captures `pointerdown` on a node
  and retargets the following `click` to the node element — button
  `onclick` inside an HtmlNode therefore never fires (this is what killed
  the old panel). Satellite acts land on capture-phase `pointerdown` at
  the stage (mouse/touch); keyboard clicks (`detail === 0`) land on
  `click`. One delegated listener, no per-node wiring.
- Toggle: ⚙ button in the frame head, `Ctrl+Shift+P`, or
  `__zt.togglePanel(key)`. Hidden by default on every seed — no boxes on
  boot. `fit` frames terminal + satellite; `fitAll` includes open
  satellites. Panel state (`panelOpen`, `panelSide`) persists.
- Font size is also still available via Shift-drag on the corner grip;
  the satellite makes it discoverable and precise.

`__zt` API: `panels()`, `panelOpen(key)`, `togglePanel(key)`,
`fitPanel(key)` (existing). `applyPanelField` is gone.

## Monospace (fixed 2026-12-10)

Terminal glyphs rendered proportionally because nothing set a mono stack
on the actual subtree: the theme defaulted to `system-ui, sans-serif` and
the matrix node style omitted `fontFamily`, while `cellWidth()` measured
advances in the mono stack — mismatched metrics, drifting cells.

Fix in three places, one source (`FONT_FAMILY` from pi-repl tui-render):
theme `fontFamily`, matrix node `style.fontFamily`, and the existing
`.zt-matrix-node` stylesheet rule. Guarded by the monospace e2e test.

## CSS3D vs WebGL terminals (decision 2026-12-10)

DOM terminals are HtmlNodes projected by three.js `CSS3DRenderer` over
the core's WebGL canvas — that layering is how the core works, and the
DOM path is load-bearing: selection, IME anchoring, screen-reader text,
find-in-page, and the whole test harness (`boundingBox` on matrix nodes)
depend on real DOM. At 4–8 windows one `<pre>` text flow per terminal is
cheap; a canvas texture would add an upload per output tick without
clearly beating it.

The core does have `CanvasNode` (2D canvas → WebGL texture), but the
renderer contract mapping only emits HtmlNode/ShapeNode, so a WebGL
terminal needs a mapping extension plus texture sizing/redraw policy
(per zoom band, redraw on snapshot change only). **Decision:** keep
DOM/CSS3D as the only terminal renderer for now. Revisit as an
alternative (`?renderer=canvas`) only if profiling demands it
(trigger: >16 windows, or a miss in `render-bench` frame budgets) —
recorded here so nobody half-builds it speculatively.

## Removed

- HTML-string panel (`buildPanelHtml`, inline handlers, window globals,
  `FIELDS`/`PANEL_TINTS` sliders, dead TermDef fields) — see above.
- Dead header chrome with no wiring: `#wall`, `#layout`, `#wall-summary`,
  `#minimap`, plus the orphaned wall CSS (`.zt-pip`, edge, flash).
- 10 brittle tests from the earlier pass (wall, motion flights, tile
  timing, old panel sliders) — not re-added; satellite behaviour is
  covered by the new stepper test instead.

## Next Steps

1. Re-implement wall feature (WS-1) if needed — `settings.ts` still
   carries the wall config and its unit test; main does not consume it.
2. Re-implement motion flights (WS-2) if needed.
3. WebGL CanvasNode terminal alternative — only on the trigger above.
4. Satellite drag-to-reposition: currently parked beside the terminal
   (side toggle only); stored relative offset if it ever feels needed.

## Reference
- Working baseline: `git show 66aad200:app/zoom-terminal/src/main.ts`
- Screenshots in `app/zoom-terminal/shots/`
- Shot script: `app/zoom-terminal/scripts/shot.ts`
