# @spacegraphjs/composition

Unified SpaceGraphJS API surface — one import for the entire library.

## Installation

```bash
pnpm add @spacegraphjs/composition
```

## Overview

`@spacegraphjs/composition` re-exports the mature implementations from the SpaceGraphJS monorepo and adds only the capabilities those packages lack. It eliminates the need to import from dozens of individual packages.

```typescript
// Before: 15+ imports
import { a11y } from 'spacegraphjs/a11y';
import { control } from 'spacegraphjs/control';
import { layout, Strategies } from 'spacegraphjs/layout';
import { levels, Levels } from 'spacegraphjs/levels';
import { motion } from 'spacegraphjs/motion';
import { navigation, Navigation } from 'spacegraphjs/navigation';
import { representations, Representations } from 'spacegraphjs/representations';
import { zoom } from 'spacegraphjs/zoom';
import { GraphHistory, KernelCodec } from '@spacegraphjs/kernel';
import { defaultTokens, matchShortcut } from '@spacegraphjs/shared';
import type { RenderModel, RenderNode, RenderEdge } from '@spacegraphjs/renderer';

// After: 1 import
import {
    a11y,
    control,
    layout,
    levels,
    motion,
    navigation,
    representations,
    zoom,
    GraphHistory,
    KernelCodec,
    defaultTokens,
    matchShortcut,
    type RenderModel,
    type RenderNode,
    type RenderEdge,
} from '@spacegraphjs/composition';
```

## Exports

### Core Namespaces (re-exported from `spacegraphjs`)

| Namespace         | Source                         | Key Exports                                                      |
| ----------------- | ------------------------------ | ---------------------------------------------------------------- |
| `a11y`            | `spacegraphjs/a11y`            | `AccessibilityLayer`, `buildA11ySupport`                         |
| `control`         | `spacegraphjs/control`         | `GraphController`, `SelectionManager`                            |
| `layout`          | `spacegraphjs/layout`          | `Strategies`, `GraphLayout`, `buildScopeTree`, `ScopeSimulation` |
| `levels`          | `spacegraphjs/levels`          | `Levels`, `LevelConfig`                                          |
| `motion`          | `spacegraphjs/motion`          | `CAMERA_MOTION_VERBS`, `supportsMotionVerb`                      |
| `navigation`      | `spacegraphjs/navigation`      | `Navigation`, `Trail`, `project`, `search`                       |
| `representations` | `spacegraphjs/representations` | `Representations`, `drivePlayback`, `RepresentationPlayback`     |
| `zoom`            | `spacegraphjs/zoom`            | `ZoomBands`                                                      |
| `depth`           | `spacegraphjs/depth`           | `depthTreatment`, `DepthMode`                                    |

### Kernel & Shared (as namespaces)

Shared is still available as a namespace; Kernel is now exported directly for ergonomic instantiation:

```typescript
import { Kernel, GraphSnapshot, diffKernels, filterByTime } from '@spacegraphjs/composition';
import * as Shared from '@spacegraphjs/composition';

const kernel = new Kernel({ nodes: [], edges: [] });
const diff = diffKernels(before.kernel, after.kernel);
const filtered = filterByTime(kernel, { from: 0, to: 1000 });
Shared.defaultTokens;
Shared.matchShortcut;
```

### Kernel Conveniences (direct exports)

| Export                                                                                                                            | Source                 |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `Kernel`                                                                                                                          | `@spacegraphjs/kernel` |
| `GraphHistory`                                                                                                                    | `@spacegraphjs/kernel` |
| `createGraphHistory`                                                                                                              | `@spacegraphjs/kernel` |
| `KernelCodec`                                                                                                                     | `@spacegraphjs/kernel` |
| `buildA11ySupport`                                                                                                                | `@spacegraphjs/kernel` |
| `deriveZoom`                                                                                                                      | `@spacegraphjs/kernel` |
| `GraphSnapshot`                                                                                                                   | `@spacegraphjs/kernel` |
| `diffKernels`                                                                                                                     | `@spacegraphjs/kernel` |
| `SessionKernel`                                                                                                                   | `@spacegraphjs/kernel` |
| `query`, `filterByTime`, `filterByKind`, `filterByEdgeKind`                                                                       | `@spacegraphjs/kernel` |
| `collapseGroups`, `isGroup`, `getGroupIds`                                                                                        | `@spacegraphjs/kernel` |
| `graphContentHash`, `spatialMemoryKey`, `writeSpatialMemory`, `readSpatialMemory`, `decodeSpatialMemory`, `clearAllSpatialMemory` | `@spacegraphjs/kernel` |
| `foldKernelOps`                                                                                                                   | `@spacegraphjs/kernel` |

### Shared Conveniences (direct exports)

| Export                 | Source                 |
| ---------------------- | ---------------------- |
| `defaultTokens`        | `@spacegraphjs/shared` |
| `darkTokens`           | `@spacegraphjs/shared` |
| `generateTokenCSS`     | `@spacegraphjs/shared` |
| `noopI18n`             | `@spacegraphjs/shared` |
| `passthroughI18n`      | `@spacegraphjs/shared` |
| `springPresets`        | `@spacegraphjs/shared` |
| `useSpring`            | `@spacegraphjs/shared` |
| `matchShortcut`        | `@spacegraphjs/shared` |
| `useKeyboardShortcuts` | `@spacegraphjs/shared` |

### Renderer Contract Types

```typescript
import type {
    RenderModel,
    RenderNode,
    RenderEdge,
    RendererCapabilities,
    RenderTheme,
} from '@spacegraphjs/composition';
```

### Genuine Gap Modules (implemented in composition)

| Module          | Description                                              |
| --------------- | -------------------------------------------------------- |
| `actions`       | Action registry, keybindings, 18 built-in actions        |
| `schema`        | Typed node/edge schema registry, validation, factory     |
| `reactive`      | Live data sources, sync engine, polling/channel adapters |
| `history`       | Branching, tags, merge over generic state                |
| `serialization` | GraphML, GEXF, Cytoscape interchange                     |
| `performance`   | Frame metrics, thresholds, GPU timer, DevTools timelines |

## Migration Guide

### From Individual Packages

| Old Import                                                       | New Import                                                     |
| ---------------------------------------------------------------- | -------------------------------------------------------------- |
| `import { a11y } from 'spacegraphjs/a11y'`                       | `import { a11y } from '@spacegraphjs/composition'`             |
| `import { GraphController } from 'spacegraphjs/control'`         | `import { control } from '@spacegraphjs/composition'`          |
| `import { Strategies, GraphLayout } from 'spacegraphjs/layout'`  | `import { layout } from '@spacegraphjs/composition'`           |
| `import { Levels, LevelConfig } from 'spacegraphjs/levels'`      | `import { levels, Levels } from '@spacegraphjs/composition'`   |
| `import { CAMERA_MOTION_VERBS } from 'spacegraphjs/motion'`      | `import { motion } from '@spacegraphjs/composition'`           |
| `import { Navigation, Trail } from 'spacegraphjs/navigation'`    | `import { navigation } from '@spacegraphjs/composition'`       |
| `import { Representations } from 'spacegraphjs/representations'` | `import { representations } from '@spacegraphjs/composition'`  |
| `import { ZoomBands } from 'spacegraphjs/zoom'`                  | `import { zoom } from '@spacegraphjs/composition'`             |
| `import { depthTreatment } from 'spacegraphjs/depth'`            | `import { depth } from '@spacegraphjs/composition'`            |
| `import { GraphHistory } from '@spacegraphjs/kernel'`            | `import { GraphHistory } from '@spacegraphjs/composition'`     |
| `import { defaultTokens } from '@spacegraphjs/shared'`           | `import { defaultTokens } from '@spacegraphjs/composition'`    |
| `import type { RenderModel } from '@spacegraphjs/renderer'`      | `import type { RenderModel } from '@spacegraphjs/composition'` |

### Namespace Usage

The kernel and shared packages are exported as namespaces to avoid naming conflicts:

```typescript
// Before
import { GraphHistory, diffKernels } from '@spacegraphjs/kernel';
import { defaultTokens, matchShortcut } from '@spacegraphjs/shared';

// After
import * as Kernel from '@spacegraphjs/composition';
import * as Shared from '@spacegraphjs/composition';

Kernel.GraphHistory;
Kernel.diffKernels;
Shared.defaultTokens;
Shared.matchShortcut;
```

### Direct Exports for Convenience

Common kernel and shared exports are also available directly:

```typescript
// Both work
import { GraphHistory } from '@spacegraphjs/composition';
import * as Kernel from '@spacegraphjs/composition';
Kernel.GraphHistory;
```

## Demo Refactoring Example

The main demo host (`app/demo/src/main.ts`) has been refactored to use `@spacegraphjs/composition`:

```typescript
// Before
import { AccessibilityLayer } from 'spacegraphjs/a11y';
import type { DepthMode } from 'spacegraphjs/depth';
import { Navigation } from 'spacegraphjs/navigation';
import { ScopedOverlay, extractSubgraph } from 'spacegraphjs/overlays';
import { computeFocusOverlay } from '@spacegraphjs/overlays';

// After
import { a11y, control, layout, levels, motion, navigation, representations, zoom } from '@spacegraphjs/composition';
import type { RenderTheme, RenderModel } from '@spacegraphjs/composition';
import { extractSubgraph } from 'spacegraphjs/overlays';
import { computeFocusOverlay } from 'spacegraphjs/overlays';

// Usage
const mirror = new a11y.AccessibilityLayer(...);
const controller = new control.GraphController(...);
const layout = layout.Strategies.layoutGraph(...);
const treatment = depth.depthTreatment(context.depth);
```

## What's Not Included

The following packages are NOT re-exported by composition and must be imported directly:

- `@spacegraphjs/adapter` — Model adapter for host-specific vocabularies
- `@spacegraphjs/renderer` — Renderer implementations (SVG, Cytoscape, SpaceGraph)
- `@spacegraphjs/overlays` — Overlay components (ScopedOverlay, GraphPopover, etc.)
- `@spacegraphjs/trace`, `@spacegraphjs/agent`, `@spacegraphjs/workflow`, `@spacegraphjs/filesystem`, `@spacegraphjs/data`, `@spacegraphjs/source` — Domain packages

## Versioning

`@spacegraphjs/composition` follows the monorepo version (currently `1.0.0`). It is published as part of the SpaceGraphJS release workflow.

## License

MIT
