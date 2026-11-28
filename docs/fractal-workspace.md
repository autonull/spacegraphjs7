# Fractal workspace — architecture

One zoomable workspace for committed agent work, usable from Pi Durable and Pi Agent without
merging the two apps. Each app keeps its own server, scenario catalogue and demo; the shared part is
a pure model plus one renderer adapter.

## Invariants

- One fold per conversation. `pi-kit` fold/ops stay the only source of facts; the workspace never
  infers edges or keeps a second store.
- Zoom is the only scale switch. Rungs, octaves, bands and representation modes are derived views of
  the same folded model (`TODO21.md` §4A).
- View state travels through `spacegraphjs/view-state`; geometry and follow/pin state live in
  `TabRegistry`, never in the kernel.
- The renderer contract is `GraphRenderer` from `@spacegraphjs/renderer`. Pi Durable and Pi Agent
  mount the same adapter; today `@spacegraphjs/spacegraph-renderer` supplies three.js WebGL, nested
  `GroupNode` LOD and instanced nodes.
- A new representation is opt-in until it has a consumer and a `check:labs` proof.

## What exists

- WebGL: `src/core/WebGLRenderer.ts`, `src/nodes/InstancedShapeNode.ts`,
  `packages/spacegraph-renderer/src/index.ts:52-117`. No custom shaders or GLSL today.
- Zoom policy: `src/zoom/ScaleDomain.ts`, `src/plugins/ZoomBandsPlugin.ts`,
  `app/pi-durable/src/rungs.ts`, `octaves.ts`, `profile.ts`.
- Nested levels: `app/demo/demos/layout/fractal.ts` builds five `parent`/`lodThreshold` levels.
- Shared plumbing: `app/pi-kit/src/ops.ts`, `session.ts`, `keyboard.ts`, `viewport.ts`,
  `spacegraphjs/view-state`, `pi-kit` scene keys and announcer.

## Phases

1. **Shared model (next slice).** Add `app/pi-kit/src/fractal-workspace.ts`: kernel fold →
   `RenderModel`, one `scaleAt(zoom)` → rung/band function shared by both apps, and one
   representation selector. Add one demo page under `app/demo/html/layout/` and a thin mount in
   `app/pi-kit/src/fractal-surface.ts` reusing `SpaceGraphRenderer`, `dispatchKeys`, viewport
   listeners and `viewStateCodec`. No new package, no shader work.
2. **Two entry points.** `app/pi/src/fractal.ts` and `app/pi-durable/src/fractal.ts` opt into the
   shared view; both keep their own client, server and scenario catalogue. Keyboard, permalink and
   a11y follow the existing host contracts.
3. **GPU recursion.** Add `packages/fractal-renderer` implementing `GraphRenderer` with declared
   `three` dependency, instanced geometry and a bounded recursion budget. Update
   `script/library-entries.ts` and the generated manifest list before publishing. Density stress
   (`?n=200`) and strobe budgets come with this phase.
4. **Lens and HUD.** Reuse pinned/follow windows and the source grain read model; federation stays
   out until two writable owners exist.

## Gates

- `pnpm run check`, `pnpm test`, `pnpm run check:generated`, `pnpm run check:labs`.
- A new demo needs a registry row, a literal matching `JOB:` comment in its source, a numbered
  `docs/console-experiments.md` section with `**Lift:**`, and each lift named in `TODO20.md` §4.
- Both entry points keep their existing E2E suites green; the fractal view is additive and opt-in.
