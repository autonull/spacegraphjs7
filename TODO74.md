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
- **Teaser video** ~104s at `app/pi-durable/proof/teaser-demo.webm`

### ⚠️ Not Yet Right
- Spine view still feels like a "mode" — not the default home
- Graph nodes branch radially but don't progressively disclose from the spine
- No clean "return to REPL" escape hatch from any view
- Transcript lines don't yet act as expandable disclosure widgets for their attached subgraphs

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
| Transcript Line Type | Attached Subgraph (progressive disclosure) |
|----------------------|--------------------------------------------|
| User message | Fork point, child conversations |
| Assistant answer | Tool calls, citations, generated artifacts |
| Tool call | Input/output, file writes, error paths |
| Task | Task graph (owner, delegates, waits, signals) |
| Boundary (compaction/reset) | Historical context, prior spine segments |

### 4. Clean REPL Escape Hatches
- **`Esc`** — close all overlays, return to clean transcript
- **`Ctrl+L`** — clear transcript view (not data), keep spine
- **`Ctrl+U`** — clear prompt line
- **`g`** — cycle *overlay pins* (graph, tasks, timeline, diff), not views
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

- [ ] App boots into transcript (clean REPL) by default
- [ ] Click `▸` on any line → expands attached subgraph inline
- [ ] `e` / `Ctrl+L` on line → focus lens pins contextual graph
- [ ] Drag from line → pulls subgraph into canvas, tethered
- [ ] `Esc` from anywhere → clean transcript (no overlays)
- [ ] `g` cycles overlay pins (graph/tasks/timeline/diff) without leaving transcript
- [ ] Fold state per-line persists across sessions
- [ ] Teaser video re-recorded showing this flow (~2 min)

---

## Future (After Spine is Solid)
- Horizontal spine variant (`?spine=horizontal`)
- Multi-spine (split view: two conversations side-by-side)
- Spine as shared context for multi-agent orchestration
- Export spine + branches as single document (Markdown + embedded graph)

---

## Run Commands
```bash
# Dev (boots into transcript by default after changes)
pnpm -C app/pi-durable dev

# Teaser test (with spine demo)
SG_DURABLE_PROOF=1 SG_DURABLE_SHOTS=../proof pnpm -C app/pi-durable test proof-video.spec.ts

# Typecheck
pnpm run check
```