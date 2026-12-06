Now let me extract detailed feature lists from primary documentation for the key tools in each category.

# Agent UI Functionality Survey → Master Build Checklist

**Method.** I surveyed three overlapping product classes and pulled feature inventories from their primary docs:

| Class                                 | Tools surveyed                                                                                                                                            | Signature UI patterns they contribute                                                                                                                                                                  |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Agent REPLs** (terminal/chat loops) | Claude Code, OpenAI Codex CLI, Gemini CLI, opencode, Aider, Goose, Amp, Cline, Cursor, Devin, Manus                                                       | Slash/@/! command grammar, steering vs. queueing, checkpoints/rewind, permission modes, plan mode, background shells, worktree-parallel agents, workspace panes (shell/editor/browser), session replay |
| **Multi-agent orchestration UIs**     | LangGraph/LangSmith Studio, AutoGen Studio, OpenAI Agent Builder, n8n, Dify, Langflow, Flowise, GitHub Agent HQ / VS Code agent sessions                  | Graph canvas + typed edges, control-transition graphs, team builder, galleries/templates, mission-control task boards, HITL approval nodes, time-travel debugging                                      |
| **Agent dev tools & SDKs**            | Claude Agent SDK, OpenAI Agents SDK/Responses, Google ADK, Pydantic AI, Mastra, Letta ADE, Vercel AI SDK, Langfuse/LangSmith, MCP / A2A / AG-UI protocols | Local playgrounds, context-window visualizers, memory-block editors, tool editors with mock runs, evals/datasets, durable execution, event-stream protocol for frontends                               |

One caution before the list: products churn (OpenAI's Agent Builder canvas is being shut down Nov 30, 2026 [[52]]), so the checklist below is **capability-based**, not product-based. Items are deduplicated across tools; parenthetical names are exemplars to study, not requirements.

---

## 1. Conversation & session management (REPL core)

- [ ] Interactive prompt loop with token-streamed responses and loading/error states (Vercel AI SDK `useChat` pattern) [[127]]
- [ ] Stream smoothing and non-blocking data streaming during generation [[134]]
- [ ] New session / clear context while preserving project memory (`/clear` vs `/compact` distinction) (Claude Code)
- [ ] Automatic persistence of every session; no manual saving required [[17]]
- [ ] Session browser: timestamps, message counts, first-message preview, sort by date/size [[17]]
- [ ] Resume picker scoped to current project, plus cross-project search of all local chats [[8]]
- [ ] Full-text search across session content [[17]]
- [ ] Session naming/labeling, deletion from browser, delete-on-exit for privacy (`/quit --delete`) [[17]]
- [ ] Session tabs with next/prev/close/reopen-closed shortcuts (opencode) [[64]]
- [ ] Multiple concurrent sessions per project, each with isolated context [[62]]
- [ ] Project identity from working directory / git repo; recent-projects switcher [[64]]
- [ ] Git worktree awareness: list worktrees, create new ones from the session UI [[64]]
- [ ] Branch conversation: fork at this point, keep original retrievable (`/branch`) (Claude Code)
- [ ] Fork session into a separate background run (`/fork`) (Claude Code)
- [ ] Export transcript to text/Markdown/JSON; copy last response or pick individual blocks [[17]]
- [ ] Share session as link or file, with visibility scopes (unlisted / workspace / group) [[83]]
- [ ] Auto session recap after absence; on-demand one-line recap (`/recap`) (Claude Code)
- [ ] Cross-device continuation: remote-control a local session, pull cloud session into terminal (`/teleport`), hand off to desktop/mobile app (Claude Code)
- [ ] Import configuration/sessions from competing tools (`/import codex|gemini|cursor`) (Claude Code)
- [ ] Move session to a new working directory keeping conversation (`/cd`); add extra roots (`/add-dir`) (Claude Code)

## 2. Input composer & command system

- [ ] Multiline composer with configurable newline keys; terminal keybinding setup helper [[17]]
- [ ] `/` slash-command menu with fuzzy filtering, arguments, and hidden-until-typed dangerous commands [[1]]
- [ ] Commands queued during a turn vs. dialogs that open immediately mid-turn (Claude Code)
- [ ] `@` file/dir mention picker with fuzzy search, line-range refs (`@file#20-45`), git-aware filtering [[64]] [[17]]
- [ ] `!` shell passthrough mode with distinct visual indicator [[17]]
- [ ] Image paste/attach (screenshots, diagrams) into prompts [[8]]
- [ ] Voice input mode (Aider `/voice`, Claude Code voice)
- [ ] Open long prompt in external `$EDITOR` and return text to composer [[64]]
- [ ] **Steer** the active turn with Enter vs **queue** prompt for later (explicit keybinding) [[64]]
- [ ] Prompt history recall; undo/redo inside the input box [[17]]
- [ ] Vim mode with normal/insert indicator, persisted [[17]]
- [ ] Command palette exposing every action in current view (Ctrl+P) [[64]]
- [ ] Custom user/project slash commands from config files (TOML/Markdown), hot-reload, list [[17]]
- [ ] Chain multiple skills/commands in one message (`/skill-a /skill-b do XYZ`) (Claude Code)
- [ ] Side-question mode that uses session context but never enters history (`/btw`) [[64]] [[1]]
- [ ] Live web-search toggle per run, with search activity visible in transcript [[8]]
- [ ] Clipboard integration incl. OSC 52 for SSH/remote sessions [[17]]
- [ ] Shell completions generation for the host shell [[8]]

## 3. Transcript, rendering & live views

- [ ] Markdown + syntax-highlighted code rendering; copy-block and write-to-file actions [[17]]
- [ ] Inline diff rendering for every file edit; working-tree diff review command (`/diff`) (Claude Code)
- [ ] Tool-call cards: name, streamed arguments, status, result, timing (AG-UI ToolCallStart/Args/End/Result) [[191]]
- [ ] Reasoning/thinking display, collapsible; support encrypted reasoning blobs passed opaquely (AG-UI Reasoning events)
- [ ] Live plan/todo list with per-step progress (SDK todo tracking; AG-UI activity events like `PLAN`, `SEARCH`)
- [ ] Subagent output attribution: which child produced which tokens, with nesting (AG-UI Subagent events)
- [ ] Background tasks panel: running/finished subagents, detached sessions (`/tasks`, `claude agents`) (Claude Code)
- [ ] Background shells view for long-running processes (`/shells`; tmux-style async execution) [[17]] [[18]]
- [ ] Focus/compact view (last prompt + one-line tool summary + final answer) vs. full verbose view (`/focus`) (Claude Code)
- [ ] Output styles / verbosity personas (`/output-style concise`) (Claude Code)
- [ ] Status line/footer: model, effort, directory, mode, context-% remaining [[8]]
- [ ] Error surfaces with recovery options (retry, wait-for-limit-reset, upgrade) (`/rate-limit-options`) (Claude Code)
- [ ] Generative UI: tool results rendered as custom interactive components, not just text [[126]]
- [ ] Artifacts: publish session output as interactive pages/reports/designs; list, attach, open, share artifacts (Claude Code `/artifacts`, `/design`, `/dataviz`)
- [ ] Live workspace panes: shell, editor, browser, planner — watch the agent work in each [[217]]
- [ ] Human takeover of the agent's browser/computer session mid-run (LangSmith sandbox browser controller; Manus)
- [ ] Full session **replay** for async/completed tasks [[189]]
- [ ] Desktop/terminal notifications and completion pings (hooks, webhooks, Slack)

## 4. Context & memory management

- [ ] Context-window visualizer: colored grid of what occupies the window + optimization suggestions (`/context`) (Claude Code)
- [ ] Manual compaction with optional focus instructions (`/compact`, `/compress`) [[17]]
- [ ] Auto-compaction with configurable threshold (`/autocompact 500k`; Amp auto-compacts at 90%) [[84]]
- [ ] Hierarchical instruction/memory files (global → project → subdir), generator (`/init`), viewer/editor (`/memory show|refresh`) [[17]]
- [ ] AGENTS.md / rules-file support as cross-tool standard [[12]]
- [ ] Agent-managed auto-memory with entry viewer (Claude Code; Letta self-editing memory) [[110]]
- [ ] Editable in-context **memory blocks** with per-block character limits [[107]]
- [ ] Shared memory blocks attachable to multiple agents [[112]]
- [ ] Archival (vector) memory + recall (conversation search) with agent-side insert/search tools [[107]]
- [ ] Upload files/data sources into agent memory from the UI [[107]]
- [ ] Per-section context budget controls (system prompt / tools / memory / messages) [[107]]
- [ ] Artificial context cap below model maximum (cost/quality tuning) [[107]]
- [ ] Repo map / codebase symbol index for context [[173]]
- [ ] Multi-directory workspaces (`/directory add`) [[17]]
- [ ] RAG pipeline management: knowledge bases, retrieval config, embeddings (Dify, Mastra) [[162]]
- [ ] Long-term memory management screen (LangGraph Studio)
- [ ] Live frontend context injection into runs (AG-UI "live context") [[197]]

## 5. Execution control & human-in-the-loop

- [ ] Cancel/interrupt current turn instantly (Esc)
- [ ] Pause / resume runs; full run control incl. stop for team runs [[36]]
- [ ] Mid-turn steering without restart (Responses API mid-turn steering; opencode) [[64]]
- [ ] Plan mode: read-only exploration → present plan → approve to execute [[17]] [[69]]
- [ ] Strict plan mode option; copy approved plan [[79]] [[17]]
- [ ] Plan in background while another agent builds; parallel competing plans to compare [[200]]
- [ ] Goal-driven autonomy: keep working across turns until condition met (`/goal`) (Claude Code)
- [ ] Self-paced or interval loop of a prompt within a session (`/loop 5m …`) (Claude Code)
- [ ] Effort/reasoning-level selector incl. auto (`/effort`, `/model` arrows) [[8]]
- [ ] Fast/priority mode toggle mid-session (Claude Code `/fast`)
- [ ] Termination conditions: max turns, tokens, time, custom predicates (AutoGen) [[36]]
- [ ] Second-model consultation: advisor/oracle tool for hard decisions (`/advisor`; Amp Oracle) [[82]]
- [ ] HITL interrupt contract: pause → approve / edit / reject / retry / escalate → resume without losing state [[190]]
- [ ] Deferred tool approvals routed to external channels (Slack/email) with resume links [[146]]
- [ ] Approval requests rendered natively in dev UI (ADK web UI) [[103]]
- [ ] Auto-continue when rate limit resets; usage-credit/upgrade options surfaced (Claude Code)

## 6. History, checkpoints, undo & time travel

- [ ] Automatic file checkpoints before every tool edit; restore to any tool-call ID (`/restore`) [[17]]
- [ ] Rewind menu: revert conversation only, code only, or both (double-Esc) [[17]]
- [ ] Undo/redo last user turn; reverted prompt returns to composer for editing [[64]]
- [ ] Manual tagged conversation checkpoints: save/list/resume/delete/share [[17]]
- [ ] Git-native safety: atomic auto-commits, `/undo` of last commit [[179]]
- [ ] Time-travel debugging: replay from any prior state, edit state, fork a new execution path [[30]]
- [ ] Run lineage tracking (`parentRunId`) enabling git-like branching of runs (AG-UI)
- [ ] Message-level edit-and-regenerate; conversation forking at any message (Pydantic AI save/fork history) [[119]]

## 7. Permissions, sandboxing & safety

- [ ] Permission modes: read-only / workspace-write / full-access, switchable per session [[68]]
- [ ] Per-tool allow / ask / deny rules with scope precedence (user/project/org) and rule editor [[1]]
- [ ] Approve-once / approve-for-session / always-allow choices at each prompt [[13]]
- [ ] Granular auto-approve configuration + explicit YOLO mode [[71]]
- [ ] OS-level sandbox for shell/network; inspect active sandbox and writable roots [[8]]
- [ ] Awareness that file tools/MCP/hooks may run outside the shell sandbox — surface this [[14]]
- [ ] Folder-trust prompts on first use of a directory [[17]]
- [ ] Auto-mode permission classifier with reviewable denials (`/permissions` Auto tab) (Claude Code)
- [ ] Allowlist suggestion engine mined from transcripts (`/fewer-permission-prompts`) (Claude Code)
- [ ] Org-managed policies, listed by mode; enterprise managed settings [[17]]
- [ ] Guardrails: input/output validation, moderation, PII, jailbreak detection as configurable nodes [[45]]
- [ ] Prompt-injection and data-leakage warnings in builder flows [[46]]
- [ ] Sensitive-data scanning/redaction in logs [[156]]
- [ ] Secrets/credential management; OAuth flows for MCP servers and connectors (`/mcp auth`) [[17]]
- [ ] Consent screens before any telemetry/bug-report data leaves the machine [[17]]
- [ ] Privacy settings, retention controls, session-delete-on-exit [[17]]
- [ ] RBAC, SSO, encrypted credentials for team deployments [[168]]

## 8. Tools & environment integration

- [ ] Built-in toolset: read/write/edit files, glob/grep, shell, web search/fetch
- [ ] Tool registry viewer with descriptions and JSON schemas (`/tools desc`, `/mcp schema`) [[17]]
- [ ] Streaming shell output; send-to-background and manage long-running processes [[17]]
- [ ] LSP integration: diagnostics, definitions, references available to the agent [[67]]
- [ ] Git workflow: branch/commit/PR creation, PR-comment fetching, diff review presets (base branch / uncommitted / commit / custom) [[8]]
- [ ] Dedicated code-review command with severity levels, `--fix`, post-findings-to-PR (Claude Code `/code-review`, `/security-review`)
- [ ] Per-agent isolated git worktrees for parallel edits [[203]]
- [ ] IDE companion: install/status/enable, selection context, inline diffs (`/ide`) [[17]]
- [ ] Browser automation & computer use (Chrome extension, form filling, console logs) (Claude Code `/claude-in-chrome`; Cline) [[72]]
- [ ] Post-edit lint/test hooks (Aider)
- [ ] MCP client management: add local/remote servers, authenticate, reconnect, enable/disable, inspect tools [[8]]
- [ ] MCP marketplace / one-click server install [[72]]
- [ ] In-UI custom tool editor: write code, run with mock inputs, view response/logs/errors, hot-apply [[107]]
- [ ] Tool search to scale to huge tool catalogs (Claude Agent SDK tool search)
- [ ] Client-side/frontend tools the agent can call into the UI (AG-UI) [[197]]
- [ ] Sandbox/VM management: create/start/stop, snapshots, volumes, file up/download, service tunnels & shareable URLs (LangSmith sandboxes; Devin machine snapshots) [[225]]
- [ ] Productivity connectors as installable plugins (GitHub, Gmail, Calendar, Drive, docs/slides) [[8]]

## 9. Agent & model configuration

- [ ] Model picker with provider list; cycle recent models (F2); per-session vs default choice [[64]]
- [ ] BYO keys / 30+ providers / local models (Ollama) [[58]]
- [ ] Per-agent model, temperature, execution-limit config dialog [[17]]
- [ ] Subagent definitions as files + management UI: create/edit/enable/disable/reload [[17]]
- [ ] Agent modes/personas (Plan/Build), quick cycling (Shift+Tab) [[64]]
- [ ] System prompt editor: replace/append presets; output-style separation (SDK)
- [ ] Skills: on-demand expertise packages; list/enable/disable/reload across tiers [[17]]
- [ ] Declarative agent/team specs (JSON/YAML) with import/export, drag-drop ↔ code parity [[36]]
- [ ] Recipes: portable YAML workflows with instructions, extensions, parameters, subrecipes; run in CI [[55]]
- [ ] Template/gallery hub: community agents, teams, tools, models, termination conditions [[43]]
- [ ] Config versioning: autosave, publish snapshots, pin versions in API calls [[46]]
- [ ] Settings editor UI with validation over raw config files (`/settings`, `/config key=value`) [[17]]

## 10. Multi-agent orchestration (runtime & views)

- [ ] Delegate subtasks to specialized subagents; results merge into main thread [[8]]
- [ ] Parallel fan-out over many items ("wide research", `/batch` 5–30 units in worktrees) [[183]]
- [ ] Agent teams with cross-session messaging and peer listing (`/list-agents`) (Claude Code)
- [ ] Handoffs/routing between agents as first-class primitives (Agents SDK; Agent Builder router nodes) [[46]]
- [ ] Control-transition graph showing live message flow between agents [[36]]
- [ ] Live inter-agent message streaming view [[37]]
- [ ] Graph architecture visualization with traversed-node highlighting and intermediate states (Studio graph mode) [[32]]
- [ ] Workflow primitives: sequential / parallel / loop agents [[105]]
- [ ] Shared state / blackboard with schema; per-agent state isolation options
- [ ] Nested sub-workflows (subrecipes) [[60]]
- [ ] Suspend/resume: pause indefinitely awaiting input/approval, persisted snapshots [[253]]
- [ ] Durable execution surviving crashes/restarts (Temporal, DBOS, Restate, etc.) [[116]]
- [ ] Concurrency limits & per-session agent isolation on one server [[54]]
- [ ] Best-of-N: up to 8 parallel agents in isolated worktrees, compare and pick winners [[205]]
- [ ] Remote/cloud agents alongside local ones (Amp orbs; Gemini remote subagents) [[87]] [[17]]
- [ ] A2A interop: discover remote agents via Agent Cards, delegate tasks, receive artifacts [[243]]
- [ ] A2A task lifecycle UI: states incl. input-required, streaming updates, webhook push notifications [[236]]
- [ ] Subagent suspension surfaced as run-level interrupts with resume routing (AG-UI)

## 11. Visual workflow / agent builder (canvas)

- [ ] Drag-and-drop canvas with typed edges and data contracts between nodes [[46]]
- [ ] Node palette: agent, tool, condition/branch, loop, parallel, human-input, guardrail, transform/code, note [[166]]
- [ ] Dual authoring: canvas ↔ declarative JSON, always in sync [[36]]
- [ ] Start-from-template gallery for common patterns [[46]]
- [ ] Node inspector: configure inputs/outputs, observe downstream expectations [[46]]
- [ ] Preview runs with live data and sample file attachments; per-node execution trace [[46]]
- [ ] Inline evals / trace graders over preview runs [[46]]
- [ ] Publish/version workflows; embed via chat widget (ChatKit) or export SDK code [[46]]
- [ ] Compile visual flow to standalone Python/TS code [[167]]
- [ ] Deploy targets: API endpoint testing, Docker export [[36]], 1-click cloud deploy (Studio)
- [ ] Describe-an-agent no-code generation (name, instructions, connections, schedules drafted for review) (LangSmith Studio)
- [ ] Triggers: webhook, schedule, form/event sources (n8n) [[152]]
- [ ] Error-handling paths, retries, execution versioning on canvas [[145]]
- [ ] Expose a finished flow as an MCP server [[165]]

## 12. Developer playground, debugging & evaluation

- [ ] Local dev playground: chat with agents, run workflows/tools, manual triggers, view traces & evals [[91]]
- [ ] Two UI modes: full graph/debug mode vs simplified chat mode for non-developers (Studio)
- [ ] Simulator fidelity modes: Debug / Interactive / end-user Simple preview [[107]]
- [ ] Context-window visualizer showing exactly what the model sees [[111]]
- [ ] State inspector + editor at every step; fork execution from edited state (Studio time travel)
- [ ] Assistants management (named config variants of one graph) and threads management (Studio)
- [ ] Prompt playground: tweak prompt/params, compare models side-by-side [[137]]
- [ ] Prompt management: versioning, labels, deployment, optimization jobs [[136]]
- [ ] Datasets: curate from production traces; run experiments over datasets (Studio; Langfuse) [[141]]
- [ ] Evals: built-in metrics, LLM-as-judge, custom graders; run locally in playground [[92]]
- [ ] Annotation queues + inline human feedback on traces [[226]]
- [ ] Breakpoints/interrupts before/after nodes (LangGraph interrupt) [[28]]
- [ ] Export raw API request payloads for debugging (`/chat debug`) [[17]]
- [ ] Runtime debug-log capture toggle + self-diagnosis (`/debug`) (Claude Code)
- [ ] Automated issue detection on traces, fix suggestions, fix validation, proactive red-teaming (LangSmith Engine)
- [ ] Training/testing loops for crews (CrewAI-style) and regression testing over datasets [[234]]

## 13. Observability, cost & analytics

- [ ] Full tracing of LLM + non-LLM steps (tools, retrievals) as run trees [[139]]
- [ ] Per-session/model/tool token, cost, latency, quota stats (`/stats`, `/usage`) [[17]]
- [ ] Dashboards + alerts on cost, latency, errors, and quality metrics from online evals [[230]]
- [ ] Automation rules on traces: webhooks, online evaluation, dataset routing [[226]]
- [ ] Personal usage-insights report across sessions (`/insights`) (Claude Code)
- [ ] Org-level spend/usage analytics and per-user attribution (admin console)
- [ ] OpenTelemetry export (SDK-level)
- [ ] Rate-limit/quota status and plan-limit UX [[17]]
- [ ] LLM gateway / tool gateway governance: route, control, observe all model & tool traffic (LangSmith)
- [ ] Feedback capture: thumbs, tags, meta-events attached to messages (AG-UI MetaEvent draft)

## 14. Automation, scheduling & headless/cloud operation

- [ ] Non-interactive exec mode for scripts/CI (`codex exec`, `claude -p`) with structured JSON output [[8]]
- [ ] Custom slash commands runnable headlessly [[24]]
- [ ] Cron scheduler for recipes/tasks (`goose schedule add`) [[59]]
- [ ] Scheduled cloud tasks with deliverables (daily digests) [[184]]
- [ ] Detach session to background agent; monitor via agent list (`/background`) (Claude Code)
- [ ] Cloud handoff: submit work to configured remote environment, apply results locally (`codex cloud`) [[8]]
- [ ] PR babysitter: watch CI/review comments and push fixes (`/autofix-pr`) (Claude Code)
- [ ] GitHub App / Actions install flows; assign issues to agent; @mention triggers [[208]]
- [ ] Mission control: assign, steer, track agent tasks across repos from one board [[214]]
- [ ] Unified local+cloud agent sessions view in IDE [[212]]
- [ ] Launch agents from anywhere in the host product (agents panel) [[208]]
- [ ] Event channels: Slack integration, webhooks in/out (Claude Code channels; n8n)
- [ ] Watch/steward modes over long-lived targets (ships, PRs) (Claude Code)

## 15. Extensibility, SDK surface & protocols

- [ ] Hooks at lifecycle events (pre/post tool, session start, notification…), with panel + enable/disable [[17]]
- [ ] Plugin system packaging skills+agents+hooks+MCP; install from git/path/marketplace; update/link/config [[17]]
- [ ] Multiple marketplaces: curated, workspace, shared-with-me; org plugin governance (Codex/Claude) [[8]]
- [ ] UI "mods": let extensions modify the interface itself (Claude Code Mods)
- [ ] SDK: agent loop as a library — sessions, resume/fork, external session storage (Claude Agent SDK)
- [ ] SDK streaming input (message a running agent) and structured outputs
- [ ] SDK permission callbacks + hooks + file checkpointing + cost tracking + todo tracking (Claude Agent SDK)
- [ ] In-process custom tools alongside MCP tools (SDK)
- [ ] AG-UI-compatible event stream: run/step lifecycle, text deltas, tool-call deltas, state snapshot+JSON-Patch delta, messages snapshot, activity, reasoning (incl. encrypted), subagent attribution, custom/raw events [[191]]
- [ ] Interrupt-aware run outcomes with resume arrays; lineage via parentRunId (AG-UI)
- [ ] MCP client (tools/resources/prompts, OAuth, elicitation) and MCP server exposure of your own tool
- [ ] A2A client/server: agent cards, task states, artifacts, SSE streaming, push notifications [[236]]
- [ ] REST API parity: everything the UI does is API-accessible per agent/thread [[107]]
- [ ] Auth options: API key, OAuth/subscription login, gateway routing for enterprises (Claude Code gateways)
- [ ] Secure-deployment guidance primitives: sandboxing, tenant isolation, hosting (SDK docs)

## 16. Collaboration, sharing & administration

- [ ] Shareable persistent threads for team handoff [[85]]
- [ ] Granular share visibility (unlisted/workspace/group/enterprise) [[83]]
- [ ] Team recipe/skill/plugin sharing and CI reuse [[55]]
- [ ] Comments/annotations on shared traces & prompts (LangSmith)
- [ ] Multiplayer control handoff on live browser sessions (LangSmith sandbox)
- [ ] Org admin: managed settings, plugin policy, usage/spend monitoring, data-retention controls (Claude Code admin)
- [ ] Workspace/project separation with per-workspace RBAC [[168]]

## 17. UX polish, onboarding & meta

- [ ] Themes (light/dark/system), syntax themes, per-session prompt-bar color [[8]]
- [ ] Customizable keybindings file + leader key + `?` shortcut cheat-sheet [[64]] [[8]]
- [ ] First-run wizard: auth, model, permissions; `/init` project bootstrap [[8]]
- [ ] Interactive feature lessons / discovery (`/powerup`) (Claude Code)
- [ ] What's-new highlights after update; in-app changelog viewer [[64]]
- [ ] Setup doctor with auto-fix (`/doctor`), runtime diagnostics, heap/memory diagnostics (Claude Code)
- [ ] Bug reporting with selectable session context + consent screen [[17]]
- [ ] In-app help, docs links, version info (`/help`, `/about`) [[17]]
- [ ] Self-update mechanism and update channel
- [ ] Mobile companion / QR handoff (Claude Code `/mobile`)
- [ ] Accessibility: colorblind-safe charts, contrast validation (Claude Code `/dataviz` guidance)
- [ ] Localization of UI/docs (Claude Code ships 13 locales)
- [ ] Personality/easter eggs (Claude FM radio) — optional, but they build loyalty (Claude Code `/radio`)

---

### Suggested cut lines for a new general-purpose tool

- **Tier 1 (table stakes):** §§1–3 core loop, §5 cancel/steer/plan-approve, §6 auto-checkpoints+undo, §7 permission modes + sandbox, §8 shell/files/MCP, §9 model picker, §13 basic token/cost display, §14 headless mode.
- **Tier 2 (differentiators):** context visualizer + memory blocks (§4), branch/fork/time-travel (§6), subagents with attribution + parallel worktrees (§10), background/cloud handoff (§14), AG-UI-compatible event layer (§15) so any frontend can render your agent.
- **Tier 3 (platform play):** visual canvas (§11), evals/datasets/annotation (§12), mission control (§14), plugin marketplace + org governance (§§15–16).

The single highest-leverage architectural decision visible across all three categories: build the UI on a **typed, replayable event stream** (AG-UI-style lifecycle/deltas/interrupts/subagent attribution) with **persisted checkpoints** — every advanced feature above (rewind, fork, time travel, replay, HITL, mission control, observability) falls out of those two primitives rather than being bolted on later.
