# Capability map — agent UI survey

> Source: `docs/todo/archive/TODO23.survey.md` (commit `718c2e7`). This is the durable disposition of the survey's 17
> classes, recorded in `TODO23.md` §24. A row marked `covered` or `partial` must name a real source
> location; `check:survey-coverage` enforces that and requires one row per survey section.

| Section | Area                             | Status      | Basis                                                                                                                                               |
| ------- | -------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| §1      | Session lifecycle                | partial     | `app/pi-durable/src/session-browser.ts` — tabs, fork, recovery, browser, naming, full-text search and recap; remote handoff and sharing stay gated  |
| §2      | Composer and commands            | covered     | `src/commands/index.ts:42` — one slash/Lens catalog, one graph palette; no second grammar                                                           |
| §3      | Transcript                       | covered     | `app/pi/src/compact-turns.ts`; `app/pi-kit/src/durable/translator.ts` — focus rows, thinking/tool facts, child attribution and copyable code blocks |
| §4      | Context and memory               | partial     | `app/pi-durable/src/context-model.ts` — V3 turn inspector; editable memory stays host policy                                                        |
| §5      | Execution control                | covered     | `app/pi-durable/src/orchestration.ts:36` — gate, worker, retry and approval                                                                         |
| §6      | History and time travel          | covered     | `app/pi-durable/src/time-travel.ts:58` — read-only snapshots and V4 replay step/branch                                                              |
| §7      | Permissions and safety           | partial     | `app/pi-durable/src/server.ts:490` — capability negotiation; user auth is out of scope                                                              |
| §8      | Tools and environment            | partial     | `app/pi-durable/src/host.ts:2082` — window verbs; MCP and shell need a consumer                                                                     |
| §9      | Model and agent config           | host-policy | `app/pi-kit/src/durable/translator.ts:180` — config facts are committed, not edited in-app                                                          |
| §10     | Multi-agent orchestration        | covered     | `app/pi-durable/src/orchestration.ts:36` — gate/worker/team facts and delegate graph                                                                |
| §11     | Visual workflow builder          | non-goal    | `TODO23.md` §14.5 — a second editor and DSL is rejected                                                                                             |
| §12     | Debugging and evaluation         | partial     | `app/pi-durable/src/op-trace.ts:50` — golden op streams; the lab catalogue owns evals                                                               |
| §13     | Observability and cost           | covered     | `src/a11y/usage.ts` — one passive usage row in the shared status strip                                                                              |
| §14     | Automation and cloud             | gated       | `TODO23.md` §14.1 — scheduler and cloud handoff need a consumer                                                                                     |
| §15     | SDK and protocols                | gated       | `packages/kernel/src/session.ts:95` — checkpoints and fork exist; a wire protocol needs a consumer                                                  |
| §16     | Collaboration and administration | non-goal    | `docs/ROADMAP.md` — hosted flagship follows published evidence                                                                                      |
| §17     | UX polish                        | partial     | `app/pi/src/help.ts:11` — themes and `?` help; doctor and localisation have no trigger                                                              |

## Statuses

- `covered` — the capability is present in the cited source.
- `partial` — the mechanism is present; the operator surface or a sub-capability is not.
- `planned` — reserved for a future slice; no row uses it now that `TODO24.md` is closed.
- `host-policy` — the host owns the decision; the library does not ship a default.
- `gated` — a named trigger from `TODO23.md` §14 or ADR 0008 must be met first.
- `non-goal` — deliberately excluded by `TODO23.md` §14.5.

Slice IDs (`V1`–`V5`) belong to `TODO24.md` and landed in `ee75db3`. This map records their operator
surfaces and inputs; it does not authorise a feature that the survey lists but `TODO23.md` rejects.
