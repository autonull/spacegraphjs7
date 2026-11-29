# TODO35 — Stable fractal REPL scrollback

> Status: complete — T1–T3 landed in 96858e5. The fractal scrollback now uses its declared bounded CSS,
> sits above the moved composer, and re-projects the host fold in place so the active marker, keyboard
> focus and reading offset survive streaming commits. No new control, catalog, grammar, camera state
> or durable fact was introduced. Q5–Q7, U3–U5, C6 and F1–F11 keep their own triggers.

## 0. Outcome

The fractal REPL reads as a conversation: bounded, scrollable history above the prompt, with the
selected line still marked and the focused line still focused while new committed facts stream in.
An operator can read a long answer without the panel squeezing the canvas or jumping to the top.

## 1. Invariants (inherit `TODO34.md` §1)

1. **One fold.** Rendering differences never change which lines come from the host projection.
2. **One composer.** The scrollback stays above the moved host form; no input is added.
3. **Stable chrome.** Re-rendering preserves active marker, focus and scroll offset; changes are
   applied in place when the line ids are unchanged.
4. **A11y and theme parity.** 44px controls, logical properties, square corners and reduced motion
   survive. Op-shape digests and screenshots stay unchanged.

## 2. Design

- `packages/fractal-workspace/src/repl.ts`: set the declared `fractal-scrollback` class; retain the active id and diff renders by line id — update the three text spans in place when ids match, otherwise rebuild while restoring `scrollTop` and the active marker.
- `packages/fractal-workspace/src/app.ts`: prepend the scrollback element to `.fractal-repl` immediately after mounting so history precedes the composer.
- Proof: shared unit tests for class, DOM order, marker persistence and scroll preservation; Durable fractal E2E assertions for computed block size, first-child order and marker survival across a prompt commit.

## 3. Steps

- **T1 — Activate styling and move history above the prompt.**
- **T2 — Stable in-place rendering.**
- **T3 — Proof:** unit tests, fractal E2E, full checks and guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`, `check:op-shapes`, `test:exports`, `verify:library`.
- Durable `check:fast`, `verify`, full `test:e2e` on isolated ports; Pi `verify` for the unchanged second consumer.
- No screenshot or op-shape digest changes.

## 5. Progress

- **2026-11-29 (opened):** the UI/UX follow-up found that the scrollback mounted in `TODO34.md` has
  no `fractal-scrollback` class, so its bounded/scrollable CSS never applies; it is appended after the
  composer; and `replaceChildren()` on every `sync()` drops `aria-current`, focus and scroll offset.
  No code changed in this pass.
- **2026-11-29 (T1–T3 landed in 96858e5):** the scrollback now carries its class and is prepended to
  the REPL group, so the declared max-block-size, overflow and separator apply above the host form.
  `render()` compares line ids: identical ids update the role, text and status spans in place, while a
  changed set rebuilds the buttons and restores `scrollTop`, the focused line and `aria-current`.
  Verified with root `check`, root `test` (1526), Durable `check:fast`, full Durable E2E (160 passed),
  `check:generated`, `check:paths`, `check:plan-status`, `check:op-shapes`, `check:survey-coverage`,
  `check:console-shots`, `check:session-shots`, `check:labs`, `test:exports`, `verify:library` and both
  app `verify` guards. The source snapshot was regenerated; op-shape digests and screenshots are
  unchanged.
- **Remaining work, outside this plan:** the Q5 geometry decision, Q6 published study evidence and
  Q7 frame-time measurement keep their gates; F4 and F6–F8 keep their consumer triggers.

## 6. Closure

T1–T3 are committed in 96858e5; each proof is recorded above. The fractal REPL scrollback is stable;
the standing inventory stays in `TODO23.md` §14.
