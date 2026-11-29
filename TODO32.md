# TODO32 — Persistent focus, node-anchored inspector

> Status: complete — T1–T3 landed in ce999f6. A focused node now keeps a stage chip and an anchored
> facts card that follows it through camera moves. Both read the renderer's documented anchor seam
> and one inspector template; no renderer contract, command, URL field, store kind or durable fact
> changed. Q5–Q7, U3–U5, C6 and F1–F11 keep their own triggers.

## 0. Outcome

When a node is focused, a compact chip in the stage names it and stays there while the camera moves
and views change. A small card next to the node shows the same committed facts as the rail inspector,
follows the node through pans and zooms, and connects back to it with a thin line. The operator can
hide the card from the chip without changing the selection.

## 1. Invariants (inherit `TODO31.md` §1)

1. **One anchor authority.** The card reads `GraphRenderer.getNodeScreenPosition`; it does not
   project the world or keep a second position cache.
2. **One inspector read model.** The rail and anchored cards are rendered from one HTML builder;
   the anchored card is a presentation of the same facts, not a second projection.
3. **One chrome channel.** The toggle announces through the existing announcer and status strip;
   no new key binding, verb, Lens keyword or URL field is added.
4. **A11y and theme parity.** 44px chip targets, visible focus, logical properties in RTL, light/dark
   and reduced motion survive. `check:op-shapes` digests stay byte-identical.

## 2. Design

- `app/pi-durable/index.html`: add `#focus-overlay` (label + inspect toggle), `#focus-inspector`
  (facts card) and `#focus-connector` (SVG line) inside `#stage`; style them with existing tokens.
- `app/pi-durable/src/host.ts`: parameterize the `select()` inspector template by scope (`rail` or
  `focus`) so one builder emits both; add a small `syncFocusChrome()` that reads the active focus,
  the renderer anchor and the node's real card rectangle, then places the card on the first fitting
  side with clamping and a connector. Call it from `select()`, `refresh()`, tab switch, address clear
  and `viewportChange`. Add `toggleFocusInspector()`.
- `app/pi-durable/src/client.ts`: delegate inspector actions for both containers to one handler and
  bind the chip toggle.
- `app/pi-durable/src/session-shots.ts`: one `focus-inspector` capture so the operator can review the
  anchored card against a real focused node.

## 3. Steps

- **T1 — Stage chrome and one inspector template.**
- **T2 — Anchor placement, connector and toggle wiring.**
- **T3 — Proof:** E2E assertions for focus, follow, toggle and RTL; regenerate the shot group.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`.
- Durable `check:fast`, `verify`, full `test:e2e` on isolated ports and `shots:sessions` regeneration.
- Light/dark and RTL captures remain legible; op-shape digests unchanged.

## 5. Progress

- **2026-11-29 (opened):** operator asked to carry the graph work forward from the screenshot
  feedback. The current node already has a ring, halo and `HERE` badge, and the rail inspector already
  renders committed facts, but nothing in the stage names the focus or puts those facts at the node.
  No code changed in this pass.
- **2026-11-29 (T1–T3 landed in ce999f6):** the stage carries a focus chip at its lower left and a
  280px card placed beside the focused node's real card rectangle, with four candidate sides, stage
  clamping and a connector to the node center. `getNodeScreenPosition` is the only anchor source; the
  rail and anchored cards come from one parameterized template and share one action handler. The
  chip toggle hides or shows the card through the existing announcer; the selection is untouched.
  Verified with root `check`, root `test` (1523), Durable `check:fast`, full Durable E2E (158 passed),
  `check:generated`, `check:paths`, `check:plan-status`, `check:survey-coverage`, `check:op-shapes`,
  `check:console-shots`, `check:session-shots`, `check:labs` and Durable `verify`. Op-shape digests are
  unchanged; the session shot group was regenerated with `focus-inspector.png` and the `current.png`
  capture updated. Review `docs/screenshots/pi-durable/sessions/focus-inspector.png` first.
- **Remaining work, outside this plan:** F6 still needs a durable source-write boundary, F7/F8 need
  concrete consumers, F4 needs two writable owners, and Q5–Q7 keep their gates.

## 6. Closure

T1–T3 are committed in ce999f6; each proof is recorded above. The focus overlay and node-anchored
inspector are closed; the standing inventory stays in `TODO23.md` §14.
