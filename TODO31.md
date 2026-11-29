# TODO31 — Compact graph, unmistakable arrows

> Status: complete — T1–T3 landed in `435f64e` (2026-11-29). The captures now use a compact layout
> and large, colored arrowheads. No committed kind, grammar, store or public renderer contract
> changed. Q5–Q7, U3–U6, C6 and F1–F11 keep their own triggers. Re-verified at `ed802f0`; the later
> focus and REPL work did not disturb the compaction constants, the arrowhead channel or the label
> glyph.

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
- **2026-11-29 (T1–T3 landed in `435f64e`):** density target dropped from 0.6 to 0.34, max node size
  from 1024 to 512, simulation/scope gaps from 300 to 100/120 with tighter padding; card bands use
  smaller padding. Directed edges now carry a bright theme-selection arrowhead (size 40, inset
  clamped to half the edge) and an `→` prefix in the existing label channel. `arrowheadColor` joins
  the internal adapter channels; the public contract is unchanged. Verified with root `check`,
  root `test` (1523), full Durable E2E (157 passed), `octaves` coverage/density tests, all guards,
  both shot checks and Durable `verify`. Op-shape digests are unchanged; the source snapshot was
  regenerated and all shot groups recaptured. Review `sessions/current.png` and `basic-turn.png`.
- **2026-11-29 (re-verified at `ed802f0`):** no further code work was needed. `NODES_AREA_DENSITY`
  (0.34), `MAX_NODE_SIZE` (512), the 100/90 gap and 8px padding remain in `host.ts`; the
  `arrowheadColor` pass-through remains in `mapping.ts`; directed labels still carry the `→` prefix.
  Root `check`, root `test` (226 files / 1526 tests), `test/edge-arrowheads.test.ts` (2 tests),
  `check:plan-status` and the full Durable E2E (160 passed, 31 skipped) pass on current HEAD. E2E ran
  on alternate ports because 5176 was occupied. Shots were not recaptured in this pass; the E2E run's
  story-shot writes were reverted, so committed captures are unchanged.
- **Remaining work, outside this plan:** the focus overlay and node-anchored inspector landed in
  `TODO32.md` (`ce999f6`); the plain REPL loop, fractal zoom scrollback and its stabilisation landed in
  `TODO33.md`–`TODO35.md` (`7cd6186`, `efdcf31`, `96858e5`). F6 still needs a durable source-write
  boundary, F7/F8 need concrete consumers, F4 needs two writable owners, and Q5–Q7 keep their gates.
  Triggers and the full inventory live in `TODO23.md` §14.

## 6. Closure

T1–T3 are committed in `435f64e`; each proof is recorded above, including the re-verification at
`ed802f0`. This plan authorises no further slice; remaining REPL and feature work is tracked in
`TODO23.md` §14 and `TODO32.md`–`TODO35.md`.
