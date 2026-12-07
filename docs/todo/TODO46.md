# TODO46 — In-node peek and growth chips

> Status: complete — T1–T3 landed in this pass (2026-11-30), as the next UI/UX increment after
> `TODO45.md`. That slice removed
> the detail popup but left hover peek and `consoleGrow` as floating margin cards. This slice folds
> both into the transcript line node as small subcomponents, completing the one-surface transcript.
> Chapter plates stay as zoom information labels; no new node type, renderer contract, codec,
> command, store, durable fact or visual default is added. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep gates.

## 0. Outcome

Hovering a line reveals a compact hint inside that node, and growing a line attaches its bounded
neighbour chips inside the same node. No floating peek or growth card appears over the graph.

## 1. Invariants

1. **One transcript surface.** All three carriers (`detail-`, `hover-`, `grow-`) are embedded in the
   line node; the overlay loop emits no floating node for those prefixes.
2. **One placement authority.** Combined expansion height is summed into the existing
   `extraFor`/`gapUnits` seam; lines never overlap when detail and growth are both open.
3. **Existing disclosure.** Hover reveal stays driven by `#hoveredLine`; growth stays driven by
   `consoleGrow()`; the `x`, `/grow`, Escape and chip-to-graph paths are unchanged.
4. **Keyboard parity.** Growth chips and the collapse control get Enter/Space handling in the canvas
   keydown delegation, matching their pointer path.
5. **Escape-first markup.** All carrier HTML comes from the existing escaped host builders; no new
   raw provider string enters the DOM.
6. **No renderer contract change.** Reuse `RenderNode.html`/`size` and `HtmlNode.updateSpec`; no new
   node type, codec field or default (ADR 0005/0008).

## 2. Design

- `app/pi-durable/src/console-model.ts`: generalize the `details` map into a per-line carrier list
  keyed by overlay prefix; embed `.tg-node-peek` and `.tg-node-grown` strips beside the existing
  `.tg-node-detail`; sum carrier heights into `extraFor`/`gapUnits`; exclude the three prefixes from
  the floating-node loop.
- `app/pi-durable/src/host.ts`: keep `hover()` and the grown carrier in `#consoleOverlays()` and
  `#growHTML()` as the one markup source; add keyboard activation for `[data-grow-id]` and
  `.sg-grow-close` in the canvas keydown handler.
- `app/pi-durable/index.html`: style the in-node strips with the existing chip vocabulary and the
  `data-lod` band gate; keep the `.sg-grow*` rules for the embedded chip canvas.
- Tests: `console-model.test.ts` proves in-node peek/growth and no floating nodes; `zoom-lod.spec.ts`
  asserts the in-node hover hint; `grow.spec.ts` asserts in-node chips, keyboard toggle, Escape and
  chip-to-graph navigation.

## 3. Steps

- **T1 — carrier generalization and in-node markup.**
- **T2 — keyboard parity and CSS.**
- **T3 — proof:** focused unit/E2E cases, full suites and guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports, `verify`, `check:console-shots` and
  `check:session-shots`.
- No floating peek/grow node, no new op-shape digest change, no shot group change.

## 5. Progress

- **2026-11-30 (opened):** hover peek and `consoleGrow` are the last floating transcript cards after
  `TODO45.md`. Both markup sources and the carrier seam already exist; no standing gate is opened.
  No code changed in this pass.
- **2026-11-30 (T1 landed):** `consoleModel()` now reads a per-line carrier list keyed by `detail-`,
  `hover-` and `grow-` overlay ids. All three strips render inside `.sg-terminal-line`, their heights
  sum into `extraFor`/`gapUnits`, and the floating-node loop emits none of them. Hover peek keeps its
  existing `#hoveredLine` reveal; growth keeps `#growHTML()` as its one escaped markup source.
- **2026-11-30 (T2 landed):** `.tg-node-peek` and `.tg-node-grown` share the chip CSS with the detail
  strip and the `data-lod` band gate. Growth chips and the collapse control gain Enter/Space handling;
  a capture guard on canvas pointer/click events stops the renderer's node click from overriding the
  chip's graph focus. `x`, `/grow`, Escape and chip-to-graph navigation are unchanged.
- **2026-11-30 (T3 proof):** `console-model.test.ts` proves in-node peek/growth and no floating
  nodes; `zoom-lod.spec.ts` proves the in-node hover hint; `grow.spec.ts` proves in-node chips,
  keyboard activation, Escape and chip-to-graph focus. Durable `check:fast` (30 files / 151 tests),
  full E2E (172 passed, 32 skipped), `verify`, root `check` and `test` (227 files / 1532 tests),
  both app `verify` guards, all Tier 3 guards, `verify:library` and both shot checks pass. No shot
  group changed; unrelated regenerated story PNGs were restored to `HEAD`. No op-shape digest moved.
- **Remaining work, outside this plan:** chapter plates remain floating zoom information labels and
  are intentionally not popovers; a shared subcomponent contract would need its own gate review
  (ADR 0005/0014). No visual default was promoted (ADR 0008). Q5–Q7, U3–U5, C5/C6 and F4–F11 keep
  their gates.

## 6. Closure

T1–T3 are implemented with the proof above. Hover hints and growth chips now live inside the line
node alongside its detail; no floating transcript card, renderer contract, codec or default was added.
