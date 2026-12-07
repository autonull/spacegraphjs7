# TODO45 — Expand transcript nodes with zoom subcomponents

> Status: complete — T1–T3 landed in this pass (2026-11-30), from operator feedback: "Those popups
> are bad. They should just expand the node / show more detail in the graph - no popup." The operator
> further asked to expand the node and leverage the zooming UI to store detail in smaller subcomponents.
> This slice folds the
> one detail card into the transcript line node itself and reveals its fields as compact chips at the
> near zoom band. No new renderer contract, node type, codec, store, durable fact or default is added.
> Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

Activating a transcript line grows that node in place and shows its committed facts inside it; the
facts are stored as small chips that the zoom ladder reveals as the operator moves closer. No floating
popup or rail card is created.

## 1. Invariants

1. **One transcript surface.** `terminalDetailHTML` from `#consoleDetail()` is the only detail source;
   it is embedded in the line node, never rendered as a separate node or DOM popover.
2. **One placement authority.** The expanded height comes from `terminalPlace({ sizeOf })`; the node
   grows downward into the space the placement already reserves for it.
3. **Zoom owns disclosure.** Far bands show one count chip; the `detail` band shows every field chip.
   No second LOD table is introduced; `terminalLODFor()` and `state.lod` stay authoritative.
4. **Codec compatibility.** `det=<mode>~<id>` still parses and round-trips; mode no longer changes
   visuals. No new address field or public command.
5. **Escape-first markup.** Fields, values and pixel heights pass through `escapeHtml` or numeric
   conversion; the native `<details>` disclosure and copy button keep their behaviour.
6. **No renderer contract change.** Reuse `RenderNode.html`/`size` and `HtmlNode.updateSpec`; no
   `RenderNode.children`, renderer branch or new visual default (ADR 0005/0008).

## 2. Design

- `app/pi-durable/src/host.ts`: `#consoleOverlays()` emits the detail overlay as a margin-slot data
  carrier for the expanded line; all three modes resolve to in-node expansion. `#frameConsole()`
  drops the side-card inset.
- `app/pi-durable/src/console-model.ts`: consume the detail overlay while projecting line nodes;
  embed its HTML as `.tg-node-detail` inside `.sg-terminal-line[data-expanded]`, grow that line's
  height through `sizeOf`, shift its centre down by half the extra height, and stop emitting the old
  detail render node. Far bands render a count chip; near bands render all fields.
- `app/pi-durable/index.html`: CSS for the nested chip strip, band-gated fields, and removal of the
  popup shadow/side-card rules.
- Tests: `console-model.test.ts` proves in-node embedding and the absence of a detail node;
  `tool-detail.spec.ts`, `repl-fidelity.spec.ts`, `attribution.spec.ts`, `code-blocks.spec.ts` and
  `reading.spec.ts` assert inside the expanded line; `zoom-lod.spec.ts` proves the band gate.

## 3. Steps

- **T1 — in-node expansion projection.**
- **T2 — zoom subcomponents and CSS.**
- **T3 — proof:** unit/E2E cases, full suites, guards and affected shot groups.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports, `verify`, `check:console-shots` and
  `check:session-shots`.
- No floating detail node, no new op-shape digest change, no unrelated shot group change.

## 5. Progress

- **2026-11-30 (opened):** the operator rejected floating detail popups and asked for in-node
  expansion with zoom-revealed subcomponents. The seams already exist (`RenderNode.html/size`,
  `terminalPlace`, `terminalLODFor`); no standing gate is opened. No code changed in this pass.
- **2026-11-30 (T1 landed):** `#consoleOverlays()` emits the one detail payload as a margin data
  carrier for the expanded line; `consoleModel()` embeds its HTML in `.sg-terminal-line[data-expanded]`
  and suppresses the separate detail render node. The node grows by the bounded detail height, its
  centre shifts down to keep the text in place, and following lines reserve the same height through
  a summed `terminalGaps()` unit so no node overlaps. `#frameConsole()` stops reserving side space.
- **2026-11-30 (T2 landed):** the chip strip renders every field as a small bordered subcomponent at
  the near band and a single `N facts` chip at `dot`/`glyph`; the existing `data-lod` attribute and CSS
  gate the swap. Popup shadow and side-card rules are gone; `det=<mode>~<id>` still round-trips, but
  all three modes now expand the node identically.
- **2026-11-30 (T3 proof):** `console-model.test.ts` proves in-node embedding, growth and no detail
  node; `zoom-lod.spec.ts` proves the band gate; the existing detail E2E specs now assert the expanded
  node. Root `check` and `test` (227 files / 1531 tests) pass; Durable `check:fast` (30 files /
  150 tests), full E2E (171 passed, 32 skipped), `verify`, root guards, both app `verify` guards and
  both shot checks pass. The four detail shot groups were recaptured; unrelated regenerated story
  PNGs were restored to `HEAD`. No op-shape digest changed.
- **Remaining work, outside this plan:** hover peek and `consoleGrow` still use margin cards; they are
  separate affordances and were not part of the detail-popup request. A shared subcomponent contract
  would need its own gate review (ADR 0005/0014); no visual default was promoted (ADR 0008). Q5–Q7,
  U3–U5, C5/C6 and F4–F11 keep their gates.

## 6. Closure

T1–T3 are implemented with the proof above. Activating a line grows that node in place and shows its
committed facts as zoom-revealed chips; no floating detail popup, renderer contract, codec change or
default was added.
