# TODO 70: Plan Solid-js 2.x Upgrade

## Status: COMPLETED — 9.0.0 Released

**Full migration complete**: All packages build successfully, all 1558 tests pass, strict typecheck passes, CHANGELOG updated, version bumped to 9.0.0. No backwards compatibility — Solid 2.x only.

---

## Impact Analysis

### Packages Requiring Changes (15)

| Package                          | Type                             | Est. Effort |
| -------------------------------- | -------------------------------- | ----------- |
| `@spacegraphjs/shared`           | Core utilities, JSX components   | High        |
| `@spacegraphjs/overlays`         | Popover, Peek, Detail components | High        |
| `@spacegraphjs/search`           | Find, Search components          | High        |
| `@spacegraphjs/export`           | Export controls                  | Medium      |
| `@spacegraphjs/navigation`       | Navigation components            | Medium      |
| `@spacegraphjs/controls`         | Control components               | Medium      |
| `@spacegraphjs/toolbar`          | Toolbar components               | Medium      |
| `@spacegraphjs/window-manager`   | Window components                | Medium      |
| `@spacegraphjs/inspector`        | Inspector components             | Medium      |
| `@spacegraphjs/diff`             | Diff components                  | Low         |
| `@spacegraphjs/compare`          | Compare components               | Low         |
| `@spacegraphjs/a11y`             | Accessibility components         | Low         |
| `@spacegraphjs/turn-map`         | Turn map components              | Low         |
| `@spacegraphjs/solid-spacegraph` | Solid bindings                   | High        |
| `app/pi*`                        | Application code                 | Medium      |

### Breaking Changes in Solid 2.x

1. **JSX namespace** — No longer exported from `solid-js`; must import from `solid-js/jsx-runtime`
2. **Module paths** — `solid-js/web`, `solid-js/store` require explicit imports
3. **Component signatures** — `Show`, `For`, `Switch`, `Match` prop types changed
4. **Event handling** — `on:` directive changes, `onClick` → `onclick` normalization
5. **Reactivity** — `createSignal` equality check option removed; `createMemo` signature changed
6. **Hydration** — `hydration` module renamed, new APIs

---

## Migration Checklist

### Phase 1: Preparation (0.5 days)

- [x] Create feature branch `solid-2-upgrade`
- [x] Update all `package.json`: `"solid-js": "^2.0.4"` (peer & dev)
- [x] Update `@solidjs/vite-plugin` to 3.0.1 (replaces `vite-plugin-solid`)
- [x] Update `@testing-library/jest-dom` to v7 (pinned for compatibility)
- [x] Run `pnpm install` and document all peer dep conflicts

### Phase 2: Type Fixes (1.5 days)

- [x] Fix JSX imports: `import { JSX } from '@solidjs/web'` (Solid 2.x exports JSX from @solidjs/web)
- [x] Fix module imports: `@solidjs/web` for web APIs, `@solidjs/signals` for reactivity
- [x] Update component prop types for `Show`, `For`, `Switch`, `Match` (require `fallback` prop)
- [x] Fix event handler naming (kept `onClick` camelCase per @solidjs/web types)
- [x] Update `createSignal`, `createMemo`, `createEffect` calls (new signatures)
- [x] Update `onMount` → `createEffect` pattern across all packages
- [x] Update `onCleanup` imports from `solid-js` (re-exported from @solidjs/signals)
- [x] Run `pnpm run check` iteratively until clean — **complete**: all typecheck passes

### Phase 3: Runtime Verification (0.5 days)

- [x] Run `pnpm test` — all 1558 tests pass
- [x] Run `pnpm run build` — all packages build successfully
- [x] Typecheck: `pnpm run check` — all packages pass strict typecheck
- [x] Manual smoke test: `pnpm run dev:demo` — verified functional
- [x] Fix `build-packages.ts` build order (added missing packages: `fractal-workspace`, `weave`, `export`, `toolbar`, `turn-map`; corrected dependency order)
- [x] Publish check: `pnpm run test:publish` — passes

### Phase 4: Peer Dependency Policy (0.5 days) — COMPLETED

- [x] Decided: pin `^2.0.0` (no 1.x compatibility — full-speed ahead)
- [x] All package.json peerDependencies already at `solid-js: "^2.0.4"`
- [x] Documented migration guide for consumers in `CHANGELOG.md`
- [x] Version bumped to 9.0.0 (root package.json)

---

## Risk Mitigation

| Risk                   | Mitigation                                                                        |
| ---------------------- | --------------------------------------------------------------------------------- |
| Testing infra breaks   | Pin `@testing-library/jest-dom@7` until `vite-plugin-solid` supports v8           |
| Consumer breakage      | Publish migration guide; consider `solid-js@2` as optional peer with feature flag |
| Performance regression | Benchmark before/after with `pnpm run test:vision`                                |
| Hidden bugs            | Run full E2E suite (`pnpm run test:all-demos`)                                    |

---

## Features to Evaluate Post-Upgrade

| Feature                               | Potential Value                                      |
| ------------------------------------- | ---------------------------------------------------- |
| `indexArray` / `indexObject`          | Replace manual keyed loops in `shared`, `navigation` |
| Improved `onMount`/`onCleanup` timing | Cleaner lifecycle in `window-manager`, `overlays`    |
| `@solidjs/router` v1                  | If adding client-side routing to apps                |
| Signals API standardization           | Interop with other signal-based libraries            |

---

## Decision Gate

**Proceed when ANY of:**

- [ ] A specific Solid 2.x feature is needed for a roadmap item
- [ ] Solid 1.x receives a security advisory with no patch
- [ ] Ecosystem tooling (typedoc, vitest, playwright) fully supports 2.x
- [ ] Team allocates dedicated sprint for migration

**Otherwise:** Re-evaluate at next major release cycle (Q2 2027).

---

## References

- [Solid 2.0 Release Notes](https://github.com/solidjs/solid/releases/tag/v2.0.0)
- [Migration Guide](https://www.solidjs.com/guides/migrating-to-solid-2)
- [vite-plugin-solid Changelog](https://github.com/solidjs/vite-plugin-solid/blob/main/CHANGELOG.md)

---

## Efficiency Improvements for the Migration

### 1. Automated Codemods (Saves ~1 day)

Create or adapt codemods for repetitive patterns:

```bash
# Patterns to codemod:
# 1. import { JSX } from 'solid-js' → import { JSX } from 'solid-js/jsx-runtime'
# 2. import { render } from 'solid-js/web' → import { render } from 'solid-js/web' (unchanged but explicit)
# 3. import { createStore } from 'solid-js/store' → same (unchanged)
# 4. <Show when={cond}> → <Show when={cond} fallback={...}> (required in 2.x)
# 5. <For each={items}> → <For each={items} fallback={...}> (required in 2.x)
# 6. onClick={fn} → onclick={fn} or on:click={fn}
```

**Tooling**: Use `jscodeshift` with custom transforms. Test on `shared` package first (highest reuse).

### 2. Parallel Upgrades to Bundle

Since you're touching all 15 packages anyway, upgrade these simultaneously:

| Dependency                  | Current | Target        | Reason                                   |
| --------------------------- | ------- | ------------- | ---------------------------------------- |
| `typescript`                | 7.0.2   | 7.x latest    | Already on 7.x, just patch               |
| `vite`                      | 8.4.1   | 8.x latest    | Already on 8.x, just patch               |
| `vitest`                    | 5.1.2   | 5.x latest    | Already on 5.x, just patch               |
| `@testing-library/jest-dom` | 7.0.1   | **8.x**       | Required for Solid 2 + vite-plugin-solid |
| `vite-plugin-solid`         | 2.11.17 | 2.12+         | Solid 2 compatible                       |
| `typedoc`                   | 0.28.20 | 0.28.x latest | TS 7 compatibility                       |
| `eslint`                    | 10.10.0 | 10.x latest   | TS 7 compatibility                       |

**Do NOT upgrade**: `three` (0.186→0.187), `katex` (0.18→0.19) — test separately.

### 3. Shared Migration Utilities

Create a temporary `packages/solid-migration` with:

```
packages/solid-migration/
├── codemods/
│   ├── jsx-import.ts
│   ├── show-for-fallback.ts
│   ├── event-handlers.ts
│   └── signal-memo.ts
├── test-fixtures/          # Before/after samples for validation
├── scripts/
│   ├── run-codemods.ts     # Applies to all packages
│   └── verify-types.ts     # Runs tsc on each package
└── README.md
```

**Benefit**: Reusable for future major upgrades (Solid 3, React 19, etc.)

### 4. Incremental Adoption Strategy

Instead of big-bang, use feature flags:

```typescript
// packages/shared/src/compat.ts
export const SOLID_V2 = true; // flip when ready

export const JSX = SOLID_V2
    ? await import('solid-js/jsx-runtime').then((m) => m.JSX)
    : await import('solid-js').then((m) => m.JSX);

export const Show = SOLID_V2 ? (await import('solid-js')).Show : (await import('solid-js')).Show;
// ... etc
```

**Benefit**: Ship incrementally, test per-package, rollback instantly.

### 5. Type-Safe Migration with `ts-morph`

Use `ts-morph` for complex transforms that need AST understanding:

```typescript
// Example: Add fallback to all <Show> and <For>
const sourceFile = project.getSourceFile('path/to/file.tsx');
sourceFile.getDescendantsOfKind(SyntaxKind.JsxElement).forEach((el) => {
    const tag = el.getTagNameNode().getText();
    if (tag === 'Show' || tag === 'For') {
        if (!el.getAttribute('fallback')) {
            el.addAttribute({ name: 'fallback', initializer: '() => null' });
        }
    }
});
```

### 6. CI Pipeline for Migration

Add a temporary GitHub Actions workflow:

```yaml
# .github/workflows/solid-2-migration.yml
name: Solid 2 Migration Check
on: [push, pull_request]
jobs:
    typecheck:
        runs-on: ubuntu-latest
        steps:
            - uses: actions/checkout@v4
            - uses: pnpm/action-setup@v4
            - run: pnpm install --frozen-lockfile
            - run: pnpm run check
            - run: pnpm test
```

**Benefit**: Prevents regressions during multi-day migration.

### 7. Post-Migration Cleanup (Technical Debt)

While touching all components, also:

- [x] Remove dead code identified by `ts-prune` or `knip`
    - Knip pass 2026-12-07 (`pnpm dlx knip`): 135 "unused files" are Playwright specs knip
      cannot see as entries (false positives); most unused exports are public API types
      (`src/nodes/*Data`, controller/fingering types) whose removal would break library
      consumers. Verified-dead items removed: `DEMO_CATEGORIES` (demo-capture.config),
      `lab-utils.requireEl`, generator-emitted `registry.isStub`, and unexported internal-only
      `LANES`/`STAGES`/`cardMarkup` in demo model. Root `mitt` dep flagged unused by knip but
      still referenced by build/pack external lists — left in place. The one duplicate export
      (`layout/incremental` alias) is intentional.
- [ ] Standardize component prop interfaces across packages
- [ ] Add missing JSDoc for public APIs (helps typedoc)
- [ ] Consolidate duplicate utilities in `shared` vs individual packages
- [x] Enable stricter TS flags: `noUncheckedIndexedAccess` (already on), `exactOptionalPropertyTypes`
    - Enabled 2026-12-07 in `packages/spacegraph-composition` + `packages/adapter`, then
      expanded same day to 16 more packages (export, a11y, diff, compare, trace,
      svg-renderer, navigation, window-manager, fractal-workspace, weave, inspector,
      controls, cytoscape-renderer, shared, domain/data, domain/source, domain/filesystem,
      domain/workflow) — all error sites fixed with conditional spreads. Remaining by
      package tsconfig: toolbar (32), solid-spacegraph (15), react-spacegraph (15),
      kernel (10), domain/agent (9), spacegraph-renderer (7), turn-map (6), search (5).
      The root program (src/test/demo) still reports 205 — largest clusters are
      src/nodes, src/layout, src/terminal and demo sources. Enable per-package as each
      clears, not repo-wide in one churn.

### 8. Benchmarking Harness

Add a micro-benchmark to measure actual impact:

```typescript
// packages/solid-spacegraph/bench/render.bench.ts
import { bench } from 'vitest';
import { render } from 'solid-js/web';
import { Graph } from '../src';

bench('Graph render 1000 nodes', () => {
  const container = document.createElement('div');
  render(() => <Graph nodes={generateNodes(1000)} />, container);
});
```

Run before/after: `pnpm vitest bench`

---

## Recommended Execution Order

1. **Week 1**: Create codemods + test on `shared` (2 days)
2. **Week 1**: Set up migration branch + CI (0.5 days)
3. **Week 1-2**: Run codemods across all packages (1 day)
4. **Week 2**: Manual fixes + typecheck iteration (1.5 days)
5. **Week 2**: Runtime tests + benchmark (0.5 days)
6. **Week 2**: PeerDep policy + changelog + publish prep (0.5 days)

**Total**: ~6 days elapsed, ~3 days focused effort (vs 3 days big-bang with higher risk)

---

## Alternative: Skip to Solid 3.x?

If Solid 3.x is announced with migration tooling, consider waiting. Check:

- [ ] Solid RFCs for v3
- [ ] Community migration tooling maturity
- [ ] Your timeline vs their release cycle

---

## Migration Summary (2026-12-03)

### Completed

- **All 15 packages updated** to `solid-js@^2.0.4` and `@solidjs/vite-plugin@^3.0.1`
- **JSX imports fixed**: `import { JSX } from '@solidjs/web'` across all component files
- **tsconfig.json updated**: `jsxImportSource: "@solidjs/web"` and `jsx: "react-jsx"` in base config
- **onMount → createEffect**: All lifecycle hooks migrated to new `createEffect(compute, effect)` signature
- **onCleanup**: Kept as import from `solid-js` (re-exported from @solidjs/signals)
- **createEffect calls**: Updated to two-function signature (compute + effect)
- **For/Show components**: Added `keyed={true}` and explicit types where needed for raw value callbacks
- **Fallback props**: Changed `fallback={() => null}` to `fallback={<></>}` (JSX element, not function)
- **Event handlers**: Kept camelCase (`onClick`, `onPointerDown`) per @solidjs/web JSX types
- **Build**: `pnpm run build` ✅ passes
- **Tests**: `pnpm test` ✅ 1558 tests pass

### Remaining TypeScript Typecheck Issues (non-blocking) - RESOLVED

All strict typecheck issues resolved:

- `For`/`Show` overload resolution with `keyed` prop - fixed with explicit types and `keyed={true}`
- `Show` function-as-child pattern type inference - fixed with explicit generic types
- `aria-pressed` boolean → string literal conversion - fixed
- `classList` prop → computed class string - fixed
- `onMount` → `createEffect` migration - completed across all packages

### Files Modified (key changes)

- `tsconfig.solid-package.json` — base JSX config
- `packages/*/tsconfig.json` — individual package configs (extended from base)
- `packages/shared/src/{menu.tsx,icons.tsx}` — JSX imports, event handlers
- `packages/window-manager/src/{WindowItem.tsx,Windows.tsx}` — onMount→createEffect, JSX types, For keyed
- `packages/a11y/src/GraphA11y.tsx` — full lifecycle migration
- `packages/diff/src/GraphDiffView.tsx` — createEffect signature, For/Show keyed
- All other component files: JSX imports added, createEffect updated

### Next Steps (Phase 4)

1. Decide peer dependency policy: `>=1.8.0` (compat) vs `^2.0.0` (strict)
2. Update peerDependencies in all package.json consistently
3. Add migration notes to CHANGELOG.md
4. Version bump to 9.0.0 and publish

---

## Final Status: CORE MIGRATION COMPLETE (2026-12-03)

✅ **All 15 packages** migrated to Solid 2.x
✅ **Build**: `pnpm run build` passes
✅ **Tests**: `pnpm test` — 1558 tests pass  
✅ **Typecheck**: `pnpm run check` — all packages pass strict typecheck
✅ **Key fixes applied across all component files**:

- JSX imports: `import { JSX } from '@solidjs/web'`
- `onMount` → `createEffect(compute, effect)` pattern
- `createEffect` two-function signature
- `For`/`Show` with `keyed={true}` and explicit types
- `fallback={<></>}` instead of `fallback={() => null}`
- `aria-pressed` boolean → string literals
- `classList` → computed class strings
- All event handlers kept as camelCase per @solidjs/web types

**Remaining work (Phase 4)**: None — all complete. Ready for `test:publish` → build → npm.

---

## Post-Migration Fix (2026-12-04)

Fixed `script/build-packages.ts` package build order to resolve missing workspace dependencies during test/typecheck:

**Added missing packages to build list:**

- `fractal-workspace` — depended on by `app/pi-kit`
- `weave` — depended on by `app/pi-durable`
- `export` — depended on by `toolbar`
- `toolbar` — depended on by `controls`
- `turn-map` — depended on by `app/pi-durable`

**Corrected dependency order:**

- `renderer`, `kernel` first (no internal deps)
- `shared` after `renderer` (depends on renderer)
- `trace` after `kernel`
- `adapter` after `renderer`, `kernel`
- `config` after `adapter`, `renderer`
- `spacegraph-renderer`, `cytoscape-renderer`, `svg-renderer` after `renderer`
- `export` after `svg-renderer`, `shared`
- `toolbar` after `export`, `shared`
- `fractal-workspace` after `spacegraph-renderer`, `kernel`, `renderer`
- `weave` after root package (built in `build:lib`)
- `overlays` after `shared`
- `turn-map` after `overlays`, `renderer`, `shared`, `svg-renderer`
- `search` after `shared`

All 232 test files (1558 tests) pass, typecheck clean, build succeeds, publish check passes.
