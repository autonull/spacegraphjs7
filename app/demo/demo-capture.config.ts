// Demo membership, categories and tuning targets come from the generated catalogue
// (src/registry.ts, src/demo-meta.ts). The capture gates that used to live here had no
// reader (scripts/tune.ts carries its own tuning config) and were deleted rather than
// kept as a second, misleading source of truth.

import { CATEGORIES, DEMOS } from './src/registry';

export const DEMO_CATEGORIES = CATEGORIES;

export const TARGET_DEMOS_FOR_TUNING: readonly string[] = DEMOS.filter((demo) => demo.tune).map(
    (demo) => demo.id,
);
