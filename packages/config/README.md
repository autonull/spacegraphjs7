# @spacegraphjs/config

Discovery, configuration and negotiation for every SpaceGraphJS capability axis.
No renderer, host or OpenCode dependency.

## Recipe

```ts
import {
    buildManifest,
    ConfigSpace,
    ConfigState,
    manifestSpace,
    negotiate,
} from '@spacegraphjs/config';

const manifest = buildManifest('1.0.0', [
    {
        id: 'projection',
        values: ['spacegraph', 'cytoscape'],
        source: 'renderer',
        default: 'spacegraph',
    },
    { id: 'depth', values: ['none', 'fog'], source: 'DepthCues', capability: 'depth' },
]);

const space = manifestSpace(manifest);
const requested = ConfigState.from(space, { projection: 'cytoscape', depth: 'fog' });
const result = negotiate(requested.space, requested, { capabilities: new Set() });

result.state.get('depth'); // 'none' — degraded with a reason in result.axes
location.hash = result.state.toHash(); // '#projection=cytoscape&depth=none'
ConfigState.fromSearch(space, location.hash).equals(result.state); // true
```

`manifest.entries` is the discoverable list: each entry carries `id`, `values`,
`source`, an optional `capability` / `flag` requirement, and an optional
`reducedMotion` note. Flags gate availability; they never choose a value.

Presets are opt-in overlays, never defaults:

```ts
import { applyPreset, EXAMPLE_PRESETS } from '@spacegraphjs/config';

const preset = EXAMPLE_PRESETS.find((entry) => entry.id === 'zero-motion')!;
const next = applyPreset(space, preset, result.state);
```

`applyPreset` ignores axes the space does not declare, so removing any preset
leaves the explorer complete.

## Shareable surface axes

`surfaceEntries(values)` declares the three host-owned axes carried by permalinks —
`profile`, `modules` and `policy`. `SURFACE_AXIS_IDS` is the one id list used by config
UI and codecs; hosts supply the values. `supportsContract(manifest, version)` is the
host-side gate over `contractFloor(manifest)`.

`source` and `reducedMotion` are documentation metadata: `source` names the registry
that owns an axis and `reducedMotion` explains its motion behavior. They are shown to
operators, never read to drive motion — hosts read `SpaceGraph.reducedMotion` at
runtime.
