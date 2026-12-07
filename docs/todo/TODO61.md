# TODO61 — Per-part line views (revised)

> Status: revised (2026-12-01). The first attempt added up to three turn cards
> beside the graph. That was a cap and a turn-only rule. This revision makes a
> line view a **general alternate projection**: any committed node set can replace
> its nodes with one compact, scrollable line card in the same scene. Multiple
> views coexist, the rest of the scene stays graph nodes, and the user chooses
> which parts are lines. No global graph/terminal mode.

## 0. Outcome

- `viewLines(ids)` turns any committed node set into one line view. The member
  nodes leave the current projection; the view card takes their place.
- `viewRange(startID, endID)` does the same for a committed line range.
- A view shows **all** member lines in a compact scrollable body; there is no
  content cap and no turn-only restriction.
- Multiple views coexist. Only the chosen parts change; everything else stays as
  graph nodes. The scene is mixed by default, not one global layout.
- One view per distinct node set. A new overlapping target replaces the old
  view for the shared nodes, so a node is never projected twice.
- `Unfold` on the view restores the exact member nodes and edges. The one
  selection and composer are unchanged.
- View text comes from the same committed nodes; no second line model, store or
  durable kind.
- `z` views the current console selection or graph focus group. The `console-fragments`
  capture shows two chosen parts as lines among graph nodes.

## 1. Invariants

1. **Replacement, not decoration.** Member nodes leave the current projection;
   the view card sits in their place. A view is an alternate view, not an extra
   card on top.
2. **Any target.** Every committed node kind and any node set qualify. No cap,
   no turn-only rule, no kind allowlist.
3. **One source.** Lines come from the committed kernel nodes and the console
   lines; no new kernel op, schema field or store.
4. **Reversible.** Unfold restores the same nodes and edges; overlapping
   targets replace only the shared view.
5. **One selection and one composer.** A view never becomes an editable
   transcript or a second composer.
6. **User choice per part.** The scene is a mix of graph projections and line
   views; no mode picker, no default global layout.
7. **Compact by viewport.** The card has a bounded viewport and scrolls. The
   content is not capped.

## 2. Slice

- `src/host.ts`: `#views` view state; `viewLines`, `viewRange`, `viewSelection`,
  `unview`, `views`; `#foldViews` removes member nodes, adds one line card,
  reroutes and dedupes external edges; `#nodeLine`/`#lineViewHTML`; a DOM
  `Unfold` action. Remove the turn-only `consoleEmbed`/`consoleFragments` path.
- `src/client.ts`: `z` views the current selection/focus group; announce.
- `src/console-shots.ts` + `src/shots.ts` + `tests/console-screenshots.spec.ts`:
  `console-fragments` captures two chosen ranges as line views.
- `tests/views.spec.ts`: any set, all chapters (no cap), mixed scene, text
  equality, unfold, one canvas, no DOM transcript.
- `tests/grow.spec.ts`: drop the old embed test; views own that proof.
- `TODO59.md`: P1.3 revised note.

## 3. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/views.spec.ts`, `tests/grow.spec.ts`, `tests/reading.spec.ts`,
  `tests/vector-zoom.spec.ts`
- `pnpm shot console-fragments` and `check:console-shots`
- `check:plan-status`, `check:paths`

## 4. Non-goals

- No global mode, mode picker or default projection.
- No content cap, virtualization or lazy text index in this slice.
- No new durable kind, renderer, store or command grammar.
- No automatic folding on load; the user chooses the parts.
- No persistence of views in the URL or storage yet.

## 5. Progress

- **2026-12-01 (first attempt):** turn-only cards beside the graph. Rejected:
  arbitrary cap and kind restriction.
- **2026-12-01 (revised):** general per-part line views that replace the
  selected nodes in the same scene. `viewLines`/`viewRange`/`viewSelection`
  accept any committed set; `#foldViews` removes the members, adds one compact
  scrollable line card at their box and reroutes/dedupes external edges;
  `Unfold` and `unview` restore them. `z` views the selection/focus group;
  `views()` reports the active views. The `console-fragments` capture folds two
  turns among the remaining graph nodes. `tests/views.spec.ts` proves all
  chapters (no cap), a single task node, mixed scene, text equality, unfold and
  one canvas. Known `reading` click timeouts remain from HEAD; this slice does
  not add or remove them.
- **2026-12-01 (layout experiments, reverted):** rows, compact column and turn
  lanes were tried and reverted from the default. Rows mixed full graph cards
  with compact fragments and lost the flow; the column read as one giant
  conversation card with a few rows; lanes needed a lane for every node, not just
  turns. None was shipped as a default. They are **not deleted**: `TODO62.md`
  keeps every layout as a catalogue mode with heuristic defaults.
