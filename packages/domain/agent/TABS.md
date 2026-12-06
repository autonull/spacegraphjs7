# Pattern card — `ConversationTabs`, `TabDiff`

| Field          | Value                                                                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Metaphor       | A conversation tab is a branch of committed entries; forking makes that branch a visible edge.                                                                                    |
| Inputs         | `TabModel` (tabs, active id, stable entry ids and text, replay prefix); optional `TerminalLineDiff`.                                                                              |
| Outputs        | Idempotent tab transitions, forkedFrom edges, parent/child diff, accessible tab chrome using one `data-tab-action` id.                                                            |
| Facts          | Fork reads a committed boundary; hosts commit the existing `fork`/`forkedFrom` kernel edges. Diff reuses `terminalDiff`. No new fact kinds.                                       |
| Invariants     | One committed fold; entry ids survive a fork; replay is a read model; escaped-by-default markup; square corners; one catalog id.                                                  |
| Keyboard       | Native tab buttons with roving `tabindex` and `aria-selected`; FORK/DIFF buttons; replay range with `aria-live` step.                                                             |
| Reduced motion | `tabs.css` snaps transitions and animations; hosts pass `reducedMotion()` to replay playback.                                                                                     |
| Failure modes  | Unknown id is a no-op; empty tab has prefix 0; a parent with children cannot close; unsafe markup is escaped; narrow viewport wraps the tab list; RTL mirrors through host `dir`. |
| Consumers      | demo 16 (`agent-team.html`), Pi Durable labs tab panel (`b`), `test/e2e/tab-branch.spec.ts` and `app/pi-durable/tests/labs-tabs.spec.ts`.                                         |

Hosts own placement and colors. The model never writes graph data; it only reads committed entries and derives edges and diffs.
