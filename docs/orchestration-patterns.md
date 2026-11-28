# Orchestration patterns — agent REPLs, runtimes and graph UIs

**Status:** design input for `TODO21.md` §2. Compiled 2026-11-28. Sources are official documentation
pages retrieved for this study; `websearch` was unavailable, so URLs are fetched directly. This is a
decision record, not a feature request: every row ends in adopt / adapt / defer / reject for
`app/pi-durable`.

## 1. Agentic REPLs and CLIs

| Tool | Patterns worth noting | Relevance |
| ---- | --------------------- | --------- |
| Claude Code | plan mode; subagents in isolated contexts; `/resume`, `/branch`, `/rewind` (restore code, conversation or both); `/usage`; hooks that `allow`/`deny`/`ask` and inject context; agent view for background sessions | [workflows](https://code.claude.com/docs/en/common-workflows), [checkpointing](https://code.claude.com/docs/en/checkpointing), [sessions](https://code.claude.com/docs/en/sessions), [subagents](https://code.claude.com/docs/en/sub-agents), [permissions](https://code.claude.com/docs/en/permissions), [hooks](https://code.claude.com/docs/en/hooks), [agent view](https://code.claude.com/docs/en/agent-view), [costs](https://code.claude.com/docs/en/costs) |
| OpenCode | primary / subagent / all agents; background child sessions; ordered `allow`/`ask`/`deny` rules, last match wins | [agents](https://opencode.ai/docs/agents/) |
| Codex CLI | one terminal loop; `/permissions`, `/review`, `codex resume`, subagents, steering the active turn, live context meter | [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) |
| Aider | git-native: a commit per edit, `/undo`, `/tokens` | [commands](https://aider.chat/docs/usage/commands.html) |
| Amp | *orbs*: persistent per-thread machines, resumable from phone or TUI | [docs](https://ampcode.com/docs) |
| Goose | composable agent over MCP and ACP; streams tool activity **and permission requests** to a host-owned UI | [README](https://raw.githubusercontent.com/block/goose/main/README.md) |
| Gemini CLI | automatic checkpoints with `/restore` (revert files, restore history, re-propose the tool call), todos, hooks, extensions, policy engine | [checkpointing](https://geminicli.com/docs/cli/checkpointing/), [docs](https://geminicli.com/docs/) |
| Pi (upstream) | deliberately no subagents or plan mode; session trees `/tree`, `/fork`, `/clone`; extensions register tools/commands and persist state via `appendEntry` | [Pi](https://github.com/earendil-works/pi), [sessions](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/sessions.md), [extensions](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/extensions.md) |

**Decision.** Adopt steer/interrupt, checkpoint/rewind, child sessions, multi-session management and
usage meters. Adapt plan mode into a committed task DAG rather than a checklist. Defer ordered
permission rules and plugin VMs. Pi's native fork model stays the source of branch identity.

## 2. Multi-agent orchestration runtimes

| Tool | Patterns worth noting | Relevance |
| ---- | --------------------- | --------- |
| LangGraph | checkpointer (thread snapshots) distinct from store (cross-thread facts); `interrupt()` + `Command(resume=...)`; time travel replays **from** or **forks** a checkpoint without rolling back history; typed streams `values|updates|messages|custom|checkpoints|tasks|debug` with subgraph namespaces; Studio graph mode and chat mode | [overview](https://docs.langchain.com/oss/python/langgraph/overview), [persistence](https://docs.langchain.com/oss/python/langgraph/persistence), [interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts), [streaming](https://docs.langchain.com/oss/python/langgraph/streaming), [time travel](https://docs.langchain.com/oss/python/langgraph/use-time-travel), [Studio](https://docs.langchain.com/langsmith/studio) |
| Microsoft Agent Framework | functional **and graph** workflows with explicit execution paths; state system for long-running/HITL; harness bundles planning/todos, compaction, don't-ask-again approvals, observability | [overview](https://learn.microsoft.com/en-us/agent-framework/overview/) |
| CrewAI | event-driven *Flows* for state/control, autonomous *Crews* for role-based execution | [docs](https://docs.crewai.com/en/introduction) |
| OpenAI Agents SDK | handoffs, guardrails, sessions, sandbox agents with resumable sessions; Responses API stateful via `store`/`previous_response_id` | [SDK](https://openai.github.io/openai-agents-python/), [Responses](https://developers.openai.com/api/docs/guides/migrate-to-responses) |
| Google ADK 2.0 | deterministic graph workflows and structured context management instead of string stuffing | [ADK](https://adk.dev/) |
| Deep Agents | `write_todos` as opt-in middleware with statuses persisted in agent state | [docs](https://docs.langchain.com/oss/python/deepagents/overview) |
| Temporal | generic durable-execution substrate; the category Pi Durable already occupies | [docs](https://docs.temporal.io/durable-execution) |
| MCP | tool/resource/prompt interoperability layer | [spec](https://modelcontextprotocol.io/docs/2026-07-28/getting-started/intro) |

**Decision.** Do not import a runtime. Map its *concepts* onto facts we already commit: checkpoint →
committed entry + fork/prefix; interrupt → sleeping task and signal; typed stream → `KernelOp`;
todo → task node; handoff → owned conversation plus recorded signal/entry. The checkpointer/store
split validates our kernel/`TabRegistry` split: browser-local view state must never become a fact.

## 3. Visual and dataflow UIs

| Tool | Patterns worth noting | Relevance |
| ---- | --------------------- | --------- |
| LangGraph Studio | graph mode (nodes and intermediate states) beside chat mode, backed by LangSmith traces | [Studio](https://docs.langchain.com/langsmith/studio) |
| Flowise Agentflow V2 | checkpoints that pause without blocking threads, resume after restart, permission gates before tools, explicit Loop/Start nodes | [docs](https://docs.flowiseai.com/using-flowise/agentflowv2) |
| n8n | per-workflow and global execution lists, manual vs production runs, "debug and re-run past executions" by copying prior data | [executions](https://docs.n8n.io/build/understand-workflows/understand-executions), [components](https://docs.n8n.io/build/understand-workflows/workflow-components) |
| Langflow | drag-and-drop component graph for building and serving flows | [docs](https://docs.langflow.org/) |
| Dify | agentic workflows published as apps | [docs](https://docs.dify.ai/en/home) |

**Decision.** Adapt the *hybrid* arrangement (chat plus graph, one selection) and the execution
inspector. Reject the drag-and-drop rule builder: a plan is committed task facts, not a second DSL.
A re-run copies committed inputs into a new branch; it never rewrites the earlier execution.

## 4. Convergence

The industry pattern is **durable checkpoint + explicit interrupt + typed stream + dual graph/text
view**. Pi Durable already owns the kernel, forks, tasks, replay, one SSE stream and one command
grammar. The differentiator is that its graph is a fold of *committed* facts rather than a designed
workflow. Highest-leverage additions, all as read models or server commits over the existing kernel:

1. gate tasks with committed approve/reject/retry decisions;
2. task-owned conversations as agent nodes, with recorded handoffs;
3. a question-driven execution/trace inspector (`why`, `ledHere`, `upstream`, `downstream`);
4. a hybrid console/graph surface bound to one selection id;
5. usage/cost meters derived from recorded usage, never inferred.

None of these needs a second store, a second command registry, a token-level fact stream or an
inferred-cause edge. Local prior art: `docs/pi-study.md` (five-task navigation protocol),
`docs/console-experiments.md` (seventeen text/graph experiments and lift lines),
`app/pi-durable/README.md` (routes, flags, first-run journey), and `docs/semantic-wrappers.md`
(the hybrid surface precedent and the six-slot wrapper recipe).
