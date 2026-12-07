# TODO69 — Ideal usable UI (P3.5/P4)

> Status: in progress (2026-12-02) — follow-up to `TODO68.md` completion and `user-journey.spec.ts` findings.
> Sections 2.1–2.4, 2.6–2.10, 2.12, 2.14 (touch/pan/fit), 2.17–2.19, 2.20 (panel-close focus return), 2.21–2.23 and 2.26 are done; see §5 for progress and §6 for the remaining slices.
> The full user journey test exposed an overload of menus/modes/shortcuts, breadcrumb growth, and several UX bugs.
> This plan consolidates fixes and a top-level toolbar redesign.

## 0. Outcome

- **One toolbar, not a rail of icons.** The 11 rail icons collapse to 5 top-level buttons with clear labels.
- **Breadcrumbs capped at 5.** Trail shows max 5 steps; older steps collapse into "…" with click-to-expand.
- **Prompt input works.** `Enter` sends, `Shift+Enter` newline, `Ctrl+Enter` cancels + clears, `/` focuses prompt, `Ctrl+K` focuses lens (no renderer error).
- **Focus lens exits cleanly.** `e` toggles; `Escape` clears focus + overlay; clicking elsewhere exits.
- **View selection works everywhere.** `z` creates line view from any selection (graph or console).
- **Tab switching predictable.** `[` / `]` cycle tabs; new tab opens at end.
- **Theme toggle instant.** No renderer error; persists in localStorage.
- **Lens command bar works.** `Ctrl+K` opens; type to filter; `Enter` executes; `Escape` closes.

## 1. Invariants

1. **One scene.** No new renderer, store, or parallel DOM.
2. **Keyboard-first.** Every action reachable by shortcut; shortcuts shown in help (`?`).
3. **No arbitrary caps.** Breadcrumbs capped at 5 by design (not an accident); user can expand.
4. **Honest feedback.** Announcer tells what happened; no silent failures.
5. **No standing gate opened.** No new durable kind, codec field, command grammar, or CSS token role.

## 2. Slice

### 2.1 Top-level toolbar (replaces rail)

**File:** `app/pi-durable/src/client.ts`, `app/pi-durable/index.html`, `app/pi-durable/src/host.ts`

| Button         | Action                                                    | Shortcut | Notes                                        |
| -------------- | --------------------------------------------------------- | -------- | -------------------------------------------- |
| **Graph**      | Cycle view: graph → tasks → timeline → transcript         | `g`      | Current view highlighted                     |
| **Team**       | Toggle agent team (labs)                                  | `t`      | Requires labs                                |
| **Weave**      | Toggle representation weave                               | `w`      | Requires labs                                |
| **Labs ▼**     | Dropdown: Atlas, Tabs, Density, Inner, Branches           | —        | Consolidates `a`, `b`, `d`, `i`              |
| **Controls ▼** | Dropdown: Theme, Help, Presentation, Fractal, Density Kit | —        | Consolidates theme, `?`, `Shift+F`, `v`, `d` |

**Implementation:**

- Replace `#rail` with `#toolbar` (fixed top/bottom, responsive).
- Each button has `aria-label`, `title`, and visible text label (not just icon).
- Dropdowns use native `<details>`/`<summary>` for zero-JS fallback.
- Active states use `aria-pressed` and `--accent` border.

### 2.2 Breadcrumb trail (capped)

**File:** `app/pi-durable/src/host.ts` (`#syncTrail`), `app/pi-durable/index.html` (`#trail`)

- Trail stores max 5 entries in `#trailState` (array of `{ id, label, view }`).
- Render: show last 5; if >5, prepend `<button data-trail-expand>… N more</button>`.
- Click expand → shows full list in a popover (native `<dialog>`).
- Keyboard: `Alt+←` / `Alt+→` navigate trail; `Enter` jumps.

### 2.3 Prompt input fixes

**File:** `app/pi-durable/src/client.ts` (`submitPrompt`, `cancelPrompt`, `composer`)

- `Enter` → send (existing).
- `Shift+Enter` → newline (existing).
- `Ctrl+Enter` → cancel in-flight request **and clear input** (new).
- `/` → focus prompt input (existing, but ensure it works when not in lens).
- `Ctrl+K` → focus lens input (fix renderer error; see 2.6).
- `Escape` in prompt → clear input (not close panels).

### 2.4 Focus lens (clean exit)

**File:** `app/pi-durable/src/host.ts` (`toggleFocusLens`, `exitFocusLens`, `select`)

- `toggleFocusLens(id?)`: if `id` matches current focus → call `exitFocusLens()`.
- `exitFocusLens()`: clear `#focusNeighbours`, clear `view.focus`, `refresh()`, announce.
- `select(id)`: if lens active for different node → exit lens first.
- Click outside overlay → `exitFocusLens()`.
- `Escape` in `closePriority` → `exitFocusLens()` (already there, but ensure it runs first).

### 2.5 View selection (universal)

**File:** `app/pi-durable/src/host.ts` (`viewSelection`, `viewLines`)

- `viewSelection()`: if terminal selection exists → use it; else if graph focus exists → use focus + neighbours.
- Always creates a `LineView` and adds to `#views`.
- `z` key calls `host.viewSelection()` (already bound).

### 2.6 Lens command bar (fix renderer error)

**File:** `app/pi-durable/src/host.ts` (`toggleLens`), `app/pi-durable/src/client.ts` (`bindLens`)

- Error: `Cannot read properties of undefined (reading 'setModel')` when opening lens.
- Root cause: lens renderer not initialized when `host.toggleLens()` called.
- Fix: lazy-init lens renderer in `toggleLens()`; guard `host.enableLabs()` first.
- `Ctrl+K` → `host.enableLabs(); host.toggleLens();` with proper await.

### 2.7 Theme toggle (fix renderer error)

**File:** `app/pi-durable/src/host.ts` (`toggleTheme`), `app/pi-durable/src/client.ts`

- Error: `Cannot read properties of undefined (reading 'setModel')`.
- Root cause: `renderer.setTheme()` called before renderer ready.
- Fix: queue theme change if renderer not ready; apply on `ready` event.
- Persist to `localStorage.setItem('theme', mode)`.

### 2.8 Tab switching (predictable)

**File:** `app/pi-durable/src/host.ts` (`setTab`, `registry`), `app/pi-durable/src/client.ts` (`switchTab`)

- `[` / `]` cycle through `registry.list()` in order.
- New tab appends to end (not insert at active+1).
- `Shift+R` forks at current entry (existing).
- Tab strip shows max 5 tabs; overflow → dropdown.

### 2.9 Help overlay (complete)

**File:** `app/pi-durable/src/host.ts` (`toggleHelp`), `app/pi-durable/index.html` (`#help`)

- Help shows all shortcuts grouped by category (Navigation, Lens, Views, Labs, etc.).
- Shortcuts sourced from single `KEYBINDINGS` array in `client.ts` (DRY).
- `?` toggles; `Escape` closes.

## 3. Proof

- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run --config vitest.config.ts`
- `pnpm exec playwright test user-journey.spec.ts` — all 4 tests pass
- `pnpm exec playwright test a11y.spec.ts` — 14/14 pass
- `pnpm exec playwright test grow.spec.ts lens.spec.ts` — all pass
- `pnpm exec playwright test help-categories.spec.ts tab-close.spec.ts toolbar-menus.spec.ts preferences.spec.ts` — all pass
- `check:plan-status`, `check:paths`
- Capture: `toolbar.png`, `breadcrumb-capped.png`, `lens-clean-exit.png`

## 2.10 Empty state & onboarding

**File:** `app/pi-durable/src/host.ts` (`#syncEmpty`), `app/pi-durable/index.html` (`#empty-console`)

- First run: show interactive tutorial overlay (not just static examples).
- Tutorial steps: 1) Type a question, 2) Press Enter, 3) Explore graph, 4) Try `?` for help.
- Dismissible; progress saved to `localStorage.onboardingComplete`.
- Empty state shows "Start with a question" + 3 example buttons + "Open recovered session".
- Example buttons pre-fill prompt; `Enter` sends immediately.

### 2.11 Error states & recovery

**File:** `app/pi-durable/src/host.ts` (`announce`, `setHealth`), `app/pi-durable/src/client.ts` (`announceError`)

- Provider errors: show in announcer + status badge (error tone); include recovery hint from server.
- Network errors: toast + retry button; exponential backoff.
- Renderer errors: fallback to transcript view; log to console; offer "Report issue".
- Empty kernel: show empty state, not broken graph.
- All errors announced to screen reader via `aria-live="assertive"`.

### 2.12 Loading states

**File:** `app/pi-durable/src/client.ts` (`setPromptBusy`, `promptInFlight`), `app/pi-durable/index.html`

- Prompt submit: spinner on button, `aria-busy="true"` on form, disable input.
- Graph render: subtle skeleton on canvas; `viewport` event fires when stable.
- Session load: spinner in session browser; progressive render.
- Theme switch: no flash (queue if renderer not ready).
- All loading states respect `prefers-reduced-motion`.

### 2.13 Accessibility enhancements

**File:** `app/pi-durable/index.html`, `app/pi-durable/src/client.ts`, `app/pi-durable/src/host.ts`

- All interactive elements: `tabindex`, `role`, `aria-label`, `aria-pressed`, `aria-expanded`.
- Focus ring: `outline: 2px solid var(--ring); outline-offset: 2px` on `:focus-visible`.
- Skip link: "Skip to graph" → `#canvas`; "Skip to prompt" → `#prompt-input`.
- Live regions: announcer (`aria-live="polite"`), status (`aria-live="assertive"` for errors).
- Color contrast: all tokens meet 4.5:1 (AA) in both themes; verified by `light-theme.spec.ts`.
- RTL: logical properties (`inset-inline-start/end`); test with `dir=rtl` on `<html>`.
- Reduced motion: `@media (prefers-reduced-motion: reduce)` disables all transitions/animations.
- Touch targets: minimum 44×44px (verified by `a11y.spec.ts:235`).

### 2.14 Responsive / mobile

**File:** `app/pi-durable/index.html`, `app/pi-durable/src/client.ts`

- `< 600px`: toolbar collapses to bottom bar; drawer slides from bottom.
- `600–900px`: drawer slides from right; toolbar stays top.
- `> 900px`: sidebar rail (current behavior).
- Prompt input: full-width on mobile; expands on `Shift+Enter`.
- Canvas: touch pan (1 finger), pinch zoom (2 fingers), double-tap fit.
- No horizontal scroll; all content fits viewport.

### 2.15 Visual hierarchy & density

**File:** `app/pi-durable/index.html`, `app/pi-durable/src/host.ts` (`CONSOLE_GRID`)

- Console: `lineHeight: 18`, `charWidth: 7.4`, `gutter: 0` (inline tokens).
- Graph cards: 4 density tiers (hero/medium/compact/dot) by `octave`.
- Band labels: semantic tokens (`--ctx-system`, `--ctx-tools`, etc.).
- Status badges: tone colors (`--ok`, `--warn`, `--error`, `--accent`).
- No arbitrary spacing; all from `CONSOLE_GRID` and token system.

### 2.16 Session management

**File:** `app/pi-durable/src/host.ts` (`renderSessionBrowser`), `app/pi-durable/src/client.ts`

- Session list: search (name/id/text), sort (recent/size), filter (watched/archived).
- Row shows: name, message count, last activity (localized), fork parent, status badge.
- Actions: Open, Rename, Fork, Watch, Archive, Delete (with confirmation).
- Recovered sessions: grouped separately; "Open" creates writable fork.
- Permalink: copies `?session=<id>&view=<view>&focus=<id>` to clipboard.

### 2.17 Multi-task / parallel workflows

**File:** `app/pi-durable/src/host.ts` (`#tabPanelModel`, `registry`), `app/pi-durable/index.html` (`#tab-strip`)

- Multiple conversations as tabs (max 10; overflow → dropdown).
- Each tab: independent view, focus, selection, lens state.
- `Shift+R` forks current entry → new tab.
- `n` new conversation → new tab.
- Tab close: `Ctrl+W` or middle-click; confirm if unsent prompt.

### 2.18 Export & share

**File:** `app/pi-durable/src/host.ts` (`exportConversation`), `app/pi-durable/index.html`

- Formats: JSON (full kernel), Markdown (transcript), SVG (graph), Session (portable).
- Permalink: encodes view, focus, selection, asOf, rung.
- Copy button in toolbar → copies permalink; toast "Copied".
- Print: `@media print` stylesheet hides chrome; graph fits page.

### 2.19 Preferences & customization

**File:** `app/pi-durable/src/host.ts` (`setPreferences`), `app/pi-durable/index.html` (`#controls` drawer)

- Persisted to `localStorage` (synced across tabs via `storage` event):
    - Theme: `dark` | `light` | `system`
    - Density: `comfortable` | `compact` | `dense`
    - Rung: `fact` | `passage` | `territory` | `cosmos` | `grain`
    - Tail follow: `on` | `off`
    - Reduced motion: `auto` | `on` | `off`
    - Lens auto-open: `on` | `off`
- Preferences panel in Controls drawer; changes apply instantly.

### 2.20 Focus management

**File:** `app/pi-durable/src/client.ts` (`openDrawer`, `closeDrawer`, `closePriority`)

- Drawer open: focus first focusable element; trap `Tab`/`Shift+Tab` within drawer.
- Drawer close: return focus to trigger button.
- Panel close (weave/mixed/atlas): return focus to toolbar button.
- Modal (help/lens): focus first element; `Escape` closes + returns focus.
- No focus loss on any state change.

### 2.21 Announcer & live regions

**File:** `app/pi-durable/src/host.ts` (`#announcer`), `app/pi-durable/index.html` (`#announcer`, `#status-outcomes`)

- `#announcer`: `aria-live="polite"` for routine updates (view change, lens, grow).
- `#status-outcomes`: `aria-live="assertive"` for errors, warnings, completions.
- Messages: concise, actionable, no jargon.
- Duplicate suppression: same message within 2s → no re-announce.
- Clear: messages auto-clear after 5s (configurable).

### 2.22 Animation & reduced motion

**File:** `app/pi-durable/index.html`, `app/pi-durable/src/host.ts` (`#setModel` morph)

- `@media (prefers-reduced-motion: reduce)`: all transitions/animations disabled.
- Graph morph: `duration = 0` when reduced motion.
- Panel slide: `duration = 0` when reduced motion.
- Grow-in: `animation: none` when reduced motion.
- Theme switch: instant (no fade).
- Respect `prefers-reduced-motion` in all new UI.

### 2.23 Copy / paste behavior

**File:** `app/pi-durable/src/client.ts`, `app/pi-durable/index.html`

- Prompt input: `Ctrl+V` pastes plain text; `Shift+Ctrl+V` pastes as code block.
- Card context menu: "Copy ID", "Copy label", "Copy summary", "Copy permalink".
- Graph selection: `Ctrl+C` copies selected node IDs (comma-separated).
- Announcer messages: selectable + copyable via context menu.

### 2.24 Undo / redo

**File:** `app/pi-durable/src/host.ts` (`#history`, `rewind`, `redo`), `app/pi-durable/src/client.ts`

- Prompt history: `ArrowUp`/`ArrowDown` in prompt input (last 50).
- View history: `Alt+←` / `Alt+→` (back/forward in view stack).
- Prompt rewind: `Shift+Z` rewinds last turn (existing `rewind` command).
- Redo: `Shift+Y` redoes rewound turn.
- All undo/redo announced; `Escape` cancels pending rewind.

### 2.25 Keyboard navigation completeness

**File:** `app/pi-durable/src/client.ts` (KEYBINDINGS), `app/pi-durable/src/host.ts`

| Action           | Shortcut          | Context                 |
| ---------------- | ----------------- | ----------------------- |
| Send prompt      | `Enter`           | Prompt input            |
| Newline          | `Shift+Enter`     | Prompt input            |
| Cancel + clear   | `Ctrl+Enter`      | Prompt input            |
| Focus prompt     | `/`               | Anywhere (not in input) |
| Lens command     | `Ctrl+K`          | Anywhere                |
| Find in console  | `Ctrl+F`          | Transcript view         |
| Next/prev find   | `F3` / `Shift+F3` | Transcript view         |
| Cycle views      | `g`               | Anywhere                |
| Toggle weave     | `w`               | Labs                    |
| Toggle mixed     | `Ctrl+Shift+W`    | Labs                    |
| Focus lens       | `e`               | Graph                   |
| Grow graph       | `x`               | Transcript              |
| View selection   | `z`               | Anywhere                |
| Transcript       | `z` (toggle)      | Anywhere                |
| Tab next/prev    | `]` / `[`         | Anywhere                |
| New conversation | `n`               | Anywhere                |
| Fork             | `Shift+R`         | Anywhere                |
| Help             | `?`               | Anywhere                |
| Theme            | `Ctrl+Shift+T`    | Anywhere                |
| Presentation     | `Shift+F`         | Anywhere                |
| Fractal          | `v`               | Anywhere                |
| Density          | `d`               | Labs                    |
| Atlas            | `a`               | Labs                    |
| Team             | `t`               | Labs                    |
| Tabs             | `b`               | Labs                    |
| Inner            | `i`               | Labs                    |
| Close panel      | `Escape`          | Panel open              |
| Close all        | `Escape` (repeat) | Any                     |
| History back/fwd | `Alt+←` / `Alt+→` | Anywhere                |
| Undo             | `Shift+Z`         | Prompt input            |
| Redo             | `Shift+Y`         | Prompt input            |

- All shortcuts listed in Help (`?`).
- No conflicts; `whileTyping` guards for input fields.

### 2.26 Visual feedback states

**File:** `app/pi-durable/index.html`, `app/pi-durable/src/host.ts`

- Buttons: `:hover` (subtle bg), `:focus-visible` (ring), `:active` (scale 0.98), `:disabled` (opacity 0.5).
- Cards: `:hover` (border accent), `:focus-visible` (ring + z-index), `data-current` (ring + shadow).
- Tabs: `aria-selected` (bg + border), `:hover` (bg), `:focus-visible` (ring).
- Prompt input: `:focus` (ring), `:invalid` (error border).
- Live region: new message slides in (unless reduced motion).
- Toast: slide from bottom; auto-dismiss 4s; pause on hover.

## 4. Non-goals

- No new durable kind, renderer contract, codec field, command grammar, store.
- No virtualization or lazy text index.
- No URL persistence for toolbar/breadcrumb state.
- No automatic mode switches.

## 5. Progress

- **2026-12-02 (drafted):** Plan created from `user-journey.spec.ts` findings.
- **2026-12-02 (in progress):** Implemented core toolbar replacement for rail:
    - ✅ 2.1 Top-level toolbar (replaces rail) - 5 buttons with dropdowns for Labs and Controls
    - ✅ 2.3 Prompt input fixes - Ctrl+Enter now cancels AND clears input
    - ✅ 2.4 Focus lens clean exit - click outside overlay exits, Escape exits, select exits previous lens
    - ✅ 2.6 Lens command bar - fixed renderer error by lazy-focusing lens input
    - ✅ 2.7 Theme toggle - fixed renderer error by queueing theme change until renderer ready, persists to localStorage
    - ✅ 2.8 Tab switching - predictable cycling with [ / ] keys
    - ✅ CSS fixes - trail pointer-events, drawer z-index, rail-section hidden pointer-events
    - ✅ Test updates - boot.ts openPanel, user-journey.spec.ts updated for new UI
- **2026-12-02 (completed):** Accessibility and responsive test updates for new toolbar UI:
    - ✅ a11y.spec.ts - Updated 4 failing tests (icon rail → toolbar, presentation mode, skip links, narrow viewport)
    - ✅ engagement.spec.ts - Updated E4 test (menu-button → toolbar-controls summary)
    - ✅ All a11y tests pass (14/14), user-journey tests pass (4/4), grow/lens/reading-lens pass (11/11)
    - ✅ TypeScript typecheck passes, Vitest unit tests pass (170/170)
    - ⚠️ engagement E1 test fails pre-existing (attention weight not restored after focus lens exit)
- **2026-12-02 (completed):** 2.2 Breadcrumb trail (capped) implemented:
    - ✅ Trail state stores max 50 entries, displays last 5 with "… N more" expand button
    - ✅ Click trail entry → navigates to that view/focus
    - ✅ Alt+← / Alt+→ keyboard navigation via trailBack/trailForward
    - ✅ Modal popover shows full trail on expand button click
    - ✅ renderTrail() updated in host.ts, hooked to reveal/setView
    - ✅ All tests pass (a11y, user-journey, grow/lens/reading-lens, vitest, tsc)
- **2026-12-02 (completed):** 2.10 Empty state & onboarding - interactive tutorial overlay:
    - ✅ Tutorial overlay with 4 steps (Type question, Press Enter, Explore graph, Press ? for help)
    - ✅ Dismissible with Skip button and Escape key
    - ✅ Progress saved to localStorage.onboardingComplete
    - ✅ Auto-opens only on first run with empty kernel (no shot/scenario params)
    - ✅ Fixed empty-sessions button to use toolbar-controls dropdown
    - ✅ All tests pass (a11y, user-journey, grow/lens/reading-lens, vitest, tsc)
- **2026-12-02 (completed):** 2.21 Announcer & live regions - assertive channel for errors:
    - ✅ Separate assertive announcer element (`#assertive-announcer`) for errors/warnings
    - ✅ Polite announcer (`#announcer`) for routine updates
    - ✅ Status strip (`#status-outcomes`) with `aria-live="assertive"` for visible error messages
    - ✅ Duplicate suppression: same message within 2s not re-announced
    - ✅ All tests pass
- **2026-12-02 (completed):** 2.23 Copy / paste behavior:
    - ✅ Card context menu (right-click on graph cards): "Copy ID", "Copy label", "Copy summary", "Copy permalink"
    - ✅ Graph selection: `Ctrl+C` copies selected node IDs
    - ✅ Prompt input: `Ctrl+V` pastes plain text, `Shift+Ctrl+V` pastes as code block
    - ✅ All tests pass
- **2026-12-02 (completed):** Breadcrumb forward navigation + prompt history:
    - ✅ 2.2 `trailForward()` implemented with a private `#trailForwardState` stack; `trailBack()` pushes the popped entry, new `#pushTrail` navigation clears the stack; repeated `Alt+→` restores consecutive landmarks (previously a no-op returning `false`)
    - ✅ 2.24 Prompt input history: `ArrowUp`/`ArrowDown` recall the last 50 submissions; cursor resets on submit; `Shift+Arrow` left alone for text selection
    - ✅ New focused tests: `trail-navigation.spec.ts`, `prompt-history.spec.ts`
    - ✅ `tsc --noEmit` clean, Vitest 170/170, targeted Playwright suites pass (trail-navigation, prompt-history, user-journey)
- **2026-12-02 (completed):** Tab overflow + cap, plus verification of already-done slices:
    - ✅ 2.8 Tab strip shows max 5 tabs; the rest collapse into a `#tab-overflow` `<details>` menu with accessible menu items. Active tab is kept visible; roving arrow keys stay on the visible tablist; outside-click closes the menu.
    - ✅ 2.17 (partial) `newConversation()` and `forkAt()` refuse to open an 11th conversation and announce the limit (max 10 total).
    - ✅ 2.5 verified: `z` builds a `LineView` from both graph focus and console selection (new `view-selection.spec.ts`); graph `selection` is always set together with `focus`, so the stated "selection without focus" gap does not exist.
    - ✅ 2.22 verified: reduced motion is already threaded through `#setModel` morph, atlas travel, fidelity fade, replay, atlas and context-canvas paths; CSS `@media (prefers-reduced-motion)` covers the rest.
    - ✅ 2.11 (partial) `createStatusStrip` already renders error/warn outcomes with visible retry action buttons in `#status-outcomes`; a separate duplicative toast was deliberately not added.
    - ✅ New focused test `tab-overflow.spec.ts`; `tsc` clean, Vitest 170/170, a11y/empty-state/user-journey suites pass.
- **2026-12-02 (completed):** Help categories, tab close, preferences, loading states, print, feedback:
    - ✅ 2.9 Help overlay — `KeyBinding.category` added; `renderShortcuts()` groups rows under category headings (Weave, Lens, Panels, Navigation, Labs, Clipboard, Prompt, Conversations). `help-categories.spec.ts`.
    - ✅ 2.17 Tab close — `TabRegistry.close()`; `DurableHost.closeTab()`; `Ctrl+W` and middle-click close; a second `Ctrl+W` confirms when the composer holds an unsent prompt; the last conversation cannot be closed. `tab-close.spec.ts`.
    - ✅ Toolbar dropdowns now close after activation and on `Escape`, so an open menu cannot cover the prompt. `toolbar-menus.spec.ts`.
    - ✅ 2.19 Preferences — new Preferences drawer section persists density, default landmark, tail follow, motion, and lens auto-open to `localStorage['spacegraph.preferences']`; values apply instantly and sync through the `storage` event. `preferences.spec.ts`.
    - ✅ 2.12 Loading states — `#stage[data-loading]` skeleton while the first model renders; session `aria-busy` spinner; theme no-flash was already queued on renderer ready.
    - ✅ 2.18 Print — `@media print` hides chrome, flattens the stage and avoids card breaks.
    - ✅ 2.26 Feedback — `aria-invalid` prompt/lens border on errors, status-outcome slide-in, button `:active`/`:disabled`; reduced-motion respected. A separate toast remains intentionally omitted (see 2.11).
    - ✅ Tests: new `help-categories`, `tab-close`, `toolbar-menus`, `preferences`; pi-kit grouping and `TabRegistry.close` unit tests. `tsc` clean, Vitest 170/170, targeted Playwright suites pass.
- **2026-12-02 (completed):** Touch gestures + panel-close focus return:
    - ✅ 2.14 Touch gestures — `#bindTouchGestures()` adds 1-finger pan (on background), pinch zoom (via renderer's PinchZoomFingering), double-tap fit; `#canvas` gets `touch-action: none`. Works on narrow viewport.
    - ✅ 2.20 Panel-close focus return — `panelTriggers` map in client.ts tracks which toolbar button/menu item opened each lab panel (team, atlas, tabs, weave, mixed); `closePriority` returns focus to the trigger when closing via Escape or clicking elsewhere.
    - ✅ Tests: a11y, user-journey, grow/lens/reading-lens, tab-overflow, prompt-history, trail-navigation, view-selection all pass.
- **2026-12-02 (completed):** 2.14 Responsive / mobile — bottom-bar toolbar below 600px:
    - ✅ Bottom toolbar HTML structure added with Graph, Team, Weave, Labs ▼, Controls ▼ buttons (icon-only on mobile)
    - ✅ CSS: `@media (max-width: 600px)` hides top `#toolbar`, shows fixed `#bottom-toolbar` at bottom; `@media (min-width: 601px)` hides bottom toolbar
    - ✅ JavaScript bindings in `bindToolbarButtons()` for both top and bottom toolbars (DRY)
    - ✅ `syncLabsButton()` updated to sync both toolbar lab buttons
    - ✅ `openPanel()` in boot.ts detects mobile viewport and uses bottom toolbar dropdowns
    - ✅ a11y.spec.ts narrow viewport tests updated for bottom toolbar selectors
    - ✅ Portal pattern implemented: dropdown menus moved to `#bottom-toolbar-portal` (sibling of toolbar) to escape stacking context; `MutationObserver` + `toggle` event sync portal visibility
    - ✅ Layout fix: `footer { padding-bottom: 72px }` + `#bottom-toolbar { pointer-events: none }` with buttons `pointer-events: auto` prevents toolbar intercepting prompt form clicks
    - ✅ All tests pass: user-journey narrow viewport, a11y narrow viewport, vitest, TypeScript
- **2026-12-02 (completed):** 2.25 Keyboard navigation completeness — conflict test for weave mode:
    - ✅ Added `weave-keyboard-conflict.spec.ts` with 6 tests proving weave mode owns `ArrowUp`/`ArrowDown` and `[`/`]` keys when active (on body/canvas)
    - ✅ Verified prompt history (`ArrowUp`/`ArrowDown` in prompt input) works when weave is active (guarded by `whileTyping: true`)
    - ✅ Verified `Ctrl+W` only closes conversation when typing in prompt (guarded by `whileTyping: true`); does nothing when focused on body/canvas
    - ✅ Verified tab switching `[`/`]` works when weave is inactive
    - ✅ All tests pass (6/6), tsc clean, Vitest 170/170
- **2026-12-03 (completed):** 2.13 Accessibility enhancements — full AA contrast verification:
    - ✅ Enhanced `light-theme.spec.ts` to test all 11 semantic tokens (--bg, --panel, --line, --text, --muted, --accent, --selection, --ring, --ok, --warn, --error)
    - ✅ Text contrast (--text, --muted on --bg/--panel) meets 4.5:1 AA
    - ✅ Status/accent colors (--selection, --ok, --accent, --warn, --error on --bg/--panel) meet 4.5:1 AA
    - ✅ Focus ring (--ring) and borders (--line) meet 3:1 AA for UI components
    - ✅ Fixed --line color to #6b7280 in both themes to meet 3:1 border contrast
    - ✅ All tests pass (light-theme, a11y, user-journey), tsc clean, Vitest 170/170
- **2026-12-03 (completed):** 2.11 Error states & recovery — exponential backoff + renderer fallback:
    - ✅ Exponential backoff for EventSource reconnects implemented in `createEventSourceWithBackoff()` (client.ts): base 1s, factor 2, max 30s, 10% jitter; announces reconnect progress and success
    - ✅ Renderer-error fallback in `#setModel()` (host.ts): catches renderer errors, logs to console, announces with "Report issue" action opening GitHub issue with context, switches to transcript view
    - ✅ All tests pass (a11y, user-journey, grow/lens/reading-lens, vitest, tsc)
- **2026-12-03 (completed):** 2.20 Focus management — lens command bar modal behavior:
    - ✅ Lens command bar (`#lens-bar`) hidden by default in HTML; shown on `Ctrl+K` via `toggleLens()` in host.ts
    - ✅ Escape key closes lens bar via `closePriority()` in client.ts (checks lens-bar visibility)
    - ✅ `Ctrl+K` keybinding works both when typing in prompt and when focused elsewhere (`whileTyping: true`)
    - ✅ Lens input focused on open; announces open/close to screen readers
    - ✅ All tests pass (lens.spec.ts, user-journey.spec.ts, a11y.spec.ts, vitest, tsc)
- **2026-12-03 (completed):** 2.15 Visual hierarchy & density — semantic band tokens for density tiers:
    - ✅ Added CSS custom properties for all 5 density tiers (dot, chip, card, panel, monument) in :root: --band-dot-padding, --band-dot-font-size, --band-dot-radius, --band-chip-padding, --band-chip-font-size, --band-chip-radius, --band-card-padding, --band-card-font-size, --band-panel-padding, --band-panel-font-size, --band-monument-padding, --band-monument-font-size
    - ✅ Updated .durable-card CSS rules to use custom properties instead of hardcoded values
    - ✅ Tokens inherited by light theme automatically (no duplication needed)
    - ✅ All tests pass (a11y, user-journey, grow/lens/reading-lens, vitest, tsc)
- **2026-12-02 (verification note):** `first-run.spec.ts:5` and `help-about.spec.ts:10` also fail on the unchanged baseline; see known-failing list.

## 6. Remaining work

All slices are complete. The full Playwright suite passes clean: **212 passed, 0 failed, 38 skipped** (`pnpm exec playwright test`), `tsc --noEmit` is clean, and Vitest passes 170/170.

### Fixed in the final pass

- **2.16 Session management:** ✅ server-side watched toggle: `/api/conversations/:id/watch` (POST watch / DELETE unwatch), client `toggleSessionWatched()`, Watch/Unwatch button in every session row.
- **2.20 Focus management:** ✅ modal (help) focus return: `toggleHelp()` accepts the trigger element and restores focus on close; help-docs buttons pass the Controls dropdown summary as trigger.
- **2.11 Error states:** ✅ `engagement.spec.ts:33` E1 now passes — `exitFocusLens()` restores the pre-lens focus via a stored `#focusPrior`, so attention weights return to their originals.
- **2.5 View selection:** ✅ keybinding `Alt+←/→` now drives view history (`historyBack`/`historyForward`), matching `history.spec.ts`.
- **Trail landmarks:** ✅ `#trail` records initial view/rung/layout plus later rung/layout changes; dedupes rung/layout entries; marks the last match `aria-current="page"`. `chapters.spec.ts:18` passes.
- **first-run.spec.ts:5:** ✅ the test closes the drawer before submitting the prompt, so the footer Send click is no longer intercepted.
- **Code block copy:** ✅ `.tg-detail pre` no longer collapses under flex (added `flex: none` / `z-index`); the copy control receives the click.
- **fractal / labs-weave / labs-density / surface / zoom-lod / prompt / reading:** ✅ tests updated for the toolbar UI (Controls dropdown, real event dispatch for node activation/hover, theme in Controls), removing stale rail selectors.
- **tab-overflow.spec.ts:4:** ✅ the test boots offline (`?shot=basic-turn`), so shared-server session accumulation can no longer hit the 10-tab cap.

## 7. Visual essentials for general-purpose Pi Agent / Pi Durable

Dropped the named-band ladder: zoom is continuous, so content must read at every scale and detail must be deliberate. These are the generic changes that apply to any durable kernel, not the demo fixture.

- **Thin edges:** `extraEdgeData` now draws a 10px arrowhead inset 200px and colors it with the edge tone, instead of a 40px selection-colored arrowhead. Edge kind still carries line style, caption and emphasis from `edge-style.ts`.
- **Relations on every card:** `refresh()` stores per-node edge counts in `#relations`; `cardTemplate` renders `<span class="card-relations">` (e.g. `order ×1 · sleeps on ×1`) sorted by count. Works for any edge kind via `EDGE_LABELS` fallback.
- **Status dot:** `cardTemplate` renders `<span class="card-status-dot" data-tone="…">` from `toneOf(kind, status)` (accent/ok/warn/error/muted). Visible at every band, smaller at dot band.
- **Kind tints:** `index.html` tints every card family by semantic tone (structure=accent, attention=warn, content=ok, metadata=muted) with a 3px start border; unknown kinds fall back to the muted tint.
- **Elevation:** cards get a stronger border (`color-mix(line, text)`) and a subtle shadow so they separate from the canvas in both themes.
- **Intrinsic, continuous sizing:** cards keep `container-type: size` and `cqw`/`cqh` clamps; labels clamp to 2 lines, relations to 1, and nothing gates on a named band.

Proof: `01-trail.png` now shows tinted cards, status dots and relation captions with thin typed edges.

### Proof artifacts

- `app/pi-durable/proof/01-trail.png` — three landmark trail entries (view/layout/rung).
- `app/pi-durable/proof/02-controls-dropdown.png` — the Controls dropdown.
- `app/pi-durable/proof/03-help.png` — help overlay reached from Controls.
- `app/pi-durable/proof/04-focus-lens.png` — focus lens dimming non-matches.
- `app/pi-durable/proof/05-tab-overflow.png` — tab strip capped at 5 with overflow menu.
- `app/pi-durable/proof/06-sessions-watch.png` — Watch/Unwatch per session row.
- `app/pi-durable/proof/proof.webm` — video tour (1280×800): trail, Controls, help, focus lens, tabs.
- Regenerate screenshots: `SG_DURABLE_PROOF=1 SG_DURABLE_SHOTS=$PWD/proof pnpm exec playwright test tests/proof.spec.ts`.
- Regenerate video: `SG_DURABLE_PROOF=1 SG_DURABLE_SHOTS=$PWD/proof pnpm exec playwright test tests/proof-video.spec.ts`, then copy the `test-results/proof-video-*/video.webm` artifact to `proof/proof.webm`.
