# TODO21 — Pi Durable as an agentic orchestration workspace

> **Status: complete — P1–P4 landed.** Extends `TODO20.md` (O1–O8 complete) and `TODO19.md`
> (complete). This plan does not reopen a landed outcome. P1 is committed as
> `feat(pi-durable): land durable orchestration facts`, P2 as
> `feat(pi-durable): add one plan read model`, P3 as
> `feat(pi-durable): integrate one surface` and P4 as
> `feat(pi-durable): fold source facts into one kernel`. It started a new queue: turn the durable workspace from a _navigable
> session viewer with a single sleeping approval_ into a **usable orchestration tool** where plans,
> delegated agents, steering, approvals, retries and time travel are all committed facts in the one
> kernel, and where the console and the graph are two views of the same fold.

## 0. Outcome

At the end of this plan an operator can, in one browser tab and without leaving the workspace:

1. Read a **plan** as a task DAG: steps, owners, dependencies, waits, signals, retries and artifacts,
   all derived from durable task facts, never inferred from text.
2. **Delegate** work to task-owned agent conversations, watch them run as nodes with live status,
   steer or interrupt one, approve or reject a gate, and retry a failed step.
3. Drive the same actions from a **REPL grammar** (`/task`, `/agent`, `/plan`, `/steer`, `/approve`,
   …) that shares one command registry with the Lens and the console verbs.
4. Move the **read head** freely between transcript and graph: select a console line and its node
   reveals; select a node and its transcript line focuses; a persistent hybrid surface keeps both
   mounted and bound to one selection id.
5. Explain any state with **why / led-here / upstream / downstream** selectors over the same kernel,
   scrub back to a committed prefix, diff two branches, and export the result.
6. See **live execution**: task transitions, token/cost usage, wake deadlines and blocked reasons
   arrive on the one SSE stream and appear as read models, not as a second dashboard.
7. Start with a **plain terminal dialogue** and reach a **multi-agent workflow studio** without
   changing app, mode or kernel: zoom is the only scale switch, and every advanced affordance is a
   composition of the same primitives (`§4A`).
8. Follow the code an agent touched: scanned source files, symbols and recorded imports/references
   fold into the same kernel, disclose by scale, and open into moveable, resizable HUD windows that
   navigate back into the graph (`§4B`).

The non-goal is equally important: **do not build a second orchestration engine** and do not build a
second, "advanced" app. Pi Durable already is one engine; this plan exposes what it commits and
makes the same surface legible from one conversation to a hundred agents.

Execution is deliberately consolidated into **four vertical slices** (§5): facts → one read model →
one host pass → source reuse. This replaces the earlier thirteen-layer catalogue so that effort goes
into working journeys, not into thirteen rounds of host surgery and E2E churn.

## 1. Capability audit — what Pi Durable can do today

### 1.1 The durable substrate (strong)

| Capability                                                                                                     | Evidence                                                                |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| One server owns one `Harness`; storage is JSONL/memory/sqlite, recovered at boot                               | `app/pi-durable/src/server.ts:185-194`, `src/server.ts:194`             |
| One `ConversationView` watch per conversation, one SSE stream demultiplexed on `lastEventId`                   | `src/server.ts:240-251`, `src/server.ts:511-527`, `src/client.ts:35-51` |
| One task graph watch, broadcast to every tab on change                                                         | `src/server.ts:220-224`, `src/server.ts:299-306`                        |
| Prompts are durable submissions with request ids; retries are idempotent; `steer`/`followUp` map to `whenBusy` | `src/server.ts:548-591`                                                 |
| Fork at a committed entry; each tab keeps selection, camera, view and transcript position                      | `src/server.ts:592-621`, `app/pi-durable/README.md:44-46`               |
| Abort withdraws queued work; sleeping task wakes on a committed signal                                         | `src/server.ts:622-647`, `src/server.ts:63-102`                         |
| Read-only observer process opens the same JSONL and advertises its owner                                       | `src/server.ts:46-47`, `src/server.ts:291-298`, `src/server.ts:506-510` |
| Optional workshops (code mode, images) are installed behind env flags and advertised by health                 | `src/server.ts:148-183`, `src/api.ts:4-14`                              |
| Storage conformance runs against four backends at boot behind a flag                                           | `src/server.ts:314-412`                                                 |

Upstream goes considerably further than the app uses: `Harness.inspect()` reports scheduling state,
task inspection and queued submissions; `Harness.wake()` reports `active` and the next `at`
(`node_modules/@earendil-works/pi-durable/dist/harness/types.d.ts:790-855`, `.../harness/harness.d.ts:945-983`). Tasks can be conversation-owned or task-owned, can wait on other tasks with a join
policy, sleep until a time or signal, be background, be abort-marked, be blocked by a missing
definition, and own child conversations (`.../types.d.ts:361-416`, `.../harness/task-graph.d.ts:8-54`).
Tool invocations can park on `sleep` or `wait` and resume with a durable checkpoint
(`.../harness/types.d.ts:195-216`). Nested calls, memo keys, usage and telemetry are first-class.
**The app currently projects a small slice of this:** `translateTasks` emits status, phase, signals,
outcome, attempt, mode and a few edges (`src/translator.ts:217-265`); the Tasks view is a flat list
of those nodes (`src/host.ts:4584-4606`).

### 1.2 The projection (strong, but orchestration-poor)

- Every durable fact first becomes a generic `AgentEvent`, then idempotent `KernelOp`s with stable
  ids; no Durable type crosses into the browser; no `inferred-cause` edge is emitted
  (`src/translator.ts:44-49`, `src/translator.ts:75-112`, `src/translator.ts:267-305`).
- One folded kernel feeds seven placements — `graph`, `tasks`, `timeline`, `diff`, `docs`, `trace`,
  `transcript` — through one `ScopeSimulation` and one adapter (`src/host.ts:401`, `src/host.ts:418`,
  `src/host.ts:4349-4390`, `src/scenarios.ts:VIEW_NAMES`).
- The console is a real terminal projection: wrap rows, facets, overlays, chapters, selection,
  diff, graph edges and group frames all come from `spacegraphjs/terminal` (`src/console-model.ts:38-61`,
  `src/console-model.ts:72-160`).
- One command catalog drives the Lens grammar and the console verbs; every action resolves through
  the same `CommandRegistry` (`src/host.ts:3204-3355`, `src/lens.ts:1-83`).
- Provenance, attention, octaves, permalink, chapters, replay, story plates and a11y are in place
  (`src/provenance.ts`, `src/attention.ts`, `src/octaves.ts`, `src/address.ts`, `src/chapters.ts`,
  `src/replay.ts`, `src/stories.ts`, `tests/a11y.spec.ts`).

### 1.3 What is missing (the actual gaps)

| Gap                                  | Concrete symptom                                                                                                                                                                                                                                                     | Where it must be fixed                                                      |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| No task control plane                | Only `/api/conversations/:id/signal` exists and it always signals one hard-coded approval task (`src/server.ts:622-636`). No create/inspect/abort/retry/signal-by-task route.                                                                                        | `src/server.ts` routes + `src/api.ts`                                       |
| No agent execution                   | There is one `ApprovalTask` (`src/server.ts:63-102`). No planner, worker, reviewer, delegation, join policy or task-owned conversation. The labs `#teamModel` _infers_ agents from tab nodes (`src/host.ts:2502-2540`), which breaks the no-inferred-structure rule. | task definitions in `src/server.ts`; derive agents from committed ownership |
| Labs steer/approve are not durable   | Both actions call `host.consume` with browser-local ops (`src/host.ts:2670-2709`), so they vanish on restart — unlike the real prompt/fork recovery in `tests/resume.spec.ts:13-45`.                                                                                 | commit through server routes                                                |
| No plan model                        | Task graph is drawn as a flat list (`src/host.ts:4592-4605`); no step/run/trigger/retry/artifact vocabulary, no dependency DAG, no artifacts. `contains` is a layout-only grouping in the host (`src/host.ts:4191-4198`), not a committed relation.                  | pure model + adapter policy                                                 |
| No orchestration verbs               | `/conversation` handles tab/fork/diff/replay only (`src/host.ts:3306-3333`); Lens handles view/rung/time/tab/layout/find/focus/why (`src/lens.ts:82`).                                                                                                               | one command catalog                                                         |
| Console/graph are modes, not a blend | `#viewName` switches between `transcript` and `graph` (`src/host.ts:1289-1300`); only the opt-in console-embed path keeps both (`src/host.ts:2151-2164`). `readingOrder` is called with no edges (`src/host.ts:3710,4742`), so recorded order is lost.               | host projection + one selection id                                          |
| No live execution stream             | Prompts await `submission.wait` and then commit the final answer (`src/server.ts:578-589`); SSE emits whole-fold ops only (`src/server.ts:226-238`). `status: 'streaming'` is a style mapping, not a live fact.                                                      | phase/usage facts, not token streaming                                      |
| Shallow tool visibility              | Tools become terminal `phase: 'end'` action nodes (`src/translator.ts:95-105,140-150`); doc JSON is truncated to 400 chars (`src/translator.ts:205`). No spans, latency or inputs.                                                                                   | opt-in trace read model                                                     |
| No per-task observability            | `pi.usage`, `pi.trace`, telemetry and wake deadlines are translated as opaque/deferred docs (`src/translator.ts:171-214`) or not at all.                                                                                                                             | translator + selectors                                                      |
| No multi-process team                | Observer mode is read-only for one advertised owner (`src/server.ts:291-298`); several owners cannot cohabit one team view.                                                                                                                                          | SSE id scheme + team read model                                             |
| Offline divergence                   | `localPrompt`, `localFeed`, replay and as-of feeds synthesize ops in the browser (`src/client.ts:101-119,598-609`, `src/local-feed.ts:40-63`).                                                                                                                       | validate orchestration against the server                                   |
| Orchestration is not tested          | E2E covers prompt, approval, fork, resume, observer, console and labs, but no test delegates, steers a live task, retires a gate, retries a failure or follows a plan.                                                                                               | new E2E scenarios                                                           |

## 2. Patterns from other agent REPLs and orchestration tools

The comparative study behind this section is recorded with source URLs in
`docs/orchestration-patterns.md` (written with this plan). The shortlist below is the design input;
the **decision** column is a decision, not a wish list. Note that Pi itself deliberately omits
subagents and plan mode but ships session trees (`/tree`, `/fork`, `/clone`) — so this plan adds
orchestration _around_ Pi's native fork model rather than replacing it.

| Pattern                                                 | Seen in                                                                                                      | Decision for Pi Durable                                                                                                                                                                                                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plan mode / todo list before execution                  | Claude Code, Codex CLI, OpenCode, Deep Agents (`write_todos` persisted in state), Agent Framework            | **Adapt**: a plan is a DAG of durable tasks, not a markdown checklist. A step exists only as a committed task with stable id.                                                                                                                                      |
| Interrupt, steer, resume at a safe boundary             | Claude Code, OpenCode, Codex CLI, Amp                                                                        | **Adopt**: already a submission mode (`whenBusy: steer`); add steering a _task_, not just a conversation, and show the committed steer edge.                                                                                                                       |
| Checkpoint / rewind / fork a thread                     | Claude Code `/rewind`, Gemini CLI `/restore`, Amp orbs, LangGraph time travel                                | **Adopt**: `fork` + `scrubTo` + `asOf` already exist; add "rerun from step" and "re-propose this tool call" as _new_ tasks with committed `retries` edges, never by mutating history. LangGraph's checkpointer/store split maps to our kernel/`TabRegistry` split. |
| Subagents with handoffs and join/synthesis              | Claude Code subagents, AutoGen, CrewAI, OpenAI Agents SDK handoffs                                           | **Adapt**: use task-owned conversations and `wait: { on, policy }`. Handoffs are committed signals or entries with `byTaskId`; never inferred from prose.                                                                                                          |
| Human-in-the-loop interrupt/resume                      | LangGraph `interrupt`/`Command(resume)`, Flowise checkpoints, Goose permission requests, Codex CLI approvals | **Adopt**: generalise the approval task to a gate per task; reject and retry are commits, not DOM toggles. A checkpoint pause must not block the owner thread.                                                                                                     |
| Durable execution with checkpoints and replay           | LangGraph, Temporal, Microsoft Agent Framework graph workflows, Google ADK 2.0, Pi Durable itself            | **Already present**: do not reimplement. Expose `Harness.inspect()`, `wake()`, task graph and parks in the UI.                                                                                                                                                     |
| Chat beside a node graph with per-node execution detail | LangGraph Studio, n8n, Langflow, Dify, Flowise                                                               | **Adapt**: keep one kernel and one selection id; the graph is the index, the console is the read head. No second graph canvas for chat.                                                                                                                            |
| Progressive disclosure by zoom / scalable UI            | SpaceGraphJS rungs, octaves, inner layouts; IDE zoom-to-fit conventions                                      | **Adopt as the product model**: scale is the only switch from dialogue to studio; no separate "simple" and "advanced" modes (§4A).                                                                                                                                 |
| Streaming events / live status / cost and token meters  | Claude Code `/usage`, Aider `/tokens`, Codex context meter, LangGraph typed streams (`values                 | updates                                                                                                                                                                                                                                                            | messages | tasks | debug`), n8n execution lists | **Adopt**: translate `pi.usage` and telemetry into nodes with numeric data; render meters from selectors. Token-level streaming is **not** a durable fact — stream phase transitions, not deltas. |
| Hooks, extensions and tool registries                   | Claude Code hooks (`allow`/`deny`/`ask`), OpenCode ordered rules, MCP, Pi extensions, Gemini extensions      | **Defer**: expose the server's registered tasks/tools as read models now. An ordered allow/ask/deny _policy panel_ is useful only when a refusal must be explicable; keep policy in server config, never in the kernel. Do not add a plugin VM.                    |
| Recipes / reusable workflow templates                   | Goose recipes, n8n templates, CrewAI flows, Deep Agents middleware                                           | **Adapt**: a scenario is already a deterministic fixture (`src/scenarios.ts`); add named plan templates that create real tasks.                                                                                                                                    |
| Debug and re-run a past execution                       | n8n "copy data from previous execution", LangGraph fork-from-checkpoint                                      | **Adapt**: a retry opens a new branch seeded from committed facts, never a rewrite of the prior run.                                                                                                                                                               |
| Multi-session management                                | Claude agent view, Amp orbs, OpenCode child sessions, Pi session trees                                       | **Adopt**: one tab registry plus a team atlas; every session is a committed conversation, not a browser tab object.                                                                                                                                                |
| Mode-specific permission profiles                       | Claude Code, Codex CLI, OpenCode                                                                             | **Reject for now**: permissions are a server policy, not a UI mode. One typed approval gate per task is enough.                                                                                                                                                    |
| A second workflow DSL or YAML                           | Langflow, Flowise, Dify                                                                                      | **Reject**: plan structure is committed task facts; a DSL would be a second source of truth.                                                                                                                                                                       |

**The synthesis.** REPL tools win on _steering and interruption_; workflow engines win on _durable
state and humans in the loop_; visual tools win on _reading a run while it happens_. Pi Durable already
owns the middle layer. The plan should spend its effort on the seam: making durable task facts
addressable from the console and visible in the graph, not on importing a workflow engine or a chat
framework.

## 3. Invariants (extend `TODO20.md` §3)

1. **The server owns durable state; the browser is a projection.** Every orchestration action is a
   commit through a server route and arrives back on the one SSE stream. No optimistic task state in
   the DOM.
2. **One kernel, one projection, one command registry, one store.** Adding `/task` verbs must not add
   a second graph store, text index, command registry, codec or renderer.
3. **A fact is never inferred from prose.** A delegation exists because `delegates`/ownership was
   committed; an approval exists because a signal was committed; a retry exists because a task links
   to its predecessor. No parsing of assistant text into structure.
4. **Identity is stable and idempotent.** Task, conversation, signal and step ids survive restart,
   fork, replay and re-attachment. Reusing an id reconciles with the first fact.
5. **The console is the read head; the graph is the index.** Both bind to the same selection id.
   Neither owns the other's state; neither may hide a committed fact to look cleaner.
6. **Read models may enrich, never write.** Focus, lens, scope, replay prefix, plan DAG and attention
   are derived. Only server routes commit.
7. **Text stays text; vectors stay vectors.** Glyph and label stages carry escaped full text; gaps,
   frames and lanes are scene values; the camera is the scroll.
8. **Keyboard and reduced motion are gates.** Every new verb has a keyboard path, a live announcement
   and a reduced-motion snap. Square corners; no retro skin.
9. **New behaviour is flag-gated when risky.** Orchestration task definitions and control routes sit
   behind an env flag / `PI_DURABLE_ORCH=1` until the faux journey is stable; the default boot stays
   byte-for-byte unchanged for tracked captures.
10. **Second consumer before retirement.** A promoted orchestration component must run in Pi Durable
    and in a lab demo (or Pi Agent) before its experiment is deleted.
11. **Structure comes from facts, never from the tab list.** "Agents", "teams" and "steps" are
    derived from committed ownership, task and edge facts; the current tab-shaped team inference
    (`src/host.ts:2502-2540`) is a bug to remove, not a pattern to extend. `contains` stays a
    layout-only grouping derived from those facts (`src/host.ts:4191-4198`).
12. **Durable events stay minimal.** Record irreducible new facts (task created, gate decided,
    signal delivered, step retried); do not record state derivable by folding history. Language-model
    token deltas are not facts; phase transitions and committed usage totals are.
13. **Zoom is the only scale switch.** Simple and advanced use cases are camera distances on one
    scene, not separate apps or modes. Rungs and bands change representation and emphasis only.
14. **Configuration is declarative.** Modules, anchors, caps and installed tasks come from a profile
    value checked through capabilities; user overrides stay in view state. No plugin VM, no renderer
    identity branch, no hand-maintained module list.
15. **Source structure is scanned, not guessed.** Code nodes and edges come from a build-time
    snapshot; a name-based reference is a reference, not a caller, and test adjacency is not coverage.
16. **Window geometry is view state.** HUD windows are optional placements of mounted modules. Their
    position, size, z-order and follow/pin mode live in `TabRegistry`, never in the kernel, and no
    window is modal except a gate confirmation.

These refine `ADR 0012` (never infer cause), `ADR 0017` (one owner, tabs as views), `ADR 0018`
(committed state is truth), `ADR 0009` (pull-only promotion) and `ADR 0005` (capabilities, not
branches). Network authentication is deliberately out of scope: the server currently uses
`access-control-allow-origin: *` (`src/server.ts:414-415,512-517`).

## 4. Leverage inventory — reuse, do not rebuild

| Need                                             | Existing asset                                                                                                                                                       | Use it as                                                                                                                                     |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Durable plan/task graph                          | Pi `Harness.watchTaskGraph`, `Harness.inspect`, `Harness.wake`, `defineTask`, `tx.createTask`, signals, `wait`/park (`server.ts:220-224`, upstream d.ts cited above) | control plane; do not write a scheduler                                                                                                       |
| Task → kernel facts                              | `src/translator.ts:217-265` (`taskOps`)                                                                                                                              | extend, do not fork                                                                                                                           |
| Workflow vocabulary, DAG selectors, trace facets | `packages/domain/workflow/src/vocabulary.ts`, `.../selectors.ts:20-120`, `.../facets.ts` and the six-slot recipe (`docs/semantic-wrappers.md:48-175`, `:207-223`)    | `buildWorkflowView` + `why`/`ledHere`/`upstream`/`downstream`, `stepDependencies`, `retryChains`, `artifactProducers`                         |
| Agent vocabulary and investigative selectors     | `packages/domain/agent/src/vocabulary.ts`, `.../selectors.ts:9-150`                                                                                                  | already in the app's dependency set; bind failure/provenance answers to task nodes                                                            |
| Team, atlas, tabs, density, inner widgets        | `packages/domain/agent/src/{team,atlas,tabs,density,inner-widget}.ts` with pattern cards                                                                             | promote labs panels into the real orchestration surface with real durable inputs                                                              |
| Window shell                                     | `packages/window-manager/src/graph-window.ts`, `GRAPH-WINDOW.md`                                                                                                     | host an agent/plan window; keep drag/resize in `HtmlNode`                                                                                     |
| Console projection                               | `src/console-model.ts`, `spacegraphjs/terminal`                                                                                                                      | the one text surface for REPL, logs and task transitions                                                                                      |
| Command grammar                                  | `src/lens.ts`, `src/host.ts:3204-3355`, `spacegraphjs/commands`                                                                                                      | one catalog for Lens, console and orchestration verbs                                                                                         |
| Layout, scope, focus, reading                    | `spacegraphjs/layout`, `/salience`, `src/scopes.ts`, `src/host.ts:4349-4390`                                                                                         | one `ScopeSimulation`; lanes are opt-in policy                                                                                                |
| Observability                                    | `pi.usage`/`pi.trace` docs, upstream `Harness.usage`, telemetry spans (`src/translator.ts:171-214`)                                                                  | numeric node data and selectors, not a new metrics service                                                                                    |
| Multi-process                                    | observer SSE and `PI_DURABLE_OBSERVE_IDS` (`src/server.ts:291-298`)                                                                                                  | federation by conversation id; owner commits, observer reads                                                                                  |
| Verification                                     | `src/scenarios.ts`, `src/local-feed.ts`, `tests/server-process.ts`, `pnpm run check`, `pnpm test`                                                                    | deterministic fixtures and isolated servers; no mocks                                                                                         |
| Command palette / NLQ                            | `paletteEntries`, `compileNLQ`, `savedQueries` (`packages/search/src/*`)                                                                                             | feed orchestration verbs into the one catalog; the host executes, the model only proposes                                                     |
| Causal trace                                     | `classifyTrace`, `agentTraceVocabulary`, `copyTraceAsOutline` (`packages/trace/src/*`)                                                                               | replace the host's heuristic parent walk (`src/host.ts:2882-2907`) with recorded edge traversal                                               |
| Event mapper                                     | `AgentEventMapper` (`packages/domain/agent/src/mapping.ts:69-226`)                                                                                                   | reuse for _new_ event kinds (retry, artifact, delegation); do not swap the existing translator wholesale — tracked captures depend on its ids |
| Reading order                                    | `readingOrder(nodes, edges)` (`src/reading.ts:7-124`)                                                                                                                | pass the recorded `orders`/`contains` edges at `src/host.ts:3710,4742`; this is a one-line fidelity fix for the blend                         |
| Kernel history                                   | `GraphHistory`, `filterByTime`, `checkout`/`fork` versions, `KernelCodec`                                                                                            | optional for O7, only if time travel stays one timeline; never a second history store                                                         |

**Do not build:** a second workflow engine, a second command registry, a second console store, a
second graph renderer, a YAML plan language, a PTY/ANSI terminal parser, inferred-cause edges, a
generic permission system, or a separate metrics backend.

## 4A. UI/UX model — one continuum, many scales

**Metaphor in one line:** the workspace is a zoomable field of committed facts; a conversation, a
turn, a task, a plan, a team and a field are the _same scene at six camera distances_. Zoom is a scale dial,
not a mode switch. Every advanced affordance is a composition of the same primitives, so a simple
terminal dialogue and a multi-agent workflow studio share one kernel, one renderer and one grammar.

### The continuum

`Rung` (`src/rungs.ts:1-53`) is an emphasis landmark — it mutes what is out of landmark, it never
filters a fact. The octave bands (`dot … monument`, `app/pi-durable/README.md:159-169`) decide how
much type and chrome a node can carry. Camera distance picks the rung and band; the operator can
always override either. No state is rewritten when the scale changes.

| Scale        | Rung / band                           | What is legible                                                       | Primary actions                                     | Mounted modules                        |
| ------------ | ------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------- |
| **Dialogue** | `grain`/`fact`, `panel`–`monument`    | Full transcript lines at reading size, prompt, caret, one thread rail | prompt, steer, cancel, search, fork at entry        | console, composer, breadcrumb          |
| **Turn**     | `passage`, `card`                     | Current turn, tool calls, artifacts, nearby task chips                | approve/reject gate, inspect tool, focus artifact   | console rail, edge captions, inspector |
| **Task**     | `passage`/`territory`, `card`–`panel` | Task card with status, owner, deadline, wait edges                    | steer task, signal, retry, edge travel, open window | task panel, GraphWindow, lens          |
| **Plan**     | `territory`, `chip`–`card`            | DAG of steps, dependency ribbons, gates, artifacts                    | focus step, compare prefixes, replay, add step      | plan view, scrubber, diff pin          |
| **Team**     | `territory`/`cosmos`, `chip`          | Conversations as clusters, ownership frames, aggregate stats          | delegate, lasso scope, gather focus, tab switch     | team view, density kit, tab strip      |
| **Field**    | `cosmos`, `dot`–`chip`                | Nested workflows, time as depth, whole workspace survey               | search, minimap travel, open any scale              | survey plate, scope frames, callouts   |

A concrete journey: the operator starts in **Dialogue** and types a question — no graph chrome is
visible except the thread rail. The answer arrives; a tool call appears as a chip at the right edge
of the transcript. Wheel-out moves to **Turn**, where the tool chip becomes a card and the gate
becomes an addressable node. Wheel-out again to **Plan**, where the conversation recedes into a lane
and its steps connect by ribbons. At **Team**, other agents are neighbouring clusters; a lasso frames
two of them. There is never a "switch to graph mode": the camera moved, the fold did not.

### Vector and fractal affordances to exploit

1. **A node is a folded subgraph.** Zoom into any task or conversation and its contents unfold in
   place, with outer edges intact (`innerTree`, `innerPlacements`, `FoldableNode`; TODO20 O5).
   Recursion is the same renderer contract at a new scale, not a second canvas.
2. **Camera is the scroll.** Transcript lines are placed in world space; panning reads text and
   zooming changes fidelity. `terminalLineHTML` keeps the full escaped text in every stage, so a
   `dot` glyph and a `panel` line are the same fact (`src/console-model.ts:72-160`).
3. **Attention is geometry.** `ScaleDomain` samples landmarks into continuous weights; low weight
   mutes a fact, never deletes it (`src/attention.ts:39-49`). This gives focus-plus-context at every
   scale without filters or hidden state.
4. **Continuous morph, not discrete layouts.** `diffPositions`/`interpolatedPositions` and
   `playRepresentationChanges` let `grid`, `radial`, `timeline` and a new `fractal` arrangement be
   interpolated by zoom (`src/host.ts:418-424`, `src/lens.ts:6`). Layout is an opt-in policy over one
   position authority.
5. **Edges are roads and ribbons.** Recorded `waits.on`, `delegates`, `retries` and `orders` edges
   become `CurvedEdge`/`FlowEdge`/`FluxEdge` paths whose thickness or flow encodes live activity;
   `Trail`/`edgePath` make them navigable (`src/edge-style.ts:17-27`, `src/navigation`).
6. **Depth is time and causality.** The depth continuum (`src/depth/continuum.ts`, `DepthCues`)
   places earlier committed entries behind current work; replay is a camera move along that axis,
   not a rewritten history.
7. **Density is a field.** `gatherLayout`, `lassoScope` and `solveNodeAreaDensity` turn many agents
   into legible clusters; the scope frame is drawn from committed ownership, not invented.
8. **The minimap is a smaller true scene.** Project the same node positions through `Navigation.project`
   (`src/host.ts:4668-4700`); clicking travels the camera. No abstract second overview model.

### Modularity and configurability

A **profile** is one declarative value: which modules are mounted, where each is anchored, which
rung/band shows it, which capabilities are enabled, which layout strategy is active and which
orchestration tasks the server installs. Three built-in presets are only starting values:

| Preset     | Intent                           | Modules                                                |
| ---------- | -------------------------------- | ------------------------------------------------------ |
| `chat`     | simple dialogue; no graph chrome | console, composer, breadcrumb, minimal rail            |
| `operator` | one agent with tasks and gates   | chat + task panel, inspector, scrubber, gate card      |
| `studio`   | multi-agent workflow             | operator + plan, team, density kit, tabs, lens, survey |

Rules for making this real without a plugin VM:

- A **module registry** contributes chrome, commands and capabilities to the existing hosts. Each
  module declares `id`, `anchor`, `bands`, `capabilities` and `commands`; mounting is a policy
  decision in `host.ts`, never a renderer branch (`ADR 0005`).
- A **capability check** (`supports(...)`) decides whether a module appears. Unknown kinds and
  absent facts degrade to plain nodes; they never break the fold.
- **URL codec** extends the existing `address.ts` permalink with `profile`, `modules`, `rung`,
  `layout` and `policy` so any configuration is shareable and reproducible in a shot or scenario.
- **Per-user override** lives in browser-local view state via `TabRegistry`, alongside camera and
  selection. It is never a durable fact and never affects the kernel.
- **Experimentation is first-class**: a policy sandbox uses the cartesian matrix
  (`src/experiments/matrix.ts`) and fixed seeds to pair two policies (lens + team, replay + gather),
  measure with `MetricsHarness`, and compare through `diffKernels`. The lab catalogue and
  `check:labs` stay the single source of truth; no hand-maintained list.
- **One grammar across profiles.** `/` focuses the prompt, `Ctrl+K` opens the Lens, `+`/`-` zoom,
  `Space` follows the active run, `g` cycles layout, `f` focuses selection, `0` resets, `Esc`
  retreats one scale, `?` lists only commands the active profile mounted.

### Ergonomics rules

- **Progressive disclosure by scale, not by menus.** At dialogue scale the UI looks like a terminal;
  advanced chrome appears only when zoom makes it legible, and never hides a committed fact.
- **Never lose the thread.** One shared selection id, a persistent `Trail` breadcrumb and an
  "back along edge" key make any scale reversible in one gesture.
- **Commits are explicit.** Steer, gate, retry and delegate announce their result and echo on SSE;
  the UI never shows an optimistic task state.
- **Legibility gates spectacle.** Type scales with the node (container units), corners stay square,
  reduced motion snaps every camera, morph, replay and layout transition, RTL and narrow widths are
  part of the gate, and 44px targets apply at every scale.
- **No second canvas.** Cross-scene links use `InterGraphEdge` only when two kernels genuinely must
  compose; within this app all scales are one scene.

## 4B. Source code, content-derived connections and HUD windows

The orchestration graph is most useful when it touches the code it is changing. The repo already has
a source-code domain wrapper; the plan wires it into the same kernel and lets operators open any
node into a moveable, resizable HUD window.

### Source code as a zoomable domain

`@spacegraphjs/source` is the fourth wrapper in the semantic-wrapper recipe
(`packages/domain/source/README.md`, `docs/semantic-wrappers.md:207-223`). A build-time TypeScript
scanner (`script/source-snapshot.ts:1-90`) emits a small serializable `SourceSnapshot` of packages,
files, exported symbols, imports/re-exports and symbol references; the compiler API never enters the
browser. `snapshotEvents` → `SourceEventMapper` → `sourceOps` produce ordinary `contains`, `imports`,
`exports`, `references`, `extends` ops with stable `source:<snapshot>:…` ids
(`packages/domain/source/src/{snapshot,mapping}.ts`). `buildSourceView`, `why`, `ledHere`, `upstream`,
`downstream`, `related`, `symbolsOf`, `dependenciesOf`, `dependentsOf`, `referencesOf`, `fileFacts`
and `apiCensus` are already implemented (`packages/domain/source/src/selectors.ts:16-70`), with facets
and a trace vocabulary from the same six-slot recipe.

Progressive disclosure maps the source ladder onto the scale ladder of `§4A`:

| Scale       | Source representation                                             | Question answered                   |
| ----------- | ----------------------------------------------------------------- | ----------------------------------- |
| `cosmos`    | packages and cross-package imports                                | "what depends on this package?"     |
| `territory` | files, import/export edges, file facts                            | "which files does this task touch?" |
| `passage`   | symbols and `references`                                          | "who references this symbol?"       |
| `fact`      | signature, doc comment, exported/private role                     | "what is this API?"                 |
| `grain`     | source lines in a HUD code window, linked back to the symbol node | "what does the code say?"           |

**Caveats to state in the UI, not paper over.** The scanner records only path, line, signature and
doc comment — no file contents (`packages/domain/source/src/snapshot.ts:21-47`), so `grain` requires
an opt-in code-text field on `SourceFileRecord` (line ranges, capped size) and the lazily loaded
`CodeEditorNode`/Monaco (`src/nodes/CodeEditorNode.ts:10-11,106-133`) as the HUD body. `references`
is a cross-file identifier-name heuristic capped at six per symbol
(`script/source-snapshot.ts:233-256`): it is _not_ a call graph, there is no `calls` edge, and
`extends` is declared but never emitted. `why`/`upstream` mix containment with dependency
(`packages/domain/source/src/selectors.ts:18-27`), so the host must caption `contains` separately
from `imports`/`references`.

Content-derived connections are permitted **only when the content records them**: imports, exports
and symbol references from the snapshot; file writes recorded by tool results, joined by path
through an explicit host projection from the filesystem domain (`writes`); error/trace records that
name a file path (`reads`/`references`); test files that import a source file (**test adjacency**,
never claimed as measured coverage); task ownership of a changed file; and diffs between two
snapshots through `diffKernels`/`codeDiff.parsePatch`. Domains do not share a model
(`docs/semantic-wrappers.md:217-221`), so these joins live in the host, not in a domain package.
Unknown external modules stay plain nodes and are never given invented edges. This keeps
`ADR 0012` intact.

The snapshot is _input data_, not a second graph store: it is scanned at build time, mapped to ops
and folded into the one kernel. Differential scans can append revised `SourceFileRecord`s under the
same stable ids; `dedupe` semantics make a re-scan idempotent.

### HUD windows as an optional navigation affordance

Zoom is the primary scale switch; a **HUD window** is the optional second route into a node. It is a
screen-space pane, not a second camera and not a second scene. The workspace already has the parts:
`graphWindowHTML`/`reduceGraphWindow` for the shell and bands
(`packages/window-manager/src/graph-window.ts:1-85`), `HtmlNode` drag/native resize/setSize for
in-scene windows (`src/nodes/HtmlNode.ts:164-227,536-606`), the host's window state map and taskbar
(`src/host.ts:841-842,2277-2385`), and `WindowState`/`anchorOf`/`bounds` in the pure window model
(`packages/window-manager/src/types.ts:3-36`). The Solid `Windows.tsx`, `WindowItem.tsx` and focus
trap stay unwired: the vanilla host lifts their pure model and owns the DOM.

| Mode     | Behaviour                                                                       | Use                                    |
| -------- | ------------------------------------------------------------------------------- | -------------------------------------- |
| `follow` | anchored to a node through `anchorOf` + camera projection; moves with the graph | inspect a live agent while navigating  |
| `pinned` | fixed screen position, bounded by `bounds()`, independent of camera             | keep code or a gate beside the console |
| `docked` | mounted in the rail/drawer at narrow widths                                     | mobile and RTL layouts                 |

Each window declares a `kind` (`source`, `task`, `gate`, `transcript`, `plan`, `trace`) and draws its
body from the same module registry as P3, so a window is just another placement of a mounted
module. Clicking a symbol, import or task inside a window calls the same `focus(id)` as the graph and
the console; `Esc` closes or retreats one scale; `window <open|pin|focus|close>` joins the one command
grammar. Geometry lives in browser-local view state (`TabRegistry`), never in the kernel. Windows are
non-modal, so no focus trap; only a gate confirmation uses one.

Do not copy `SpaceGraphAppHUD`'s glass, pill and rounded-corner chrome
(`src/core/SpaceGraphAppHUD.ts:1-120`) or its nine fixed positions (`src/plugins/HUDPlugin.ts:57-103`);
those are library conveniences, not this host's vocabulary. The host lifts `WindowState`/`bounds`
(`packages/window-manager/src/types.ts:3-36`) and the pointer math from `Windows.tsx:9-98` (RTL dx
inversion, bounds clamping, z-order raise), but not Solid, `WindowItem.tsx`'s rounded/tiny targets
or its focus trap. **`anchorOf` has no implementation in the repo**: the host must supply it with
`worldToScreen`/`worldToClient` (`src/utils/projection.ts:8-77`), recomputed on the existing
`viewportChange` subscription (`src/host.ts:911-928`); `InterGraphEdge`'s rAF projection loop
(`src/edges/InterGraphEdge.ts:58-109`) and `FocusLens` placement/clamping
(`app/pi/src/focus-lens.ts:97-165`) are the precedents. `manual-positions.ts:25-158` already models
move/resize with undo/redo. Second-camera magnification stays with the focus lens. The `gw-*` skin
is square-cornered and snaps under reduced motion (`graph-window.css:208-214`), but its action
buttons need 44px host overrides (`graph-window.css:91-99,158-161`).

## 5. Execution plan — four vertical slices

The thirteen outcomes in the earlier draft were a _catalogue of capabilities_, not an execution
order. Landing them as thirteen horizontal layers would cost thirteen passes over the 5k-line
`host.ts`, thirteen E2E rewrites and repeated re-verification of untouched captures. This section
replaces that queue with four vertical slices. Each slice ends in a working journey; later slices
extend the same specs instead of adding new ones.

**Ordering rules.** Facts before chrome. One read model feeds console, graph, HUD and selectors. One
host-surgery pass. One canonical E2E journey that grows. A11y, docs and verification are gates inside
each slice, never separate outcomes.

### P1 — Durable orchestration facts (foundation)

Absorbs old O1, O2, the gate half of O6 and the translator half of O7.

- Extend `DurableTaskState`/`DurableTask` (`src/translator.ts:14-36`) with `owner`, `conversations`,
  `background`, `abortRequested`, `blocked`, wake reason and join policy. Extend `taskOps`
  (`src/translator.ts:222-265`) with ordinary `owns`, `waits.on`, `sleeps.on`, `delegates`, `retries`
  and `writes` edges only; `contains` stays a host-derived grouping. Keep stable ids and `dedupe`.
- Add only the routes the first journey needs: `GET /api/tasks`, `GET /api/inspect`,
  `POST /api/tasks/:id/signal`, `POST /api/agents`. Retry and abort can start as a successor task plus
  the existing conversation abort; add dedicated routes only if the journey proves them necessary.
- Register two tasks behind `PI_DURABLE_ORCH=1`: an orchestrator with `plan → delegate → wait →
synthesize` and a worker owning a conversation. Generalise the single approval task
  (`src/server.ts:63-102`) into a gate that sleeps on a signal; reject aborts, retry links a
  successor. Use `tx.createTask` and task-owned `createConversation`, not a new scheduler.
- Add one deterministic faux `orchestration` scenario. Recovery comes from `harness.resume()` plus
  request-id dedupe (`src/server.ts:194,564-572`). SSE stays typed `KernelOp` with phase/usage
  totals — never token deltas.
- **Cut from this slice:** DAG view, verbs, continuum, HUD, source, federation, stress fixtures.
- **Proof:** translator unit tests for owner/wait/signal/retry edges; one isolated-server test that
  delegates, signals, gates, retries and restarts; first half of `journey.spec.ts`. Default boot still
  reproduces the tracked captures.
- Effort: medium. Risk: medium. This is the only true dependency for every later slice.

### P2 — One read model, one journey

Absorbs old O3 and the view half of O7.

- Add one pure `src/plan.ts`: a `WorkflowView` from `packages/domain/workflow` over the folded
  kernel. Task facts become `step`/`run`/`trigger`/`retry`/`artifact`; edges come only from recorded
  `owns`/`waits.on`/`delegates`/`retries`/`writes`. Build a minimal `plan` view with the existing
  adapter — no new renderer contract.
- Consolidate provenance now: use workflow selectors and `classifyTrace` over recorded edges, and
  delete the tab-shaped team inference (`src/host.ts:2502-2540`) and heuristic parent walk
  (`src/host.ts:2882-2907`) in the same pass. One explanation path, not three.
- Add usage/wake/trace as numeric `data`, bind the existing `ReplayScrubber` and `asOf` to steps, and
  reuse `terminalDiff` for comparison. Prefix replay remains a read model.
- **Proof:** fixed-fixture unit tests; `journey.spec.ts` extended to `why`, scrub and diff. No new
  E2E spec.
- Effort: medium. Risk: low. Pure model work with a small adapter binding.

### P3 — One surface integration

Absorbs old O4, O5, the registry half of O11 and the pinned-HUD half of O13. This is the single host
pass; keeping it single is the main efficiency win.

- Define `src/profile.ts` first (modules, anchors, bands, capabilities, layout, installedTasks), then
  mount modules through a capability-checked registry. Presets: `chat`, `operator`, `studio`.
- Implement the `§4A` scale binding in one edit: camera + rung/band emphasis, shared `focus(id)`,
  bidirectional console/graph coupling, the `readingOrder(nodes, edges)` fix, and verbs generated
  from the one registry for Lens, console and palette. Add announcements and reduced-motion snaps
  here, not in a later a11y pass.
- Add ONE screen-space HUD window in `pinned` mode: drag, resize, z-order, labelled non-modal region,
  focus return. Use `WindowState`/`bounds` and `worldToScreen`; `anchorOf` is host-supplied. `follow`
  mode's rAF projection and geometry undo/redo landed in `cf4b85c`.
- **Proof:** one surface E2E walks the six scales, switches preset, runs a verb by keyboard, drags
  and resizes a window, and passes RTL/narrow/reduced-motion/44px. Extend `surface.spec.ts` rather
  than adding per-feature specs.
- Effort: large. Risk: medium-high — budget one careful pass over `src/host.ts` and `src/client.ts`.

### P4 — Source code, first pass

Trimmed old O12; reuses the P2 model and P3 registry/HUD, so no new host work.

- Fold a build-time `SourceSnapshot` into the same kernel with `sourceOps` and stable ids: packages
  at `cosmos`, files and imports at `territory`, symbols and references at `passage`, signature and
  doc at `fact`.
- Wire recorded joins by path: tool writes to a file, recorded error paths, test imports as **test
  adjacency**. Name-based `references` is never a call graph; caption `contains` separately from
  dependency.
- Replace the demo's `detail: files|symbols` dropdown with camera-driven representation. Open a
  symbol in the P3 HUD window as plain escaped text for now.
- **Proof:** `source.spec.ts` focuses a symbol from a tool result, asks `why`, opens the window and
  returns; source-domain conformance still passes.
- Effort: small-medium. Risk: low.

### Gates inside every slice (not outcomes)

- Keyboard paths, polite announcements, reduced-motion snapping, 44px targets, RTL and narrow
  layouts, empty/missing/canceled/unsafe negative cases — the old O9, moved into the definition of
  done for each slice.
- Docs, glossary, pattern cards, named scenarios and `check:labs`/generated/path gates — the old
  O10, written with each slice rather than in a final pass.
- Verification tiers from §7, recorded per slice in §11.

### Deferred until a concrete consumer demands them

- Federation across owner processes (old O8): a two-server E2E is expensive and no user need exists
  yet. The observer route stays as-is.
- Monaco `CodeEditorNode` for source `grain` (the capped escaped excerpt landed in `653c175`);
  `docked` HUD mode and `window pin` still have no consumer. `follow`-mode HUD windows and geometry
  undo/redo landed in `cf4b85c` and are no longer deferred.
- `fractal` morph arrangement, `?n=200` density stress, strobe budgets and the experiment harness
  (old O11 remainder). The existing lab catalogue already covers policy experiments.
- Any new layout, renderer, domain store or command registry.

## 6. Sequencing

```
P1 (facts) ──► P2 (one model) ──► P3 (one host pass) ──► P4 (source reuse)
```

- P1 is the only hard dependency. P2 and P4 are mostly pure models; P3 is the one expensive host
  integration and must not be repeated.
- **Mapping from the old catalogue:** O1+O2 → P1; O3+O7 → P2; O4+O5+O11(registry)+O13(pinned) →
  P3; O12 → P4; O6 → P1 (gate facts) + P3 (chrome); O8, O9, O10, O11(harness), O13(follow) →
  deferred or folded into the per-slice gates.
- Merge check from `TODO20.md:212-213`: if a slice needs a new renderer, store, text index, command
  registry or codec, the design is wrong — go back to §1.

## 7. Definition of done and verification

Per slice: pure model + unit test where a model is added; typed props on any component; the slice's
spec extended; keyboard and reduced-motion paths; progress recorded in §11.

- **Three growing specs, not thirteen:** `journey.spec.ts` (delegate → steer → gate → retry →
  scrub → diff → resume), `surface.spec.ts` (six scales, preset switch, verb by keyboard, HUD
  drag/resize, RTL/narrow/reduced-motion/44px) and `source.spec.ts` (tool result → symbol → `why` →
  window → graph). Plus one isolated-server test for wake/signal/recovery. Every slice extends one
  of these; no new spec is created per feature.
- **Tier 1 (focused):** `pnpm --filter pi-durable typecheck`, `pnpm --filter pi-durable test`,
  package typechecks for `@spacegraphjs/workflow`, `@spacegraphjs/agent` and `@spacegraphjs/source`,
  `pnpm run test:exports`.
- **Tier 2 (canonical):** `pnpm run check`, `pnpm test` from the repository root.
- **Tier 3 (gates):** `pnpm run check:generated`, `pnpm run check:labs`,
  `pnpm --filter pi-durable verify:fast`, `pnpm run build:demo`, `pnpm run test:demo-errors` with
  `PLAYWRIGHT_BASE_URL` pointed at this repo's dev server when port 5173 is held
  (`TODO20.md:227-230`).
- **Visual:** recapture only when visual shape changes; gate with `verify:visual` and the tracked
  hero/story set. Drive gestures in Chromium and inspect committed state — a green typecheck is not
  proof that a ZUI or HUD gesture worked.
- **Property/fuzz:** fixed seeds, pure functions, no kernel mocks; assert idempotent re-attachment
  and no dangling edges.

## 8. Deliberately not imported

Same exclusions as `TODO20.md` §8: PTY, terminal parser, VT/ANSI/SGR, alt screen, scrollback grid,
cursor emulation, OSC 8/52, plugin VMs, permission systems, renderer-specific hit testing, OpenGL and
desktop integration. Additionally excluded here:

- A second workflow engine, DAG executor or scheduler; Pi Durable's task graph is the scheduler.
- A YAML/JSON plan DSL as a source of truth; plans are committed tasks and edges.
- Inferred causal edges from assistant prose; only committed relations become edges.
- A second console/text index or metrics service; usage and trace come from committed docs/spans.
- Generic permission profiles or a visual rule builder; one typed gate per task is enough.
- Network authentication, fenced clustering and leader election — out of scope for this local,
  single-owner workspace; the observer is deliberately read-only.
- Token-delta streaming as durable facts and a separate metrics service.
- A separate "simple" and "advanced" app, a mode flag for graph visibility, or a second canvas for
  chat. Scale is a camera distance, never a mode (§4A).
- A visual rule builder for plans, a hand-maintained module list, or a profile that hides a
  committed fact for the sake of a cleaner screenshot.
- A TypeScript compiler or source index in the browser: snapshots are scanned at build time and
  folded into the one kernel; no second code graph or parser at runtime.
- Calling import/reference adjacency "coverage", or inventing a cause edge from a file write to a
  later assistant message.
- Modal or glass/rounded HUD windows; the host owns square-cornered, non-modal chrome and uses a
  focus trap only for a gate confirmation.
- Copying another tool's look, rounded chrome or dark-only theme.

## 9. Queue status — all slices landed, follow-up backlog tracked below

| #   | Slice                       | Status   | First consumer                                | Proof in repo                                                                     |
| --- | --------------------------- | -------- | --------------------------------------------- | --------------------------------------------------------------------------------- |
| P1  | Durable orchestration facts | **done** | `src/server.ts` + `src/translator.ts`         | `src/orchestration.ts`; `journey.spec.ts`; `resume.spec.ts`; `translator.test.ts` |
| P2  | One read model, one journey | **done** | `src/plan.ts` + workflow selectors            | `src/plan.ts`; `plan.test.ts`; `journey.spec.ts`                                  |
| P3  | One surface integration     | **done** | `src/profile.ts` + one host pass + pinned HUD | `src/profile.ts`; `profile.test.ts`; `surface.spec.ts`                            |
| P4  | Source code, first pass     | **done** | `@spacegraphjs/source` + scanner snapshot     | `src/source-plan.ts`; `source-plan.test.ts`; `source.spec.ts`                     |

Rows move to `done` only with the §7 proof in the repo, not with a code comment. Deferred work in §5
does not occupy a row until a concrete consumer appears.

### Closure state

- All four slices are landed. `src/plan.ts` is the only orchestration read model; `src/profile.ts`
  is the only surface registry; `src/source-plan.ts` is the only source read model. Do not rebuild
  selectors, re-add tab-shaped team inference, add a second window/store/canvas, or change the P1
  ids and edge kinds.
- Post-closure work did not reopen a slice: the weave module moved to `@spacegraphjs/weave`, HUD
  `follow`/geometry undo landed in `TabRegistry`, source `grain` became a capped build-time excerpt,
  and `@spacegraphjs/fractal-workspace` added one opt-in WebGL view to both apps. Every one derives
  from the same committed fold.
- Deferred work in §5 that has not landed stays deferred. If one is demanded, start a new plan rather
  than reopen a slice.

### Landed after §12 — not new slices

| Work                                                                                       | Commit               | Proof in repo                                                                                    |
| ------------------------------------------------------------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------ |
| Weave lab made usable: rail affordance, keyboard, one selection, permalink; shared package | `654accf`, `cf4b85c` | `packages/weave/`; `address.ts`; `labs-weave.spec.ts`                                            |
| Real-session workflow and directory validator                                              | `654accf`            | `README.md` §Use an existing session; `scripts/session.ts`; `session-dir.test.ts`                |
| HUD follow mode, geometry undo/redo in view state                                          | `cf4b85c`            | `session.ts` `HudGeometry`; `surface.spec.ts`                                                    |
| Source `grain`: capped scanner excerpts in the HUD                                         | `653c175`            | `snapshot.ts`; `mapping.ts`; `source-plan.test.ts`; `source.spec.ts`                             |
| Shared WebGL fractal workspace in Pi Durable and Pi Agent                                  | `45b77c1`, `cd6ac4c` | `packages/fractal-workspace/`; `fractal.spec.ts` in both apps                                    |
| Fractal fact detail card, arrow-key panning and host-safe panel display                    | `8b4e8d1`, `128ce57` | `fractalDetail`/`fractalDetailHTML` in `model.ts`; `fractal.css`; `fractal.spec.ts` in both apps |
| Pi Agent one-way dependency guard green                                                    | `b95e5f4`            | `app/pi/scripts/verify.ts`; `pnpm --filter pi verify`                                            |
| Fractal camera state in one shared address (`TODO22.md`)                                   | `ed61e52`            | `src/view-state.ts`; `packages/fractal-workspace/src/camera.ts`; `fractal.spec.ts` in both apps  |
| Fractal composer and verb rail in the zoom surface (`TODO23.md`)                           | `072f5d9`            | `packages/fractal-workspace/src/repl.ts`; `app/pi/src/host.ts`; `fractal.spec.ts` in both apps   |

### Open work — needs a new plan, do not reopen a slice

| Item                                                                           | Trigger that would open work                              | Constraint preserved                                                                        |
| ------------------------------------------------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Fractal phase 2: GPU recursion, shader/instanced detail and a recursion budget | A measured layout or rendering problem in the opt-in view | Keep `GraphRenderer`; three.js stays behind `@spacegraphjs/spacegraph-renderer`; one kernel |
| `?n=200` density stress, strobe budgets and an in-app experiment harness       | A measured density or policy problem                      | `docs/fractal-workspace.md` and the lab catalogue stay the source of truth                  |
| Monaco `CodeEditorNode` and editable source `grain`                            | An operator needs syntax-aware editing in the HUD         | Capped build-time snapshot stays escaped; no compiler API in the browser                    |
| Federation across writable owner processes                                     | Two writable owners must share one team view              | Observer stays read-only; SSE id scheme first                                               |
| Browse every recovered conversation, not only the root, in writable mode       | An operator needs all sessions without observer mode      | Observer stays read-only; do not add inference to the team read model                       |
| A new store, renderer, command registry, DSL or engine                         | Never; redesign against §1 and §6 instead                 | One kernel, one fold, one grammar                                                           |

## 10. Fresh-session handoff

Read in this order:

1. `TODO20.md` §1–§3 and §12 for method, invariants and gates; §10 for the _completed_ queue.
2. This plan **§5 for the four-slice execution order** and §9 for the live queue. §4A and §4B are
   design reference — the UI/UX continuum, module/profile model, source-code disclosure and HUD
   windows — not separate work items. §1 is the capability audit, §3 the invariants.
3. `docs/orchestration-patterns.md` for the external pattern decisions.
4. `app/pi-durable/README.md` for routes, flags and the first-run journey; `src/orchestration.ts`
   and the `PI_DURABLE_ORCH` routes in `src/server.ts` for the P1 facts now available; `src/plan.ts`
   for the one derived read model, and `src/profile.ts` for the mounted module registry P4 reuses.
5. `docs/semantic-wrappers.md` §2–§4 for the wrapper recipe and the hybrid-surface precedent.
6. Upstream d.ts files under `app/pi-durable/node_modules/@earendil-works/pi-durable/dist/harness/`
   before writing any task code; the API is pinned at 1.6.0 and changes between releases.
7. `AGENTS.md` at both repository roots for repository rules.
8. E2E ports: the Pi Durable Playwright config uses `SG_DURABLE_PORT` (default 5176) and
   `PI_DURABLE_SERVER_PORT` (default 8788, observer +12). `resume.spec.ts` starts its own servers on
   8799 and 8898, and 5176 may be held by a demo vite. Use isolated values, for example
   `SG_DURABLE_PORT=5196 PI_DURABLE_SERVER_PORT=8971`, so a restart test cannot adopt a dying server.

Before any promotion, answer: _which committed task fact does this read model derive from?_ If the
answer is none, the component is decoration and stays a demo.

## 11. Progress

- **2026-11-28:** capability audit completed against server, translator, host, client, console model,
  command catalog and tests; upstream task graph, inspect/wake, parks and conversation ownership
  surveyed; comparative study of agent REPLs, orchestration runtimes and graph UIs written to
  `docs/orchestration-patterns.md`; reusable primitives catalogued against the promotion inventory.
  Queue opened; no outcome landed yet. Three gaps are priority-zero fixes inside O1/O3/O5/O6:
  browser-local steer/approve, tab-inferred agents, and `readingOrder` called without edges.
- **2026-11-28 (UI/UX pass):** designed the six-scale zoom continuum, the vector/fractal affordance
  list and the declarative profile/module model in §4A; O11 added with schema-first sequencing;
  continuum journey added to §7. Rungs and octaves stay emphasis/representation only — no mode flag,
  no second canvas, no hidden facts.
- **2026-11-28 (source/HUD pass):** surveyed `@spacegraphjs/source` (snapshot, mapper, selectors,
  demo-only consumer), the build-time scanner and the window/HUD primitives; added §4B, O12 and O13.
  Recorded the caveats: snapshot has no file text, `references` is a capped name heuristic with no
  call graph, `extends` is unused, domains do not share models, and `SpaceGraphAppHUD` chrome is not
  this host's vocabulary. HUD survey: `anchorOf` has no implementation; compose it from
  `worldToScreen` + `viewportChange`; lift pointer math from `Windows.tsx`, not its Solid/rounded
  shell; integrate `Esc` with `closePriority` and geometry with the address codec.
- **2026-11-28 (efficiency pass):** collapsed the thirteen-outcome catalogue into four vertical
  slices in §5. One host pass in P3, three growing specs instead of thirteen, a11y/docs folded into
  per-slice gates, and explicit deferral of federation, source `grain`/Monaco, HUD `follow` mode,
  density stress and the experiment harness. No design work was discarded: §4A and §4B remain the
  specification each slice draws from.
- **2026-11-28 (P1 landed — `feat(pi-durable): land durable orchestration facts`):** installed a
  gate, worker and orchestrator behind `PI_DURABLE_ORCH=1`; the orchestrator commits delegate/wait/
  retry successors, and `approve`/`steer` are task-scoped signals on the one SSE stream. Consumers:
  the Pi Durable server route layer (`GET /api/tasks`, `GET /api/inspect`, `POST /api/agents`,
  `POST /api/tasks/:id/signal`) and the `orchestration` named scenario/local-feed tasks view. Extended
  `journey.spec.ts` (delegate → steer → gate → retry), `resume.spec.ts` (restart keeps the facts),
  `translator.test.ts` and `scenarios.test.ts`; verified with root `check`, root `test`,
  `check:generated`, `check:labs` and the two isolated-server specs. Default boot keeps its tracked
  captures: the new task definitions and routes are flag-gated, and existing edge ids are unchanged.
- **2026-11-28 (P2 landed — `feat(pi-durable): add one plan read model`):** added `src/plan.ts`, a
  pure projection of the folded kernel into `@spacegraphjs/workflow` roles with recorded relations:
  `owns`→contains, `delegates`→delegates, reversed `waiting.on`→orders, reversed `sleeps-on`→contains,
  `retry`→retries and `writes`→writes. One explanation path serves `why`, `ledHere`, `upstream`,
  `downstream` and `classifyTrace`; `terminalDiff` compares two prefixes. Removed the tab-shaped team
  inference and the array-order atlas parent fallback; both now read committed task/run nodes and
  recorded edges, with tabs kept only as view handles. Consumers: the Pi Durable inspector/Lens and
  lab team/atlas panels, and the `planExplain`/`planDiff` hooks used by `journey.spec.ts`. Extended
  `journey.spec.ts` (plan → why → scrub → diff), `plan.test.ts` and `translator.test.ts`; root `check`,
  root `test`, `check:generated`, `check:labs` and the affected Playwright specs pass.
- **2026-11-28 (P3 landed — `feat(pi-durable): integrate one surface`):** added `src/profile.ts`
  with capability-checked `chat`/`operator`/`studio` presets and `scaleAt(zoom)`; `setProfile` and
  the Lens/console verbs (`task`, `agent`, `plan`, `steer`, `approve`, `retry`, `window`) now come from
  the one catalog. Camera zoom selects a rung/band emphasis, `select` binds graph and console to one
  id, and `readingOrder(nodes, edges)` receives recorded edges in both reader projections. One pinned
  HUD pane (`#lab-hud`) reuses the window shell with drag/resize, RTL-aware bounds, 44px handles,
  focus return and first `Esc` priority. Consumers: the Pi Durable host/client surface and the
  `profile`/`scale`/`openHud`/`closeHud` hooks plus `surface.spec.ts`. Extended `surface.spec.ts` and
  `profile.test.ts`; root `check`, root `test`, `check:generated`, `check:labs` and the full Playwright
  suite pass. Recaptured story plates because inspector/Lens chrome changed; hero shots are untouched.
- **2026-11-28 (P4 landed — `feat(pi-durable): fold source facts into one kernel`):** added
  `src/source-plan.ts`: a small build-time `SourceSnapshot` folds into the same kernel with stable
  `source:<snapshot>:…` ids, and path joins come only from recorded tool writes, error paths and test
  imports (captioned `test-adjacency`). `contains` is captioned apart from dependency, references are
  never called a call graph, and zoom discloses packages → files → symbols → signature/doc. A focused
  symbol opens in the P3 pinned HUD as escaped text via `sourceText`. Consumers: the `source` scenario
  and named shots, and the `sourceAt`/`sourceExplain`/`sourceText` hooks used by `source.spec.ts`;
  the demo's `files|symbols` dropdown was replaced by camera-driven detail. Extended `source-plan.test.ts`
  and `source.spec.ts`; root `check`, root `test`, `@spacegraphjs/source` conformance, `check:generated`,
  `check:labs`, the full Playwright suite and the demo source-graph spec pass.
- **2026-11-28 (closure re-verification):** clean tree at `0081bf1`; re-ran root `pnpm run check`
  (34 projects), root `pnpm test` (213 files / 1471 tests), `pnpm --filter pi-durable test`
  (24 files / 128 tests), `check:generated`, `check:labs`, `test:exports` and the four proof E2E
  specs (`journey`, `surface`, `source`, `resume`: 8 passed) on isolated ports — all pass. No slice
  work remains; every row in §9 needs a concrete consumer and a new plan.
- **2026-11-28 (integration and screenshots):** full Pi Durable Playwright suite green (136 passed,
  22 capture-only skips). Added `orchestration` and `source` hero shots to `src/shots.ts` and the
  README/screenshot catalog, then recaptured all 30 plates. Repaired `scripts/verify.ts`: the Pi
  boundary is `src/server.ts` plus server-side `src/orchestration.ts` (not `pi-kit/src/server.ts`),
  and `docs/orchestration-patterns.md` is allowlisted. Root `check`, root `test` (1471),
  `check:generated`, `check:labs`, `check:docs-commands`, `check:console-shots`, `check:paths`,
  `pi-durable verify`, demo build and demo error check (59) pass. No slice was reopened.
- **2026-11-28 (post-closure re-verification at `0c26fc9`):** re-ran root `pnpm run check` (34
  projects), `pnpm --filter pi-durable check:fast` (24 files / 128 tests) and the four proof E2E
  specs (`journey`, `surface`, `source`, `resume`: 8 passed) on isolated ports
  `SG_DURABLE_PORT=5196 PI_DURABLE_SERVER_PORT=8971` — all pass. Commits after §12 closed
  (`260113f`, `9a7c2ef`, `050e1f5`, `0c26fc9`) refreshed hero shots and added opt-in weave
  representations in the demo and the pi-durable lab panel; they neither add nor reopen a slice.
  §9 deferred items still need a new plan.
- **2026-11-28 (post-closure tool pass):** landed `654accf` through `cd6ac4c`: usable weave lab and
  real-session workflow, HUD follow/undo in `TabRegistry`, capped source `grain`, and a live shared
  WebGL fractal workspace with two-way selection, rail/keyboard toggles and a shareable `fractal=1`
  flag. The four slices stayed closed. Root `check`, root `test` (1474), both app Playwright suites
  (142 and 148 passed), generated/lab/path/evidence guards and both app boundary guards pass except
  the pre-existing Pi Agent docs guard failures now listed in §9.
- **2026-11-28 (in progress, next session):** added `fractalDetail`/`fractalDetailHTML` to
  `@spacegraphjs/fractal-workspace`, a floating committed-fact card in both fractal entries, and
  arrow-key camera panning. Package unit tests (9) and Pi Durable fractal E2E pass. Pi Agent fractal
  E2E still fails: `#fractal-detail` remains hidden after `__pi.reveal(id)`, so the host selection
  subscription or the detail update needs diagnosis. Root `check` passes; this item is open in §9.
- **2026-11-28 (fractal detail card closed — `8b4e8d1`, `128ce57`):** the selection subscription was
  fine; `reveal(id)` did fire it and `showDetail(id)` cleared the `hidden` attribute. The failure was
  CSS: Pi Agent's global `aside { display: none; }` in `app/pi/index.html` (the catalog rail rule)
  still applied to the detail `<aside>`, so the panel had zero box. The shared `fractal.css` now sets
  `display: block` on `.fractal-workspace .fractal-detail`, while the more specific `[hidden]` rule
  still hides it. Details come only from `fractalDetail(kernel, id)` and stay escaped; no new store.
  Verified with package unit tests (9), both apps' `fractal.spec.ts`, and root `pnpm run check`. The
  item moved from the §9 open backlog to the landed table; remaining fractal phases still need new plans.
- **2026-11-28 (Pi Agent `verify` guard closed — `b95e5f4`):** the guard failed on ten docs whose only
  offence was citing app paths as evidence. Expanded the existing `docAllowlist` for the nine genuine
  `app/pi/...` citations and narrowed the regex to `app/pi(?![\w-])`, so sibling packages `app/pi-durable`
  and `app/pi-kit` no longer match. Source and manifest checks still enforce the one-way dependency; a
  probe doc with a real `app/pi/src/...` reference is still rejected. `pnpm --filter pi verify` and root
  `pnpm run check` pass. The item moved out of §9 open work; no slice was reopened.
- **2026-11-28 (fractal phase 3 closed — `ed61e52`, `TODO22.md`):** opened a new plan at the operator's
  direction for a shareable zoomed view. `fzoom` and `fcenter` are now shared `view-state` fields with
  one triplet encoder; both fractal entries restore and persist the camera through one URL helper with
  frame-coalesced `replaceState`. Consumers: Pi Agent and Pi Durable `fractal.ts`; both `fractal.spec.ts`
  grew zoom → URL → pan → reload → restore → clear checks. Root `check`, root `test` (1477), generated,
  lab, exports, path and dependency guards pass. Phase 3 moved to the landed table; phase 2 stays open
  in §9.
- **2026-11-28 (fractal phase 4 closed — `072f5d9`, `TODO23.md`):** opened a new plan for prompting and
  verbs inside the zoom surface. The host's own `#prompt-form` moves into a collapsible, catalog-derived
  verb rail and is restored on exit; Pi Agent gained two thin hooks over its existing command array and
  Pi Durable reused its existing catalog hooks. Consumers: both apps' `fractal.ts`; both `fractal.spec.ts`
  grew composer-relocation, catalog-parity, verb-run and restore checks. Root `check`, root `test` (1477),
  package tests (11), both fractal E2E specs and all generated/lab/path/export/dependency guards pass.
  Phase 4 moved to the landed table; phase 2 and the rest of §9 stay open.
- Add one line per landed **slice** with the commit, the two consumers and the spec extended. Do not
  rewrite earlier lines.

## 12. Closure

**Closed for P1–P4.** `journey.spec.ts`, `surface.spec.ts` and `source.spec.ts` pass on a clean tree
with the isolated-server restart test; the default faux boot still reproduces the tracked hero
captures; and no new store, index, registry, renderer or workflow engine was introduced. The only new
surfaces are three pure derived models (`plan.ts`, `profile.ts`, `source-plan.ts`) and one pinned HUD
placement. Verification replay is in §11 and isolated-port notes in §10. §9 now tracks both the work
landed after closure and the **open backlog** — fractal phases, density stress, Monaco, federation and
writable session browsing. Those items are not slices in this plan; each needs its own plan before work
starts, and none currently has a satisfied trigger.
