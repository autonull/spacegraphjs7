# TODO54 — Zooming-UI context viewer/editor

> Status: closed (2026-11-30) — the next UI/UX increment after `TODO53.md` (complete).
> The context model (`app/pi-durable/src/context-model.ts`) provides a turn neighbourhood for
> the HUD. The kernel carries committed nodes by kind (`run`, `message`, `action`, `state`,
> `boundary`, `task`, `pending`, `artifact`) and `usageFromNodes()` folds committed `pi.usage`
> facts. This slice adds a zoomable, spatial context viewer with a selection inspector and
> filter editing. No new node kind, renderer contract, codec field, command grammar, store,
> durable fact or CSS token role is added; the four already-referenced context tokens are
> bound to existing semantic tokens. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep
> their gates; U4, O8 and the partial capability rows stay queued below.

## 0. Outcome

A new **Context Canvas** overlay renders the active session's committed context as a
zoomable 2D space:

- **Bands** — `system`, `tools`, `memory`, `messages`, `tasks`, `artifacts`, stacked by
  relative label weight. Every band and item comes from committed kernel nodes.
- **Zoom levels** — `overview` (< 0.5), `group` (< 1), `item` (< 2.5), `detail` (≥ 2.5).
- **Interactions** — wheel/trackpad zoom around the pointer, drag pan, click to reveal in
  the graph, focus to select, Enter to centre the focused item, `+/-` zoom, `0` fit,
  arrows pan, `Escape` reset.
- **Selection inspector** — the focused item's band, source kind, role, status and id.
- **Filter editing** — `m` toggles the host's existing kind mute for the focused item;
  `r` resets the host's existing mute filters. These are the only edits, and they change
  host view state, not durable facts.
- **A11y** — labelled region, labelled group viewport, native buttons, polite live region,
  visible focus ring, reduced-motion transition opt-out.

## 1. Invariants

1. **One fact source.** Bands and items come from the active tab's kernel nodes; totals
   come from `usageFromNodes()` and `Health.contextWindow` already in `#status`.
2. **One vocabulary.** Reuse the existing kernel kinds, existing semantic tokens
   (`--ctx-system`, `--ctx-tools`, `--ctx-memory`, `--ctx-messages`) and the existing
   `setFilter()` / `resetFilters()` host methods. No second store or grammar.
3. **No new durable facts.** The inspector and filter edits are host view state. Durable
   memory editing stays out until an explicit memory event exists.
4. **Read-mostly.** The viewer is the default; the only edits are the existing mute
   filters, which are reversible and announced.
5. **No standing gate is opened.**

## 2. Design

### 2.1 New files

- `app/pi-durable/src/context-canvas.ts` — pure model and layout functions plus the DOM
  mount, zoom/pan physics, selection inspector, keyboard shortcuts and live region.
- `app/pi-durable/tests/context-canvas.test.ts` — deterministic model, band mapping,
  layout bounds and zoom-level tests.
- `app/pi-durable/tests/context-canvas.spec.ts` — E2E open, zoom, focus, mute, reset,
  close and no page errors.

### 2.2 Modified files

- `app/pi-durable/src/host.ts` — `#contextCanvas` handle, `#contextCanvasData()`,
  `toggleContextCanvas()`, `ctx`/`context` verb, `hooks()` entries, `refresh()` re-render,
  and focus restoration.
- `app/pi-durable/src/lens.ts` — `ctx` grammar entry, parser branch and help text.
- `app/pi-durable/index.html` — `#context-canvas` container, role-band tokens, canvas,
  detail and reduced-motion styles.

### 2.3 Layout

Bands stack vertically by `band.weight`; items fill their band horizontally by
`item.weight = clamp(ceil(label.length / 8), 1, 24)`. The canvas space is a fixed
`1000 × 700` plane; the viewport scales and translates it. This keeps the layout
deterministic and testable without DOM measurement.

### 2.4 Deliberate non-goals

- No memory-block or turn-text editing. The host has no committed memory/turn-annotation
  event; adding one would violate invariant 3 and reopen the durable-fact gate.
- No per-role token weighting. `pi.usage` carries totals, not a per-role breakdown; the
  layout uses label weight instead of inventing token shares.
- No new screenshot shot group or golden. The repo's shot stories are captured fixtures;
  this slice uses unit and E2E proof only.

## 3. Steps

- **T1 — model and layout:** band vocabulary, kernel-kind mapping, weights and zoom levels.
- **T2 — mount and interactions:** zoom/pan, focus, keyboard, live region and inspector.
- **T3 — host integration:** `ctx` verb, lens grammar, hooks and `refresh()` re-render.
- **T4 — a11y and reduced motion:** labelled region, focus return, keyboard hints and
  transition opt-out.
- **T5 — proof:** unit, focused E2E, root and durable guards.

## 4. Verification

- Durable `check:fast` (31 files / 156 tests), focused E2E (1 passed),
  `a11y.spec.ts` + `first-run.spec.ts` + `fractal.spec.ts` (19 passed).
- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`,
  `verify:library`.
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-11-30 (opened):** plan recorded. The host exposed turn context only in the HUD;
  a spatial viewer was the natural next increment.
- **2026-11-30 (T1 landed):** `context-canvas.ts` adds `contextCanvasModel()` and
  `layoutContextCanvas()`. Kernel kinds map to six bands; unknown kinds fall back to
  `memory`; empty sources yield no bands and no boxes. `contextZoomLevel()` defines the
  four zoom levels.
- **2026-11-30 (T2 landed):** `mountContextCanvas()` renders the fixed 1000×700 space,
  wheel/drag zoom and pan, focus/Enter centre, selection inspector, keyboard shortcuts,
  polite live region and reduced-motion opt-out. No durable write path exists.
- **2026-11-30 (T3 landed):** host `toggleContextCanvas()` mounts and disposes the canvas,
  `ctx [open|close]` works through the console and Lens grammar, `hooks()` exposes
  `toggleContextCanvas`, `contextCanvasOpen`, `contextCanvasActive` and
  `contextCanvasSummary`, and `refresh()` re-renders the open canvas. Focus returns to the
  opener on close.
- **2026-11-30 (T4 landed):** `#context-canvas` is a labelled region; the viewport is a
  labelled group; items are native buttons; the live region announces selection; `m`
  toggles the existing kind filter and `r` resets it; `Escape` resets the view.
- **2026-11-30 (T5 proof):** durable `check:fast` (31 files / 156 tests) and focused E2E
  pass. `a11y`, `first-run` and `fractal` suites (19 tests) pass. Root `check`, `test`,
  `check:generated`, `check:paths`, `check:plan-status`, `check:survey-coverage`,
  `check:op-shapes`, `check:labs`, `test:exports` and `verify:library` pass. No op-shape
  digest, URL field or shot group changed.

## 6. Closure

T1–T5 are implemented with the proof above. The Context Canvas provides a zoomable
spatial view of the active session's committed context, a selection inspector and
reversible mute-filter editing. No renderer contract, codec, store, durable fact or new
CSS token role was added beyond the `ctx` verb, the new canvas file and binding the four
already-referenced context tokens.

## 7. Remaining work (queued, not authorised by this plan)

The user asked to continue with all of the following. Each needs its own plan row and
progress entry before code lands; the gates from `TODO23.md` §14 apply.

| Item   | What                                                                     | Gate / prerequisite                               |
| ------ | ------------------------------------------------------------------------ | ------------------------------------------------- |
| U4     | Visible study/evidence card from hypothesis, metrics and template status | Q6 and ADR 0008 publication                       |
| O8     | Plan-drift guard flagging backlog rows contradicted by progress tables   | Q8 trigger                                        |
| §1     | Session lifecycle remote handoff and sharing                             | gated trigger and sign-off                        |
| §4     | Editable context memory surface                                          | an explicit memory event and host-policy decision |
| §8     | Tools/environment consumer for MCP and shell                             | a real consumer                                   |
| §17    | Doctor and localisation polish                                           | a real trigger                                    |
| Kernel | Next internal cleanup from `TODO23.md` §14.7                             | none right now; O1/O2/O3 landed earlier           |

The next slice should take one row at a time. The honest blockers are recorded here so a
future plan can verify them directly instead of reopening the same survey.
