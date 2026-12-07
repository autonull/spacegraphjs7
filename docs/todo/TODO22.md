# TODO22 — Shareable fractal camera state

> Status: complete — F1–F4 landed as `ed61e52`. Opens and closes the "Fractal phase 3" item from
> `TODO21.md` §9. It does not reopen any P1–P4 slice and adds no kernel fact: the camera is view
> state, not a durable fact.

## 0. Outcome

An operator can copy the URL of a zoomed fractal workspace and reopen it at the same zoom and centre
in either app. The existing `fractal=1` flag stays the opt-in; `fzoom` and `fcenter` are the only new
URL fields, defined once in `view-state`, and panning or zooming updates them. Turning the workspace
off removes them. No second camera store, no second URL vocabulary, no new kernel fact.

## 1. Invariants (inherit `TODO21.md` §3)

1. **One store:** zoom and centre live in `RendererViewport`. URL fields are a projection of it, never
   a parallel camera state.
2. **One vocabulary:** `fractal`, `fzoom`, `fcenter` mean the same thing in Pi Durable and Pi Agent.
   Their encoding and validation live in `src/view-state.ts`; hosts do not re-parse ad-hoc strings.
3. **One codec:** the shared `viewStateCodec` owns version, numeric/textual validation and both URL
   formats. New fields extend its record; no separate base64 or JSON encoder is introduced.
4. **No durable facts:** camera changes are browser-local view state. They never enter the kernel,
   never become `KernelOp`s and are never inferred from prose.
5. **Keyboard and reduced motion stay intact:** the new callback only observes the viewport; it does
   not change focus, announcements, camera snapping or the existing arrow/`+`/`-`/`alt+0` bindings.
6. **Quiet URL writes:** coalesce per animation frame and skip identical values; dragging must not
   churn browser history.

## 2. Design

- `src/view-state.ts`: add `fzoom` to the numeric shared fields and `fcenter` as a validated textual
  triplet (`x,y,z`). Export `formatViewCenter(center)` and `parseViewCenter(value)` so both hosts use
  one encoder/decoder. Add unit tests for round-trip and rejected values.
- `packages/fractal-workspace/src/surface.ts`: add `onViewport?: (viewport: RendererViewport) => void`
  to `MountFractalOptions`, emitted from the existing `viewportChange` listener beside `onZoom`. Keep
  `onZoom` for the rung/band emphasis binding; the new callback is for persistence.
- Both `fractal.ts` entries: a single `writeAddress()` writes `fractal`, `fzoom` and `fcenter` together;
  a `readCamera()` restores the viewport before the first `fit()`. Pi Durable keeps its existing
  `api.address().zoom` fallback when no fractal camera is encoded. Deactivate removes all three fields.
- Persist through `history.replaceState`, never `pushState`: camera moves are view-state refinements,
  not navigation steps.

## 3. Steps

- **F1 — shared fields.** Extend `view-state` + `test/view-state.test.ts`.
- **F2 — surface callback.** Extend `MountFractalOptions` and its `viewportChange` wiring.
- **F3 — both entries.** Restore and persist the camera in `app/pi/src/fractal.ts` and
  `app/pi-durable/src/fractal.ts`; keep their existing selection, keyboard and a11y paths.
- **F4 — proof.** Extend the existing `fractal.spec.ts` in both apps: zoom/pan → URL fields → reload →
  same viewport → deactivate → fields removed. No new spec file.

## 4. Verification

- Tier 1: root `pnpm run check`, root `pnpm test`, `@spacegraphjs/fractal-workspace` unit tests.
- Tier 2: both apps' `fractal.spec.ts` on isolated ports
  (`SG_PI_PORT=5195 PI_SERVER_PORT=8970`, `SG_DURABLE_PORT=5196 PI_DURABLE_SERVER_PORT=8971`).
- Tier 3: `pnpm --filter pi verify`, `check:generated`, `check:paths`. Visuals recapture only if the
  visible chrome changes; this plan adds none.

## 5. Progress

- **2026-11-28:** plan opened from `TODO21.md` §9 at the operator's direction. Design fixed above;
  no code landed yet.
- **2026-11-28 (F1–F4 landed — `ed61e52`):** `view-state` now owns `fzoom` and the validated `fcenter`
  triplet with `formatViewCenter`/`parseViewCenter`; `MountFractalOptions` gained `onViewport`; both
  fractal entries restore the camera on boot, write the three URL fields through one shared helper
  with a per-frame coalesced `replaceState`, and clear them on deactivate. Pi Durable keeps its
  `api.address().zoom` fallback. Consumers: Pi Agent and Pi Durable `fractal.ts`, each with its own
  `fractal.spec.ts` extended by zoom → URL → pan → reload → restore → clear. Regenerated
  `public/source-graph/source-api.json` for the new shared file. Verified with root `check`, root
  `test` (1477), package unit tests (9), both fractal E2E specs, `check:generated`, `check:labs`,
  `test:exports`, `check:paths` and `pnpm --filter pi verify`. No kernel fact, second store or second
  URL vocabulary was introduced.

## 6. Closure

Closed at F1–F4. The camera lives only in `RendererViewport`; `fzoom`/`fcenter` are a projection
validated once in `view-state`. The remaining `TODO21.md` backlog is untouched; each item still needs
its own plan.
