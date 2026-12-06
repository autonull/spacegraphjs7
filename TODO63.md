# TODO63 — Mode gallery, scopes and graded focus

> Status: landed (2026-12-01) — the next experiment after the P1.4 catalogue.
> The catalogue stays the one registry. This slice adds projection layers and an
> ergonomic way to reach them; it does not choose a single best layout.

## 0. Outcome

- Two new mode families join the catalogue without removing any entry:
    - `scope:all | scope:turn | scope:group | scope:focus` narrows which committed
      nodes the one renderer presents. `scope:all` restores the full fold.
    - `focus:1 | focus:2 | focus:3` grades attention by BFS distance from the
      focused node; every committed node and edge stays present.
- The status bar gains a **mode chip** that shows the applied scope/focus layers
  and opens a **mode gallery** on click or `Shift+M`.
- The gallery lists every `VIEW_MODES` entry grouped by scope, filters as you
  type, and applies with arrows + Enter. It is a view over the one catalogue,
  not a second registry.
- `modeState()` reports `scope` and `focus`; `mode <id>` and the Lens keep
  working unchanged.
- A test proves scopes filter committed ids only, focus keeps the full count,
  and the gallery applies every family.

## 1. Invariants

1. **One catalogue.** New entries are declared once in `src/modes.ts`.
2. **Presentation only.** Scopes and focus filter/emphasise the existing
   `RenderModel`; no new renderer, store, durable kind or schema field.
3. **Nothing disappears from the fold.** `scope:*` filters what is drawn, while
   the kernel keeps every committed node; `focus:*` removes no node or edge.
4. **Reversible.** `scope:all` restores; another scope replaces the previous
   one; focus depth is independent of scope.
5. **One selection, one composer.** The gallery never edits facts.
6. **Reachable.** Every mode stays in the catalogue even when it is not the
   current default.
7. **Reading position survives.** Applying a scope/focus mode keeps the focus
   id and announces the change.

## 2. Design methodology

`TODO59.md` §13 applies. In particular:

- No arbitrary cap: scope:focus uses a named `PORTAL_DEPTH`; focus rings use
  the visible `focus:1|2|3` choice. The user can leave either at any time.
- No deletion: every layout, view, profile, band, weave and part mode remains.
- Per-part, not global: the new layers compose with the existing ones.
- Evidence over assertion: the gallery and scope/focus state are observable via
  `modeState()` and an E2E flow.

## 3. Slice

1. `src/focus.ts`: `focusDistances(ids, edges, root, maxDepth)` breadth-first
   over recorded edges (both directions) and `focusRingLens(octaves, weights,
distances, depth)` returning the same `FocusLens` shape.
2. `src/modes.ts`:
    - `ViewModeScope` adds `scope | focus`; `MODE_SCOPES`/`MODE_SCOPE_LABELS`.
    - `VIEW_MODES` adds `scope:all|turn|group|focus` and `focus:1|2|3`.
    - `PORTAL_DEPTH = 2`, `FOCUS_DEPTHS = ['1','2','3']`.
3. `src/host.ts`:
    - State `#scope: 'all'|'turn'|'group'|'focus'`, `#focusDepth: number`.
    - `#presentation` filters through `#scoped`; `#scoped` reads `#groups` and
      `focusDistances`; `#attentionFor` uses `focusRingLens` when depth > 0.
    - `applyMode` handles `scope`/`focus`; `modeState` reports both.
    - `renderModeBadge`, `openModeGallery`, `closeModeGallery`,
      `filterModeGallery`, `stepModeGallery`, `chooseModeGallery`; hooks for each.
    - `#overlays` and `#openOverlay`/`#closeOverlay` keys add `modes`.
4. `src/client.ts`: `bindModeGallery` wires the chip, filter, arrows, Enter,
   Esc and option clicks; `Shift+M` opens the gallery.
5. `index.html`: `#mode-badge`, `#mode-gallery` dialog with filter/list, and
   compact CSS using existing tokens.
6. Tests: `tests/focus.test.ts`, `tests/modes.test.ts` catalogue additions,
   `tests/mode-gallery.spec.ts`, and the a11y shortcut list.

## 4. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/mode-gallery.spec.ts`, `tests/modes.spec.ts`, `tests/views.spec.ts`
- `check:plan-status`, `check:paths`

## 5. Non-goals

- No second renderer, Solid package mount, or new durable fact.
- No URL persistence for scopes or focus depth yet.
- No automatic mode switch beyond the existing heuristic call.
- No removal of any catalogue entry.

## 6. Progress

- **2026-12-01 (opened):** scope and focus layers, a status chip and a mode
  gallery over the one catalogue. Code slice has not started.
- **2026-12-01 (landed):** `src/focus.ts` adds `focusDistances` (undirected
  BFS) and `focusRingLens`. `src/modes.ts` grows to 44 ids with
  `scope:all|turn|group|focus` and `focus:1|2|3`; `PORTAL_DEPTH` and
  `MODE_SCOPES`/`MODE_SCOPE_LABELS` stay in the one catalogue. `#presentation`
  filters through `#scoped` (turn chapters, groups or the focus BFS) while the
  kernel keeps every fact; `#attentionFor` grades rings by distance. The header
  gains a `mode` chip that opens `#mode-gallery`; `Shift+M` opens it too, the
  filter narrows the catalogue, arrows move, Enter applies and Esc closes.
  `mode <id>` and `modeState().scope/focus` expose the same layers.
  With no focus, a scope announces and stays unapplied; a turn/group without
  membership scopes to the focused node with a warning rather than a dead entry.
- **Proof:** Durable typecheck, 170 unit tests (`focus`, `modes`, `lens`),
  20 focused E2E (`mode-gallery`, `modes`, `a11y`), plus `views`/`lens`/
  `grow`/`vector-zoom` (8), `check:plan-status` and `check:paths`.
- **Captures:** `console-gallery.png` (full catalogue), `console-gallery-scopes.png`
  (filter `focus`), `console-scope-turn.png` (one chapter), and
  `console-focus-ring.png` (focus:1); `mode-gallery-demo.gif` cycles default →
  gallery → scopes → turn → ring → default.
- **Next:** P0.3 console density in `TODO59.md` §7; P0.4 narrow/a11y after.
  Open possibilities not taken here: scope/focus persistence in the URL,
  `mix:mirror`/`mix:peer` split projections, and a turn/portal preview from
  `turnGraphModel` or `extractSubgraph`. They stay available to a later slice.
