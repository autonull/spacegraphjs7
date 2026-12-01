# TODO61 — Transcript fragment nodes

> Status: landed (2026-12-01) — P1.3 of `TODO59.md`, after P0.2 landed.
> The graph already embeds one stub node (`Console — 0 lines`). This slice makes
> `consoleEmbed` a real, bounded set of **transcript fragment nodes**: up to
> three read-only turn ranges from the same committed lines, placed beside the
> conversation node. Clicking a fragment descends to that turn in the line band.
> No second transcript, line model, store or durable kind.

## 0. Outcome

- In the field band with `consoleEmbed` on, the active conversation shows up to
  three fragment nodes: turn label, line count and the first committed line.
- Every fragment derives from `terminalChapters` over the same lines the
  console reads; its text equals the committed range text.
- One parent conversation edge per fragment; fragment ids derive from the
  conversation id and the turn start line id.
- Clicking or revealing a fragment switches to the line band and focuses the
  turn's first line; the one composer and the one selection stay.
- `consoleEmbed` off removes every fragment and its edges.
- A `console-fragments` console capture shows the field band as evidence.

## 1. Invariants

1. **Lens, not copy.** Fragments render committed lines; they never become an
   editable surface, list or second line model. The first line is a preview,
   not the whole turn.
2. **Bounded.** At most three fragments, one per turn. No scrolling transcript
   inside a node, no all-turn atlas.
3. **One selection.** Clicking a fragment focuses its first committed line; the
   composer stays outside the scene.
4. **No new durable kind.** The fragment is a host `RenderNode` projection; no
   kernel op, schema field or store is added.
5. **Honest ids.** Fragment id = `fragment:<conversation>:<startID>`; the text
   comes from the same `TerminalLine` range.
6. **Evidence, not a default.** The capture is evidence; the field band is not
   the default and `consoleEmbed` stays opt-in.

## 2. Slice

- `src/host.ts`: `#embedConsole` builds up to three turn fragments (last turns)
  with `terminalChapters`, `terminalDetailHTML` and a parent edge; `reveal`
  handles `fragment:` by returning to the line band and focusing the start id;
  the graph node click routes a fragment through `reveal`.
- `tests/grow.spec.ts`: the embed proof expects at least two fragment nodes and
  the same transcript landing.
- `tests/fragments.spec.ts`: field band → fragments → descend → return; one
  canvas, one selection, no DOM transcript, text equals the committed range.
- `src/console-shots.ts` + `src/shots.ts` + `tests/console-screenshots.spec.ts`:
  the `console-fragments` capture, generated into
  `docs/screenshots/pi-durable/console/console-fragments.png`.
- `TODO59.md`: P1.3 landed note.

## 3. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/fragments.spec.ts`, `tests/grow.spec.ts`, `tests/reading.spec.ts`,
  `tests/vector-zoom.spec.ts`
- `pnpm shot console-fragments` and `check:console-shots`
- `check:plan-status`, `check:paths`

## 4. Non-goals

- No weave, windows, portals, lasso or new renderer.
- No fragment editing, composing or copying; the composer is unchanged.
- No all-chapter atlas; no inferred turn, edge or summary.
- No default field band, no graph-first promotion.
- No durable schema, kernel op, command grammar or public API.

## 5. Progress

- **2026-12-01 (opened):** the bounded three-turn fragment lens and its capture.
- **2026-12-01 (landed):** `#embedConsole` now builds up to three turn
  fragments from `terminalChapters` over the same `#consoleLines`; each card
  shows the turn label, line count and first committed line, with one parent
  edge. `reveal`/a fragment click returns to the line band, frames the turn
  window and focuses the turn's first line. The task badge is unchanged. The
  `console-fragments` capture is generated at
  `docs/screenshots/pi-durable/console/console-fragments.png`; the field band
  stays opt-in. `tests/fragments.spec.ts` and the updated `tests/grow.spec.ts`
  pass; `reading`/`zoom-lod` keep their three known HEAD click/hover timeouts.
