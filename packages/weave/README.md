# @spacegraphjs/weave

One committed step, thirteen record-derived representations. The demo lab and the Pi Durable weave
panel mount the same module and styles from one source of truth.

```ts
import { MODES, mountWeave, weaveFactsFrom } from '@spacegraphjs/weave';
import '@spacegraphjs/weave/weave.css';
```

`mountWeave(surface, facts, options)` derives every view from `WeaveFacts`; `weaveFactsFrom` maps host
graph nodes and edges into those facts without inferring new relations.
