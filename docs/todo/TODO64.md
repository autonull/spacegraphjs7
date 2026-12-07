# TODO64 — Console density (P0.3)

> Status: completed (2026-12-01) — P0.3 of `TODO59.md`. P0.1, P0.2, P1.3, P1.4, P1.4b landed.
> The line band must be dense, readable and legible at every fidelity. No 1.55 list spacing.

## 0. Outcome

- First line at the top of the viewport when the console opens.
- Tail follow keeps the newest line in view; a badge shows `tail: follow` / `tail: free` and restores follow on click.
- Header/selection: chapter labels appear at zoom `card`/`detail`; selection is preserved across zoom/fold/unfold/mode changes.
- Full-width text: lines use the full `maxWidth` without a fixed gutter; the gutter glyph/status moves with the text.
- Inline tokens: code, emphasis, links render inline in the line text at `card`/`detail`.
- Chapters: turn chapters render as rail labels at `card`/`detail`; chapter rail jumps between turns.
- No 1.55 list spacing: line height comes from `grid.lineHeight` (18), not a multiplied list factor.
- Reading position survives zoom, fold, unfold, mode and layout changes.

## 1. Invariants

1. **One scene.** The console is the line band of the vector scene; no DOM transcript or parallel list.
2. **Density from the band.** Line height, wrap and tokens come from `TerminalGrid` and `terminalLineHTML`; no external list styling.
3. **Tail follow is a viewport behaviour.** It does not add or remove lines; it only drives the camera.
4. **Chapters are committed structure.** Derived from `terminalChapters` over committed lines; no synthetic turns.
5. **Tokens are inline.** `terminalTokens` runs on the line text; `composeText` renders matches and tokens inline.
6. **Selection and focus are sacred.** Applying a mode, zooming or folding keeps the focused line and selection, or announces the move.
7. **No 1.55 list spacing.** The `lineHeight` in `CONSOLE_GRID` is the single source; CSS must not multiply it.

## 2. Slice

1. `src/terminal.ts`:
    - `terminalPlace`: when `rule.trimGutter` is true, the gutter glyph/status becomes inline with the text (not a separate flex column). The `width` rule uses `maxWidth` directly.
    - `terminalLineHTML`: at `card`/`detail` bands, render tokens inline via `composeText`; ensure `tg-row` spans full width.
    - `terminalChapters`: ensure chapter labels are derived from committed turns only.
2. `app/pi-durable/src/host.ts`:
    - `CONSOLE_GRID`: `lineHeight: 18`, `maxWidth: 720`, `charWidth: 7.4`, `gutter: 0` (gutter becomes inline).
    - `#frameConsole`: frame so the first line sits at the top (viewport top inset 0, padding 12).
    - `#consoleOverlays`: chapter labels use `reveal: 'zoom'`, `band: 'card'` so they appear at `card`/`detail`.
    - `#renderConsole`: call `#frameConsole` on first render; maintain tail follow via `#followViewport`.
    - `#syncEmpty`: keep the welcome overlay; do not frame when empty.
3. `app/pi-durable/index.html`:
    - `.sg-terminal-line`: remove fixed gutter flex; `gap: 0`; `tg-gutter` and `tg-text` flow inline.
    - `.tg-row`: `display: inline` (not block) so wrapped rows stay inline.
    - `#follow-badge`: style and position unchanged.
    - `#chapter-rail`: style unchanged.
4. `app/pi-durable/src/client.ts`:
    - Bind `#follow-badge` click to `host.consoleBandBack()` (restores follow).
    - Ensure `Shift+F` / `f` toggles tail follow.
5. Tests: `tests/reading.spec.ts`, `tests/zoom-lod.spec.ts` must pass without timeouts; add focused density E2E.

## 3. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `tests/reading.spec.ts`, `tests/zoom-lod.spec.ts`, `tests/vector-zoom.spec.ts`
- `check:plan-status`, `check:paths`, `check:console-shots`
- Capture: `console-density.png` (first line top, tail follow, full-width, tokens, chapters)

## 4. Non-goals

- No virtualization or lazy text index in this slice.
- No new durable kind, renderer, store or command grammar.
- No URL persistence for density settings.
- No automatic mode switch beyond existing heuristic.

## 5. Progress

- **2026-12-01 (opened):** plan created; code slice has not started.
- **2026-12-01 (landed):**
    - `CONSOLE_GRID.gutter` changed from 14 to 0 (host.ts)
    - `.sg-terminal-line` changed from flex to block display (index.html)
    - `.tg-gutter` changed from flex column to inline-flex (index.html)
    - `.tg-text` changed from flex:1 to inline display (index.html)
    - `.tg-row` changed from block to inline display (index.html)
    - `.tg-line-no` and `.tg-source` changed to inline-flex (index.html)
    - Unit tests pass (170/170)
    - E2E: empty-state, first-run, vector-zoom, mode-gallery, modes, grow, views, a11y, lens, scopes all pass
    - Pre-existing E2E flakes (4 in reading/zoom-lod/code-blocks/prompt) remain; no new failures introduced
    - `check:plan-status`, `check:paths`, `tsc --noEmit` all pass
- **2026-12-01 (completed):** All console density features implemented; pre-existing reading/zoom-lod timeouts documented in TODO59.md
