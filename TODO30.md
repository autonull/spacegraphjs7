# TODO30 — Legible graph grammar

> Status: plan opened from operator feedback on the screenshot studio: the captured graphs are
> readable as data but not at a glance. The current node has no dedicated highlight, most directed
> edges have no arrow, and semantic color is computed then discarded. This slice uses existing
> SpaceGraphJS emphasis/arrow APIs; it adds no public renderer contract, store, grammar or durable
> fact. Two internal channels (`data.color`, `data.arrowheadInset`/`arrowheadSize`) were extended so
> arrows clear CSS3D cards. Q5–Q7, U3–U6, C6 and F1–F11 keep their own triggers.

## 0. Outcome

An operator can see, in one glance: where "here" is, which way facts flow, and what kind of relation
an edge carries. The current node gets a distinct ring, a short "here" badge and a larger scale;
directed edges get arrows and tapered ribbons; relation kinds get a stable semantic color; the
minimap marks the current node; and the legend shows the color key. Text detail stays in the
inspector/HUD, so the canvas tells the story and the panels explain it.

## 1. Invariants (inherit `TODO23.md` §1, `TODO21.md` §3, `TODO29.md` §1)

1. **One vocabulary.** Colors come from existing semantic tokens (`edge`, `edgeMuted`, `accent`,
   `warning`, `error`, `success`) mapped by committed edge kind. No decorative palette.
2. **One renderer contract.** Use `RenderEdge.emphasis`, `data.arrowhead`, `data.ribbon.color`,
   `RenderEdge.label` and `RenderNode.size`; do not add fields to the public contract.
3. **Meaning is not color-only.** The current node also has a badge; every colored edge keeps its
   glyph and text label, and the legend names both.
4. **Theme parity.** Dark and light tokens, selection/ring CSS variables and the custom-theme
   fallback keep contrast. RTL keeps arrowheads at target and does not mirror labels.
5. **Committed facts unchanged.** No node/edge kind is invented; only presentation of recorded
   kinds changes. Op-shape digests stay byte-identical.
6. **A11y gate.** 44px targets, visible focus, one announcer and reduced motion stay intact.

## 2. Design

- `app/pi-durable/src/edge-style.ts`: add the missing committed kinds (`contains`, `writes`,
  `references`), a `success` tone, and mark directional relations as directed.
- `app/pi-durable/src/host.ts`:
    - map tone → live theme color and publish it through `data.ribbon.color`; set
      `directed` plus `data.arrowhead: 'target'` on every directed edge;
    - mark the current node in node data (`tab.view.focus ?? selection`), render `data-current` and
      a `here` badge in `cardTemplate`, and expand `ATTENTION_MAPPING` with a modest size range;
    - give dark `selection`/`ring` a distinct color and mark the current node in `renderOverview`;
    - color the legend's edge rows by their semantic tone.
- `app/pi-durable/index.html`: add `--selection`/`--ring` tokens, a current-node ring/badge,
  minimap-current styling and legend swatch colors.

## 3. Steps

- **T1 — edge grammar:** table entries, tone→theme mapping, ribbon/arrow/label wiring, legend.
- **T2 — current-node grammar:** token separation, node data, card badge, salience size, minimap.
- **T3 — proof:** extend `octaves.test.ts`, add an E2E assertion for the current badge, run the full
  E2E suite and regenerate every screenshot group so the studio shows before/after.

## 4. Verification

- Root `pnpm run check`, `pnpm test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`,
  `check:console-shots`, `check:session-shots`.
- Durable `check:fast`, `verify`, full `test:e2e` on isolated ports, and `shots:all` regeneration.
- Verify light/dark themes and the custom-theme fallback through the existing theme tests and shots.

## 5. Progress

- **2026-11-29 (opened):** operator reviewed `docs/screenshots/pi-durable/sessions/*.png` and asked
  for an at-a-glance visual language. Three audits confirmed: renderer already has ribbon, arrow,
  label and emphasis channels; Pi Durable computes `edgeTone` but mapping drops it; all cards carry
  the same white border and dark `selection` equals `accent`; the minimap marks no current node.
  No code changed in this pass.
- **2026-11-29 (T1–T3 landed in `08b6ab1`):** the current node now has a distinct selection/ring
  color, a 2px halo, a `HERE` badge, a modest size lift and a marked minimap dot. Every directed
  edge carries a semantic token color, an arrowhead pulled back from the target card (clamped to
  80% of the edge so short edges do not overshoot) and a higher emphasis floor; labels and glyphs
  are preserved. `contains`, `writes` and `references` joined the committed edge-style table, and
  the legend colors each relation. The source snapshot was regenerated for the internal `EdgeData`
  fields. Verified with root `check`, root `test` (1523), full Durable E2E (157 passed), all Tier 3
  guards, `check:console-shots`, `check:session-shots` and Durable `verify`. All four op-shape digests
  are unchanged. Every screenshot group was regenerated; review `docs/screenshots/pi-durable-index.html`
  and the new `sessions/current.png` first.
- **Remaining work, outside this plan:** the focus overlay and node-anchored inspector are closed in
  `TODO32.md`; F6 needs a durable source-write boundary, F7/F8 need concrete consumers, F4 needs two
  writable owners, and Q5–Q7 keep their sign-off, publication and hardware gates.

## 6. Closure

T1–T3 are committed in `08b6ab1`; each proof is recorded above. The at-a-glance language is in
place; remaining REPL work is listed in `TODO23.md` §14.
