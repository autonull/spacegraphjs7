# `@spacegraphjs/fractal-workspace`

Shared, zoom-driven view of one committed kernel fold. Phase 1 is a pure model plus a thin WebGL
adapter: no second store, no inferred edges, no shaders and no new rendering dependency.

## API

```ts
import { fractalModel, scaleAtFractal, mountFractalSurface } from '@spacegraphjs/fractal-workspace';
import '@spacegraphjs/fractal-workspace/fractal.css';
```

- `fractalModel(kernel, snapshotID?)` projects a `Kernel` into
  `{ model: RenderModel, groups: readonly FractalGroup[], bands: ReadonlyMap<string, string> }`.
  Only recorded `contains`/`owns` edges become `parent` links and `group` render nodes; every
  recorded edge stays in `model.edges` (containment edges are marked hidden so nesting is not drawn
  twice). Ids are stable and an optional `snapshotID` namespaces them. `data.lodThreshold` is
  inherited down a group and `bands` maps each node id to the octave band derived from it.
- `scaleAtFractal(zoom)` returns `{ rung, band, depth }`. It is a pure monotonic dial over the six
  `TODO21.md` §4A stops: `cosmos/dot`, `cosmos/chip`, `territory/chip`, `passage/card`,
  `fact/panel`, `grain/monument`.
- `mountFractalSurface(container, options)` mounts `SpaceGraphRenderer` with a 2D projection and
  returns a handle with `setModel`, `model`, `setSelection`, `setViewport`, `getViewport`, `focus`,
  `zoomBy`, `fit` and `dispose`. `viewportChange` feeds `onZoom`; `nodeClick` feeds `onSelect`. There
  is no global keyboard listener — hosts own their own key bindings.

The CSS export scopes sizing, focus outlining, reduced-motion handling and RTL-safe logical
properties to `.fractal-workspace`. Mark the host element with `data-reduced-motion="true"` to
disable transitions when the host's reduced-motion setting is on.

Runtime dependencies are workspace packages only: `@spacegraphjs/kernel`,
`@spacegraphjs/renderer` and `@spacegraphjs/spacegraph-renderer`.
