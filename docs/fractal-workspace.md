# Fractal workspace — architecture

One zoomable workspace for committed agent work, usable from Pi Durable and Pi Agent without
merging the two apps. Each app keeps its own server, scenario catalogue and demo; the shared part is
a pure model, one renderer adapter and one mount path in `@spacegraphjs/fractal-workspace`.

## Invariants

- One fold per conversation. `pi-kit` fold/ops stay the only source of facts; the workspace never
  infers edges or keeps a second store.
- Zoom is the only scale switch. Rungs, octaves, bands and representation modes are derived views of
  the same folded model (`TODO21.md` §4A).
- One composer and one catalog. The host's `#prompt-form` is moved, never cloned; verbs come from the
  host command array and dispatch through the host runner. There is no second parser or registry.
- View state travels through `spacegraphjs/view-state`; the camera uses the shared `fzoom`/`fcenter`
  fields. Geometry and follow/pin state live in `TabRegistry`, never in the kernel.
- The renderer contract is `GraphRenderer` from `@spacegraphjs/renderer`. Both apps mount the same
  adapter; today `@spacegraphjs/spacegraph-renderer` supplies three.js WebGL, nested `GroupNode` LOD
  and instanced nodes.
- The fractal toggle is authoritative: one async activation result publishes `aria-pressed` to every
  control, restoration included. Hosts own their key bindings and reduced-motion setting.
- A new representation is opt-in until it has a consumer and a `check:labs` proof.

## What exists

- Shared package: `packages/fractal-workspace/src/{model,scale,surface,detail,repl,camera,app}.ts`.
  `model` folds the kernel, `scale` derives the rung, `surface` wraps the renderer, `detail` renders
  one committed-fact region, `repl` hosts the composer and catalog verbs, `camera` owns the one URL
  projection and `app` owns the one mount/toggle path.
- WebGL: `src/core/WebGLRenderer.ts`, `src/nodes/InstancedShapeNode.ts`,
  `packages/spacegraph-renderer/src/index.ts:52-117`. No custom shaders or GLSL today.
- Zoom policy: `src/zoom/ScaleDomain.ts`, `src/plugins/ZoomBandsPlugin.ts`,
  `app/pi-kit/src/durable/rungs.ts`, `octaves.ts`, `profile.ts`.
- Nested levels: `app/demo/demos/layout/fractal.ts` builds five `parent`/`lodThreshold` levels.
- Two entries: `app/pi/src/fractal.ts` and `app/pi-durable/src/fractal.ts` are thin configurations of
  `mountFractalApp`. Both keep their own client, server and scenario catalogue.
- Shared plumbing: `app/pi-kit/src/ops.ts`, `session.ts`, `keyboard.ts`, viewport listeners,
  `spacegraphjs/view-state`, `pi-kit` scene keys and announcer.

## Phases

Phases 1–4 are landed; `TODO21.md` §11 and `TODO22.md`/`TODO23.md` record each slice and its proof.
Nothing below is "next slice" work.

1. **Shared model — landed.** Kernel fold → `RenderModel`, one `scaleAtFractal(zoom)` dial, one
   representation selector and one renderer adapter.
2. **Two entry points — landed.** Both apps opt into the shared view through `mountFractalApp`;
   keyboard, permalink and a11y follow the existing host contracts.
3. **Camera in links — landed.** `fzoom` and `fcenter` are shared `view-state` fields; Pi Agent's
   `#s=` permalink and Pi Durable's `?at=` address and Copy button carry the same camera. URL writes
   are coalesced.
4. **Prompt and verbs — landed.** The host composer moves into a filterable catalog rail and is
   restored on exit; the detail card is a labelled, dismissible polite region.
5. **GPU recursion — deferred.** A `packages/fractal-renderer` implementing `GraphRenderer` with a
   declared `three` dependency, bounded recursion budget, `?n=200` density stress and strobe budgets
   needs a measured layout/render problem. The current three.js adapter stays behind
   `@spacegraphjs/spacegraph-renderer`.
6. **Lens and HUD — partly landed.** Pinned/follow HUD windows and source grain already exist;
   `docked` HUD mode, `window pin` and federation stay out until a consumer or two writable owners
   exist.

## Gates

- `pnpm run check`, `pnpm test`, `pnpm run check:generated`, `pnpm run check:labs`.
- A new demo needs a registry row, a literal matching `JOB:` comment in its source, a numbered
  `docs/console-experiments.md` section with `**Lift:**`, and each lift named in `TODO20.md` §4.
- Both entry points keep their existing E2E suites green; the fractal view is additive and opt-in.
- `pnpm run source:snapshot` regenerates `public/source-graph/source-api.json` when the shared
  module set changes.
