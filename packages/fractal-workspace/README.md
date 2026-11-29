# `@spacegraphjs/fractal-workspace`

Shared, zoom-driven view of one committed kernel fold: a pure model, one renderer adapter and one
mount path for both Pi apps. No second store, no inferred edges, no shaders and no new rendering
dependency.

## API

```ts
import {
    cameraFromAddress,
    fractalModel,
    mountFractalApp,
    mountFractalSurface,
    scaleAtFractal,
} from '@spacegraphjs/fractal-workspace';
import '@spacegraphjs/fractal-workspace/fractal.css';
```

- `fractalModel(kernel, snapshotID?)` projects a `Kernel` into
  `{ model: RenderModel, groups: readonly FractalGroup[], bands: ReadonlyMap<string, string> }`.
  Only recorded `contains`/`owns` edges become `parent` links and `group` render nodes; every
  recorded edge stays in `model.edges` (containment edges are marked hidden so nesting is not drawn
  twice). Ids are stable and an optional `snapshotID` namespaces them. `data.lodThreshold` is
  inherited down a group and `bands` maps each node id to the octave band derived from it.
- `fractalDetail(kernel, id)` and `fractalDetailHTML(detail)` project one node's committed facts,
  escaped. No relation is inferred and no file is read at runtime.
- `scaleAtFractal(zoom)` returns `{ rung, band, depth }`. It is a pure monotonic dial over the six
  `TODO21.md` §4A stops: `cosmos/dot`, `cosmos/chip`, `territory/chip`, `passage/card`,
  `fact/panel`, `grain/monument`.
- `readFractalCamera`, `cameraOf`, `cameraFromAddress` and `writeFractalURL` are the one camera
  projection. `fzoom` and `fcenter` are shared `spacegraphjs/view-state` fields, so Pi Agent's
  full-state permalink and Pi Durable's compact `?at=` address carry the same camera.
- `mountFractalSurface(container, options)` mounts `SpaceGraphRenderer` with a 2D projection and
  returns a handle with `setModel`, `model`, `setSelection`, `setViewport`, `getViewport`, `focus`,
  `zoomBy`, `fit` and `dispose`. `viewportChange` feeds `onZoom` and `onViewport`; `nodeClick` feeds
  `onSelect`. `reducedMotion` forwards to the renderer. The package owns no key bindings.
- `mountFractalRepl(container, { composer, verbs, runVerb })` moves the host's own composer into a
  filterable, catalog-derived verb rail and restores it on `dispose`. Duplicate ids collapse;
  `setVerbs` re-projects the one catalog after a kernel or selection change.
- `mountFractalDetail(container)` creates the labelled, polite live region with an explicit dismiss.
- `mountFractalApp(config)` is the single mount, toggle, camera and a11y path both hosts use. It
  publishes `aria-pressed` to every fractal control from one async activation result, sets
  `data-reduced-motion`, and exposes `activate`, `deactivate`, `toggle`, `isActive`, `camera`,
  `viewport`, `surface`, `sync` and `summary`.

The CSS export scopes sizing, focus outlines, 44px square-cornered targets, RTL-safe logical
properties and a visually hidden key-map class to `.fractal-workspace`. Hosts set
`data-reduced-motion="true"` from their own `matchMedia` value; the shared mount does this.

Runtime dependencies are workspace packages only: `@spacegraphjs/kernel`, `@spacegraphjs/renderer`,
`@spacegraphjs/spacegraph-renderer` and `spacegraphjs` (for `view-state`).
