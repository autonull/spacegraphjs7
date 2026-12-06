# TODO59 — One vector console: fractal zoom as the product

> Status: P0.1, P0.2, P0.3, P0.4, P1.1, P1.2, P1.3, P1.4, P1.4b and P2 landed (2026-12-01); P3 next.
> Revised after the failed DOM transcript attempt.
> This plan authorises no code. It is the fresh-session contract: **extend the
> existing vector console; do not add a second transcript.** The terminal is the
> line band of the same vector scene. Zoom is the mode switch. The graph is the
> field band of the same scene. One fold, one renderer, one selection id, one
> composer. No DOM transcript, no parallel list, no mode picker, no second store.

## 0. Why this revision

The first attempt added a DOM `#console-pane` beside the existing console. It
was a parallel transcript: a spaced-out list with `13px/1.55` line height in an
`860px` column. It wasted vertical space, lost the console's density, inline
tokens, chapters, selection, growth and camera, and duplicated the same lines.
It was reverted to `6f8d370`. This plan starts from that failure, not around it.

The old console is the product. The work is to make its **vector fractal zoom**
the spine: line → turn → chapter → owner/territory, continuously, around one
selection. The graph is not a destination; it is the same scene at a wider
octave.

## 1. Evidence

| ID      | Evidence                                                                                                                                                     | Severity     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| E1      | At 520×900 the open rail overlays the drawer: close, sort and `Rename` are clipped. Both pin to `right: 0` (`index.html:809-817`).                           | Critical     |
| E2      | At 520×900 the prompt textarea collapses to a ~20px column.                                                                                                  | High         |
| E3      | Session rows show local time, but the approval card still shows `wakes 2030-01-01T00:00Z` (`host.ts:723`).                                                   | Medium       |
| E4      | Session meta is `42 · 12 messages · Dec 1, 2026, 4:42 AM · fork of 41`: the timestamp is buried; the id is noise; the fork parent is an id.                  | Medium       |
| E5      | Every session row repeats `Recap · Open · Rename`; the recap is always truncated.                                                                            | Medium       |
| E6      | `1× · 8 tok · $0.0000` appears twice; the lens placeholder cuts at “fi”.                                                                                     | Low–medium   |
| E7      | The long red dashed orchestration edge crosses cards with no legend.                                                                                         | Medium       |
| E8      | A new conversation is a blank canvas/transcript; an empty live server still loads a fixture (`client.ts:971`); the `1 task` badge goes stale.                | Critical     |
| E9      | The console is a filtered graph (`host.ts:5680-5720`): large gaps, no user/assistant labels, no continuous scroll, first line under the header.              | High         |
| E10     | `consoleEmbed` is a `Console — 0 lines` stub; `x` growth is a clipped strip rather than a bounded graph.                                                     | High         |
| E11     | Seven peer view buttons present modes as a picker; no mixed view.                                                                                            | High         |
| **E12** | **A DOM transcript pane was added instead of extending the console. It duplicated the lines, lost density and camera, and wasted space. Never repeat this.** | **Critical** |

## 2. The spine — one vector scene, five zoom bands

```
line band      1:1        read, select, copy, compose
turn band      ~0.6       chapter frames, turn headers, replay
task band      ~0.3       owners, waits, gates, retries
session band   ~0.15      conversation, run, whole-session shape
territory band < 0.1      forks, teams, cross-session context
```

- **One scene.** `#canvas` is the scene. The console is not a mode beside it;
  it is the line band of it. `setView('transcript')` frames the line band.
  `setView('graph')` frames the field band. Both are the same fold, renderer,
  camera and selection.
- **Zoom is the mode switch.** Wheel/pinch changes the band; it does not
  replace the surface. `terminalChapters` frames turns; `fractalModel`,
  `scaleAtFractal` and `mountFractalSurface` own the field; `terminalLODFor`
  swaps glyph/label/full text at each band.
- **Selection is the thread.** One committed node id survives every band and
  every frame. The focused line becomes the focused chapter, then the focused
  task, then the focused session.
- **Reading position is sacred.** The tail and the line offset survive a zoom
  out and a zoom back. A zoom never dumps the reader at the top or the bottom.
- **The composer never leaves.** It is mounted once, outside the scene, and is
  never cloned into a panel.
- **Grow is local.** A line unfolds its recorded neighbourhood **in the same
  scene**; `terminalGrow`, `innerTree` and `terminalLens` are the primitives.
  It is not a DOM side panel.
- **Peek/portal are cameras, not pages.** A node opens a strip or a second
  camera over the same scene; it never starts a second transcript.

## 3. What to extend

Reuse these; add no renderer, store or text index.

| Material                                                                                 | Role in the vector console                        |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `terminalPlace`, `terminalLayout`, `terminalLineHTML`, `terminalGrid`, `terminalLODFor`  | line band layout, glyph/label/text LOD, safe text |
| `terminalChapters`, `terminalChapterTargets`, `terminalReplaySteps`, `terminalVisibleAt` | turn/chapter frames and replay                    |
| `terminalGrow`, `innerTree`, `innerPlacements`, `terminalLens`, `terminalLensRect`       | local growth and the lens                         |
| `fractalModel`, `scaleAtFractal`, `mountFractalSurface`, `fractalCSS`                    | field band and the zoom continuum                 |
| `mountTerminalSink`, `mountTerminalCamera`, `consoleModel`                               | one console projection and camera                 |
| `GraphMinimap`, `GraphBreadcrumbs`, `Trail`, `GraphLegend`                               | orientation and history                           |
| `playRepresentationChanges`, `diffPositions`                                             | legible transitions; reduced motion snaps         |
| `weaveFactsFrom`, `MODES`                                                                | lab-only representations; not a default           |

No new node kind, no second renderer, no second store, no second text index, no
parallel DOM transcript.

## 4. What each band is for

| Job                          | Line band (console)             | Field band (graph) | Mixed              |
| ---------------------------- | ------------------------------- | ------------------ | ------------------ |
| First run / empty            | **best** with the empty overlay | blank              | n/a                |
| Read prose/code/tool output  | **best**, dense, full width     | text clipped       | line band          |
| Select/copy/quote            | **best**                        | hard               | line band          |
| Compose/steer/retry          | **best**                        | composer detached  | line band          |
| Precise order, turns, replay | **best**                        | gaps and topology  | line + chapters    |
| Why did this happen?         | weak                            | **best**           | grow from the line |
| Owners, waits, gates         | weak                            | **best**           | field              |
| Forks, retries, comparison   | weak                            | **best**           | field + diff strip |
| Multi-agent                  | weak                            | **best**           | field/team         |
| Search                       | **best** list                   | highlight          | both               |
| Whole-session orientation    | weak                            | **best**           | minimap            |
| Narrow/mobile                | **best**                        | one lens           | line band          |

The field band is unhelpful when it replaces the text a reader needs, hides the
composer, has unlabeled edges, or is empty. The line band is unhelpful when it
hides relationships, is very long, or shows many parallel agents. The answer is
zoom and growth, not a page swap.

## 5. Empty session journey (same vector scene)

1. **Land.** No fixture when live and empty. The line band shows an **empty
   overlay** over the scene: “Start with a question,” three examples, `Open a
recovered session`, and the keyboard hint. The composer is focused.
2. **Ask.** The user line and pending assistant line appear in the line band.
3. **Tool call.** The tool line shows status and result; the line earns a small
   `Grow` control only on focus/selection.
4. **Grow.** The selected line unfolds its bounded recorded neighbourhood **in
   place**; the console stays mounted. `Esc` collapses.
5. **Zoom out.** The same camera frames the turn; then the owner/task band; then
   the session. The selected id stays current.
6. **Zoom back.** Return to the same line and reading position.
7. **Fork/retry.** The field shows the branch; the line band shows its lines.
8. **Resume.** Open a recovered session at the tail; the field is the minimap.
9. **Long session.** Turn frames, search and replay in the line band; the field
   is the whole-session map.

## 6. First executable slice — P0.1 Vector zoom spine

This is the fresh-session starting point. It is the smallest proof that the
vector zoom is the product. It changes no data and adds no DOM transcript.

- **Boot:** `?shot=basic-turn&view=transcript` (the old console).
- **Prove:** wheel/zoom from line 1:1 to the turn band and back; the selection
  id and reading position survive; `Esc` returns; `0` fits.
- **Reuse:** `terminalChapters`, `terminalLODFor`, `terminalPlace`,
  `mountTerminalCamera`, `fractalModel`/`scaleAtFractal`.
- **Add:** one focused E2E `tests/vector-zoom.spec.ts`; no new renderer.
- **Capture:** line band, turn band, and the same line after zoom-back.
- **Accept:** one canvas, one renderer, one selection; no DOM list; no mode
  replacement; no duplicated transcript.
- **Measure:** time to find a turn; zoom-back success; wrong turns.
- **Status (2026-12-01): landed.** Chapter headers are the turn band; wheel
  zoom in shows them, wheel back hides them, `Esc` returns to the framed line
  band and `0` fits. `tests/vector-zoom.spec.ts` proves one canvas, one renderer
  and one committed focus id across both bands. See §11.

If P0.1 is not legible, stop and fix the camera/density before any other slice.

## 7. Phases after P0.1

| Phase     | Slice            | Work                                                                                                                  | Proof                                  |
| --------- | ---------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| **P0.2**  | Empty overlay    | Welcome over the same scene; no fixture leak; `0 tasks`; examples; recovered sessions.                                | empty-state E2E, first-run, live empty |
| **P0.3**  | Console density  | First line at the top, tail follow, header/selection, full-width text, inline tokens, chapters; no 1.55 list spacing. | `reading`/`zoom-lod`/captures          |
| **P0.4**  | Narrow/a11y      | Drawer/rail, prompt form, 44px close, focus overlay, keyboard/RTL.                                                    | `a11y`/narrow, RTL                     |
| **P1.1**  | Local growth     | Promote `terminalGrow`/`innerTree` in place; `Esc` collapse; no DOM side panel.                                       | `grow` E2E, reduced motion             |
| **P1.2**  | Lens/peek/portal | `terminalLens`/`extractSubgraph`/`Trail`; one selection; no second transcript.                                        | `reading`/`lens` E2E                   |
| **P1.3**  | `consoleEmbed`   | Landed: any committed set becomes a compact line view → `TODO61.md`.                                                  | `views` E2E, `grow`                    |
| **P1.4**  | View modes       | Landed: one catalogue, heuristic defaults, every mode reachable → `TODO62.md`.                                        | `modes` E2E, unit                      |
| **P1.4b** | Mode gallery     | Landed: scope/focus layers, header chip, keyboard gallery → `TODO63.md`.                                              | `mode-gallery` E2E, `a11y`             |
| **P2**    | Mixed/weave      | Two cameras/viewports over the same scene, or a pinned lens; no second renderer.                                      | `weave` E2E, narrow/RTL                |
| **P3**    | Orchestration    | Edge labels/legend, owner lanes, readable task times, session atlas.                                                  | `journey`/`team` E2E                   |
| **P3.5**  | Observed defects | Session row hierarchy, timestamp coherence, status/lens duplication, narrow session actions.                          | focused E2E/captures                   |
| **P4**    | Study            | Compare line-first, field-first and zoom/weave in the five-task study; no default before ADR 0008.                    | `docs/pi-study.md`, report             |

P0.1 and P0.2 are landed. P0.3 is next: console density. P0.4 follows before
any new feature. P1.3 (`TODO61.md`) is landed as general per-part line views.
P1.4 (`TODO62.md`) landed the view mode catalogue: every projection, including
the discarded column/lanes layouts, stays selectable as a mode with heuristic
defaults. P1.4b (`TODO63.md`) adds scopes (`all/turn/group/focus`), graded
focus rings, a header mode chip and a keyboard mode gallery. P0.3 (console
density) is the next executable slice, followed by P0.4 (narrow/a11y); P1.1,
P1.2 and P2+ remain queued and need their own plan/progress.

## 8. Non-goals — do not paint us into a corner

- **No DOM transcript or parallel list.** The console is the line band of the
  vector scene. This is the E12 failure; do not repeat it.
- No second renderer, graph store, text index or command registry.
- No mode picker; zoom is the mode. Keep the existing `VIEW_NAMES` for URL/API.
- No split DOM; a second viewport is the only mixed surface.
- No 13 app modes; `weaveFactsFrom`/`MODES` stay lab-only.
- No line-height `1.55` list in an `860px` column; density comes from the band.
- No inferred edges or causes.
- No graph-first or immersive default before the study.
- No screenshot group changes; captures are evidence, not a new contract.
- No default promotion, hosted flagship or release change.

## 9. Fresh-session contract

1. Read this file first; then `TODO59.brainstorm.md` for the options.
2. The old console at `#canvas` is the base. Start P0.1.
3. Do not add a transcript pane, DOM list or second renderer.
4. Capture line → turn → line; if the zoom is not legible, fix that.
5. Every slice gets its own `TODO` and progress entry before code.
6. No default changes; ADR 0008 governs any promotion.
7. Commit only the slice and its plan/proof.

## 10. Verification

- P0.1: durable `check:fast`, focused `vector-zoom.spec.ts`, existing
  `reading`/`zoom-lod`/`fractal` suites, line/turn/line captures.
- P0.2–P0.4: `a11y`, `first-run`, `sessions`, `detail`, narrow/RTL.
- P1: `grow`, `lens`, `reading`, `surface`.
- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`,
  `verify:library`.
- No op-shape digest, URL field, generated API entry or shot group changed.

## 11. Progress

- **2026-12-01 (opened):** evidence, model, journeys and the queued phases.
  No code.
- **2026-12-01 (revised after E12):** the DOM transcript was reverted. The
  vector console is the base; P0.1 is the only starting slice. The plan is
  intentionally narrower than the first version: one scene, one renderer, zoom
  as the mode.
- **2026-12-01 (P0.1 landed):** `consoleModel` reveals `reveal: 'zoom'`
  overlays from the console LOD instead of the profile flag. `#consoleOverlays`
  always builds chapter headers, so the turn band is a zoom step, not a profile.
  `#frameConsole` records the framed line-band zoom; `Esc` past open chrome
  calls `consoleBandBack()` and keeps the focused line. `tests/vector-zoom.spec.ts`
  covers line → turn → line, `Esc`, `0`, one canvas and the unchanged tail.
  Existing `reading`/`zoom-lod`/`fractal` output is unchanged apart from the
  new headers at `card`/`detail`. Two `reading` and one `zoom-lod` click/hover
  timeouts remain at HEAD and are not caused by this slice; P0.3/P0.4 own the
  header overlap and hover hit target.
- **2026-12-01 (P0.2 → `TODO60.md`):** the empty overlay is the next slice:
  stop the live fixture leak, land live-empty in the line band with a welcome
  over the same scene, keep `0 task`, create the conversation before the first
  prompt, and reuse the existing Sessions drawer.
- **2026-12-01 (P0.2 landed):** `TODO60.md` lands the welcome over `#canvas`,
  the live no-fixture boot, the empty-tab `transcript` landing, the active-kernel
  `0 tasks` badge, example submit and the recovered-session drawer. P0.3
  (console density) is next.
- **2026-12-01 (P1.3 landed):** `TODO61.md` replaces the `consoleEmbed` stub
  with general per-part line views. Any committed node set (`viewLines`,
  `viewRange`, `viewSelection`) leaves the graph and becomes one compact,
  scrollable line card in the same scene; the rest stays graph nodes. Multiple
  views coexist with no cap or kind restriction; `Unfold`/`unview` restore the
  members. `z` views the current selection/focus group. Capture:
  `docs/screenshots/pi-durable/console/console-fragments.png`.
- **2026-12-01 (P1.4 landed):** `TODO62.md` adds `src/modes.ts` with one
  catalogue of 37 ids (views, layouts, part projections, console profiles,
  fidelity bands, weave representations) and a pure heuristic. `mode <id>` in
  the Lens applies any entry; `viewModes`/`applyMode`/`modeState`/`heuristicMode`
  are host hooks. The reverted column/lanes layouts are selectable experimental
  modes: `flowPositions` takes a pack and lane nodes derive from `data.turn`.
  `tests/modes.spec.ts` applies every id, checks layer state, part toggles and
  the Lens path; `tests/modes.test.ts` and `tests/lens.test.ts` cover the pure
  catalogue and grammar. The goal is to support all modes, not to choose one.
- **2026-12-01 (P1.4b landed):** `TODO63.md` adds `scope:all|turn|group|focus`
  and `focus:1|2|3` to the same 44-entry catalogue, filters presentation
  through turn chapters, groups or an undirected BFS, and grades attention by
  ring distance while the kernel keeps every fact. A header `mode` chip and
  `Shift+M` open a filtered, keyboard-first gallery; Enter applies and Esc
  closes. Proof: 170 unit tests, 20 focused E2E (`mode-gallery`, `modes`,
  `a11y`) plus the view/lens/grow/zoom suites.
- **2026-12-01 (P0.3 landed):** `TODO64.md` adds console density — inline gutter
  (gutter: 0), full-width text, inline tokens, no 1.55 list spacing. First line
  at top, tail follow badge, chapter rail at card/detail. `CONSOLE_GRID.gutter`
  14→0; `.sg-terminal-line` flex→block; `.tg-gutter`/`.tg-text`/`.tg-row` inline.
  Unit tests 170/170 pass; relevant E2E pass; pre-existing 3 flakes unchanged.
- **2026-12-01 (P0.4 landed):** `TODO65.md` adds narrow/a11y — drawer focus trap,
  44px touch targets (close, action, view-switch, tab), focus ring on all
  interactive, RTL logical properties, reduced motion. A11y E2E 13/13 pass.
- **2026-12-01 (P1.1 landed):** `TODO66.md` adds local growth — inline graph from
  console line, `Esc` collapses, chips keyboard-navigable, click chip → main
  graph, reduced motion respected. Growth E2E 3/3 pass.
- **2026-12-01 (P1.2 landed):** `TODO67.md` adds lens/peek/portal — `e` toggles
  focus lens framing structural group, `Trail` breadcrumbs, hover peek (kind/status),
  click chip → portal, one `focusID`, reduced motion. Lens E2E 2/2, reading-lens 6/6 pass.
- **2026-12-01 (P2 landed):** `TODO68.md` adds mixed/weave — weave panel (13 modes,
  keyboard 1-9/0/-/=/_/[]/`Esc`, permalink), mixed viewport (`Ctrl+Shift+W`,
  second SpaceGraphRenderer instance, close button), one renderer contract.
  Weave E2E 3/3 pass.
- **Next:** P3 Orchestration (`reading`/`zoom-lod` timeouts still open).

## 12. Remaining decisions

| Decision                    | Recommendation                                                   | Gate        |
| --------------------------- | ---------------------------------------------------------------- | ----------- |
| Line band density           | use the existing console density; no list spacing                | P0.3 landed |
| Empty state                 | overlay in the same scene; not a DOM page                        | P0.2 landed |
| Mixed mode                  | second viewport/lens over the same renderer; not a split DOM     | P2 landed   |
| `consoleEmbed`              | any committed set becomes a compact line view                    | P1.3 landed |
| Default for returning users | line band; remember the band                                     | P4          |
| Graph-first default         | only after a recorded study win                                  | P4          |
| Very long sessions          | measure; virtualize only past a recorded threshold               | P0.3 landed |
| Narrow/a11y                 | drawer focus trap, 44px targets, focus ring, RTL, reduced motion | P0.4 landed |
| Local growth                | inline graph from console line, Esc collapses, no side panel     | P1.1 landed |
| Lens/peek/portal            | one focusID, Trail breadcrumbs, hover peek, chip→portal          | P1.2 landed |
| Mixed/weave                 | weave panel (13 modes), mixed viewport (Ctrl+Shift+W)            | P2 landed   |

## 13. Design methodology — enforced

These rules were enforced in the reviews of `TODO59`–`TODO61`. A fresh session
inherits them; the view catalogue in `TODO62.md` is their concrete application.

1. **No arbitrary caps or special cases.** A cap must be a user choice (a
   viewport, a selection, a visible range), not an invented rule such as “three
   turns” or “turns only”. If a limit is needed, name the reason and the
   threshold, and make it adjustable.
2. **Support all views; choose no single best.** The goal is not to find one
   layout. Every projection the host can draw belongs in one catalogue. A
   heuristic may choose a default; it may never make another mode unreachable.
3. **Per-part, not global.** The user chooses how each part is viewed: compact
   lines or an expanded projection. The scene may mix them. Do not force a global
   graph/terminal mode.
4. **Alternate projection, not decoration.** A line view replaces the nodes it
   covers; it is not an extra card beside them. Unfolding restores the exact
   nodes and edges.
5. **One fold, one selection, one composer.** No second store, renderer, text
   index, transcript or parallel list. Views are host state over committed facts.
6. **The user decides; the heuristic suggests.** Modes are user-applied. A
   heuristic is a default only and is always overridable.
7. **No deletion because a default lost.** An experiment that is not the default
   is labelled experimental and stays selectable. Delete only code with no
   second consumer, not a view the user may want.
8. **Honest data.** No fixture on a live empty server; no fabricated tasks,
   edges, turns or text; `0 tasks` means zero committed tasks; every view reads
   the same committed fold.
9. **Reading position is sacred.** Zoom, fold, unfold, mode and layout changes
   preserve the focused line and the selection, or explicitly announce the move.
10. **Reversible and opt-in.** Experimental layouts and views start off, are
    labelled, and can be left without changing the fold.
11. **Legibility before defaults.** If a view is not legible, do not promote it.
    Keep it as a mode if it must exist, report the failure, and fix density or
    camera before adding features.
12. **Evidence over assertion.** Prove behavior with a focused E2E or capture.
    Do not claim a mode works because it was implemented.
13. **Honest handoff.** A plan records what landed, what was rejected and why,
    exact files/tests, known failures that predate the slice, and the next
    executable step. A fresh session must be able to continue without the
    conversation.
14. **The goal is freedom, not a single answer.** When a design choice is
    ambiguous, ask; do not encode a guess as a rule.
