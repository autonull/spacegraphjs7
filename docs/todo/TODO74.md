# TODO74 — Pi Durable: REPL Spine as Home (Core UX Direction)

## Core Insight

The **transcript/terminal/log** (built from SpaceGraphJS nodes) is the **REPL "home"**. Everything else — graph, tasks, timeline, diff, trace, docs — attaches to or surrounds this spine via **progressive disclosure**. The spine can be vertical (default) or horizontal.

**Rule**: Anything that interrupts the clean REPL interface is a confusion risk. The user must **always be able to return to the clean REPL "home"** instantly.

---

## Current State (Session Summary)

### ✅ Implemented

- **Spine view** (`?view=spine` / `view spine` / `g` cycle) — transcript column with radial graph branches
- **Transcript as SpaceGraphJS nodes** — each line is a `sg-terminal-line` node, selectable, focusable, addressable
- **Parameterized proof test** (`proof-utils.ts`) with `timeStretch` config
- **Teaser video** ~106s at `app/pi-durable/proof/teaser-demo.webm` (re-recorded for this flow)
- **Transcript is default home** — app boots into transcript view by default (`#viewName = 'transcript'`); `setView` remains a true switch for deep links/shots, while overlay pins are toggled by `g` and by drawer view buttons while in transcript
- **Overlay pins** — `g` key cycles overlay pins (graph, tasks, timeline, diff, trace, docs, spine) from transcript without leaving it
- **Inline expand** — Click `▸`/fold button on any foldable line → expands attached subgraph inline (detail facts + rail subgraph cards)
- **Per-line fold state, persisted** — Expanded lines tracked per-line (`#expandedLines`) and persisted to `localStorage` (`pi-durable:expanded-lines`); lines start collapsed
- **Clean REPL escape** — `Esc` clears overlay pins first, then closes panels, then returns to transcript from any view
- **Subgraph attachment** — Direct neighbours disclose from a line: fork children, checkpoint targets, adjacent tool actions, and non-transcript facts (plain chat neighbours on `orders` stay on the spine)
- **Per-line focus lens** — `e` on the focused/followed transcript line pins its contextual subgraph inline; exiting the lens restores the line's prior fold
- **Drag handle** — `⠿` handle on foldable lines; dropping it on the canvas grows the tethered subgraph (`consoleGrow`)

### ⚠️ Not Yet Right / Remaining

- Overlay pins land in the compact permalink (`?at=…` `pins` field), the long permalink (`?pins=graph,tasks`), history (toggle/cycle record an entry), and boot restore — 2026-12-07
- `Ctrl+L` DECIDED 2026-12-07: stays global clear-view. Terminal convention (`clear`) is global, and the per-line action already exists as `e` (focus lens pins that line's subgraph); making `Ctrl+L` per-line would duplicate `e` and remove the only whole-view clear
- Story screenshot PNGs under `docs/screenshots/pi-durable/stories/` regenerate with slightly different framing after this change — re-capture and review visually before committing them
- Former e2e failures listed here (`detail.spec.ts`, `actions.spec.ts`, `repl-fidelity.spec.ts`, `time-travel.spec.ts`, `user-journey.spec.ts`) were fixed by the spec-alignment commits; verified 2026-12-07: all 18 tests across those five specs pass, so none remain to disable or relax

---

## Next Session: Ground Everything in the REPL Spine

### 1. Make Transcript the Default Home

- **Boot into transcript view** (`#viewName = 'transcript'` by default)
- Graph/spine/tasks/timeline become **overlays/pins** from the transcript, not separate views
- `g` key cycles overlays, not views; `Esc` always returns to clean transcript

### 2. Progressive Disclosure from Transcript Lines

Each transcript line (SpaceGraphJS node) gets:

- **Inline expand** (`▸` / click) → reveals attached graph nodes (tools, tasks, children)
- **Focus lens** (`e` / `Ctrl+L`) → pins a contextual graph around that line
- **Drag handle** → pull a subgraph out into the canvas, tethered to its line
- **Fold state** persisted per-line (not global view state)

### 3. Subgraph Attachment Semantics

| Transcript Line Type        | Attached Subgraph (progressive disclosure)    |
| --------------------------- | --------------------------------------------- |
| User message                | Fork point, child conversations               |
| Assistant answer            | Tool calls, citations, generated artifacts    |
| Tool call                   | Input/output, file writes, error paths        |
| Task                        | Task graph (owner, delegates, waits, signals) |
| Boundary (compaction/reset) | Historical context, prior spine segments      |

### 4. Clean REPL Escape Hatches

- **`Esc`** — close all overlays, return to clean transcript
- **`Ctrl+L`** — clear transcript view (not data), keep spine
- **`Ctrl+U`** — clear prompt line
- **`g`** — cycle _overlay pins_ (graph, tasks, timeline, diff), not views
- **`f`** — focus selection (works in transcript and overlays)

### 5. Visual Language: Terminal-First

- Transcript uses `terminalPlace` — exact same layout as `spacegraphjs/terminal`
- Graph nodes render as **cards branching from their parent line** (not separate canvas)
- Bands/zoom still work: zoom out on transcript → reveals more graph context
- `rung` (`cosmos` → `grain`) still controls detail density on both spine and branches

---

## Implementation Notes

### Key Files

- `app/pi-durable/src/host.ts` — `DurableHost`, `#renderConsole`, `#renderSpine`, `setView`
- `app/pi-durable/src/console-model.ts` — `consoleModel` (terminal projection)
- `app/pi-durable/src/client.ts` — key bindings, prompt form, composer
- `app/pi-durable/index.html` — transcript DOM structure, `#prompt-form`, `#canvas`

### SpaceGraphJS Leverage Points

- **`terminalPlace`** — already places transcript lines vertically with gaps for expansions
- **`terminalLineHTML` / `terminalOverlays`** — already handles detail/grow expansions
- **`mountTerminalSink`** — already drives renderer from terminal lines
- **`DurableAdapter`** — already renders nodes/cards with bands, lanes, groups

### Don't Build New Rendering

- Reuse `terminalPlace` for spine layout
- Reuse `terminalOverlays` for progressive disclosure
- Reuse `DurableAdapter` card templates for branch cards
- Reuse `ScopeSimulation` for branch layout around spine

---

## Definition of Done (Next Session)

- [x] App boots into transcript (clean REPL) by default
- [x] Click `▸` on any line → expands attached subgraph inline
- [x] `e` on line → focus lens pins contextual graph (per-line; `Ctrl+L` kept as clear-view)
- [x] Drag from line → pulls subgraph into canvas, tethered (drag handle → `consoleGrow`)
- [x] `Esc` from anywhere → clean transcript (no overlays)
- [x] `g` cycles overlay pins (graph/tasks/timeline/diff) without leaving transcript
- [x] Fold state per-line persists across sessions (localStorage)
- [x] Teaser video re-recorded showing this flow (~106s, `proof/teaser-demo.webm`)
- [x] Covered by `tests/spine-home.spec.ts` (boot home, fold toggle + persistence, `g` pin, `Esc` clear)

### Remaining work

- [x] Add overlay pins to permalink/history (`?pins=…`) and restore on boot (compact `pins` codec field + long-form param + history entries on toggle/cycle)
- [x] Re-capture story PNGs (`docs/screenshots/pi-durable/stories/`) and review framing diffs (2026-12-07: 7/7 recaptured via `shots:stories`; framing reviewed against HEAD — same 4-panel structure, current chrome, no clipping)
- [x] Fix pre-existing e2e failures listed under Current State — verified fixed 2026-12-07 (all 18 tests across the five specs pass; see Current State)
- [x] Horizontal spine variant (`?spine=horizontal`) — implemented 2026-12-08 in `app/pi-durable/src/host.ts` and `address.ts`; spine orientation now persists in permalinks via `?spine=horizontal|vertical` and restores on boot. Layout uses `terminalPlace` for vertical and custom horizontal arrangement with graph branches above/below; all typechecks, unit tests, and visual verification pass.

---

## Future (After Spine is Solid)

- Multi-spine (split view: two conversations side-by-side)
- Spine as shared context for multi-agent orchestration
- Export spine + branches as single document (Markdown + embedded graph)

---

## Run Commands

```bash
# Dev (boots into transcript by default after changes)
pnpm -C app/pi-durable dev

# Teaser test (with spine demo) — Playwright, then copy test-results video to proof/
SG_DURABLE_PROOF=1 SG_DURABLE_SHOTS=../proof pnpm -C app/pi-durable exec playwright test --config playwright.config.ts tests/proof-video.spec.ts

# Typecheck + unit tests
pnpm -C app/pi-durable run check:fast
```
