# TODO34 — REPL scrollback inside the fractal zoom surface

> Status: complete — T1–T3 landed in efdcf31. The fractal REPL now carries a compact, zoom-linked
> scrollback from the one committed kernel fold. Activating a line reveals the fact and centres the
> fractal camera; selecting a node marks its line. No second composer, catalog, transcript renderer,
> camera vocabulary or durable fact was introduced. Q5–Q7, U3–U5, C6 and F1–F11 keep their own
> triggers.

## 0. Outcome

With the fractal workspace open, an operator sees the recent conversation beside the prompt and verbs.
Each line is a 44px control: activating it reveals the committed fact and centres the fractal camera on
it. Selecting a fractal node marks its line; a pending assistant line shows its progress marker.
Leaving the fractal view removes the panel and restores the host composer exactly as before.

## 1. Invariants (inherit `TODO23.md` §1, `TODO22.md` §1 and `TODO33.md` §1)

1. **One composer and one catalog.** The panel adds no input and no verb; verbs remain projected from
   the host command registry and the prompt form remains moved, never cloned.
2. **One fold.** Lines come from the host's existing console projection of the active kernel; the
   shared package renders them as read-only controls and owns no line store.
3. **One camera.** A line activation centres the existing surface viewport on that node's recorded
   position; it adds no camera state, URL field or kernel fact. Browser-local fractal camera state
   stays as it is.
4. **A11y and theme parity.** Group semantics, accessible names, 44px targets, visible focus, logical
   properties for RTL, square corners and reduced motion survive. Op-shape digests stay unchanged.

## 2. Design

- `packages/fractal-workspace/src/repl.ts`: add `FractalLine` and `mountFractalScrollback(host, { lines, onActivate })`, returning `element`, `render(lines)`, `setActive(id)` and `dispose()`. Render lines with DOM `textContent`, never interpolated host text.
- `packages/fractal-workspace/src/fractal.css`: style the scrollback as the first child of `.fractal-repl` with a bounded block size and overflow.
- `packages/fractal-workspace/src/app.ts`: optional `scrollback()` and `onLineActivate()` config; mount after the REPL, refresh in `sync()` and on selection, dispose before the REPL on deactivate. A line activation calls the host hook and centres the surface viewport on the node.
- `app/pi-durable/src/host.ts` + `src/fractal.ts`: expose `replLines()` from the active kernel's existing console projection and feed the last lines to the shared panel; activation calls `reveal(id)`.
- Proof: shared package unit tests, Durable fractal E2E assertions for scrollback content, zoom-on-activate, selection marking and restore-on-exit; generated source snapshot refresh.

## 3. Steps

- **T1 — Shared scrollback component and CSS.**
- **T2 — Host wiring in Pi Durable.**
- **T3 — Proof:** package unit tests, fractal E2E, full checks and generated guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`, `check:op-shapes`, `test:exports`, `verify:library`.
- Durable `check:fast`, `verify`, full `test:e2e` on isolated ports; Pi `verify` for the unchanged second consumer.
- Scrollback shows committed and pending lines, zoom follows activation, selection marks its line, and no screenshot or op-shape digest changes.

## 5. Progress

- **2026-11-29 (opened):** the operator asked to keep improving Agent REPL UI/UX and to integrate it
  with the fractal SpaceGraphJS zooming surface. The fractal REPL currently hosts only the moved composer
  and verb rail; the conversation scrollback lives in a different view. No code changed in this pass.
- **2026-11-29 (T1–T3 landed in efdcf31):** the shared fractal REPL mounts a read-only scrollback of the
  last eight lines from the host's console projection. Lines are built with `textContent`, carry 44px
  targets and pending markers, and activate through `reveal(id)` plus a surface viewport centre on
  the recorded node position. Selection marks the matching line; `sync()` re-projects after kernel
  changes and deactivation removes the panel before the composer is restored. Verified with root
  `check`, root `test` (1526), Durable `check:fast`, full Durable E2E (160 passed), `check:generated`,
  `check:paths`, `check:plan-status`, `check:op-shapes`, `check:survey-coverage`, `check:console-shots`,
  `check:session-shots`, `check:labs`, `test:exports`, `verify:library` and both app `verify` guards.
  The source snapshot was regenerated for the new shared exports; op-shape digests and screenshots are
  unchanged.
- **Remaining work, outside this plan:** the Q5 geometry decision, Q6 published study evidence and
  Q7 frame-time measurement keep their gates; F4 and F6–F8 keep their consumer triggers.

## 6. Closure

T1–T3 are committed in efdcf31; each proof is recorded above. The fractal REPL scrollback is closed;
the standing inventory stays in `TODO23.md` §14.
