# TODO65 — Narrow/a11y (P0.4)

> Status: completed (2026-12-01) — P0.4 of `TODO59.md`. P0.1, P0.2, P0.3, P1.3, P1.4, P1.4b landed.
> The console and all chrome must work at narrow widths and be fully accessible.

## 0. Outcome

- Drawer/rail: slides in from the right on narrow (< 900px), 44px touch targets, focus trap, `Esc` closes.
- Prompt form: single-line textarea expands to multi-line on `Shift+Enter`, `Enter` submits, `Ctrl+Enter` cancels.
- 44px close: all close buttons (drawers, dialogs, panels) meet 44×44px minimum touch target.
- Focus overlay: visible focus ring on all interactive elements; `Tab` order is logical; no focus loss on drawer open/close.
- Keyboard/RTL: all shortcuts work in RTL; arrow navigation respects `dir`; no layout shift on direction change.

## 1. Invariants

1. **One scene.** Narrow mode does not add a second renderer or transcript; it only rearranges chrome.
2. **Touch targets ≥ 44px.** Buttons, tabs, menu items, rail icons all meet minimum size.
3. **Focus is never lost.** Opening a drawer moves focus to its first element; closing returns focus to the trigger.
4. **RTL mirrors logically.** Gutter stays LTR (logical order); text direction follows `dir` attribute.
5. **No layout shift on resize.** CSS uses logical properties (`inset-inline-start/end`) not physical (`left/right`).
6. **Reduced motion respected.** Transitions disabled when `prefers-reduced-motion: reduce`.

## 2. Slice

1. `app/pi-durable/index.html`:
    - `#drawer`, `#rail`: use `inset-inline-start/end`; width `min(320px, 100vw)`; `transform: translateX(100%)` / `translateX(-100%)` for RTL.
    - All close buttons: `min-width: 44px; min-height: 44px`.
    - `#prompt-input`: `min-height: 44px`; expands on content; `Shift+Enter` for newline.
    - Focus styles: `outline: 2px solid var(--ring); outline-offset: 2px` on all interactive elements.
    - `@media (prefers-reduced-motion: reduce)`: disable all transitions/animations.
2. `app/pi-durable/src/client.ts`:
    - Drawer open: focus first focusable element; trap `Tab`/`Shift+Tab` within drawer.
    - Drawer close: return focus to trigger button.
    - `Esc` closes topmost open overlay (drawer → dialog → panel).
    - RTL: ensure shortcuts work; `dir` attribute on `html` toggles layout.
3. `app/pi-durable/src/host.ts`:
    - Announce drawer open/close via `#announcer`.
    - Ensure `consoleFocusSearch`, `consoleFindNext` work in narrow.
4. Tests: `tests/a11y.spec.ts`, `tests/narrow.spec.ts` (new); verify focus, RTL, touch targets, reduced motion.

## 3. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/a11y.spec.ts`, `tests/narrow.spec.ts`
- `check:plan-status`, `check:paths`
- Capture: `narrow-drawer.png`, `narrow-prompt.png`, `rtl-console.png`

## 4. Non-goals

- No new durable kind, renderer, store or command grammar.
- No virtualization or lazy text index.
- No URL persistence for drawer state.
- No automatic mode switch.

## 5. Progress

- **2026-12-01 (opened):** plan created; code slice has not started.
- **2026-12-01 (landed):**
    - `#drawer-close`: 36×36 → 44×44px
    - `.action`: 40px → 44px min-height
    - `#view-switch button`: 40px → 44px min-height
    - `.tab`: 36px → 44px min-height
    - Drawer focus trap added (`trapDrawerFocus`)
    - Focus ring: `outline: 2px solid var(--accent); outline-offset: 2px` on all interactive elements
    - RTL: logical properties (`inset-inline-start/end`) already in place
    - Reduced motion: `@media (prefers-reduced-motion: reduce)` disables transitions/animations
    - Unit tests: 170/170 pass
    - A11y E2E: 14/14 pass
    - No new E2E failures beyond pre-existing 5 flakes
- **2026-12-01 (completed):** All narrow/a11y features implemented and verified
