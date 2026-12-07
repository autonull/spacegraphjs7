# Demo Integration Tests

This directory contains automated tests for all demos to ensure system integrity.

## Test Types

### 1. Error Detection (`demo-errors.spec.ts`)

- Automatically discovers all demos
- Loads each demo
- Monitors console for errors
- Fails if any console errors detected
- Catches issues BEFORE manual testing

### 2. Bulk capture (`demo-capture.spec.ts`)

- Captures every HTML demo, showcase module and gallery capability with a `ReportGroup` JSON
  manifest beside the PNGs (including the delta-animation mid-flight setup and a >1KB/frame assert)
- Stores screenshots under `docs/screenshots/demo-capture/` (generated, gitignored)

## Explorer captures (`explorer-captures.spec.ts`)

One fast, headless run drives every explorer control axis through `window.__explorer` and writes
labelled key-point frames plus `captures.json` (state, node counts, hashes, duplicates, notes) to
`docs/screenshots/explorer/`. The capture layer lives in `demo-harness.ts`; a shot is pure data (`set` values,
presets, comparison, theme, selection, timed captures). Shape shots are derived from the declared
`shape` axis at boot — `by-kind` renders several shapes in one graph, and diamond/hexagon/pill/
triangle/star use the SVG renderer's `data.visualShape` channel. No browser rebuild, no fixed
sleeps, one reused page (~16s).

```bash
pnpm run test:explorer-captures         # curated key-point captures
SG_EXPLORER_CAPTURES_DIR=/tmp/explorer-captures pnpm run test:explorer-captures # choose the output directory
SG_EXPLORER_CAPTURES_FULL=1 pnpm run test:explorer-captures # add the per-axis sweep and WebGL showcase
```

Both the sweep and the shape shots derive values from the declared `[data-axis][data-value]`
controls, so they track new axes without test edits. `sweep.json` reports `noOp` frames identical
to the baseline; `showcase/` captures the WebGL `node-shape`, `node-group` and
`system-architecture` demos (the eight meshes behind the contract's box/circle mapping).

## Inner-node layouts (`inner-layout.spec.ts`)

`pnpm run test:inner-layout` drives the `inner-layout` showcase demo, whose `GroupNode` container
holds nine children declaring `data.parent`. It switches grid/column/row modes through
`window.__innerLayoutDemo`, asserts the child-position signatures (columns × rows) are distinct,
and captures one frame per mode plus a JSON manifest in `docs/screenshots/inner-layout/`.

```bash
pnpm run test:inner-layout
SG_INNER_LAYOUT_DIR=/tmp/inner pnpm run test:inner-layout
```

## Full-scope demo capture (`demo-capture.spec.ts`)

`pnpm run test:demo-capture` discovers every demo from `app/demo/src/registry.ts` — every
standalone HTML page, every showcase module and all `window.__demo` capabilities — captures one
frame each at mirrored demo paths under `docs/screenshots/demo-capture/` (`html/<category>/<id>.png`,
`demos/<category>/<id>.png`, `capabilities/<id>.png`) and writes a JSON manifest per surface
(`html.json`, `showcase.json`, `capabilities.json`) recording title, errors, bytes and timing.
There is no HTML report: the PNGs are the artifact. Failures are recorded per entry, not fatal.

```bash
pnpm run test:demo-capture                          # all surfaces
SG_DEMO_CAPTURES_FILTER=mermaid pnpm run test:demo-capture # iterate on one surface
SG_DEMO_CAPTURES_DIR=/tmp/demo-capture pnpm run test:demo-capture
```

Both screenshot specs and `demo-errors.spec.ts` import the same registry, so adding a demo to a
category folder automatically adds it to every test and capture. Regenerate the registry with
`pnpm exec tsx script/generate-demo-registry.ts` after adding or recategorizing a demo. The older
`demo-verification.spec.ts`, five overlapping `verification/capture_*.ts` scripts and five
overlapping or self-writing specs were retired; see TODO8.md §6 for the reasons and surviving gates.
`pnpm run verify` now uses the single parameterized `verification/capture.ts`, which boots
entries through the same demo harness (`test/e2e/demo-harness.ts`).

## Further development

Run the whole visual gate with `pnpm run verify:visual`. Each suite writes under `docs/screenshots/`,
outside Playwright's `test-results/` output directory, so reports survive later runs.

To add a demo:

1. Put the module in `app/demo/demos/<category>/` or the page in `app/demo/html/<category>/`.
2. Regenerate the registry (`pnpm exec tsx script/generate-demo-registry.ts`) — every test discovers demos from it.
3. Run `pnpm run check:demos`, then `pnpm run verify:visual`.
   `SG_DEMO_CAPTURES_FILTER=<name>` limits the capture to one demo while iterating.

## Usage

```bash
# Run error detection on all demos
pnpm run test:demo-errors

# Bulk-capture all demos (mirrored PNGs + JSON manifests)
pnpm run test:demo-capture

# Run both
pnpm run test:all-demos
```

## Output

- **Screenshots**: `docs/screenshots/demo-capture/` (generated, gitignored — not committed)
- **Curated gallery**: `docs/screenshots/` (tracked; includes the Pi flagship captures)
- **Error Reports**: Console output with detailed error messages
- **CI/CD**: Tests run automatically on PR checks

## Benefits

✅ **Zero Silent Failures**: All console errors caught automatically
✅ **Visual Verification**: Screenshots confirm correct rendering
✅ **Pre-commit Safety**: Run before committing
✅ **CI/CD Integration**: Automated testing on every push
✅ **Regression Detection**: Catch breaking changes early

## Demo Coverage

Driven by `app/demo/src/registry.ts`:

- **41 HTML demos** in `app/demo/html/{core,interaction,layout,rendering,plugins,smoke}/`
- **45 showcase modules** in `app/demo/demos/{core,interaction,layout,rendering,plugins,smoke}/`
- **39 host capabilities** in `app/demo/src/gallery.ts`, run through `window.__demo`

**Total: 125 demo surfaces automatically tested.** `smoke` demos (empty, single-node, debug,
verification*, hardening, benchmark, …) are grouped separately from capability demos.
