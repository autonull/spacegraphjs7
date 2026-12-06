# TODO59.brainstorm — One fold, many surfaces

> Status: exploration (2026-12-01, aligned to the vector spine). Not a plan; no
> code is authorised. This file keeps the design space open while `TODO59.md`
> records the first executable slice. The spine is fixed: the existing vector
> console is the product; the transcript is its line band. The soft choices are
> bands, growth/lens, the mixed camera and the default. Every idea needs a
> second consumer and evidence; a DOM transcript is excluded.

## 0. Stance

This is not a “graph app with a text mode” or a “terminal app with a graph
button”. The novel object is a **continuum between reading and topology**:

- **One fold** is the only fact source.
- **Text is the base layer; topology is the instrument.**
- **Zoom is the mode switch**, not a toolbar.
- **The composer never leaves.**
- **Selection is the thread.**
- **Reading position is sacred.**
- **Grow, don’t navigate away. Peek, don’t replace.**
- **The graph answers “why”; the transcript answers “what”.**
- **Delete anything without a second consumer.**

The spine is no longer open: the existing vector console is the product. The
transcript is its line band; the graph is its field band. A DOM transcript was
tried and reverted (`TODO59.md` E12); it is not an option for the product. The
open questions are the band thresholds, the growth/lens, the mixed camera and
the default, not whether to add a parallel text surface.

### The winning direction

- **One vector scene** at `#canvas`; the console is its line band.
- **Zoom is the mode**: line → turn → task → session, one camera.
- **Grow is local**: a line unfolds its recorded neighbourhood in the same
  scene; no side panel, no DOM list.
- **The old console is the base**: dense lines, inline tokens, chapters,
  selection, tail and growth already exist. Extend them; do not replace them.
- **Profitable**: one renderer, one fold, one selection, fewer lines of code,
  no second transcript. Success is measured by time-to-answer and fewer wrong
  turns, not by a prettier mock.

## 1. Hard invariants vs soft choices

| Kind      | Items                                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hard**  | One fold; stable ids; one selection id; one composer; one vector scene; no parallel transcript; one catalog; no inferred edges; text stays text |
| **Soft**  | Band thresholds; growth/lens; mixed camera; motion; labels; grouping; default band                                                              |
| **Gated** | Default promotion; immersive/graph-first default; release/hosted flagship; a new renderer or store                                              |

A hard invariant may not be traded for a demo. A soft choice must be reversible
and must not leak into the public API before a second consumer.

## 2. The surface stack

Instead of `view: graph | transcript | ...`, model the UI as a **host-owned
stack** of four slots. It is view state, not a new library contract.

```
SurfaceStack = {
  base:    transcript | timeline | tasks | notebook | docs | diff
  lens:    none | grow | portal | constellation | fractal | focus
  overlay: none | minimap | legend | diff | trace | search
  composer: always (except presentation)
  selection: committed node id
  reading: focused line / tail / scroll anchor
}
```

- The **base** is the reading surface. It is the only slot a new user needs.
- The **lens** is a bounded secondary projection around the selection. It never
  owns facts; it is a view of the same fold.
- The **overlay** is contextual chrome: minimap, legend, diff tone, trace spans,
  search facets.
- The **composer** is always mounted. It is never cloned.
- The **selection** and **reading** positions survive every stack change.

The stack makes the design combinatorial without shipping a mode picker. A host
ships two or three presets, not eighteen modes. The lab can try any stack.

### 2.1 Base candidates

| Base                           | Best for                                      | Weak for                | Existing material                                                          |
| ------------------------------ | --------------------------------------------- | ----------------------- | -------------------------------------------------------------------------- |
| **Line band (vector console)** | first run, reading, composing, copying, order | topology, long sessions | `terminalPlace`, `terminalLODFor`, `mountTerminalSink`, `terminalChapters` |
| **Timeline**                   | long-running work, waits, replay              | reading prose           | `terminalChapters`, `time-travel`, `planView`                              |
| **Tasks**                      | multi-agent, ownership, gates                 | first run, prose        | `buildWorkflowView`, `planView`, `Windows`                                 |
| **Notebook**                   | code/analysis, input/output cells             | large histories         | `terminalLineHTML`, `innerTree`, `terminalFacets`                          |
| **Docs**                       | documents, plans, reading                     | agent work              | `mountReading`, `readingOrder`                                             |
| **Diff**                       | review, parent/child                          | first run               | `terminalDiff`, `diffKernels`, `GraphDiffView`                             |

### 2.2 Lens candidates

| Lens              | Metaphor                                           | Reuse                                          | Kill if                                       |
| ----------------- | -------------------------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| **Grow**          | a line unfolds into its local graph                | `terminalGrow`, `innerTree`, `extractSubgraph` | text becomes unreadable; growth clips         |
| **Portal**        | a node opens a strip of its recorded lines         | `terminalLineHTML`, `extractSubgraph`, `Trail` | it is just a tooltip; no selection continuity |
| **Constellation** | the selection sits at the centre of its neighbours | `terminalGrow`, `terminalLens`                 | it hides the reading position                 |
| **Fractal**       | zoom out to owner clusters and back to the line    | `fractalModel`, `scaleAtFractal`               | selection or text is lost                     |
| **Focus**         | attention as geometry, not only colour             | `computeFocusOverlay`, `diffPositions`         | motion sickness or unreadable text            |

### 2.3 The stack is not a plugin VM

Do not turn this into a generic surface plugin system yet. Keep it host-local
view state with a small union of literals. Promote a `Surface`/`Projection`
interface only when a **second host** needs it, and only through the promotion
template. The stack is a design tool for experiments, not a public API.

## 3. Leverage inventory

These are already here. The brainstorm is mostly about **new combinations**, not
new primitives.

| Material                                                                                                                                   | What it unlocks                           | Constraint                       |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | -------------------------------- |
| `TerminalLine`, `terminalLineHTML`, `terminalPlace`, `terminalLayout`                                                                      | one text model; DOM and graph can read it | text stays text; no second store |
| `terminalGrow`, `innerTree`, `extractSubgraph`                                                                                             | line → bounded subgraph; node → strip     | no inferred edges                |
| `terminalChapters`, `terminalFacets`, `terminalSearch`, `terminalRange`, `terminalLens`                                                    | reading, turns, facets, ranges, peek      | one selection id                 |
| `terminalDiff`, `diffKernels`                                                                                                              | review as text tone and graph colour      | no invented diff                 |
| `fractalModel`, `scaleAtFractal`, `mountFractalSurface`                                                                                    | the field and the zoom continuum          | one renderer                     |
| `mountFractalScrollback`, `mountFractalRepl`, `mountReading`                                                                               | transcript, composer, docs bases          | one composer, moved not cloned   |
| `GraphSearch`, `GraphFind`, `GraphCompare`, `GraphDiffView`, `GraphPeek`, `GraphDetail`, `GraphMinimap`, `GraphBreadcrumbs`, `GraphLegend` | instruments on the field                  | one selection                    |
| `Windows`, `GraphWindow`, `WindowItem`                                                                                                     | detachable surfaces                       | no second store                  |
| `Trail`                                                                                                                                    | one history across surfaces               | no second history                |
| `buildWorkflowView`, `planView`, `classifyTrace`                                                                                           | owners, waits, gates, spans               | committed facts only             |
| `weaveFactsFrom`, `MODES` (13)                                                                                                             | the widest set of representations         | lab only until study             |
| `turnGraphModel` / `turnSubgraph`                                                                                                          | one turn as an inline graph               | no new turn model                |
| `computeFocusOverlay` / `useFocusOverlay`                                                                                                  | attention geometry                        | host policy                      |

## 4. Bridge experiments

Each row is a lab experiment with a `JOB:` line. None is authorised; each needs
a demo, a second consumer and an E2E before promotion. The “Measure” column is
the evidence that decides it.

### 4.1 Reading experiments

| ID  | Metaphor           | JOB                                                                                              | Reuse                                                                          | Measure                           | Kill if                                         |
| --- | ------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | --------------------------------- | ----------------------------------------------- |
| X1  | **Line rails**     | A reader keeps the transcript and sees aligned graph rails; a chip click refocuses the line.     | `mountFractalScrollback`, `terminalChapters`, `terminalGrow`, `terminalFacets` | time-to-answer, refocus count     | text is squeezed; the rails duplicate the graph |
| X2  | **Node portal**    | A graph reader opens a terminal strip on a node; a strip line selects without leaving the graph. | `terminalLineHTML`, `extractSubgraph`, `Trail`, `GraphPeek`                    | wrong turns, selection continuity | the strip is a tooltip; no reading              |
| X3  | **Notebook**       | Each step is an input/output cell with a strip of recorded neighbours.                           | `terminalLineHTML`, `innerTree`, `terminalFacets`, `terminalLens`              | comprehension, copy success       | it becomes a second document store              |
| X4  | **Step ledger**    | Rows are steps; columns are time, status, tokens, owner and recorded links.                      | `weaveFactsFrom`, `terminalLineHTML`, `Trail`                                  | scan time, sort success           | it hides the fold or invents columns            |
| X5  | **Time base**      | The timeline is the base; the graph opens as a lens; no second store.                            | `terminalChapters`, `time-travel`, `planView`                                  | replay success, time-to-orient    | the transcript is lost                          |
| X6  | **Docs + minimap** | A reader reads docs and sees the fact minimap; selecting a doc line reveals the fact.            | `mountReading`, `readingOrder`, `GraphMinimap`                                 | reveal success, reading time      | docs and facts diverge                          |

### 4.2 Growth experiments

| ID  | Metaphor               | JOB                                                                       | Reuse                                                     | Measure                           | Kill if                               |
| --- | ---------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------- | ------------------------------------- |
| X7  | **Line → local graph** | A focused line unfolds its recorded neighbourhood; the transcript stays.  | `terminalGrow`, `innerTree`, `extractSubgraph`            | “why” success, growth use         | it clips, overlaps, or hides the line |
| X8  | **Fold / unfold**      | A line group folds into one node and unfolds in place.                    | `innerTree`, `diffPositions`, `playRepresentationChanges` | orientation, collapse success     | the reading position is lost          |
| X9  | **Lasso scope**        | Brush a range of lines and lift it into a scope frame; no inferred nodes. | `terminalRange`, `extractSubgraph`, `GraphLasso`          | scope success, selection accuracy | the frame invents a group             |
| X10 | **Gravity focus**      | Hovering a line gathers its neighbours; unrelated lines dim; text stays.  | `computeFocusOverlay`, `diffPositions`                    | find time, motion comfort         | motion sickness; text unreadable      |
| X11 | **Constellation**      | The selection sits at the centre; recorded neighbours sit on a ring.      | `terminalGrow`, `terminalLens`                            | neighbour recall, selection       | it replaces the transcript            |
| X12 | **Fractal clusters**   | Zoom out to owner clusters and back to the same line.                     | `fractalModel`, `scaleAtFractal`, `mountFractalSurface`   | zoom-back success, orientation    | selection or text is lost             |

### 4.3 Mixed and navigation experiments

| ID  | Metaphor                 | JOB                                                                                             | Reuse                                                               | Measure                     | Kill if                                |
| --- | ------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------- | -------------------------------------- |
| X13 | **List–graph continuum** | Zoom out: line → chapter → card; zoom in: back to the same line, with selection.                | `terminalChapters`, `fractalModel`, `playRepresentationChanges`     | zoom-back, wrong turns      | text becomes unreadable or motion sick |
| X14 | **Weave**                | Transcript and graph stay mounted around one selection; split or stacked.                       | `MODES` `weave`, `mountFractalScrollback`, `mountFractalSurface`    | comparison success, clutter | two surfaces duplicate each other      |
| X15 | **Causal tour**          | Travel the recorded edge path from a failure to its cause; the transcript follows.              | `edgePath`/`Trail`, `terminalChapters`, `playRepresentationChanges` | cause success, path recall  | it infers a cause or loses the line    |
| X16 | **Command graph**        | Commands and their outcomes form a small graph; running a command selects its result.           | `rankedSearch`, `matchCommand`, `terminalConsoleCommands`           | command discovery, time     | it becomes a second command registry   |
| X17 | **Windows**              | Detach a transcript or node into a window; one selection, one composer.                         | `Windows`, `GraphWindow`, `terminalLineHTML`                        | side-by-side success        | it clones the composer or store        |
| X18 | **Session atlas**        | A whole session as chapters, tools, failures and commits; open the transcript at the selection. | `planView`, `terminalChapters`, `replay`, `Trail`                   | orientation, time-to-find   | it becomes a poster, not a map         |
| X19 | **Team cockpit**         | A lead steers one agent and sees the team topology; the transcript shows that agent.            | `buildWorkflowView`, `Windows`, `Trail`, `terminalLineHTML`         | steer success, ownership    | it invents delegation                  |
| X20 | **Diff weave**           | Parent/child diff as text tone and graph colour from one fold.                                  | `terminalDiff`, `diffKernels`, `GraphDiffView`                      | review time, diff accuracy  | it invents a changed node              |

### 4.4 The three experiments to run first

1. **X13 List–graph continuum** — the spine. Wheel/zoom from line to chapter
   and back; one camera, one selection. If this is not legible, stop and fix
   density/camera; there is no fallback to a DOM transcript.
2. **X7 Grow** — the local bridge. A focused line unfolds its recorded
   neighbourhood in the same scene; `Esc` collapses.
3. **X2 Node portal** — the reverse direction. A graph node opens a strip of its
   lines; a strip line selects without leaving the graph.

These are the same scene, not three pages. If they fail, the vector console is
not viable as the product; do not replace it with a DOM list. If they win, they
are the evidence for P0.1–P1.2. Do not promote them before the five-task study.

## 5. The killer interactions

The paradigm needs a small number of memorable verbs, not a mode picker:

| Verb       | From         | Result                              | Constraint                        |
| ---------- | ------------ | ----------------------------------- | --------------------------------- |
| **Grow**   | a line       | a bounded local graph               | transcript stays; `Esc` collapses |
| **Peek**   | a node       | a strip/lens of recorded neighbours | no navigation away                |
| **Portal** | a node       | a terminal strip of its lines       | selection stays                   |
| **Fold**   | a line group | one summary node, in place          | reversible                        |
| **Lasso**  | a range      | a scope frame                       | no inferred group                 |
| **Travel** | an edge      | a causal tour                       | recorded edges only               |
| **Weave**  | a selection  | transcript + graph side by side     | one selection                     |
| **Morph**  | zoom         | line → chapter → card               | reduced motion snaps              |

The composer and the selection are the two constants. A verb never changes the
fold; it changes the projection.

## 6. Hypotheses and what would falsify them

| ID  | Hypothesis                                    | Experiment                               | Falsified if                                       |
| --- | --------------------------------------------- | ---------------------------------------- | -------------------------------------------------- |
| H1  | Transcript-first lowers first-run cost        | empty state + first prompt vs graph base | new users answer slower or need help               |
| H2  | Grow from a line is the bridge                | X7 vs a mode switch                      | “why” success does not improve, or reading suffers |
| H3  | Weave is for comparison, not first-run        | X14 with new/power users                 | new users are slower or more confused              |
| H4  | Timeline is better for long/multi-agent runs  | X5 vs transcript                         | orientation or time-to-answer is worse             |
| H5  | Notebook is better for code/analysis          | X3 vs transcript                         | copy or comprehension is worse                     |
| H6  | Vector console is a lens, not a base          | X13/X9                                   | selection, copy or a11y is lost                    |
| H7  | The graph helps “why” and hurts “what”        | task matrix                              | the graph wins reading tasks                       |
| H8  | Remember the last stack; no universal default | return visits                            | users are slower after a restart                   |
| H9  | One fold is enough; no second store           | all experiments                          | any view needs its own facts                       |

A hypothesis that fails is a valid result. Publish it, do not hide it.

## 7. Flexibility mechanics

- **Lab first.** Build in `app/demo/html/interaction/` with a `JOB:` line and a
  card. No app default until the demo has a second consumer.
- **View state only.** The stack lives in `TabRegistry`/URL; it never writes a
  durable fact.
- **One URL field per promoted axis.** Keep `view`; add `bridge`/`grow` only
  when a slice is promoted. Experiments use `?labs=1&exp=...`, not a new grammar.
- **Feature flags by lab entry.** The app exposes experiments behind `?labs=1`;
  no new global flag system.
- **Second consumer.** A component is promoted only when Pi Durable and Pi Agent
  (or the demo plus one app) use the same selector and command id.
- **Consume-or-delete.** A stub with no consumer is deleted. `consoleEmbed` is
  the first candidate.
- **No premature abstraction.** Do not create `Surface`, `Bridge` or `Projection`
  interfaces until two experiments need the same shape.
- **No default promotion.** ADR 0008 and the five-task study govern any default.
- **Reversibility.** Every experiment has an off switch and a delete path. No
  experiment owns a durable format.

## 8. Anti-patterns that paint us into a corner

- **A parallel DOM transcript or list.** This is exactly the failure that was
  reverted (`TODO59.md` E12). The console is the line band of the vector scene.
- **A `13px/1.55` list in an `860px` column.** It wastes space and loses the
  existing density; use the band.
- A single binary `graph | transcript` mode.
- Shipping all 13 weave modes as app buttons.
- A generic surface/plugin VM before two consumers.
- A second graph store, text index, command registry or codec.
- Canvas-only text with no selection, copy or screen reader.
- A graph-first default before the study.
- A 3D/immersive default because it demos well.
- Hiding or cloning the composer.
- Over-animating the camera or growth.
- Virtualizing the transcript before a measured long-session problem.
- Letting the `?shot=` fixture leak into first run.
- Adding URL fields for every experiment.

## 9. Experiment sequencing

| Wave  | Experiments                                                         | Why now                                                      | Gate                                           |
| ----- | ------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------- |
| **A** | X13 Continuum, X7 Growth, X2 Node portal                            | the spine is the vector console; these prove it in one scene | lab + line/turn/line capture + second consumer |
| **B** | X1 Line rails, X14 Weave, X8 Fold                                   | adds reading rails and the mixed camera                      | A evidence; E2E                                |
| **C** | X5 Time base, X9 Lasso, X10 Gravity, X11 Constellation, X12 Fractal | power-user orientation                                       | B evidence                                     |
| **D** | X3 Notebook, X4 Ledger, X16 Command graph, X20 Diff                 | code/review jobs                                             | C evidence                                     |
| **E** | X17 Windows, X18 Atlas, X19 Team                                    | multi-agent control                                          | a real team consumer                           |
| **F** | Morph, study, promotion                                             | high risk, high novelty                                      | measured need + study                          |

Wave A is the first app slice P0.1; it does not change the app default. Waves
B–F stay in the lab until their gates are met.

## 10. Measures

- **First run:** time to first prompt, time to first answer, help opens.
- **Reading:** time to find a passage, copy success, scroll-back count.
- **Topology:** “why” success, wrong turns, neighbour recall.
- **Bridge:** grow use, collapse/return success, zoom-back success, band switches.
- **Error recovery:** retry/cancel success, time to recover.
- **A11y:** keyboard path, focus return, screen-reader order, contrast.
- **Preference:** 1–5, quote, negative-result section.
- **Cost:** lines of code, new public API, new renderer, new store, a parallel
  transcript (must be zero).

A result is evidence only when the task and the measure are pinned. A
preference alone is not a study.

## 11. Open questions

| Question                                             | Current lean                                                                             | Gate     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------- |
| Is the transcript a DOM column or a line projection? | DOM column over `TerminalLine`; the graph renderer stays the field                       | X1/X13   |
| Is the base always the transcript?                   | no; transcript for first run, timeline for long runs, tasks for teams, notebook for code | H1/H4/H5 |
| Is weave the mixed mode?                             | yes, one selection + two surfaces                                                        | X14      |
| Does `setView` become `setProjection`?               | keep the existing names; add a `stack` only when promoted                                | X1       |
| Does `consoleEmbed` survive?                         | replace with `NodePortal`; delete the stub                                               | X2       |
| How long can the transcript be?                      | measure; virtualize only past a recorded threshold                                       | X1       |
| Is the graph ever first?                             | only after a recorded study win; not now                                                 | H7/H8    |
| How many presets ship?                               | two or three, not thirteen                                                               | study    |
| How do we keep the novel paradigm legible?           | small verbs, one composer, one selection, text as text                                   | all      |
