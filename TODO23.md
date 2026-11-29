# TODO23 — Prompt and verbs inside the fractal zoom surface

> Status: R1–R4 landed as `072f5d9`; N1–N4 landed as `8532c2a`, N5–N7 as `9810608`, and the
> N11 closure slice as `9e47198` (2026-11-28 → 2026-11-29). N8–N10 remain proposals; no slice was
> reopened and no second grammar, composer, command registry or kernel fact was added.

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

| Item | Origin | Trigger / why open | Status |
| ---- | ------ | ------------------ | ------ |
| Churn telemetry in `/why` | `TODO19.md` §8 | Host reading channel undecided; `consoleQuality()`/`consoleChurn()` exist | Open (hook only) |
| Fidelity/growth vocabulary in README + glossary | `TODO19.md` §8 | Docs ownership; no docs E2E | Open |
| Pixel-level portal click test | `TODO19.md` §8 | Frames not independently hit-testable | Open |
| `logLayout`, `chapterPacking`, `LaneLayout`, `diffPositions` unused | `TODO19.md` §8 | No outcome needed a new band vocabulary | Idle by choice |
| `?n=200` density stress | `TODO20.md` §12; `TODO21.md` §5/§9 | No measured density problem | Open |
| Strobe / frame-time budgets | `TODO20.md` §12; `TODO21.md` §9 | No measured rendering problem | Open |
| In-app experiment harness | `TODO20.md` §12; `TODO21.md` §4A | Lab catalogue already covers policy experiments | Open |
| Five-task study to choose a weave default | `TODO20.md` §4/§11; `not-decided.md` | No winner, recruitment or publication | Open; blocks opt-in defaults |
| Fractal GPU recursion, shaders, recursion budget | `TODO21.md` §9; `fractal-workspace.md` Ph3 | Needs measured layout/render problem | Open |
| Federation between writable owners | `TODO21.md` §5/§9 | Needs two writable owners; SSE id scheme first | Open |
| Browse all recovered conversations in writable mode | `TODO21.md` §9 | UI shows only root conversation | Open |
| Monaco / editable source grain | `TODO21.md` §5/§9 | Operator demand for syntax-aware HUD editing | Open; capped excerpt landed |
| Full file-text scanner field | `TODO21.md` §5 | Capped build-time excerpt supersedes it | Superseded (`653c175`) |
| HUD `follow` + geometry undo/redo | `TODO21.md` §5 | Consumer appeared and landed | Landed (`cf4b85c`) |
| Continuous `fractal` morph arrangement | `TODO21.md` §4A #4 | Opt-in WebGL view landed instead | Partly superseded |
| `docked` HUD mode | `TODO21.md` §4B | Only `pinned` and `follow` were built | Open (UI/UX never built) |
| `window pin` subverb | `TODO21.md` §4B | Catalog has only open/focus/close | Open |
| URL `profile`/`modules`/`policy` | `TODO21.md` §4A | Compact address has none of them | Open |
| npm release, hosted flagship, naming/beta→1.0 | `ROADMAP.md` | Waits on published study evidence | Deferred |
| XR/sound/haptics, second position authority, inferred-cause edges, new store/DSL/engine | `ROADMAP.md`, `not-decided.md`, `TODO21.md` §8 | Settled invariants or no demand | Rejected — redesign instead |

`TODO21.md` §5 still lists file-text grain and HUD follow/undo as deferred although §9 records both
landed. `docs/fractal-workspace.md` still calls GPU recursion "Phase 3" and phases 1–2 "next slice"
although all four app/plan phases landed. `TODO21.md` §11 still points to "Pi Agent docs guard
failures listed in §9"; the guard was closed in `b95e5f4`. N4 reconciled the two `TODO21.md` forward-looking lines and the two fractal docs; the
landed progress lines and the closed guard note stay untouched.

### 7.3 Cross-cutting findings (shared surface)

| # | Finding | Source | Proposed fix |
| - | ------- | ------ | ------------ |
| X1 | Neither fractal entry passes `reducedMotion` or sets `data-reduced-motion`; the shared option and CSS are inert | `packages/fractal-workspace/src/surface.ts:10,34`, `fractal.css:115-117`, both `fractal.ts` `activate()` | Pass the host's `matchMedia` value and set the dataset flag |
| X2 | `.fractal-hint`, `.fractal-enter`, `.fractal-exit` have no producers | `fractal.css:92-118` | Delete the dead rules |
| X3 | Fractal toggle state is not authoritative: bound in two places, stale after keyboard/boot/failed mount | `app/pi/index.html:2364,2536`, `app/pi/src/fractal.ts:69,111`; `app/pi-durable/index.html:676`, `app/pi-durable/src/client.ts:507,543-547` | One async activation result sets `aria-pressed` on every control and path |
| X4 | Verb rail is a one-time snapshot with ~215 entries, duplicates, and non-runnable commands; Pi Agent does not filter by runnability | `app/pi/src/fractal.ts:97-105`, `app/pi/src/host.ts:2307`, `packages/fractal-workspace/src/repl.ts:31-34`, `app/pi-durable/src/lens.ts:98` | Filter runnable + dedupe by id, add a filter field, re-project on selection/kernel change |
| X5 | Detail card is inert: aria-label only, no role/live region/dismiss and no announcement | `app/pi/src/fractal.ts:35-43`, `packages/fractal-workspace/src/model.ts:49` | Labelled region, polite announcement, dismiss button |
| X6 | Camera URL params are rewritten per viewport frame and are undocumented; Pi Durable permalink erases them | both `fractal.ts` `queueWrite`, `app/pi-durable/src/host.ts:2160-2197`, `app/pi-durable/src/client.ts:594-601`, `app/pi/README.md` | Fold camera into `Address` + permalink, debounce writes, document the link |
| X7 | Shared README/docs are stale (no `onViewport`, no `cameraOf`/REPL, `spacegraphjs` dependency, old phase numbering) | `packages/fractal-workspace/README.md`, `docs/fractal-workspace.md` | Refresh in the docs item below |

### 7.4 Pi Agent findings

| # | Severity | Finding | Source | Proposed fix |
| - | -------- | ------- | ------ | ------------ |
| A1 | High | Canvas is focusable but unlabelled; verbs live only in a closed drawer | `app/pi/src/host.ts:2874`, `app/pi/index.html:2473`, `app/pi/src/help.ts:11` | `aria-label` + `aria-describedby` to the keyboard map |
| A2 | High | Reading view moves focus to its close button but never restores it | `app/pi/src/host.ts:3201-3207` | Return focus to `#read-toggle` |
| A3 | High | Multiple live regions chatter (announcer, status, frames, hint, palette empty state) | `index.html:2340-2341,2485,2489`, `shell/frames.ts:19`, `command-surface.ts:96`, `host.ts:3265`, `client.ts:46` | One announcer; passive counts `aria-live="off"`; dedupe stream errors |
| A4 | Medium | 44px targets missing on expanders, toggles, resizer, minimap dots | `index.html:1989,1832,559,2211,2014,1841`, `src/minimap.ts:59` | Extend the 44px rule; enlarge SVG hit circles |
| A5 | Medium | No narrow-width layout: fixed rail, transcript and log columns | `index.html:16,1273,1903,2315` | One ≤700px breakpoint that closes the rail and stacks the transcript |
| A6 | Medium | RTL asymmetry in minimap, canvas pan, fractal arrow-pan, hull labels | `src/minimap.ts:92`, `host.ts:2884`, `fractal.ts:151`, `index.html:1385` | Derive direction from computed `direction` and use logical properties |
| A7 | Medium | Failed frame and pending prompt have no Retry/Cancel; errors are muted and not `alert` | `shell/frames.ts:13`, `index.html:1224,2648,2650`, `client.ts:53-79` | Add Retry/Cancel and a `role="alert"` error line |
| A8 | Medium | Stream re-render replaces transcript children and drops row focus | `src/transcript.ts:76-92`, `host.ts:3342` | Restore focus to the focused row id |
| A9 | Low | Graph layout keys change silently; help has no visible entry point; duplicate fractal controls; one-letter keys fire from toolbar focus; dead `#hud` and hidden-node banner | `host.ts:2809-2820,1686,2229,2790-2822,3322,3303`, `index.html:504,2485` | Announce layout changes, add a `?` button, consolidate controls, gate keys, remove/deaden chrome |

### 7.5 Pi Durable findings

| # | Severity | Finding | Source | Proposed fix |
| - | -------- | ------- | ------ | ------------ |
| D1 | High | Fractal mode decouples other surfaces: `setView`, Lens `find/why/profile`, console search and sidecar still target hidden nodes | `index.html:193`, `host.ts:1428-1443,3992-4007` | Deactivate fractal or show an explicit notice on non-fractal verbs |
| D2 | High | Giant tab order: every card `tabindex="0"` before rail/footer, no skip link; fractal keys absent from help | `host.ts:698`, `index.html:664-677,783-796`, `fractal.ts:153-168`, `client.ts:469-522` | Roving tabindex, skip link, register fractal keys in `KEY_BINDINGS` |
| D3 | High | 44px targets fail outside ≤600px (Lens input/Go, drawer close, view switches, chapter pills, scrubber) | `index.html:329-333,369,384-390,480-483,199-204,526,533-534,598-602` | Apply the narrow-width overrides at all widths |
| D4 | Medium | Orchestration is dictionary-driven: profile declares plan/gate/team modules but the drawer has none; `retry` only reveals | `profile.ts:41-57`, `index.html:683-780`, `host.ts:2005-2031,3122-3140` | Visible gate card with committed delegate/steer/retry actions |
| D5 | Medium | Verbs buried: completions cap at 8, REPL behind `<details>`, console menu right-click-only | `lens.ts:93-96`, `host.ts:3902,3934-3966,4046`, `repl.ts:31-34` | One keyboard-openable searchable palette for the full catalog |
| D6 | Medium | Two `profile` meanings (surface chrome vs console fidelity), neither visibly active | `lens.ts:83-86,98`, `host.ts:3818-3820,4219-4230`, `profile.ts:60-79` | Rename console verb to `/fidelity`; show the active profile |
| D7 | Medium | Errors use `role="status"` and are overwritten; unsafe images styled only | `index.html:335,795,810,222`, `src/a11y/announcer.ts:19-25` | `role="alert"`, queue announcements, add text for unsafe images |
| D8 | Medium | Dead/empty controls are silent; RTL/narrow leaks in tables, completions, lab panels, survey pan | `host.ts:1673-1675,1662-1663,1822,1756,5255-5258,5814-5815`, `index.html:220,562,565,39-89` | Disable with a reason; logical properties; mirror under `[dir=rtl]` |
| D9 | Medium | Light theme leaks dark chrome; offline feed assumes all capabilities while live without `PI_DURABLE_ORCH` falls back silently | `index.html:550,571,386,509,178-184`, `host.ts:1098-1101`, `client.ts:641-661` | Tokenize colours; explicit capabilities and a visible badge |
| D10 | Low | Completions use `listbox` without `option` semantics; a11y spec omits many bindings; console diff has no narrow reflow | `index.html:797`, `host.ts:3901-3914`, `tests/a11y.spec.ts:85-95`, `host.ts:5709-5721` | Add option semantics, assert every binding, stack diff columns |

## 8. Proposed implementation queue

These are **new plans**, not reopened slices. Each keeps the one-kernel/one-catalog/one-composer
invariants and lands through the existing specs.

| ID | Work | Priority | Trigger | Constraint | Proof |
| -- | ---- | -------- | ------- | ---------- | ----- |
| N1 | Fractal toggle truth + reduced motion (X1, X3, A2, D1; D2 partly) | Landed `8532c2a` | Shipped REPL/camera had stale toggle state | One async activation path; no new store | Both `fractal.spec.ts`, full E2E suites |
| N2 | Verb rail and detail card quality (X2, X4, X5, A1, D5) | Landed `8532c2a` | 215 inert/duplicate verbs were unusable | Catalog-derived; no second registry or composer | `repl.test.ts`, `detail.test.ts`, both `fractal.spec.ts` |
| N3 | Link fidelity: camera in `Address` + permalink; document fractal link (X6) | Landed `8532c2a` | Copy link silently lost the zoomed view | Extend `view-state`/`Address`; no new URL vocabulary | `address.test.ts`, `permalink.test.ts`, both `fractal.spec.ts` |
| N4 | Docs reconciliation (X7, backlog drift) | Landed `8532c2a` | Plans contradicted each other and the code | Landed progress lines untouched | `check:paths`, `check:generated`, `source:snapshot` |
| N5 | Keyboard, targets, RTL and error semantics (A3–A8, D2, D7, D8, D10) | Landed `9810608` | Accessibility gate was partial | Tokens and logical properties only | App a11y/shell specs, RTL/narrow captures |
| N6 | One composer and one reading surface (D4 item 14, X4) | Landed `9810608` | REPL moved the form but left `#prompt-error` behind | Move the error with the form; never clone | `repl.test.ts`, both `fractal.spec.ts` |
| N7 | Visible orchestration card and profile selector (D4, D6, backlog churn/`why`) | Landed `9810608` | Gates existed as facts but not as UI | Derive only from committed task facts | `a11y.spec.ts`, `surface.spec.ts` |
| N8 | Fractal GPU recursion + `?n=200` stress + budgets | Deferred | A measured layout/render problem | `GraphRenderer`; three.js stays behind the renderer package | Strobe budget + lab catalogue |
| N9 | Federation, writable browsing, Monaco grain, docked HUD, `window pin`, URL profile/modules/policy | Deferred | Concrete consumer | Observer read-only; capped escaped snapshot | New plan per item |
| N10 | Weave default study, experiment harness, release/hosting | Deferred | Winner, measurement or publication | Existing lab catalogue stays the source of truth | Study protocol / CI gate |
| N11 | Remaining a11y closure: prompt Cancel, lab-panel RTL, binding coverage | Landed `9e47198` | Three explicit leftovers from N5 | Abort the one POST, no new store; logical properties only | `shell.spec.ts`, `a11y.spec.ts` |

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

- **2026-11-29 (N11 landed — `9e47198`):** Pi Agent's `sendPrompt` owns an `AbortController`; the
  form shows a `#prompt-cancel` button only while a request is pending, cancellation announces on the
  one announcer, and the input is not restored as an error. Pi Durable's lab taskbar, team, atlas,
  tabs and weave panels now use logical insets with an RTL taskbar transform mirror; the survey pan,
  console menu and HUD geometry writes were checked, and only the committed-physical HUD geometry
  stayed unchanged. The a11y spec now asserts every key binding in `KEY_BINDINGS`, not a subset.
  Verified with root `check`, root `test` (1478), `check:generated`, `check:labs`, `check:paths`,
  `test:exports`, `pnpm --filter pi verify`, and both full Playwright suites (150 Pi, 145 Durable).
- **Next:** no planned slice remains. N8–N10 require a measured render problem, a concrete consumer,
  or a published study before a plan is opened.
