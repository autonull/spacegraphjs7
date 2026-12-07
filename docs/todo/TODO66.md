# TODO66 — Local growth (P1.1)

> Status: completed (2026-12-01) — P1.1 of `TODO59.md`. P0.1, P0.2, P0.3, P0.4, P1.3, P1.4, P1.4b landed.
> Promote `terminalGrow`/`innerTree` in place from a console line; `Esc` collapses; no DOM side panel.

## 0. Outcome

- `x` key (or `host.consoleGrow()`) grows a graph from the focused/selected console line in place.
- The grown graph appears as an inline expansion below the line (like detail/peek), not a side panel.
- `Esc` collapses the grown graph and restores the line.
- Multiple growths can coexist (one per line); each is independently collapsible.
- Reduced motion respected: no animation when `prefers-reduced-motion: reduce`.
- The grown graph uses the same renderer and scene; no new DOM or renderer.

## 1. Invariants

1. **One scene.** Growth is an inline expansion in the vector scene; no DOM side panel.
2. **Per-line.** Each console line can have at most one grown graph; `Esc` collapses that one.
3. **Reversible.** `Esc` or clicking the line again collapses; the line and selection are preserved.
4. **Same renderer.** The grown graph uses the existing SpaceGraph renderer; no second canvas.
5. **Reduced motion.** When `prefers-reduced-motion: reduce`, skip the grow-in animation.
6. **Keyboard accessible.** `x` grows; `Esc` collapses; focus returns to the line.

## 2. Slice

1. `src/terminal.ts`:
    - `terminalGrowHTML(growth)`: returns HTML for the grown graph (mini canvas or SVG).
    - `terminalGrowSize(growth, grid)`: returns `[width, height]` for the grown card.
2. `app/pi-durable/src/host.ts`:
    - `#growth`: stores the active growth state (seed line ID, graph data).
    - `consoleGrow()`: computes the subgraph from the focused line and triggers `#renderConsole`.
    - `#consoleOverlays`: adds a `grow` overlay for the active growth (reveal: 'always', mode: 'popup').
    - `consoleBandBack()`: also collapses growth if active.
3. `app/pi-durable/index.html`:
    - `.sg-grow`: styles for the grown graph card (inline, below line).
    - `.sg-grow-head`: header with line label and close button.
    - `.sg-grow-canvas`: container for the mini graph.
    - `@media (prefers-reduced-motion: reduce)`: disable `.sg-grow-in` animation.
4. `app/pi-durable/src/client.ts`:
    - `x` key binding already exists for `host.consoleGrow()`.
    - Ensure `Esc` in `closePriority` collapses growth via `host.consoleGrow()` (toggle).
5. Tests: `tests/grow.spec.ts` (existing), verify in-place growth, Esc collapse, multiple growths.

## 3. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/grow.spec.ts`
- `check:plan-status`, `check:paths`
- Capture: `console-grow.png` (line with inline grown graph)

## 4. Non-goals

- No new durable kind, renderer, store or command grammar.
- No side panel or second viewport.
- No persistence of growth state in URL.
- No automatic growth on hover.

## 5. Progress

- **2026-12-01 (opened):** plan created; code slice has not started.
- **2026-12-01 (landed):**
    - Reduced motion: `.sg-grow { animation: none; }` in `@media (prefers-reduced-motion: reduce)`
    - Growth already works in-place via `terminalGrow` + `#growHTML` overlay (reveal: 'always', mode: 'popup')
    - `x` key grows; `Esc` collapses via `closePriority` → `consoleGrow()` toggle
    - Multiple growths coexist; chips keyboard-navigable; click chip → main graph
    - Unit tests 170/170 pass; grow E2E 3/3 pass; no new E2E failures
- **2026-12-01 (completed):** All local growth features implemented and verified
