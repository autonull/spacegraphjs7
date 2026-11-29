# TODO31 — Compact graph, unmistakable arrows

> Status: plan opened from operator feedback after `TODO30.md` (`08b6ab1`) landed. The new grammar
> helped, but the captures still waste space inside and between cards and arrows still read as faint
> threads. This slice tightens scale/layout and makes direction explicit without changing committed
> kinds, grammar, store or public renderer contract.

## 0. Outcome

The graph uses its stage tightly: cards are sized to their content, gaps are proportional, and every
directed edge shows a bright arrowhead plus an arrow glyph in its label. Direction needs no
interpretation, and density does not bury the signal.

## 1. Invariants (inherit `TODO30.md` §1)

1. **One size authority.** All footprints still come from `octave` × one density scale; no per-card
   ad-hoc sizing.
2. **One direction channel.** Arrowhead and label glyph say the same thing; no second arrow model.
3. **Committed facts unchanged.** Layout and style only; op-shape digests stay byte-identical.
4. **A11y and theme parity.** 44px chrome, logical properties, light/dark and reduced motion survive.

## 2. Design

- `app/pi-durable/src/host.ts`: lower `NODES_AREA_DENSITY`, `MAX_NODE_SIZE`, simulation gap,
  `nodePadding`, `depthStep` and scope gap; keep the same octave ladder and density solver.
- `packages/spacegraph-renderer/src/mapping.ts`: forward internal `arrowheadColor` beside the
  `color`/inset/size channels already forwarded.
- `app/pi-durable/src/host.ts`: pass the theme selection color as `arrowheadColor`, enlarge arrowheads,
  and prefix directed edge labels with `→`.
- `app/pi-durable/index.html`: reduce card padding at card/panel/monument bands.

## 3. Steps

- **T1 — compact scale and layout.**
- **T2 — bright, larger arrows and explicit label glyphs.**
- **T3 — proof:** update `edge-arrowheads.test.ts`, run full E2E, regenerate all shot groups.

## 4. Verification

- Root `check`, `test`, all guards from `TODO30.md` §4, full Durable E2E, `shots:all`.
- Op-shape digests unchanged; light/dark current-node capture remains legible.

## 5. Progress

- **2026-11-29 (opened):** operator asked to focus on results: wasted space inside/outside nodes and
  unclear arrows. No code changed in this pass.

## 6. Closure

Open. T1–T3 are not yet landed; remaining REPL work is listed in `TODO23.md` §14.
