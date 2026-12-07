# TODO62 — View mode catalogue

> Status: landed (2026-12-01) — the slice after the P1.3 per-part line views. The goal is not one layout. Every projection the host can draw is a
> named **mode** in one catalogue, including the rows/column/lane experiments
> that were discarded as defaults. A **heuristic** chooses a default from
> context; the user can apply any mode. No mode is deleted because a default
> did not win.

## 0. Outcome

- `viewModes()` returns every mode: view projections, scene layouts, per-part
  projections, console profiles, fidelity bands and weave representations.
- `applyMode(id)` applies any catalogue entry. View/layout modes set the scene;
  part modes modify the current selection/group; profile/lod modes open the
  line band; weave modes open the lab surface.
- `heuristicMode()` returns a registered mode from context. It is a default,
  not a gate: every other mode stays reachable.
- The discarded `column` and `lanes` layouts are selectable modes, marked
  experimental. `grid` rows, `radial`, `timeline`, every view, every console
  profile/band and every weave mode remain available.
- `mode <id>` in the lens applies one mode; completions list the catalogue.
- A test proves every catalogue id is applyable and reflected in host state.

## 1. Invariants

1. **One catalogue.** Modes are declared once; no second registry or picker.
2. **Compose, do not replace.** A mode changes one projection layer; the
   fold, selection and composer stay.
3. **Heuristics pick defaults.** A heuristic never makes another mode
   unreachable.
4. **No deletion.** An experimental mode stays selectable even when it is not
   the default.
5. **State is observable.** `address()`/`modeState()` shows the applied layers.
6. **No new renderer or durable kind.** Profiles, layouts, LOD and weave are
   existing projections.

## 2. Design methodology — mode-specific application

The enforced methodology is `TODO59.md` §13. In this slice it means:

- **No arbitrary caps.** A mode may be rough, but it must not invent a
  turn-only rule, a three-item limit or a kind allowlist. If a mode needs a
  viewport bound, that bound is user-visible and adjustable.
- **Support all views.** The catalogue is the answer. Rows, column, lanes,
  radial, timeline, graph, transcript, part lines/expanded, profiles, LOD and
  weave all appear. The heuristic chooses a default; the user overrides.
- **No deletion because a default lost.** Column and lanes are experimental,
  labelled, and still selectable. They are not removed from the catalogue.
- **Per-part.** `part:lines` and `part:expanded` are modes over the current
  target; they do not set a global graph/terminal mode.
- **Alternate projection, not decoration.** `part:lines` remains the
  replacement view from P1.3; `part:expanded` restores it.
- **Legibility before promotion.** An experimental layout is not the default
  until it is legible. The heuristic may point at it for density, but the user
  can leave it.

## 3. Current state (fresh-session handoff)

- Last commit: `2d939ce feat(pi-durable): view any committed part as compact
lines`. The earlier `938e070` turn-fragment attempt is superseded.
- Landed: P0.1 vector zoom spine (`6847c72`), P0.2 empty overlay (`dcf3557`),
  P1.3 per-part line views (`2d939ce`).
- Reverted, not shipped: rows/column/lane default experiments. No layout code
  for them is in the tree. `TODO61.md` §5 records why. This plan re-adds them
  as catalogue modes.
- Known failures at `2d939ce` (not caused by these slices): two
  `tests/reading.spec.ts` click timeouts and one `tests/zoom-lod.spec.ts` hover
  timeout. P0.3/P0.4 own the header overlap and hover hit target.
- Tree: only `TODO23.md` is modified (unrelated); all slice files are clean.

## 4. Mode catalogue

IDs are stable strings; prefixes select the layer:

```
view:<VIEW_NAMES>                 graph, tasks, timeline, diff, trace, docs, transcript
layout:<LAYOUT_NAMES>             grid, radial, timeline, column, lanes
part:lines | part:expanded        per-target compact lines / restore
profile:<TERMINAL_PROFILES.id>    e.g. logs, fractal
lod:<TERMINAL_LOD_BANDS>          dot, glyph, card, detail
weave:<WEAVE_MODES>               the 13 lab representations
```

- Every entry has `{ id, label, scope, experimental? }`.
- `applyMode(id)`:
    - `view:` → `setView(name)`.
    - `layout:` → `setView('graph')` then `setLayout(name)`, so the layout is the
      projection the user sees.
    - `part:lines` → `viewSelection()`; `part:expanded` → unview the view that
      covers the selection/focus.
    - `profile:`/`lod:` → `setView('transcript')` then
      `setConsoleProfile(id)`/`consoleLOD(id)`.
    - `weave:` → `enableLabs()`, `toggleWeave(true)`, `setWeaveMode(index)`.
      Each mode sets the layer it owns and leaves the fold, selection and composer
      unchanged.
- `modeState()` returns the applied layers: `{ view, layout, profile, lod,
weave, parts }`; it does not collapse them to one name.
- `heuristicMode()` is a pure function in `src/modes.ts`:
    - transcript view → `view:transcript`.
    - line selection → `part:lines`.
    - focused task/group with a line view → `part:expanded`.
    - many nodes and no selection → `layout:column` (experimental default).
    - otherwise `view:graph`.
      The heuristic returns a catalogue id; it never hides a mode.

## 5. Slice

1. `src/modes.ts`: `ViewMode`, `VIEW_MODES`, `heuristicMode`; import
   `VIEW_NAMES`, `LAYOUT_NAMES`, `TERMINAL_PROFILES`, `TERMINAL_LOD_BANDS`,
   `WEAVE_MODES`. No renderer.
2. `src/lens.ts`: restore `column` and `lanes` in `LayoutName`/`LAYOUT_NAMES`;
   add `mode <id>` parsing and completions.
3. `src/host.ts`:
    - `flowPositions` takes `FlowPack = 'rows' | 'column' | 'lanes'`; add the
      column and lane packs. `#layout` passes the pack from `#layoutName`; the
      lane value comes from `node.data.turn` when present.
    - `LAYOUT_STRATEGIES` adds `column: 'grid'`, `lanes: 'tree'`.
    - `viewModes`, `applyMode`, `modeState`, `heuristicMode`; `part:expanded`
      resolves the covering view from the console selection or graph focus.
    - The column/lane modes are experimental: do not change the heuristic
      default beyond the documented density case; do not force a fit that makes
      them unreadable (the user can zoom).
4. `src/client.ts`: `mode <id>` in the lens; `mode` completions; announce the
   applied mode. No new picker.
5. `tests/modes.spec.ts`: catalogue completeness, every id applyable, state
   reflected, heuristic returns a listed id, part modes apply, column/lanes
   reachable, no page errors.
6. `TODO59.md` progress: P1.4 landed.

## 6. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/modes.spec.ts`, `tests/views.spec.ts`, `tests/grow.spec.ts`,
  `tests/vector-zoom.spec.ts`
- `check:plan-status`, `check:paths`
- Known `reading`/`zoom-lod` failures stay documented; do not claim them fixed.

## 7. Non-goals

- No polished visual for every experimental layout in this slice.
- No new renderer, store, durable kind, schema field or op shape.
- No automatic mode switch without an explicit heuristic call.
- No removal of an existing view, layout, profile, band or weave mode.
- No URL persistence for part modes or the catalogue yet.

## 8. Progress

- **2026-12-01 (opened):** one catalogue, heuristic defaults, every mode
  reachable, including the discarded rows/column/lanes. Current state and the
  next executable steps are above; the code slice has not started.
- **2026-12-01 (landed):** `src/modes.ts` declares 37 ids once (7 views, 5
  layouts, 2 part projections, 6 console profiles, 4 fidelity bands, 13 weave
  representations) with `VIEW_MODE_IDS`, `modeCompletions` and the pure
  `heuristicMode`. `layout:column` and `layout:lanes` are experimental entries,
  not deletions: `flowPositions` takes a pack and `#layout` supplies the lane
  from `node.data.turn`; `LAYOUT_STRATEGIES` covers both. `lens.ts` parses
  `mode <id>` and lists the verb; `host.lens` applies it. Host hooks
  `viewModes`/`applyMode`/`modeState`/`heuristicMode` expose the catalogue and
  its applied layers; `toggleWeave(true)` is idempotent so a weave mode can be
  applied directly. `client.ts` completes catalogue ids after `mode`. Each mode
  changes one layer and leaves the fold, selection and composer unchanged.
- **Proof:** `tsc --noEmit`, 168 unit tests, `tests/modes.spec.ts` (3 E2E),
  `views`/`lens`/`grow`/`vector-zoom` E2E (11 total), `check:plan-status` and
  `check:paths`. The two `reading` click timeouts and one `zoom-lod` hover
  timeout documented in §3 still predate this slice; P0.3/P0.4 own them.
- **Next executable work:** P0.3 console density in `TODO59.md` §7 (first line
  at the top, tail follow, header/selection, full-width text, inline tokens;
  no 1.55 list spacing), then P0.4 narrow/a11y. P1.1/P1.2 and P2+ still need
  their own plans. Deliberate non-goals left open: no polished visuals for the
  experimental layouts, no URL persistence for part modes or the catalogue,
  and no automatic mode switch without an explicit heuristic call.
