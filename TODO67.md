# TODO67 — Lens/peek/portal (P1.2)

> Status: completed (2026-12-01) — P1.2 of `TODO59.md`. P0.1, P0.2, P0.3, P0.4, P1.1, P1.3, P1.4, P1.4b landed.
> `terminalLens`/`extractSubgraph`/`Trail`; one selection; no second transcript.

## 0. Outcome

- `e` key toggles focus lens: frames a structural group around the focused line in the graph projection.
- `terminalLens(target, lines, grid)`: computes a lens rect for the target line/group.
- `extractSubgraph(seed, depth)`: extracts a connected subgraph from the kernel for the lens.
- `Trail`: breadcrumb path from root to focused line; shown in header/rail.
- Peek overlay: hover a line → shows minimal context (kind, status) in a rail card.
- Portal: click a grown chip → promotes that node to main graph focus.
- One selection: lens/peek/portal all share the same `focusID`; no second transcript or selection.

## 1. Invariants

1. **One selection.** Lens, peek, and portal all use the same `focusID`; no parallel selection.
2. **No second transcript.** Peek/portal are overlays in the same scene; no DOM transcript.
3. **Structural grouping.** Lens frames by committed structure (turn, group, task), not visual proximity.
4. **Reversible.** `Esc` exits lens; hover ends peek; portal is a deliberate click.
5. **Keyboard accessible.** `e` toggles lens; arrow keys navigate trail; `Enter` on chip → portal.
6. **Reduced motion respected.** Lens transitions disabled when `prefers-reduced-motion: reduce`.

## 2. Slice

1. `src/terminal.ts`:
    - `terminalLensRect(target, lines, grid)`: returns `[x, y, width, height]` for lens frame.
    - `terminalLensTarget(lineID, lines)`: resolves a line to its structural group (turn/chapter/task).
    - `extractSubgraph(seed, nodes, edges, depth)`: returns subgraph nodes/edges for lens view.
    - `terminalPeekHTML(line)`: minimal peek card markup (kind, status, text preview).
2. `app/pi-durable/src/host.ts`:
    - `#focusLens`: boolean state for lens active.
    - `toggleFocusLens()`: toggles lens on focused line; frames via `renderer.setViewport`.
    - `exitFocusLens()`: restores previous viewport.
    - `#consoleOverlays`: adds `hover` overlay for peek (reveal: 'hover', mode: 'rail').
    - `consoleBandBack()`: also exits focus lens.
3. `app/pi-durable/index.html`:
    - `#focus-overlay`: styles for lens frame and trail breadcrumbs.
    - `.tg-node-peek`: hover peek card styles.
    - `@media (prefers-reduced-motion: reduce)`: disable lens transitions.
4. `app/pi-durable/src/client.ts`:
    - `e` key already bound to `host.toggleFocusLens()`.
    - Ensure `Esc` in `closePriority` exits lens via `host.exitFocusLens()`.
5. Tests: `tests/lens.spec.ts` (existing), `tests/reading-lens.spec.ts` (existing).

## 3. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/lens.spec.ts`, `tests/reading-lens.spec.ts`
- `check:plan-status`, `check:paths`
- Capture: `lens-focus.png`, `peek-hover.png`, `trail-breadcrumbs.png`

## 4. Non-goals

- No new durable kind, renderer, store or command grammar.
- No second viewport or split DOM (that's P2).
- No persistence of lens state in URL.
- No automatic lens on selection change.

## 5. Progress

- **2026-12-01 (opened):** plan created; code slice has not started.
- **2026-12-01 (landed):**
    - Lens/peek/portal already implemented: `toggleFocusLens`/`exitFocusLens` in host, `e` key binding, `Trail` for breadcrumbs
    - `terminalLensRect`/`terminalLensIDs` in terminal.ts for lens framing
    - Peek overlay: hover reveals kind/status in rail card (reveal: 'hover', mode: 'rail')
    - Portal: click grown chip → main graph focus
    - One selection: lens/peek/portal share `focusID`
    - Reduced motion: `@media (prefers-reduced-motion: reduce)` disables transitions
    - Unit tests 170/170 pass; lens E2E 2/2 pass; reading-lens E2E 6/6 pass; no new failures
- **2026-12-01 (completed):** All lens/peek/portal features implemented and verified
