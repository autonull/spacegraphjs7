# TODO23 — Prompt and verbs inside the fractal zoom surface

> Status: R1–R4 landed as `072f5d9`; N1–N4 landed as `8532c2a`, N5–N7 as `9810608`, and the
> N11 closure slice as `4a95f47` (2026-11-28 → 2026-11-29). N8–N10 remain proposals; no slice was
> reopened and no second grammar, composer, command registry or kernel fact was added.
>
> Current: Q1–Q4, Q8, U1–U2 and U6 are closed and the visible `?` help entry is added. §24 records the
> survey disposition; `TODO24.md` (V1–V5) and `TODO25.md` (C8) closed in `ee75db3`, `TODO26.md`
> (F5, session browser) in `d0e7fcd`, `TODO27.md` (full-text session search) in `8157c5b`, and
> `TODO28.md` (session recap) in `04f4fb6`. §14 is again the standing inventory and the remaining
> work. Q5 needs the geometry decision, Q6 needs published F10 evidence, and Q7 needs a frame-time
> measurement. U3–U5 still need their own slices.

## 0. Outcome

While the fractal workspace is active, an operator can prompt the agent and run the host's verbs
without leaving the zoom view. The prompt field is the host's own composer, moved into the surface and
restored on exit. The verb rail is generated from the host's one command catalog and executes through
the same registry. Deactivating the fractal view puts the composer back where it was; nothing about
prompt delivery, approval or Lens grammar changes.

## 1. Invariants (inherit `TODO21.md` §3 and `TODO22.md` §1)

1. **One composer.** The existing `#prompt-form` element is relocated, never cloned. Its host submit
   handler, prompt mode selector and send button stay untouched.
2. **One command catalog.** Verbs come from the host registry (`consoleCommands()` in Pi Durable,
   `commandList()` in Pi Agent); a click calls the host runner (`consoleCommand()`, `runCommand()`).
   No hand-maintained verb list and no second parser.
3. **One grammar.** Lens, console, palette and the fractal rail resolve the same ids. No new `/`
   command, DSL or keyword is introduced.
4. **Reversible view state.** `dispose()` restores the composer to its original parent and sibling
   position, then removes the rail. Camera URL fields from `TODO22.md` stay separate.
5. **A11y gate.** Square corners, 44px verb targets, visible focus, logical properties for RTL, and
   the host's existing reduced-motion and keyboard bindings. No modal focus trap.
6. **No durable facts.** A prompt or verb is delivered by the host exactly as before; the fractal
   surface only hosts the control.

## 2. Design

- `packages/fractal-workspace/src/repl.ts`: `mountFractalRepl(container, { composer, verbs, runVerb })`
  moves the supplied host composer into a labelled group, renders one button per catalog verb with its
  hint as `title`/`aria-label`, and returns `dispose()` that restores the composer. Add square-cornered,
  RTL-safe CSS with 44px targets to `fractal.css`.
- Pi Durable already exposes `consoleCommands()` and `consoleCommand()` through `__durable`; type them
  in `app/pi-durable/src/fractal.ts` and mount the shared REPL with `#prompt-form`.
- Pi Agent gains two thin hooks on `PiHost.hooks()` — `commandList()` and `runCommand(id)` — that read
  and run the same `this.commands()` array already used by the command surface. `app/pi/src/fractal.ts`
  mounts the shared REPL with `#prompt-form` and those hooks.
- `activate()` mounts the REPL after the surface and detail; `deactivate()` disposes it before the
  stage is removed. Prompt submission stays with the host form handler; no proxy input is created.

## 3. Steps

- **R1 — shared REPL module + CSS** and a focused unit test for move/restore and verb dispatch.
- **R2 — Pi Durable binding** using its existing catalog hooks.
- **R3 — Pi Agent binding** with the two catalog hooks.
- **R4 — proof** by extending the existing `fractal.spec.ts` in both apps: composer lives in the
  stage, verb labels equal the catalog, a verb runs, deactivate restores the composer to the footer.

## 4. Verification

- Tier 1: root `pnpm run check`, root `pnpm test`, `@spacegraphjs/fractal-workspace` unit tests.
- Tier 2: both `fractal.spec.ts` on isolated ports
  (`SG_PI_PORT=5195 PI_SERVER_PORT=8970`, `SG_DURABLE_PORT=5196 PI_DURABLE_SERVER_PORT=8971`).
- Tier 3: `pnpm --filter pi verify`, `check:generated`, `check:labs`, `check:paths`, `test:exports`.
- Regenerate `public/source-graph/source-api.json` if the new shared module changes the scan.

## 5. Progress

- **2026-11-28:** plan opened from `TODO21.md` §9 at the operator's direction. Design fixed above;
  no code landed yet.
- **2026-11-28 (R1–R4 landed — `072f5d9`):** `mountFractalRepl` moves the host's `#prompt-form` into
  a labelled, collapsible verb rail and restores it to its original sibling position on dispose. The
  verbs are projected from `__durable.consoleCommands()` in Pi Durable and the new `__pi.commandList()`
  / `__pi.runCommand()` hooks in Pi Agent — both read and run the same one catalog. The REPL sits above
  the renderer's absolutely positioned canvas via `z-index`, with 44px square-cornered targets and
  logical properties for RTL. Consumers: Pi Durable and Pi Agent `fractal.ts`; both `fractal.spec.ts`
  grew composer relocation, catalog-parity, verb-run and restore-on-exit checks. The source snapshot was
  regenerated for the new shared module. Verified with root `check`, root `test` (1477), package unit
  tests (11), both fractal E2E specs, `check:generated`, `check:labs`, `check:paths`, `test:exports`
  and `pnpm --filter pi verify`. No second composer, grammar, registry or kernel fact was introduced.

## 6. Closure

Closed at R1–R4. The prompt field is the host's own form at every moment; the verb rail is a view over
the host catalog and dispatches through the host runner. The remaining `TODO21.md` backlog is untouched.

## 7. Extended scope — UI/UX audit and collected backlog

### 7.1 Method

Three read-only passes on 2026-11-28: Pi Agent (`app/pi`), Pi Durable (`app/pi-durable`), and the
planning set (`TODO19.md`–`TODO23.md`, `docs/not-decided.md`, `docs/ROADMAP.md`,
`docs/orchestration-patterns.md`). Each finding names a source location. Nothing in §7–§8 is
implemented; this is the input for the next plans.

### 7.2 Collected remaining work (deduplicated)

| Item                                                                                    | Origin                                         | Trigger / why open                                                        | Status                       |
| --------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------- |
| Churn telemetry in `/why`                                                               | `TODO19.md` §8                                 | Host reading channel undecided; `consoleQuality()`/`consoleChurn()` exist | Open (hook only)             |
| Fidelity/growth vocabulary in README + glossary                                         | `TODO19.md` §8                                 | Docs ownership; no docs E2E                                               | Open                         |
| Pixel-level portal click test                                                           | `TODO19.md` §8                                 | Frames not independently hit-testable                                     | Open                         |
| `logLayout`, `chapterPacking`, `LaneLayout`, `diffPositions` unused                     | `TODO19.md` §8                                 | Stale — all four are live; see §14.4 S3                                   | Corrected                    |
| `?n=200` density stress                                                                 | `TODO20.md` §12; `TODO21.md` §5/§9             | No measured density problem                                               | Open                         |
| Strobe / frame-time budgets                                                             | `TODO20.md` §12; `TODO21.md` §9                | No measured rendering problem                                             | Open                         |
| In-app experiment harness                                                               | `TODO20.md` §12; `TODO21.md` §4A               | Lab catalogue already covers policy experiments                           | Open                         |
| Five-task study to choose a weave default                                               | `TODO20.md` §4/§11; `not-decided.md`           | No winner, recruitment or publication                                     | Open; blocks opt-in defaults |
| Fractal GPU recursion, shaders, recursion budget                                        | `TODO21.md` §9; `fractal-workspace.md` Ph3     | Needs measured layout/render problem                                      | Open                         |
| Federation between writable owners                                                      | `TODO21.md` §5/§9                              | Needs two writable owners; SSE id scheme first                            | Open                         |
| Browse all recovered conversations in writable mode                                     | `TODO21.md` §9                                 | UI shows only root conversation                                           | Open                         |
| Monaco / editable source grain                                                          | `TODO21.md` §5/§9                              | Operator demand for syntax-aware HUD editing                              | Open; capped excerpt landed  |
| Full file-text scanner field                                                            | `TODO21.md` §5                                 | Capped build-time excerpt supersedes it                                   | Superseded (`653c175`)       |
| HUD `follow` + geometry undo/redo                                                       | `TODO21.md` §5                                 | Consumer appeared and landed                                              | Landed (`cf4b85c`)           |
| Continuous `fractal` morph arrangement                                                  | `TODO21.md` §4A #4                             | Opt-in WebGL view landed instead                                          | Partly superseded            |
| `docked` HUD mode                                                                       | `TODO21.md` §4B                                | Only `pinned` and `follow` were built                                     | Open (UI/UX never built)     |
| `window pin` subverb                                                                    | `TODO21.md` §4B                                | Catalog has only open/focus/close                                         | Open                         |
| URL `profile`/`modules`/`policy`                                                        | `TODO21.md` §4A                                | Compact address has none of them                                          | Open                         |
| npm release, hosted flagship, naming/beta→1.0                                           | `ROADMAP.md`                                   | Waits on published study evidence                                         | Deferred                     |
| XR/sound/haptics, second position authority, inferred-cause edges, new store/DSL/engine | `ROADMAP.md`, `not-decided.md`, `TODO21.md` §8 | Settled invariants or no demand                                           | Rejected — redesign instead  |

`TODO21.md` §5 still lists file-text grain and HUD follow/undo as deferred although §9 records both
landed. `docs/fractal-workspace.md` still calls GPU recursion "Phase 3" and phases 1–2 "next slice"
although all four app/plan phases landed. `TODO21.md` §11 still points to "Pi Agent docs guard
failures listed in §9"; the guard was closed in `b95e5f4`. N4 reconciled the two `TODO21.md` forward-looking lines and the two fractal docs; the
landed progress lines and the closed guard note stay untouched.

### 7.3 Cross-cutting findings (shared surface)

| #   | Finding                                                                                                                            | Source                                                                                                                                     | Proposed fix                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| X1  | Neither fractal entry passes `reducedMotion` or sets `data-reduced-motion`; the shared option and CSS are inert                    | `packages/fractal-workspace/src/surface.ts:10,34`, `fractal.css:115-117`, both `fractal.ts` `activate()`                                   | Pass the host's `matchMedia` value and set the dataset flag                               |
| X2  | `.fractal-hint`, `.fractal-enter`, `.fractal-exit` have no producers                                                               | `fractal.css:92-118`                                                                                                                       | Delete the dead rules                                                                     |
| X3  | Fractal toggle state is not authoritative: bound in two places, stale after keyboard/boot/failed mount                             | `app/pi/index.html:2364,2536`, `app/pi/src/fractal.ts:69,111`; `app/pi-durable/index.html:676`, `app/pi-durable/src/client.ts:507,543-547` | One async activation result sets `aria-pressed` on every control and path                 |
| X4  | Verb rail is a one-time snapshot with ~215 entries, duplicates, and non-runnable commands; Pi Agent does not filter by runnability | `app/pi/src/fractal.ts:97-105`, `app/pi/src/host.ts:2307`, `packages/fractal-workspace/src/repl.ts:31-34`, `app/pi-durable/src/lens.ts:98` | Filter runnable + dedupe by id, add a filter field, re-project on selection/kernel change |
| X5  | Detail card is inert: aria-label only, no role/live region/dismiss and no announcement                                             | `app/pi/src/fractal.ts:35-43`, `packages/fractal-workspace/src/model.ts:49`                                                                | Labelled region, polite announcement, dismiss button                                      |
| X6  | Camera URL params are rewritten per viewport frame and are undocumented; Pi Durable permalink erases them                          | both `fractal.ts` `queueWrite`, `app/pi-durable/src/host.ts:2160-2197`, `app/pi-durable/src/client.ts:594-601`, `app/pi/README.md`         | Fold camera into `Address` + permalink, debounce writes, document the link                |
| X7  | Shared README/docs are stale (no `onViewport`, no `cameraOf`/REPL, `spacegraphjs` dependency, old phase numbering)                 | `packages/fractal-workspace/README.md`, `docs/fractal-workspace.md`                                                                        | Refresh in the docs item below                                                            |

### 7.4 Pi Agent findings

| #   | Severity | Finding                                                                                                                                                                     | Source                                                                                                          | Proposed fix                                                                                     |
| --- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| A1  | High     | Canvas is focusable but unlabelled; verbs live only in a closed drawer                                                                                                      | `app/pi/src/host.ts:2874`, `app/pi/index.html:2473`, `app/pi/src/help.ts:11`                                    | `aria-label` + `aria-describedby` to the keyboard map                                            |
| A2  | High     | Reading view moves focus to its close button but never restores it                                                                                                          | `app/pi/src/host.ts:3201-3207`                                                                                  | Return focus to `#read-toggle`                                                                   |
| A3  | High     | Multiple live regions chatter (announcer, status, frames, hint, palette empty state)                                                                                        | `index.html:2340-2341,2485,2489`, `shell/frames.ts:19`, `command-surface.ts:96`, `host.ts:3265`, `client.ts:46` | One announcer; passive counts `aria-live="off"`; dedupe stream errors                            |
| A4  | Medium   | 44px targets missing on expanders, toggles, resizer, minimap dots                                                                                                           | `index.html:1989,1832,559,2211,2014,1841`, `src/minimap.ts:59`                                                  | Extend the 44px rule; enlarge SVG hit circles                                                    |
| A5  | Medium   | No narrow-width layout: fixed rail, transcript and log columns                                                                                                              | `index.html:16,1273,1903,2315`                                                                                  | One ≤700px breakpoint that closes the rail and stacks the transcript                             |
| A6  | Medium   | RTL asymmetry in minimap, canvas pan, fractal arrow-pan, hull labels                                                                                                        | `src/minimap.ts:92`, `host.ts:2884`, `fractal.ts:151`, `index.html:1385`                                        | Derive direction from computed `direction` and use logical properties                            |
| A7  | Medium   | Failed frame and pending prompt have no Retry/Cancel; errors are muted and not `alert`                                                                                      | `shell/frames.ts:13`, `index.html:1224,2648,2650`, `client.ts:53-79`                                            | Add Retry/Cancel and a `role="alert"` error line                                                 |
| A8  | Medium   | Stream re-render replaces transcript children and drops row focus                                                                                                           | `src/transcript.ts:76-92`, `host.ts:3342`                                                                       | Restore focus to the focused row id                                                              |
| A9  | Low      | Graph layout keys change silently; help has no visible entry point; duplicate fractal controls; one-letter keys fire from toolbar focus; dead `#hud` and hidden-node banner | `host.ts:2809-2820,1686,2229,2790-2822,3322,3303`, `index.html:504,2485`                                        | Announce layout changes, add a `?` button, consolidate controls, gate keys, remove/deaden chrome |

### 7.5 Pi Durable findings

| #   | Severity | Finding                                                                                                                         | Source                                                                                      | Proposed fix                                                        |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| D1  | High     | Fractal mode decouples other surfaces: `setView`, Lens `find/why/profile`, console search and sidecar still target hidden nodes | `index.html:193`, `host.ts:1428-1443,3992-4007`                                             | Deactivate fractal or show an explicit notice on non-fractal verbs  |
| D2  | High     | Giant tab order: every card `tabindex="0"` before rail/footer, no skip link; fractal keys absent from help                      | `host.ts:698`, `index.html:664-677,783-796`, `fractal.ts:153-168`, `client.ts:469-522`      | Roving tabindex, skip link, register fractal keys in `KEY_BINDINGS` |
| D3  | High     | 44px targets fail outside ≤600px (Lens input/Go, drawer close, view switches, chapter pills, scrubber)                          | `index.html:329-333,369,384-390,480-483,199-204,526,533-534,598-602`                        | Apply the narrow-width overrides at all widths                      |
| D4  | Medium   | Orchestration is dictionary-driven: profile declares plan/gate/team modules but the drawer has none; `retry` only reveals       | `profile.ts:41-57`, `index.html:683-780`, `host.ts:2005-2031,3122-3140`                     | Visible gate card with committed delegate/steer/retry actions       |
| D5  | Medium   | Verbs buried: completions cap at 8, REPL behind `<details>`, console menu right-click-only                                      | `lens.ts:93-96`, `host.ts:3902,3934-3966,4046`, `repl.ts:31-34`                             | One keyboard-openable searchable palette for the full catalog       |
| D6  | Medium   | Two `profile` meanings (surface chrome vs console fidelity), neither visibly active                                             | `lens.ts:83-86,98`, `host.ts:3818-3820,4219-4230`, `profile.ts:60-79`                       | Rename console verb to `/fidelity`; show the active profile         |
| D7  | Medium   | Errors use `role="status"` and are overwritten; unsafe images styled only                                                       | `index.html:335,795,810,222`, `src/a11y/announcer.ts:19-25`                                 | `role="alert"`, queue announcements, add text for unsafe images     |
| D8  | Medium   | Dead/empty controls are silent; RTL/narrow leaks in tables, completions, lab panels, survey pan                                 | `host.ts:1673-1675,1662-1663,1822,1756,5255-5258,5814-5815`, `index.html:220,562,565,39-89` | Disable with a reason; logical properties; mirror under `[dir=rtl]` |
| D9  | Medium   | Light theme leaks dark chrome; offline feed assumes all capabilities while live without `PI_DURABLE_ORCH` falls back silently   | `index.html:550,571,386,509,178-184`, `host.ts:1098-1101`, `client.ts:641-661`              | Tokenize colours; explicit capabilities and a visible badge         |
| D10 | Low      | Completions use `listbox` without `option` semantics; a11y spec omits many bindings; console diff has no narrow reflow          | `index.html:797`, `host.ts:3901-3914`, `tests/a11y.spec.ts:85-95`, `host.ts:5709-5721`      | Add option semantics, assert every binding, stack diff columns      |

## 8. Proposed implementation queue

These are **new plans**, not reopened slices. Each keeps the one-kernel/one-catalog/one-composer
invariants and lands through the existing specs.

| ID  | Work                                                                                              | Priority         | Trigger                                             | Constraint                                                  | Proof                                                          |
| --- | ------------------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| N1  | Fractal toggle truth + reduced motion (X1, X3, A2, D1; D2 partly)                                 | Landed `8532c2a` | Shipped REPL/camera had stale toggle state          | One async activation path; no new store                     | Both `fractal.spec.ts`, full E2E suites                        |
| N2  | Verb rail and detail card quality (X2, X4, X5, A1, D5)                                            | Landed `8532c2a` | 215 inert/duplicate verbs were unusable             | Catalog-derived; no second registry or composer             | `repl.test.ts`, `detail.test.ts`, both `fractal.spec.ts`       |
| N3  | Link fidelity: camera in `Address` + permalink; document fractal link (X6)                        | Landed `8532c2a` | Copy link silently lost the zoomed view             | Extend `view-state`/`Address`; no new URL vocabulary        | `address.test.ts`, `permalink.test.ts`, both `fractal.spec.ts` |
| N4  | Docs reconciliation (X7, backlog drift)                                                           | Landed `8532c2a` | Plans contradicted each other and the code          | Landed progress lines untouched                             | `check:paths`, `check:generated`, `source:snapshot`            |
| N5  | Keyboard, targets, RTL and error semantics (A3–A8, D2, D7, D8, D10)                               | Landed `9810608` | Accessibility gate was partial                      | Tokens and logical properties only                          | App a11y/shell specs, RTL/narrow captures                      |
| N6  | One composer and one reading surface (D4 item 14, X4)                                             | Landed `9810608` | REPL moved the form but left `#prompt-error` behind | Move the error with the form; never clone                   | `repl.test.ts`, both `fractal.spec.ts`                         |
| N7  | Visible orchestration card and profile selector (D4, D6, backlog churn/`why`)                     | Landed `9810608` | Gates existed as facts but not as UI                | Derive only from committed task facts                       | `a11y.spec.ts`, `surface.spec.ts`                              |
| N8  | Fractal GPU recursion + `?n=200` stress + budgets                                                 | Deferred         | A measured layout/render problem                    | `GraphRenderer`; three.js stays behind the renderer package | Strobe budget + lab catalogue                                  |
| N9  | Federation, writable browsing, Monaco grain, docked HUD, `window pin`, URL profile/modules/policy | Deferred         | Concrete consumer                                   | Observer read-only; capped escaped snapshot                 | New plan per item                                              |
| N10 | Weave default study, experiment harness, release/hosting                                          | Deferred         | Winner, measurement or publication                  | Existing lab catalogue stays the source of truth            | Study protocol / CI gate                                       |
| N11 | Remaining a11y closure: prompt Cancel, lab-panel RTL, binding coverage                            | Landed `4a95f47` | Three explicit leftovers from N5                    | Abort the one POST, no new store; logical properties only   | `shell.spec.ts`, `a11y.spec.ts`                                |

**Next slice now:** none. N11 closed the last explicit leftovers; N8–N10 stay deferred until their
triggers (measured render problem, a concrete consumer, or a published study) are met. Any new slice
must be recorded here first.

**Scope actually closed in N5:** one announcer with passive counters `aria-live="off"`, retry on a
failed frame, transcript focus restored after re-render, enlarged minimap hit circles, RTL-derived
arrow pan in both apps and the minimap, a ≤700px rail/transcript layout, layout announcements,
Pi Durable's skip link and roving card tabindex, `role="alert"` errors, 44px chapter pills/scrubber
and completions, logical properties for tables and completions, and option semantics in the console
completions listbox. The composer error line moved with the form in N6; N7 added the derived
orchestration card, the active-profile badge, the `/fidelity` verb name and `/why` churn telemetry.
**Deliberately not changed:** one-letter keys still work after a command-bar button click — gating
only summary/listbox/resizer focus preserves the established operator flow. The three leftovers
listed above were closed by N11; HUD geometry stays physical because its committed coordinates are
physical and mirroring them needs a separate migration.

## 9. Progress (continued)

- **2026-11-28 (audit and backlog development):** expanded this document with three read-only audits
  and a deduplicated backlog from `TODO19.md`–`TODO23.md` and the design docs. Confirmed directly:
  hard-coded/stale fractal `aria-pressed` in both apps, omitted `reducedMotion`, dead shared CSS,
  non-runnable and duplicated verbs in the Pi Agent rail, camera loss through Pi Durable's permalink,
  missing `window pin` and address `profile`/`modules`/`policy`, and phase-number drift in
  `docs/fractal-workspace.md`. Proposed N1–N10; no code changed in this pass.

## 10. Closure (updated)

R1–R4, N1–N4, N5–N7 and N11 are closed. N8–N10 are still proposals: they do not authorise a slice until
a progress entry records it. The `TODO21.md` backlog is unchanged except for the two stale forward-
looking lines reconciled by N4; its landed table and progress lines were not rewritten.

## 11. Progress — N1–N4, "fractal surface truth and docs"

- **2026-11-28 (N1–N4 landed — `8532c2a`):** the two near-identical app entries now configure one
  `mountFractalApp` handle in `@spacegraphjs/fractal-workspace`. That handle publishes `aria-pressed`
  to both controls from one async activation result, forwards the host's `matchMedia` reduced-motion
  value to the renderer and sets `data-reduced-motion`, coalesces URL writes, and leaves the fractal
  view when Pi Durable switches to a view whose nodes the stage hides. Pi Agent restores focus to
  `#read-toggle` on closing its reading view and lists the fractal key in help; a non-runnable
  command now carries `disabledReason` instead of appearing as a verb.
  The verb rail deduplicates by id, filters by label/hint, re-projects on kernel and selection
  changes, and uses 44px square-cornered targets; the detail card is a labelled, polite live region
  with a dismiss button. Dead `fractal-hint`/`fractal-enter`/`fractal-exit` CSS is gone.
  `fzoom`/`fcenter` are folded into Pi Durable's `Address` and both apps' permalinks, so Copy keeps
  the zoomed view; both apps rehydrate the camera from their own link format. The shared README,
  `docs/fractal-workspace.md`, both app READMEs and the two stale `TODO21.md` forward-looking lines
  were reconciled; landed progress lines were left alone. The source snapshot was regenerated for
  the two new shared modules. Verified with root `check`, root `test` (1478), package tests (14),
  both full Playwright suites (148 and 142), `check:generated`, `check:labs`, `check:paths`,
  `test:exports` and `pnpm --filter pi verify`. No second composer, grammar, registry or kernel fact
  was introduced.
- **Remaining, not dropped:** D2's roving tabindex and skip link, D3's narrow-width target overrides
  outside the stage, D7/D8/D10 error and RTL semantics, and N6–N7's single error region and
  orchestration card were closed by this slice. N8–N10 still wait on a measured problem or consumer.

## 12. Progress — N5–N7, surface a11y and visible orchestration

- **2026-11-29 (N5–N7 landed — `9810608`):** the composer's `#prompt-error` is now a companion of
  `#prompt-form` in the shared REPL and returns with it on dispose; Pi Durable's two error spans use
  `role="alert"`. Pi Agent has one polite announcer with passive counters `aria-live="off"`, a
  retryable `role="alert"` failure frame with deduplicated stream errors, transcript row focus
  restored after every stream re-render, enlarged SVG hit circles, RTL-derived arrow pan in the host,
  minimap and shared fractal surface, a single ≤700px breakpoint that closes the rail and stacks the
  transcript, and announced graph-layout changes. Pi Durable has a skip link, roving card tabindex
  with one tab stop, 44px chapter pills/scrubber/completions at every width, logical properties in
  reading tables and the completions box, and `role="option"`/`aria-activedescendant` semantics on
  console completions. The console fidelity verb is now `/fidelity`, the active surface profile is
  visible in the header, the drawer has an orchestration card derived only from committed gate,
  worker, retry and signal facts, and `/why` reports churn from the existing telemetry hook.
  Verified with root `check`, root `test` (1478), `check:generated`, `check:labs`, `check:paths`,
  `test:exports`, `pnpm --filter pi verify`, and both full Playwright suites (149 Pi, 144 Durable).
  The source snapshot was regenerated for the shared REPL change.
- **Closed by N11:** the three items above landed in the next slice; one-letter keys continue to work
  from command-bar buttons by design, and only summary, listbox and overview focus suppresses them.

## 13. Progress — N11, remaining a11y closure

- **2026-11-29 (N11 landed — `4a95f47`):** Pi Agent's `sendPrompt` owns an `AbortController`; the
  form shows a `#prompt-cancel` button only while a request is pending, cancellation announces on the
  one announcer, and the input is not restored as an error. Pi Durable's lab taskbar, team, atlas,
  tabs and weave panels now use logical insets with an RTL taskbar transform mirror; the survey pan,
  console menu and HUD geometry writes were checked, and only the committed-physical HUD geometry
  stayed unchanged. The a11y spec now asserts every key binding in `KEY_BINDINGS`, not a subset.
  Verified with root `check`, root `test` (1478), `check:generated`, `check:labs`, `check:paths`,
  `test:exports`, `pnpm --filter pi verify`, and both full Playwright suites (150 Pi, 145 Durable).
- **Next:** no planned slice remains. N8–N10 require a measured render problem, a concrete consumer,
  or a published study before a plan is opened.

## 14. Remaining work — expanded inventory (2026-11-29)

Three read-only surveys produced this inventory: planning/design docs, declared-but-inert options and
config, and code-level opportunities. **Nothing here authorises a slice.** Each item needs a progress
entry like N1–N11 before code lands. Sources are cited so a future plan can verify them directly.

### 14.1 Deferred features with named triggers

| ID  | Work                                                                         | Source                                                        | Trigger / guard                                                                                |
| --- | ---------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| F1  | GPU recursion: `packages/fractal-renderer`, bounded budget, instanced detail | `TODO21.md:619`; `docs/fractal-workspace.md:54-57`            | Measured layout/render problem; `GraphRenderer` contract; three.js behind the renderer package |
| F2  | `?n=200` density stress and strobe/frame-time budgets                        | `TODO21.md:508,620`; `TODO20.md:371,374`                      | Measured density problem; lab catalogue stays the source of truth                              |
| F3  | In-app experiment harness for policy comparison                              | `TODO21.md:509`                                               | Measurement; existing lab catalogue already covers policy experiments                          |
| F4  | Federation across two writable owner processes                               | `TODO21.md:503,622`                                           | Two writable owners; SSE id scheme first; observer stays read-only                             |
| F5  | Browse every recovered conversation in writable mode                         | `TODO21.md:623`                                               | Operator demand; no inferred edges                                                             |
| F6  | Monaco `CodeEditorNode` for editable source `grain`                          | `TODO21.md:505,621`                                           | Operator demand; capped escaped excerpt landed in `653c175`; no browser compiler               |
| F7  | `docked` HUD mode                                                            | `TODO21.md:381,506`; `docs/fractal-workspace.md:58-60`        | Concrete consumer                                                                              |
| F8  | `window pin` subverb                                                         | `TODO21.md:386,506`                                           | Concrete consumer; catalog currently has open/focus/close                                      |
| F9  | URL `profile`/`modules`/`policy` fields                                      | `TODO21.md:287-288`                                           | Closed by Q3 — the one `Address` codec carries all three; Pi Durable applies them              |
| F10 | Five-task study to choose a weave/immersive default                          | `docs/not-decided.md:8,12,29`; `docs/ROADMAP.md:25`; ADR 0008 | Winner, recruitment and publication; blocks any opt-in default                                 |
| F11 | npm release, hosted flagship, naming/beta→1.0                                | `docs/ROADMAP.md:22,91,96`; `TODO3.md:74-76,88-92`            | Published study evidence; G3/G4 precede G5                                                     |

### 14.2 Inert or partially wired options

No `packages/schema/src/config/flag.ts` exists in this repo — that path belongs to the opencode
monorepo described in `AGENTS.md`. The nearest surfaces are `packages/config`, `src/policy`,
`src/experiments` and the host URL/options types.

| ID  | Finding                                                                                                      | Source                                                                                                                     | Complete or delete                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| P1  | `initialLayout` is declared and stamped from `ZuiManifest.initial_layout` but never read                     | `src/types/options.ts:67`; `src/types/spec.ts:34`; `src/spacegraph/StaticMethods.ts:152`                                   | Consume in `LifecycleController.createCoreObjects()` or remove both fields                       |
| P2  | `enableHistory` defaults to `true` but never gates `HistoryPlugin`, which is registered unconditionally      | `src/core/SpaceGraphApp.ts:21,78`; `src/core/defaults.ts:181`                                                              | Gate registration on the option or delete it                                                     |
| P3  | Config `flag`/`capability`/`valueFlags` negotiation only runs with empty sets in the demo                    | `packages/config/src/types.ts:11-13`; `packages/config/src/negotiate.ts:17-21`; `app/demo/explorer.ts:233-234,368,757,824` | Closed by Q3 — `?cap=` / `?flags=` feed both sets; `valueFlags` gates `studio`                   |
| P4  | Config axis `source` and `reducedMotion` are tooltip-only; hosts read motion from `SpaceGraph.reducedMotion` | `packages/config/src/types.ts:10,14`; `packages/config/src/library.ts:40-136`; `app/demo/explorer.ts:629`                  | Closed by Q3 — source and motion notes render in every axis meta; docs state motion is host-read |
| P5  | `manifestIds`/`minContractVersion`/`contractFloor` have no production reader                                 | `packages/config/src/manifest.ts:18,23,28`                                                                                 | Closed by Q3 — `supportsContract()` reads `contractFloor()` in the demo gate                     |
| P6  | `PolicyExperiment.metrics` is set on all experiments but never rendered                                      | `src/policy/experiment.ts:19`; `app/pi/src/policy/experiments.ts:22,37,54`                                                 | Render in catalog/report or drop                                                                 |
| P7  | `UIPreset.hypothesis` is set on every preset but never shown                                                 | `app/pi/src/ui/presets.ts:21`; `app/pi/src/ui/evidence.ts:31-41`                                                           | Print in the ADR-0008 evidence card or remove                                                    |
| P8  | `reaction` and `ab-config` experiment templates are production-unreachable                                   | `src/experiments/templates.ts:12,35`; `app/pi/src/study.ts:221`                                                            | Wire into study/catalog or delete; the module header admits they are inert                       |
| P9  | `STUDY_COUNTER_KINDS`/`StudyCounterKind` have zero consumers; recorder uses arbitrary strings                | `src/experiments/metrics.ts:17-24`; `app/pi/src/study.ts:159`                                                              | Validate recorder marks or delete                                                                |
| P10 | Deep-link codec is test-only; both hosts own their permalink codecs                                          | `packages/navigation/src/deep-link.ts:16-55`                                                                               | Adopt in one host or remove from the public API                                                  |
| P11 | Duplicate dead `ScopedOverlayOptions`; live type is in `src/overlays/ScopedOverlay.ts`                       | `packages/shared/src/types.ts:414-418`                                                                                     | Delete the shared copy                                                                           |
| P12 | `SpaceGraphOptions` `[key: string]: unknown` silently accepts typos and masks P1/P2                          | `src/types/options.ts:92`                                                                                                  | Narrow to a documented plugin-options bag                                                        |

Checked and fully wired, no action: every `POLICY_SCHEMA` knob, every Pi URL flag
(`graphLayout`, `graphColumns`, `graphAligned`, `octavePalette`, `ribbonCorridor`, `graphMorph`,
`debug`, `vision`, `visionLoop`, `policy`, `preset`, `ui`, `shot`, `scenario`, `fractal`, `study*`)
and every Pi Durable `Address` field in `applyAddress()`.

### 14.3 Code-level opportunities

| ID  | Opportunity                                                                                                                  | Source                                                                                                                                                 | Risk / payoff                                                             |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| C1  | Shared `createArtifactOp` for the three near-identical artifact branches; unifies `produces` vs `writes`                     | `packages/domain/filesystem/src/mapping.ts:132-147`; `packages/domain/workflow/src/mapping.ts:174-191`; `packages/domain/agent/src/mapping.ts:195-210` | Low / medium (~40 lines)                                                  |
| C2  | Shared `relationOp` and parameterized `ownerOf` for binary-relation events                                                   | `packages/domain/data/src/mapping.ts:178-186`; `packages/domain/filesystem/src/mapping.ts:148-163`                                                     | Low / low-medium                                                          |
| C3  | `script/shot-studio.ts` has a divergent escape helper that omits apostrophe escaping                                         | `script/shot-studio.ts:4-5`                                                                                                                            | Minimal / low-medium                                                      |
| C4  | Announcer overwrites identical messages, so repeated announcements are silent; D7's queue was never built                    | `src/a11y/announcer.ts:22-25`; `test/a11y.test.ts:272-294`                                                                                             | Low-medium / medium-high — needs async-safe test update                   |
| C5  | HUD follow placement and resize remain physical under RTL; committed geometry is physical by design                          | `app/pi-durable/src/host.ts:2791,2812-2817,2856,2935-2945`                                                                                             | Medium-high / low-medium — needs buy-in and migration plan                |
| C6  | One-letter keys still fire from command-bar button focus                                                                     | `app/pi/src/host.ts:2825,2837-2843`                                                                                                                    | Medium / low-medium — deliberately deferred; breaks "click then shortcut" |
| C7  | Remaining physical CSS offsets in Pi Durable (margins, borders, text-align, `#catalog`, `#follow-badge`, `#console-sidecar`) | `app/pi-durable/index.html:188,201,211,293,295,330,342,352,354,358,394,407,420,456,465,486,508,561,581,593`                                            | Low / medium — verify with RTL screenshot gate                            |
| C8  | Disabled controls give no reason: HUD UNDO/REDO, scrubber, Pi trail back/forward                                             | `app/pi-durable/src/host.ts:2773,1861`; `app/pi/src/host.ts:3395-3396`                                                                                 | Low / low-medium                                                          |
| C9  | No `TODO`/`FIXME`/`HACK` markers remain in source; backlog lives in `TODO*.md`                                               | —                                                                                                                                                      | No action                                                                 |

Intentionally physical and excluded from C7: Pi Agent canvas/lens geometry
(`app/pi/index.html:691-699,933,944,1398-1444,1534-1566`) and the Pi Durable terminal gutter
(`app/pi-durable/index.html:265,267`).

### 14.4 Small open debt without a trigger

| ID  | Item                                                                                                                                                                                            | Source                               |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| S1  | Fidelity/growth vocabulary in README + glossary                                                                                                                                                 | `TODO19.md:342-344`                  |
| S2  | Pixel-level portal click test (needs independently hit-testable frames)                                                                                                                         | `TODO19.md:347-349`                  |
| S3  | `logLayout`/`chapterPacking`/`LaneLayout`/`diffPositions` "unused" note is stale — all are live (`src/layout/grid.ts:1,31,36`; `src/layout/index.ts:9`; `src/representations/index.ts:194,255`) | `TODO23.md:97`                       |
| S4  | Light-theme chrome leaks and silent `PI_DURABLE_ORCH` capability fallback                                                                                                                       | `TODO23.md:159` (D9)                 |
| S5  | Cosmetic Pi Agent leftovers: duplicate fractal controls, dead `#hud`/hidden-node banner (the `?` entry is closed in §23)                                                                        | `TODO23.md:145` (A9)                 |
| S6  | Continuous `fractal` morph arrangement, partly superseded by the opt-in WebGL view                                                                                                              | `TODO21.md:508`                      |
| S7  | Physical display-backed GPU frame-time measurement; workerization/realtime transport stay deferred                                                                                              | `docs/performance.md:97-101,127-131` |
| S8  | ONNX/hybrid vision strategies remain experimental pending model weights                                                                                                                         | `docs/vision-plugin.md:39`           |
| S9  | Missing `SPACEGRAPH.TODO.41.md` gated-scenarios one-liner                                                                                                                                       | `docs/not-decided.md:17`             |

### 14.5 Deliberate non-goals — do not implement

Library XR/sound/haptics/gamepad defaults, second position authority, `inferred-cause` edges, new
store/DSL/renderer/engine (`docs/ROADMAP.md:111-119`; ADR 0005); workerization, text-renderer swaps,
realtime transport and ten scheduled domains (`TODO3.md:136`); retro/rounded chrome, renderer
hit-testing, second command registry, second console store, PTY/VT/ANSI, plugin VM and permission
system (`docs/console-experiments.md:343-352`); promoted immersive defaults or recommended presets
without a published study (ADR 0008); network auth, fenced clustering and leader election
(`TODO21.md:183-184,561-562`). The eleven open experiment inputs in `docs/not-decided.md:5-14`
stay host knobs, not library answers.

### 14.6 Reprioritised, reconsolidated execution order — still unauthorised

The flat §14.1–§14.4 lists overstate the work: 41 items collapse into eight slices when shared
foundations land first. Foundations before features is cheaper here because three of the inert
options (P1, P2, P12) are in the same type surface, the op builders (C1, C2) are the same pattern
already landed in §15, and config/address semantics (P3–P5, F9) would be duplicated if F9 landed
before the config surface is settled. **Delete by default** where no consumer exists; add a consumer
only when a trigger is met.

Priorities: **P0** can land now (no external trigger, low risk); **P1** next (named trigger or spec
update); **P2** needs sign-off, hardware or publication.

| Slice                              | Priority         | Bundled items                                   | Why this order                                                                                                                                                                                                                                               | Proof                                                          |
| ---------------------------------- | ---------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Q1 Type surface first              | Landed `8f8057e` | P12 → P1, P2, P11, C3; **O1**                   | Narrow `SpaceGraphOptions` before auditing dead options: typos and stale fields become type errors, so the rest of the pass is compiler-guided rather than grep-guided. O1 keeps that property permanent. Delete dead fields unless a real consumer appears. | root `check`, `test:exports`, `test/manifest.test.ts`          |
| Q2 Shared op vocabulary            | Landed `8f8057e` | C1 + C2; **O2, O3**                             | Continue `createRunStepOps`: new artifact/relation builders land before any new domain mapper can duplicate them. O2/O3 turn the one-off hash check and repeated conformance tests into committed tooling.                                                   | per-domain tests + `check:op-shapes`                           |
| Q3 Config/address alignment        | Landed `afd65d0` | P3 + P4 + P5 + **F9**; enables U1, U5           | Only open when F9 has a consumer. Decide config meaning once, then extend the one `Address` codec; doing F9 first would duplicate a vocabulary that P3–P5 may delete.                                                                                        | `address.test.ts`, `check:generated`, `test/manifest.test.ts`  |
| Q4 One announcement channel        | Landed `fd7e99e` | C4 + S5 + the D7 queue note; **O4**; enables U2 | The shared announcer affects both apps; finishing it before more error/chrome semantics avoids a second migration. O4 gives both apps one conformance spec.                                                                                                  | root `test`, both a11y E2E specs                               |
| Q5 RTL geometry decision, then CSS | P2               | C5 → C7b → C7a; **O5**; enables U3              | Decide whether committed HUD geometry stays physical before converting positioned panels; O5 is the third option that avoids a storage migration. Reversing this order would convert the same rules twice.                                                   | RTL/narrow screenshot gate, `surface.spec.ts`                  |
| Q6 Evidence and study              | P1               | P6 + P7 + P8 + P9 + F10; **O6**; enables U4     | The unused `metrics`, `hypothesis`, templates and counter kinds are exactly the inputs a study report needs. O6 renders them; promote no default until F10 publishes.                                                                                        | `test/experiments.test.ts`, `study.spec.ts`, `journey.spec.ts` |
| Q7 Measure, then render            | P2               | F2 + S7 → F1; **O7**; enables U5                | The render budget cannot be set without F2/S7 measurement. O7 makes that measurement repeatable; F1 stays speculative otherwise.                                                                                                                             | strobe budget + lab catalogue                                  |
| Q8 Docs and small debt             | Landed `4293e3d` | S1 + S4 + S9 (S3 already fixed); **O8**         | Opportunistic; no code coupling, so it can ride alongside any slice. O8 catches the next stale status note.                                                                                                                                                  | `check:paths`, doc links                                       |

**Deliberately not early:** C6 (one-letter keys from button focus) and the C5 geometry migration change
established operator flow and committed coordinates; they need explicit sign-off, not a foundational
pass. F4–F8, F11 stay consumer- or publication-gated. The ADR 0008 stop rule remains: no immersive
default, release or hosted flagship before F10 evidence.

**Net effect:** Q1–Q4 and Q8 are closed; the shared foundations were paid for once and no slice had to
be reopened when a later one discovered the same vocabulary. Q3 opened when the operator supplied
the F9 consumer and closed the config/address vocabulary in one pass. Q5 opens with the geometry
decision, Q6 with F10 evidence and Q7 with a measurement; U1–U6 stay enabled but unauthorised until
their own slices are recorded.

### 14.7 New opportunities created by the reconsolidation

These did not appear in the flat inventory: each is a reusable guard or a cheaper design that falls
out of doing the foundations first. They are proposals, not authorised work.

| ID  | Opportunity                                                                                                                                      | Fits                              | Why it became visible                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| O1  | Option-reader guard: a type test or lint rule that every declared `SpaceGraphOptions` field has a reader, so P1/P2 cannot recur                  | Q1; `src/types/options.ts:92`     | Narrowing the index signature makes the audit compiler-guided; a guard makes it permanent                       |
| O2  | Committed op-shape golden check: promote the ad-hoc SHA-256 fixture comparison used in §15 into a reusable `check:op-shapes` helper              | Q2 and every future mapper change | §15 proved byte-identical refactors are cheap to verify, but the script lived in `/tmp`                         |
| O3  | Domain-mapper conformance suite: one spec asserting every mapper is deterministic and yields no dangling edges                                   | Q2, new domains                   | The per-domain `conformance.test.ts` files repeat the same properties; one shared suite removes that repetition |
| O4  | Shared announcer conformance spec covering repeated and rapid messages, used by both apps                                                        | Q4; `src/a11y/announcer.ts:22-25` | Treating the announcer as one cross-app channel makes one spec sufficient instead of two app-local ones         |
| O5  | Logical geometry projection: translate committed physical HUD coordinates to logical insets at the render boundary, avoiding a storage migration | Q5/C5                             | Deciding the geometry model first exposes a third option between "leave RTL broken" and "migrate stored coords" |
| O6  | Generated ADR-0008 evidence card from `metrics`, `hypothesis` and the experiment templates                                                       | Q6; P6–P9                         | The inert metadata is already the study report's input; rendering it turns dead fields into proof               |
| O7  | Strobe frame-time budget as a repeatable CI gate instead of a one-off measurement                                                                | Q7; F2, S7                        | Sequencing measurement before F1 implies the measurement must be repeatable to guard later render work          |
| O8  | Plan-drift guard: flag backlog rows whose status is contradicted by progress tables                                                              | Q8; S3, `TODO21.md:11`            | S3 showed stale "unused" notes survive across plans; a small check can catch the next one                       |

Priorities follow §14.6: **O1, O2, O3, O8 are P0** and fold into Q1/Q2/Q8; **O4, O6 are P1** with
their Q slices; **O5, O7 are P2** (sign-off and target hardware). None changes the stop rule in §14.5.

### 14.8 High-level UI/UX surfaces the foundations enable

These are operator-visible outcomes, not hidden tooling. Each becomes cheap only after its Q slice;
none is authorised here. They are the reason to prefer consume-or-delete over speculative features:
a deleted dead option is one less toggle a settings surface must explain.

| ID  | Surface                                                                                            | Enabled by     | Operator value                                                                                         | Priority / trigger                                                       |
| --- | -------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| U1  | Typed Settings panel in the demo explorer listing only options with real readers and live values   | Q1, P3/P4      | No dead toggles; an operator can tell an option actually changed something                             | Landed `0fa09a9` — reuses the explorer chrome and state, no second store |
| U2  | One status/announcement strip with deduplicated outcomes, retry and cancel visible in place        | Q4, O4, C4     | Repeated errors are heard; success/failure feedback stops overwriting itself                           | Landed `0fa09a9` — proof is both a11y E2E specs                          |
| U3  | RTL-complete layout plus an optional `docked` HUD mode at narrow widths                            | Q5, O5, F7     | Panels mirror correctly and the HUD can dock instead of floating over content                          | P2 — needs the geometry decision and F7 consumer                         |
| U4  | Visible study/evidence card in help or the catalog showing hypothesis, metrics and template status | Q6, O6         | ADR 0008 evidence becomes inspectable without reading source; inert template fields become proof       | P1 — opens with F10; no default promoted before publication              |
| U5  | Shareable configuration link with a small frame-time readout in the demo                           | Q3, Q7, O7, F9 | A copied link restores the same profile/modules/policy; budget regressions are visible to the operator | P2 — needs F9 consumer and target hardware                               |
| U6  | Event-to-op trace inspector beside the source panel, using the shared golden op shapes             | Q2, O2, O3     | An operator can see which committed op a host event produced, with deterministic output                | Landed `5658188` — reuses `source.spec.ts` and the op-shape guard        |

## 15. Progress — refactor passes (not N-slices)

- **2026-11-29 (`341faff`):** survey-driven cleanup. Consolidated the two app fractal bridges into
  `app/pi-kit/src/fractal.ts`; fixed self-loop degree counting, compact-codec empty strings,
  re-entrant batched events, negative modulo in console search, caller-option mutation, and leaked
  timers/listeners in Ergonomics/HUD/fractal; deleted dead CSS, the deprecated `PluginManager.updateAll`,
  an unused type alias and a duplicate escape helper.
- **2026-11-29 (`4c2cecf`):** added `createRunStepOps` to `@spacegraphjs/kernel` and rewired the Data
  and Workflow mappers. SHA-256 hashes of both fixture-mapped op streams are unchanged
  (`data e58d3e77…`, `workflow 4468e492…`); a golden op-shape test locks the contract.
- Both passes verified with root `check`, root `test` (1480), package tests, all generated/path/lab/
  export/dependency guards and both full Playwright suites (150 Pi, 145 Durable). No planned slice
  was reopened; these changes are recorded here only for traceability.

## 16. Closure (final)

R1–R4, N1–N7, N11, the two refactor passes, the Q1–Q4 foundations, Q8 and U1–U2 are landed.
Section 14 is an expanded inventory for future plans, not an authorisation. No item in
F/P/C/S/NG/O/Q/U may land until a progress entry records it.

## 17. Progress — Q1 and Q2, P0 foundations

- **2026-11-29 (opened):** Q1 (type surface: P12, P1, P2, P11, C3, O1) and Q2 (shared op
  vocabulary: C1, C2, O2, O3) are the only items marked P0 with no external trigger in §14.6.
  Both are recorded here before code lands; Q3–Q8 stay trigger-gated.
- **2026-11-29 (Q1–Q2 landed — `8f8057e`):** `SpaceGraphOptions` no longer has an index signature,
  so misspelled keys are compile errors; `initialLayout` (option, manifest field and `fromManifest`
  stamp), `enableHistory` and the duplicate `ScopedOverlayOptions` are deleted. The shot-studio now
  imports the canonical `escapeHtml` instead of keeping a divergent copy. `test/options-readers.test.ts`
  (O1) locks both properties: a `@ts-expect-error` typo guard and a source scan that fails if any
  declared option has no reader. The kernel adds `ownerOf`, `relationOp` and `createArtifactOps`
  beside `createRunStepOps`; the filesystem, workflow, agent and data mappers now use them. Their four
  fixture op streams are byte-identical — the committed SHA-256 values (`data e58d3e77…`,
  `filesystem 247c95fe…`, `source 088f26b4…`, `workflow 4468e492…`) are unchanged. `check:op-shapes`
  (O2) makes those hashes a repeatable guard, and `mapperConformance` plus
  `test/domain-mappers.test.ts` (O3) assert determinism and no unexpected dangling edges across all
  five mappers, replacing three per-domain determinism tests. Source relations to symbols outside a
  fixture are declared as allowed open ends by the source suite. The source snapshot was regenerated
  for the new kernel exports. Verified with root `check`, root `test` (1492), kernel tests (164), all
  domain package tests (18/19/17/34/18), `check:generated`, `check:labs`, `check:paths`,
  `test:exports`, `check:op-shapes`, `verify:library` and `pnpm --filter pi verify`.
- **Next:** no P0 slice remains. Q3–Q8 wait on the triggers named in §14.6; C6 and the C5 geometry
  migration still need explicit sign-off, and the ADR 0008 stop rule is unchanged.

## 18. Progress — Q4, one announcement channel

- **2026-11-29 (opened):** Q4 records C4 and the D7 queue note — the shared
  `createAnnouncer` overwrites identical messages, so a repeated outcome is never announced — plus
  O4, one conformance spec for the channel both apps use. Three of S5's four items were checked
  before opening: `#hud` is live in Pi Agent's shell tests, both fractal controls are unified by N1
  and exercised by `fractal.spec.ts`, and no hidden-node banner remains. They need no change here.
- **2026-11-29 (Q4 landed — `fd7e99e`):** both apps' `createAnnouncer` now queues messages and clears
  the region before each write, so an identical outcome is a fresh DOM mutation instead of a silent
  overwrite; rapid outcomes are delivered in order and `destroy()` drops pending work. `announcerConformance`
  in `src/a11y/announcer-conformance.ts` is the one spec for the shared channel: it covers a queued
  message, a repeated message, rapid messages and cancellation, with an injected scheduler so the
  assertions are deterministic. `test/announcer-conformance.test.ts` registers it; the three affected
  `test/a11y.test.ts` cases and the reading-view live-region case are now async-safe with fake timers
  or an injected scheduler. Both apps' a11y E2E specs observe the same fresh mutation when an
  identical view/surface outcome is announced twice. Verified with root `check`, root `test`
  (1497), both app unit suites (191 Pi, 131 Durable), both changed E2E specs (24 Pi shell, 12
  Durable a11y), both full E2E suites (150 Pi, 145 Durable), all generated/path/lab/export/op-shape
  guards and `verify:library`.
- **S5 status:** three of its four items need no change: `#hud` carries live layout/telemetry
  assertions, both fractal controls remain one N1-unified state, and no hidden-node banner exists.
  The visible `?` help button from A9 was not part of this slice; it is closed in §23.
- **Next:** Q3 (config/address alignment) needs an F9 consumer, Q5 needs the geometry decision, Q6
  needs published F10 evidence, Q7 needs a measurement and Q8 is opportunistic. C6 and the C5
  migration still need explicit sign-off; no immersive default ships before F10.

## 19. Progress — Q8, docs and small debt

- **2026-11-29 (opened):** Q8 bundles S1 (fidelity/growth vocabulary in README and glossary), S4
  (Durable light-theme tokens and an explicit capability fallback), S9 (the dangling
  `SPACEGRAPH.TODO.41.md` reference) and O8 (a plan-drift guard for status rows contradicted by
  progress entries). No other slice is trigger-free; Q3/Q5/Q6/Q7 stay gated.
- **2026-11-29 (Q8 landed — `4293e3d`):** fidelity and growth are now defined in `docs/glossary.md`
  and named in the README's glossary row. Durable tokenizes its scrim and shadows in both themes,
  so the light theme no longer keeps dark chrome; the offline local feed now declares all three
  capabilities explicitly instead of silently inheriting `{}`, and a lost capability announces the
  downgrade and shows in the existing profile badge rather than adding a header badge that would
  cover canvas lines. `docs/not-decided.md` now states that `SPACEGRAPH.TODO.41.md` is the host's
  intentionally absent note. O8 is `check:plan-status`: it compares status rows in `TODO23.md` with
  landed progress entries and covers the 19 Q/N rows. Verified with root `check`, root `test`
  (1497), Durable unit tests (131), both full E2E suites (150 Pi, 145 Durable), `check:generated`,
  `check:paths`, `check:plan-status`, `check:op-shapes`, `check:labs`, `test:exports` and
  `verify:library`.
- **Next (after Q3):** Q5 needs the geometry decision, Q6 needs published F10 evidence and Q7 needs
  a measurement. C6 and the C5 geometry migration still need explicit sign-off; the visible `?` help
  entry is closed in §23. No immersive default ships before F10.

## 20. Progress — Q3, config and address alignment

- **2026-11-29 (opened):** the operator's continuation directive supplies the F9 consumer, so Q3
  opens with P3, P4, P5 and F9 together. One declaration in `@spacegraphjs/config` owns the
  `profile`/`modules`/`policy` axis ids, the demo feeds runtime capabilities and flags into
  `negotiate`, `contractFloor` gains a host reader, and the one compact `Address` codec carries the
  three fields. No new URL vocabulary outside `address.ts`, no new config store and no kernel fact.
- **2026-11-29 (Q3 landed — `afd65d0`):** `@spacegraphjs/config` gains `SURFACE_AXIS_IDS`,
  `surfaceEntries()` and `supportsContract()`; `surfaceEntries` is the one declaration of the
  three host-shareable axes and
  `supportsContract` is the production reader for `contractFloor`. The demo explorer declares those
  axes, reads capabilities from `?cap=` and flags from `?flags=`, gates surface axes on the declared
  contract version, and renders each axis's source and reduced-motion note in its meta line instead
  of a tooltip. Pi Durable's one compact `Address` codec now carries `profile`, `modules` and
  `policy`, validated against the profile registry and the console policy presets; `applyAddress`
  applies all three, `address()` and both permalink formats carry them, and the `modules` override
  narrows `activeModules()` and the profile badge. Verified with root `check`, root `test` (1500),
  `address.test.ts` (5), `test/manifest.test.ts` (7), config unit tests (12), `check:generated`,
  `check:paths`, `check:plan-status`, `check:op-shapes`, `check:labs`, `test:exports`,
  `verify:library`, the explorer suite (23), and both full Pi (150) and Durable (146) Playwright
  suites. The source snapshot was regenerated for the new config exports. No new config store, URL
  vocabulary outside `address.ts`, or kernel fact was introduced.
- **Next:** Q5 needs the geometry decision, Q6 needs published F10 evidence and Q7 needs a
  measurement. U5 is enabled by Q3 but still needs its own slice; C6 and the C5 geometry migration
  need explicit sign-off. U1 and U2 are closed in §21 and the `?` help entry in §23.

## 21. Progress — U1 and U2, operator-visible foundations

- **2026-11-29 (opened):** the operator selected both U-slices. U1 turns the demo explorer's axis
  panel into one typed settings surface that shows live requested/effective values and only options
  with real readers, reusing the existing explorer chrome and state. U2 gives both Pi apps one
  visible status strip with deduplicated announcements and in-place retry and cancel, built on the
  shared announcer from Q4. No second settings store, second announcer or new grammar is introduced.
- **2026-11-29 (U1 landed — `0fa09a9`):** the explorer's left column now has a "Live settings" fieldset beside
  the axis list. `SETTINGS_READERS` is the typed list of axes the host actually consumes;
  `test/settings-readers.test.ts` keeps that list honest, and `#settings` shows only those axes with
  requested → effective values and the negotiation status. The panel reads the same `left`
  `ConfigState` and negotiated result as the rest of the explorer — no second store, no new URL
  vocabulary. A repeated outcome is one row with a `×N` count, not a fresh control.
- **2026-11-29 (U2 landed — `0fa09a9`):** `src/a11y/status-strip.ts` is one visible projection of the shared
  announcer channel. `createStatusStrip` keeps one row per outcome key with a repeat count, tone and
  in-place Retry/Cancel buttons; the hidden announcer still repeats every message, so the Q4
  conformance contract is unchanged. Both hosts feed their one `announce()` into the strip and
  expose `clearStatus(key)`; stream failures carry Retry, pending prompts carry Cancel, and
  capability downgrades carry the warn tone. The Durable strip is an overlay below the header with
  pass-through pointer events so it cannot cover canvas nodes. Verified with root `check`, root
  `test` (1504), `test/status-strip.test.ts` (3), `test/settings-readers.test.ts` (1), all generated,
  path, plan-status, op-shape, lab, export, library and dependency guards, the explorer suite (24),
  and both full Pi (150) and Durable (147) Playwright suites. The source snapshot was regenerated
  for the new shared module. No second announcer, settings store or grammar was introduced.
- **Next:** U3–U5 stay unauthorised until their own slices are recorded. Q5 needs the geometry
  decision, Q6 needs published F10 evidence and Q7 needs a measurement; C6 and the C5 geometry
  migration need explicit sign-off. U6 closes in §22 and the `?` help entry in §23.

## 22. Progress — U6, event-to-op trace inspector

- **2026-11-29 (opened):** U6 is the only operator-visible item with no external trigger: the Q2/O2/O3
  foundations are in place, so one deterministic read model can show which committed op each host
  fixture event produced. The inspector belongs beside Pi Durable's source panel, which already owns
  the source grain HUD, `source.spec.ts` and the `kernelOps()` bridge. It reads the same four fixture
  streams and committed digests that `check:op-shapes` guards; it introduces no second catalog, store
  or URL field. Q5, Q6, Q7 and U3–U5 stay gated as recorded in §21; C6 and the C5 geometry migration
  still need explicit sign-off.
- **2026-11-29 (U6 landed — `5658188`):** the pinned HUD carries an event-to-op trace beside the source
  panel. One read model projects each golden fixture stream one event at a time with fresh mappers and
  shows the digest committed by `check:op-shapes`; no second catalog, store or URL field was added.
  `test/op-trace.test.ts` asserts deterministic output and that every stream hashes to its committed
  digest; `source.spec.ts` asserts the panel and the bridge summary. Verified with root `check`, root
  `test` (1507), package `check:fast` (135), both full Playwright suites (150 Pi, 147 Durable),
  `check:generated`, `check:paths`, `check:plan-status`, `check:op-shapes`, `check:labs`, `test:exports`,
  `verify:library` and `pnpm --filter pi verify`. The app-local module needs no source snapshot change.
- **Next:** U3–U5 stay unauthorised until their own slices are recorded. Q5 still needs the geometry
  decision, Q6 published F10 evidence and Q7 a frame-time measurement; C6 and the C5 geometry
  migration need explicit sign-off. No immersive default ships before F10.

## 23. Progress — help entry point

- **2026-11-29 (opened):** A9's `?` help button is the one cosmetic leftover with no study, hardware
  or geometry dependency, so this slice supplies the explicit sign-off the earlier sections require.
  Pi Agent already has the help overlay and the `?` key; only the visible entry point is missing. One
  button in the command bar opens the same surface through the same `open('help')` path, with no second
  help catalog, overlay or key binding. C6, the C5 geometry migration, U3–U5 and Q5–Q7 stay gated.
- **2026-11-29 (A9 landed — `388259f`):** a visible `?` button sits in the command bar beside the
  command control. It opens the existing help surface through the same `open('help')` path as the
  keyboard binding, keeps the 44px target and accessible name, and adds no second catalog, overlay or
  key. `shell.spec.ts` asserts the button is visible, opens help, restores focus on Escape and keeps
  the 44px hit area. Verified with root `check`, root `test` (1507), package `check:fast` (191), the
  full Pi Playwright suite (150), `check:generated`, `check:paths`, `check:plan-status`,
  `check:op-shapes`, `check:labs`, `test:exports`, `verify:library` and `pnpm --filter pi verify`.
  No source snapshot change was needed.
- **Next:** C6 and the C5 geometry migration still need explicit sign-off; U3–U5 need their own
  slices, and Q5, Q6 and Q7 wait on the geometry decision, published F10 evidence and a frame-time
  measurement. No immersive default ships before F10.

## 24. Progress — survey disposition and completion

- **2026-11-29 (opened):** `TODO23.survey.md` (commit `718c2e7`) inventories 17 capability classes
  across agent REPLs, orchestration UIs and agent SDKs. It was read against both apps and the shared
  library, then used to revise the remaining work in §14. No code changed in this pass; the
  disposition below is the authoritative reading of the survey; `TODO24.md` held the work it
  authorised and is now closed in `ee75db3`.
- **2026-11-29 (disposition):** each survey class was mapped to what already exists, to a standing
  `TODO23.md` gate, or to an explicit non-goal. Only five items became new, untriggered slices.
- **2026-11-29 (F5 closed):** the operator supplied the consumer that opened `TODO26.md`; a recovered
  session browser with committed names landed in `d0e7fcd`. The §1 disposition above now notes the
  browser; remote handoff and sharing keep their own gates.

| Survey area                          | Disposition                                   | Basis                                                                                                                                                                                                                                                                                                    |
| ------------------------------------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §1 Session lifecycle                 | Partly present; rest stays host-owned         | Pi Durable has conversation tabs, fork, recovery and export (`app/pi-durable/src/host.ts:5256-5292`, `client.ts:218-274,718-729`); Pi Agent is a graph reference app, not a REPL (`app/pi/README.md:3-7`). A browser, naming and cross-project search need a new server name field and have no consumer. |
| §2 Composer and commands             | Present; new grammar rejected                 | One slash/Lens catalog (`src/commands/index.ts:42-61`, `app/pi-durable/src/lens.ts:65-98`), one graph palette (`app/pi/src/shell/command-surface.ts:6,165`) and steer/queue (`app/pi/index.html:2737-2741`). Multiline, `@`, `!` and voice would add a second grammar — barred by §1.3.                  |
| §3 Transcript                        | Partly present → `TODO24.md` V2               | Tool, artifact and thinking facts render as cards (`app/pi/src/pi-events.ts:120-195`); focus/compact view and a thinking disclosure are absent.                                                                                                                                                          |
| §4 Context and memory                | Absent → `TODO24.md` V3                       | `turn-map` and `trace` are ready (`packages/turn-map/src/turnMap.ts`, `packages/trace/src/types.ts`, `packages/domain/agent/src/selectors.ts:11-20`); editable memory blocks stay host policy.                                                                                                           |
| §5 Execution control                 | Present                                       | Cancel/steer (`app/pi/src/host.ts:1920-1926`), gate/team/retry (`app/pi-durable/src/orchestration.ts:36-156`) and approval (`client.ts:281-307`). Real permission modes need host auth, a §14.5 non-goal.                                                                                                |
| §6 History and time travel           | Partly present → `TODO24.md` V4               | HUD undo/redo (`app/pi-kit/src/session.ts:17-22`), kernel checkpoints and fork (`packages/kernel/src/session.ts:95-128`), read-only snapshots (`app/pi-durable/src/time-travel.ts:5-25`) and golden op streams (`op-trace.ts:50-54`) exist; no step/branch read model is exposed.                        |
| §7 Permissions and safety            | Capability gating present; auth absent        | `PI_DURABLE_ORCH` (`app/pi-durable/src/server.ts:58,490-511`) and the profile badge (`host.ts:1428-1435`); user-facing auth is deliberately out of scope.                                                                                                                                                |
| §8 Tools and environment             | Facts present; no new boundary                | Window verbs (`host.ts:2082-2088`) and a filesystem fixture domain (`op-trace.ts:2,52`); MCP and shell execution are new capability boundaries that need a consumer.                                                                                                                                     |
| §9 Model and agent config            | Config facts present; no picker               | Per-conversation config (`app/pi-durable/src/translator.ts:180-190`); keys stay env-only. A model picker is host work, not library work.                                                                                                                                                                 |
| §10 Multi-agent orchestration        | Present                                       | Gate/worker/teams (`orchestration.ts:36-156`, `host.ts:3036-3079`) and the delegate graph (`app/pi/src/scopes.ts:44-104`). A kanban board has no consumer.                                                                                                                                               |
| §11 Visual workflow builder          | Non-goal                                      | Canvas authoring would add a second editor and DSL; see §14.5.                                                                                                                                                                                                                                           |
| §12 Debugging and evaluation         | Partly present → `TODO24.md` V3/V4            | Event-to-op trace (`op-trace.ts`), the lab catalogue and the study protocol are the source of truth; datasets and evals stay there.                                                                                                                                                                      |
| §13 Observability and cost           | Data present, display absent → `TODO24.md` V1 | Usage is captured (`app/pi/src/pi-events.ts:8-12,106-111`, `app/pi-durable/src/translator.ts:216-221`) but never shown.                                                                                                                                                                                  |
| §14 Automation and cloud             | Deferred                                      | No scheduler or cloud handoff; an external consumer or publication is required.                                                                                                                                                                                                                          |
| §15 SDK and protocols                | Mechanisms present; wire protocol stays gated | `KernelOp`, `SessionKernel`, `KernelCodec` and checkpoint/fork already exist; an AG-UI-style wire protocol needs a consumer and is not a library answer.                                                                                                                                                 |
| §16 Collaboration and administration | Non-goal or F10-gated                         | Shared threads and org admin follow the published study, per ADR 0008 and §14.5.                                                                                                                                                                                                                         |
| §17 UX polish                        | Themes and help present; rest deferred        | The `?` entry (§23), light/dark tokens (Q8) and key maps (`app/pi/src/help.ts:11-30`) exist; doctor, mobile and localisation have no trigger.                                                                                                                                                            |

- **Revised remaining work:** the survey adds no new deferred feature to §14. F1–F11, P1–P12, C1–C9,
  S1–S9, N8–N10, Q5–Q7 and U3–U5 keep their triggers and dispositions; §14.5 stays intact. The survey
  adds one new family of operator instruments — V1–V5 in `TODO24.md` — whose inputs are all already
  committed and whose proof uses the guards this plan established. V5 makes this disposition durable
  so the inventory cannot drift the way the stale `TODO21.md` rows did.
- **Completion:** this plan is complete at the planning level. R1–R4, N1–N7, N11, Q1–Q4, Q8, U1–U2,
  U6 and the help entry each have a recorded commit and proof; §14 is the standing inventory and this
  section is its survey revision. `TODO24.md` and `TODO25.md` are closed in `ee75db3`; `TODO26.md`
  closes F5 in `d0e7fcd`, `TODO27.md` closes survey §1 full-text search in `8157c5b`, and `TODO28.md`
  closes its one-line recap in `04f4fb6`; §14 holds the standing remaining work. No slice was reopened,
  and no second composer, grammar, catalog, renderer or kernel fact was introduced.

## 25. Progress — persistent focus and node-anchored inspector

- **2026-11-29 (opened):** `TODO30.md` §5 and `TODO31.md` §5 both leave a persistent focus overlay and
  a node-anchored inspector open after the operator reviewed the graph captures. This is the next
  graph slice, recorded here before code lands as §5 requires. It reuses the renderer's documented
  `getNodeScreenPosition` anchor seam and the one inspector read model; no new renderer contract,
  command, URL field or durable fact is introduced. N8–N10, Q5–Q7, U3–U5, C6 and the C5 geometry
  migration keep their existing gates. `TODO32.md` carries the design and proof.
- **2026-11-29 (landed in ce999f6):** the stage keeps a focus chip and a node-anchored facts card.
  The card reads the renderer's documented node screen position, uses the real card rectangle to pick
  a side, clamps to the stage and draws a connector; the rail and anchored inspector share one
  template and one action handler. The chip toggle hides the card without changing the selection.
  Proof: root `check` and `test` (1523), full Durable E2E (158 passed), all Tier 3 guards, Durable
  `verify` and a regenerated `sessions/focus-inspector.png` capture. Op-shape digests are unchanged.
- **Next:** return to the gated inventory in §14; the standing gates there are untouched.

## 26. Progress — baseline Agent REPL loop

- **2026-11-29 (opened):** the operator asked to keep a lowest-common-denominator Agent REPL in the
  system in addition to the graph and operator surfaces. The durable prompt→answer loop, recovery,
  steering, fork and approval are already proven; the missing REPL property is an in-progress answer
  in the text transcript, since today the assistant text is committed once after the run settles.
  This slice records the work before code lands; `TODO33.md` carries the design and proof. No new
  grammar, store, provider or durable fact is introduced, and the gates in §14 stay as they are.
- **2026-11-29 (landed in 7cd6186):** the text view keeps a plain prompt→answer→repeat loop and the
  `pi.live` partial projects as one pending assistant line that the committed answer replaces. The
  stable live id is removed on settle and a committed answer always suppresses a stale partial.
  Proof: root `check` and `test` (1526), full Durable E2E (159 passed), all Tier 3 guards and Durable
  `verify`; op-shape digests and screenshots are unchanged.
- **Next:** return to the standing inventory in §14; no gate was opened by this slice.

## 27. Progress — REPL scrollback in the fractal zoom surface

- **2026-11-29 (opened):** the operator asked to improve Agent REPL UI/UX and integrate it with the
  fractal SpaceGraphJS zooming surface. The shared fractal REPL already moves the host composer and
  verb rail, but the conversation scrollback stays in the Text view. This slice records the work
  before code lands; `TODO34.md` carries the design and proof. The one composer, one catalog,
  reversible view state, one camera and a11y invariants stay in force; no standing gate is opened.
- **2026-11-29 (landed in efdcf31):** the fractal REPL mounts a read-only scrollback of the last
  committed lines. Activation reveals the fact and centres the one fractal viewport; selection marks
  its line, and leaving the view removes the panel while restoring the composer. Proof: root `check`
  and `test` (1526), full Durable E2E (160 passed), all Tier 3 guards, both app `verify` guards and a
  regenerated source snapshot for the new shared exports. Op-shape digests and screenshots are
  unchanged.
- **Next:** return to the standing inventory in §14; no gate was opened by this slice.

## 28. Progress — stable fractal REPL scrollback

- **2026-11-29 (opened):** the UI/UX follow-up to the fractal REPL found three defects in the scrollback
  landed just above: its declared CSS class is never set, so the bounded/scrollable rule is dead; it is
  appended after the composer; and every kernel op rebuilds its buttons, dropping the active marker,
  keyboard focus and reading position during a live answer. This slice records the fix before code
  lands; `TODO35.md` carries the design and proof. No standing gate is opened and the one-composer,
  one-fold and a11y invariants stay in force.
- **2026-11-29 (landed in 96858e5):** the scrollback uses its bounded CSS and sits above the moved
  composer. Stable id-based re-projection keeps the active marker, focused line and reading offset
  through streaming commits. Proof: root `check` and `test` (1526), full Durable E2E (160 passed),
  all Tier 3 guards, both app `verify` guards and a regenerated source snapshot. Op-shape digests
  and screenshots are unchanged.
- **Next:** return to the standing inventory in §14; no gate was opened by this slice.

## 29. Progress — Agent help About and docs shortcuts

- **2026-11-30 (opened):** survey §17 in-app help, docs links and version info was closed for Pi
  Durable in `TODO38.md`; Pi Agent still had only the command-surface help with no version entry
  and no shortcuts to its in-app Reference and Catalog surfaces. This slice records the work before
  code lands; `TODO40.md` carries the design and proof. One help catalog, one docs source and one
  manifest source stay in force; no standing gate is opened.
- **2026-11-30 (landed):** `PiHost.help()` now prepends one About entry from the root manifest and
  two docs entries that open the existing Reference and Catalog through the host openers. Proof:
  new `help-about.spec.ts` (1), Agent full E2E (152), root `check` and `test` (1527), Agent
  `verify`, all Tier 3 guards and `verify:library`. No shot group changed.
- **Next:** return to the standing inventory in §14; no gate was opened by this slice.

## 30. Progress — copyable code blocks in Durable transcript

- **2026-11-30 (opened):** survey §3 code rendering and copy-block actions was the one transcript
  item with no durable-fact or write-boundary dependency. This slice records the work before proof;
  `TODO41.md` carries the design. Committed text, one document parser, one announcement channel and
  the existing `HtmlNode` seam stay in force; no standing gate is opened.
- **2026-11-30 (landed):** fenced blocks in committed message text render as escaped `<pre><code>`
  in the detail card with one Copy button; the copy handler uses `pointerdown` capture and keyboard
  `click`, because the card can be re-projected between pointer events. The `code-mode` fixture and
  a new `console-code-block` capture prove it. Proof: `code-blocks.spec.ts` (1), `documents.test.ts`
  (3), full Durable E2E (167), root `check` and `test` (1527), both app `verify` guards, all Tier 3
  guards, `verify:library` and 18 console captures. Op-shape digests are unchanged.
- **Next:** return to the standing inventory in §14; no gate was opened by this slice.

## 31. Progress — REPL fidelity (thinking, tools, live status)

- **2026-11-30 (opened):** a survey audit rated the remaining §3 items against committed data.
  Three families were YES with no new boundary: assistant thinking parts, tool-call args/result/
  timing/diff details, and the agent identity document. This slice records the work before code
  lands; `TODO42.md` carries the design and proof. No standing gate is opened.
- **2026-11-30 (landed):** the Durable translator projects those facts onto stable nodes; the
  existing detail card gains a native thinking disclosure, tool fields and an escaped diff; the
  status strip shows model and effort and one keyed run outcome with elapsed time. Proof:
  `repl-fidelity.test.ts` (3), `repl-fidelity.spec.ts` (2), full Durable E2E (169), root `check` and
  `test` (1530), app `verify`, all Tier 3 guards, `verify:library` and all recaptured shot groups.
  Op-shape digests are unchanged.
- **Next:** return to the standing inventory in §14; no gate was opened by this slice.

## 32. Progress — child attribution in the Durable transcript

- **2026-11-30 (opened):** a survey audit found one remaining §3 transcript item whose fact is
  already committed but unread: `DurableEntry.byTaskId` names the child task that produced an entry.
  The owning task is already folded into the kernel through `owner` and `delegates`. This slice
  records the work before code lands; `TODO43.md` carries the design and proof. One pure guard and
  two fields in the existing detail card are enough; no standing gate is opened.
- **2026-11-30 (landed):** the Durable translator projects `entry.byTaskId` and the owning task onto
  the stable message node; the existing detail card shows `child Task 3` and `owner Task 2` for the
  committed `subagent-report` answer. Proof: `attribution.spec.ts` (1), `repl-fidelity.test.ts` (4),
  full Durable E2E (170), root `check` and `test` (1531), both app `verify` guards, all Tier 3 guards
  and `verify:library`. No op-shape digest or shot group changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 33. Progress — legible edge kinds and subgraph frames

- **2026-11-30 (opened):** operator feedback said the graph's edges read as near-identical lines and
  its subgraphs do not organise the flow. Pi Durable already has a committed-kind edge table and
  recorded group frames; this slice records work before code lands in `TODO44.md`. Variation stays in
  existing `RenderEdge` fields and opaque data, and frame kinds come from the same recorded edges that
  already form membership. No standing gate is opened.
- **2026-11-30 (landed):** the committed-kind table now gives causal edges renderer emphasis while
  transcript order is muted and uncaptioned; recorded group frames carry their kind into the one band
  template and CSS. Proof: focused edge/frame E2E (5), Durable E2E (170), root `check` and `test`
  (1531), both app `verify` guards, all Tier 3 guards and `verify:library`. No op-shape digest or shot
  group changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 34. Progress — expand transcript nodes, no detail popup

- **2026-11-30 (opened):** the operator rejected the floating detail popup and asked for the line node
  to expand in place, with the zooming UI revealing detail as smaller subcomponents. This slice
  records the work before code lands in `TODO45.md`. The one detail source stays, the codec keeps its
  values, and no renderer contract or default changes. No standing gate is opened.
- **2026-11-30 (landed):** the expanded line node now carries the one detail payload as nested field
  chips; far bands collapse them to an `N facts` chip. No separate detail node or popup is emitted and
  the codec still round-trips. Proof: Durable E2E (171), root `check` and `test` (1531), focused
  `console-model`/`zoom-lod` cases, both app `verify` guards, all Tier 3 guards, `verify:library` and
  four recaptured detail shots. No op-shape digest changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 35. Progress — in-node peek and growth chips

- **2026-11-30 (opened):** the operator asked to keep enhancing UI/UX. `TODO45.md:68` left hover peek
  and `consoleGrow` as floating margin cards; this slice folds both into the line node as small
  subcomponents and records the work before code lands in `TODO46.md`. Chapter plates stay as zoom
  labels; no standing gate is opened.
- **2026-11-30 (landed):** hover peek and growth chips now render as nested strips in the line node,
  with summed placement heights and keyboard parity for growth chips. Proof: Durable E2E (172),
  root `check` and `test` (1532), in-node projection cases, both app `verify` guards, all Tier 3
  guards and `verify:library`. No shot group or op-shape digest changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 36. Progress — committed task state on the Tasks rail

- **2026-11-30 (opened):** the Tasks rail reads only `status` and `signals` from committed task
  nodes, while `translateTasks()` already records phase, waits, policy, wake, outcome, attempt,
  retry, background and abort facts. This slice surfaces them in the existing rail and orchestration
  card; `TODO47.md` carries the design and proof. No standing gate is opened.
- **2026-11-30 (landed):** `renderTasks()` derives a second detail line per task from committed
  fields; `renderOrchestration()` adds task-state breakdown, waiting-policy summary and background
  count. Proof: Durable `check:fast` (151), full E2E (172 passed), root `check` + `test` (1532),
  `verify:library` all pass. No op-shape digest or shot group changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 37. Progress — pending inbox count on the status bar

- **2026-11-30 (opened):** the translator commits `pending` nodes for `pi.inbox` items; the status
  bar reads tasks but not pending. This slice adds a conditional badge; `TODO48.md` carries the
  design and proof. No standing gate is opened.
- **2026-11-30 (landed):** `renderStatus()` counts `kind === 'pending'` nodes and emits a badge
  after the task badge. Proof: Durable `check:fast` (151), `verify`, root `check` + `test` (1532),
  `verify:library` all pass. Focused E2E cases pass. No op-shape digest or shot group changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 38. Progress — live plan/todo progress in the orchestration card

- **2026-11-30 (opened):** the `app.todos` doc is committed with todo items in `json`; `plan.ts`
  derives per-step status. This slice adds a plan summary line to the orchestration card;
  `TODO49.md` carries the design and proof. No standing gate is opened.
- **2026-11-30 (landed):** `renderOrchestration()` parses `app.todos` json, counts done items,
  shows next pending. Proof: Durable `check:fast` (151), `verify`, root `check` + `test` (1532),
  `verify:library` all pass. No op-shape digest or shot group changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 39. Progress — focus/compact transcript view

- **2026-11-30 (opened):** the transcript has a `TerminalSelector.filter` mechanism; the operator
  asked for a one-key focus toggle. This slice adds it via `f` key and a filter; `TODO50.md`
  carries the design and proof. No standing gate is opened.
- **2026-11-30 (landed):** `toggleFocusMode()` keeps last user/assistant messages and tools
  between them; `f` key toggles; "FOCUS" badge in status. Proof: Durable `check:fast` (151),
  `verify`, root `check` + `test` (1532), `verify:library` pass. 4 pre-existing flaky tests
  timeout (unrelated). No op-shape digest or shot group changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 40. Progress — usage, cost and context badges on the status bar

- **2026-11-30 (opened):** `usageFromNodes()` and `formatUsage()` exist; server health returns
  `contextWindow`; status strip shows usage only as passive outcome. This slice promotes both to
  badges; `TODO51.md` carries the design and proof. No standing gate is opened.
- **2026-11-30 (landed):** `renderStatus()` adds usage badge (`N× · T tok · $C`) and context
  percentage badge (`ctx: P%` with ok/warn/error tones). Proof: Durable `check:fast` (151),
  `verify`, root `check` + `test` (1532), `verify:library` pass. 4 pre-existing flaky tests
  timeout (unrelated). No op-shape digest or shot group changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 41. Progress — context-window visualizer on the status bar

- **2026-11-30 (opened):** `usageFromNodes()` and `formatUsage()` exist; server health returns
  `contextWindow`; status bar shows `ctx: P%` badge. This slice adds a 10-segment visualizer;
  `TODO52.md` carries the design and proof. No standing gate is opened.
- **2026-11-30 (landed):** `renderStatus()` adds `ctx-visualizer` with 10 segments via
  `#buildContextVisualizer()`; filled segments use accent, unfilled dimmed. Tooltip shows
  token breakdown. CSS defines role color tokens for future breakdown. Proof: Durable
  `check:fast` (151), `verify`, root `check` + `test` (1532), `verify:library` pass.
  4 pre-existing flaky tests timeout (unrelated). No op-shape digest or shot group changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 42. Progress — unify artifact producerKind across domains

- **2026-11-30 (opened):** three domain mappers call shared `createArtifactOps()`; filesystem
  passes explicit `producerKind: 'produces'`, others use default `'writes'`. Kernel default
  should be `'produces'`; `TODO53.md` carries the design and proof. No standing gate is opened.
- **2026-11-30 (landed):** kernel default changed to `'produces'`; filesystem explicit parameter
  removed; agent selectors and app/pi test updated. Proof: Root `check`, `test` (1532),
  `verify:library` pass. `check:op-shapes` updated workflow digest. No shot group changed.
- **Next:** return to the gated inventory in §14; no gate was opened by this slice.

## 43. Progress — UI/UX increments 54–57

- **2026-11-30 (TODO54 landed):** `context-canvas.ts` adds a zoomable committed-context
  viewer with a selection inspector and reversible mute filters; the host exposes `ctx` and
  `hooks()` entries. Proof: Durable `check:fast` (156), focused and 19 a11y/run suites,
  root guards. No renderer contract, codec, store or durable fact added.
- **2026-12-01 (TODO55 landed):** `doctor.ts` renders the last `Health` as Server,
  Provider and Capabilities sections with honest tones; `setHealth()` and the `doctor`
  command drive the dialog. Proof: Durable `check:fast` (159) and focused/19 suites.
- **2026-12-01 (TODO56 landed):** `src/a11y/locale.ts` adds `resolveLocale()`, count,
  cost, duration and time formatters; `?lang` localises the status usage and doctor
  counts and keeps the legacy text when absent. Proof: Durable `check:fast` (162),
  focused locale E2E (2), root `check`/`test` (1547), all guards. Only the source
  snapshot gained the locale module.
- **2026-12-01 (TODO57 landed):** all hard-coded role accents, badge borders and
  primary text now use existing semantic tokens; `tests/light-theme.spec.ts` proves the
  mapping and 4.5:1 contrast in both themes. This closes D9's first half and S4's
  remaining chrome half; the capability-fallback half was already visible in
  `#profile-badge` (N7). No new token role, op-shape, URL field or shot group changed.
- **2026-12-01 (TODO58 landed):** the session browser now shows a readable local
  committed time inside `<time datetime>` instead of a UTC `HH:MM`; `?lang` localises
  it and the exact instant stays machine-readable. Proof: Durable `check:fast` (162),
  focused session-time E2E (3), the 27 session/a11y/run E2E tests, root `test` (1548)
  and all guards. No new helper, token role, op-shape, URL field or shot group changed.
- **Next:** the gated inventory in §14 and `TODO58.md` §7; no gate was opened by
  these slices.

## 44. Program plan — one vector console

- **2026-12-01 (opened):** `TODO59.md` records the screenshot findings, the
  empty-session journeys and the queued slices. It authorises no code; each
  slice needs its own plan and progress entry. No second store, renderer,
  registry, grammar or durable fact is proposed.
- **2026-12-01 (revised after E12):** a first attempt added a DOM transcript
  beside the console and was reverted. The revised plan makes the existing
  vector console the base; zoom is the mode; empty state, growth/lens and the
  mixed camera stay in the same scene. No parallel transcript is allowed.
  `TODO59.brainstorm.md` keeps the band/growth options.
- **2026-12-01 (P1.4 landed):** `TODO62.md` adds the one view-mode catalogue:
  37 named modes, `mode <id>` in the Lens and pure heuristic defaults. Column
  and lanes stay selectable as experimental layouts. Proof: Durable typecheck,
  168 unit tests, 11 focused E2E tests and the root plan/path guards.
- **2026-12-01 (P1.4b landed):** `TODO63.md` grows the same catalogue to 44
  modes with turn/group/focus scopes and graded focus rings, plus a header mode
  chip and a filtered keyboard gallery. Scopes filter presentation only; the
  kernel keeps every fact. Proof: 170 unit tests, 28 focused E2E tests and the
  root plan/path guards.
- **Next:** P0.3 console density (the two `reading` click timeouts and one
  `zoom-lod` hover timeout still predate these slices), then P0.4 narrow/a11y.
  P1.1, P1.2 and P2+ remain queued and gated by a consumer and the five-task
  study.
