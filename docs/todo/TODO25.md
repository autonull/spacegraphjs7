# TODO25 — Disabled controls state a reason

> Status: complete. C8 landed in `ee75db3` (2026-11-29). No new control, store, grammar or kernel
> fact was added. Q5–Q7, U3–U5, C5, C6 and F1–F11 keep their triggers; the ADR 0008 stop rule is
> unchanged.

## 0. Outcome

An operator using a screen reader or hovering a disabled control learns why it is disabled. Pi
Durable's HUD UNDO/REDO and time scrubber, and Pi Agent's trail back/forward, keep their native
`disabled` state but carry a reason in both the accessible name and `title`. Enabled controls keep
their current names.

## 1. Invariants (inherit `TODO23.md` §1 and `TODO21.md` §3)

1. **No new control.** Only `title`, `aria-label` and existing `disabled` attributes change.
2. **Native state first.** `disabled` stays the source of truth; the reason is additive text.
3. **One reason per control.** The same string is used for `title` and the accessible name, so
   hover and screen reader agree.
4. **No chrome change.** 44px targets, logical properties and keyboard bindings stay untouched.

## 2. Design

- `app/pi-durable/src/host.ts`: derive undo/redo depth once in `#renderHud()` and interpolate a
  reason into each disabled button's `aria-label`/`title`; set the scrubber's reason in
  `renderTime()`.
- `app/pi/src/host.ts`: set each trail button's `aria-label`/`title` in `renderTrail()` from
  `canGoBack`/`canGoForward`.

## 3. Steps

- **C8a — Pi Durable reasons.** HUD UNDO/REDO and the time scrubber.
- **C8b — Pi Agent reasons.** Trail back/forward.
- **C8c — proof.** Assert the reasons in Durable `insights.spec.ts` and Pi `browser.spec.ts`.

## 4. Verification

- Root `pnpm run check`, root `pnpm test`; both apps' `verify` guards.
- Durable `insights.spec.ts` and Pi `browser.spec.ts` on the isolated ports from `TODO24.md` §4.

## 5. Progress

- **2026-11-29 (opened):** Q7 was examined with `strobe status`: frame and input-latency metrics are
  refused without a display, and `docs/performance.md` already records that a display-backed GPU
  run is required, so S7/F1 stay gated on target hardware. C8 is the next ungated item and needs no
  consumer, study or sign-off.
- **2026-11-29 (C8 landed in `ee75db3`):** Pi Durable's HUD UNDO/REDO buttons and the time scrubber
  now carry the same reason in `aria-label` and `title`; the buttons keep their native `disabled`
  state and the existing undo/redo path. Pi Agent's trail back/forward buttons do the same in
  `renderTrail()`. No new control, store or event was added. Verified with root `check`, root `test`
  (1517), both app `verify` guards, Pi `browser.spec.ts` and Durable `insights.spec.ts` on the
  isolated ports (43 Pi and 17 Durable E2E cases across the final pass).
- **Remaining work, outside this plan:** Q7 still requires frame-time measurement on target
  hardware with a display; Q5 and the C5 geometry migration need a decision and sign-off, Q6 needs
  published F10 evidence, and U3–U5 need their own slices. No immersive default ships before F10.

## 6. Closure

C8 is committed in `ee75db3`. Q5–Q7, U3–U5, C5, C6 and F1–F11 keep their triggers; the ADR 0008
stop rule is unchanged.
