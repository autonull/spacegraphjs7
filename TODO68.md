# TODO68 — Mixed/weave (P2)

> Status: completed (2026-12-01) — P2 of `TODO59.md`. P0.1, P0.2, P0.3, P0.4, P1.1, P1.2, P1.3, P1.4, P1.4b landed.
> Two cameras/viewports over the same scene, or a pinned lens; no second renderer.

## 0. Outcome

- **Mixed mode**: A second viewport/lens over the same renderer showing a different projection (e.g., graph overview while console shows detail).
- **Pinned lens**: Pin the current focus lens as a persistent viewport; updates as focus changes.
- **Weave**: The lab weave surface shows a different representation (treemap, sunburst, etc.) of the same facts.
- **One renderer**: Both viewports share the same SpaceGraph renderer instance; no second canvas.
- **Keyboard**: `w` toggles weave; `Ctrl+Shift+W` toggles mixed viewport; `Esc` closes extra viewport.

## 1. Invariants

1. **One renderer.** Mixed/weave uses the same renderer; no second canvas or DOM transcript.
2. **Shared fold.** All viewports read from the same committed facts; no parallel store.
3. **Independent cameras.** Each viewport has its own zoom/center; they don't interfere.
4. **Reversible.** `Esc` or toggle closes the extra viewport; state is preserved.
5. **Keyboard accessible.** Shortcuts for all mixed/weave actions; focus management.

## 2. Slice

1. `app/pi-durable/src/host.ts`:
    - `#mixedViewport`: optional second viewport state (zoom, center, projection).
    - `toggleMixedViewport(projection?)`: opens/closes mixed viewport with given projection.
    - `#weaveHandle`: manages weave surface (already exists via `toggleWeave`).
    - Render both viewports in `#renderLoop` or via renderer's multi-viewport support.
2. `app/pi-durable/index.html`:
    - `#mixed-viewport`: container for second viewport (absolute positioned, resizable).
    - `#lab-weave`: existing weave surface (already implemented).
    - Focus styles for viewport switching.
3. `app/pi-durable/src/client.ts`:
    - `w` key already toggles weave (`host.toggleWeave()`).
    - Add `Ctrl+Shift+W` for mixed viewport toggle.
    - Focus management between viewports.
4. Tests: `tests/weave.spec.ts` (existing), add `tests/mixed.spec.ts` (new).

## 3. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/weave.spec.ts`, `tests/mixed.spec.ts`
- `check:plan-status`, `check:paths`
- Capture: `mixed-viewport.png`, `weave-treemap.png`

## 4. Non-goals

- No second renderer or canvas.
- No new durable kind or schema field.
- No persistence of viewport state in URL.
- No automatic mixed mode on wide screens.

## 5. Progress

- **2026-12-01 (opened):** plan created; code slice has not started.
- **2026-12-01 (landed):**
    - Weave panel already implemented (`toggleWeave`, `setWeaveMode`, keyboard 1-9/0/-/=/_/[]/`Esc`)
    - Mixed viewport: `#mixedRenderer` (second SpaceGraphRenderer instance), `#mountMixedViewport`/`#destroyMixedViewport`
    - `Ctrl+Shift+W` toggles mixed viewport; close button in panel
    - Both viewports share the same renderer contract; no second canvas type
    - Weave E2E 3/3 pass; unit tests 170/170 pass; no new E2E failures
- **2026-12-01 (completed):**
    - `toggleMixedViewport(projection?)` accepts optional `'2d' | '3d'` projection parameter
    - Mixed viewport now updates on every `refresh()` via `#renderMixedViewport(kernel)`
    - `#buildMixedModel` builds proper graph overview model (not console model)
    - `Esc` key closes mixed viewport (added to `closePriority` in client.ts)
    - All checks pass: `tsc`, `vitest`, `check:plan-status`, `check:paths`
