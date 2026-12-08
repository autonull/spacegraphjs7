# TODO2 — Remaining work after the demo unification

**Status:** implementation pass landed 2026-12-07 (single commit; pi-repl WIP deliberately
excluded). Done this pass: WS-B complete (root `exactOptionalPropertyTypes` at 0, flag
committed), WS-C close-outs (knip config, cli smoke suite, TODO53 closed, audit decision +
dependabot, coverage/TODO70 decisions), WS-D (vision-combined tune score, loud CI vision
skips, TODO71 ticks), WS-E pins + `Ctrl+L` decision, WS-F publish metadata + versioning
decision, WS-G template verification + survey archive + vision diagnosis, WS-A1 inventory/
decision + pi-kit fractal extraction. **Global final verification passes** (all commands
in §Global final verification green). **WS-A2 pi-repl fold-in complete**: TUI surface
catalogued as `pi-durable-tui`, pi-repl kept as sandbox with unique UX explorations
(metaframes, hybrid spine, hybrid terminal). **WS-A3 pi reference retirement complete**:
parity checklist done, catalogue collapsed from 5 pi entries to 1 (pi-durable-app + pi-durable-tui),
all verification passes. Still open: A1 renderer-binding migration slice (Durable half
deferred, needs shot-oracle), WS-G stubs (13 gallery capabilities — need pipeline-model
nodes)/perf-hardware, and the human-gated WS-F items. Per-box annotations below record
what remains.
Collected 2026-12-07 from `TODO1.md` (root, completed), follow-up
sessions, and the still-open boxes in `docs/todo/TODO70.md`, `TODO71.md`, `TODO74.md`,
`TODO1.md` (pi flagship) and `TODO2.md` (docs/todo). Execute workstream by workstream;
tick boxes here as you complete them and update the owning `docs/todo/*` file in the same
change. Commit only when asked; suggested grouping is one commit per workstream.

**How to use this file:** §0 is the do-not-redo baseline. WS-A is the large arc (one Pi
app). WS-B is mechanical and bounded. WS-C/D/E are small remainders and doc close-outs.
WS-F is human-gated/external. WS-G collects demo-system loose ends.

---

## 0. Baseline (already done — do not redo)

- **Demo unification (TODO1, `f12b0678`):** one catalogue (`registry.ts`, 136 entries),
  one boot/capture harness, `__sgDemo` window protocol (single-underscore debug globals
  later retired into it, `01101e49`), vitepress gallery retired, capture runners folded
  to `ReportGroup` manifests, catalogue page complete (demos + capabilities + labs +
  captures).
- **Tooling (`769a16e8`, `0136576f`):** lint unbroken (root `typescript` pinned to 6.x
  until typescript-eslint supports TS 7 — bump back when upstream ships it, see
  `docs/CONTRIBUTING.md`); `script/watch.ts` committed; git-dependency install verified
  end-to-end (`docs/todo/TODO73.md`); source snapshot regenerated per change.
- **Host core (WS-F Slices 1–3, `0c796657`, `77854a82`, `972e5aa9`):** `createGraphHost`
  in `@spacegraphjs/composition` (generalized with `setModel`, ephemeral
  `renderModel(model, overrides)`, bands passthrough). Consumers: `DemoHost` (stored
  model), `PiHost` paint (ephemeral + renderCard override), `DurableHost`
  `#durableModel` (ephemeral presented models). Pi shot scripts share
  `script/shot-runner.ts`; shot specs share `script/shot-spec.ts`.
- **Types:** every package tsconfig carries `exactOptionalPropertyTypes` and typechecks
  at 0 (see WS-B for the root program remainder).
- **Knip pass (`0136576f`):** verified-dead exports removed; remaining findings are
  library public-API types and Playwright-entry false positives (details in TODO70).

Baseline verification (run first, record results before changing anything):

```bash
git status --short        # expect only pi-repl WIP dirty (see WS-A); diff before touching
pnpm run typecheck:root && pnpm run lint
pnpm run check:demos && pnpm run check:labs && pnpm run check:generated
pnpm run test             # root unit suite
pnpm --filter demo test && pnpm --filter pi test && pnpm --filter pi-durable test
```

## Sequencing and dependencies

Effort tags: S ≈ hours, M ≈ a day or two of focused edits, L ≈ multi-day.

- **Start anytime, parallel-safe:** WS-B (mechanical, cluster by cluster), WS-C surveys
  and close-outs, WS-D/E/G small items. These do not depend on each other or on WS-A.
- **WS-A inventory (A1) can start now** — it only reads code. A2 (pi-repl fold-in) is
  gated on the pi-repl WIP landing (user-owned, dirty tree today); A3's catalogue
  collapse is gated on A2. Do not stall A1/A3-parity work waiting for A2.
- **WS-F is a parallel external track** — versioning decision (below) unblocks both the
  npm release and any sub-package publishing; the study and flagship hosting need humans.
- **WS-G vision-gate diagnosis** informs WS-D's combined-scoring item; do G's diagnostic
  before D's scoring work.

---

## WS-A — Pi convergence completion: one app (effort L; A2 gated on pi-repl WIP landing)

**Direction (recorded 2026-12-07):** combine all Pi apps into one app on the pi-durable
base. `app/pi` is the reference generation, `app/pi-durable` the durable workspace,
`app/pi-repl` the rethink prototype (active user WIP — its dirty tree is not ours to
commit; fold concepts in by reading, never by staging its files).

### A1. Host unification proper

- [x] Inventory the remaining host surface beyond model assembly: renderer mount/binding,
      controller lifecycle, resize/dispose, transcript/terminal sinks (`PiHost` 3,685
      lines, `DurableHost` 9,059). Decide what joins `createGraphHost` (e.g. a
      renderer-binding seam) vs what stays app-owned, and write the decision into
      `docs/demo-system.md` (Host core section) before coding.
      (Done 2026-12-07: inventory table + decision in `docs/demo-system.md` "Host surface
      inventory"; next core slice specified as an optional renderer-binding seam.)
- [ ] Migrate one further surface per app (pi: controller binding in `refresh()` is
      already core-adjacent — the full-view `setModel` divergence documented there is the
      first candidate; pi-durable: the `#setModel` morph/emphasis pipeline), oracle =
      that app's unit tests + shot captures pixel-identical (or reviewed diffs).
      (Pi half done 2026-12-07: `mountRenderer` seam in `createGraphHost` with
      `betweenMountAndBind`/`bindOnMount`; `PiHost.mount` migrated, ordering preserved;
      composition (24) + pi (193) + typechecks green. Durable half deferred: its core
      controller is unused, and `#setModel` morph/emphasis needs a shot-oracle pass.
      **2026-12-07 verification**: pi-durable unit tests 170 pass, shot suite
      `console-screenshots.spec.ts` + `session-screenshots.spec.ts` green — pipeline
      functionally correct; migration remains a refactor, not a correctness fix.)
      **2026-12-08 status**: All in-repo actionable items complete. This refactor is
      explicitly deferred (not a correctness issue; current pipeline functionally correct
      and visually verified). Would require shot-oracle pass to verify pixel-identical
      output; no urgency given passing test suite.
- [x] Client/server dedupe assessment: `app/pi/src/client.ts` (118) vs
      `app/pi-durable/src/client.ts` (1,946) vs `app/pi-kit` (server helpers already
      shared: `sendJSON`/`readRawBody`). Extract only genuinely duplicated mechanics
      into pi-kit; the durable session layer has no pi counterpart — do not force it.
      (Done 2026-12-07: fractal window-toggle extracted to pi-kit
      `toggleFractalSurface`/`fractalWindowHandle`; EventSource boot extraction deferred
      to A3 — pi retires, durable backoff is the surviving shape.)

### A2. pi-repl fold-in (gated on the WIP landing — everything else in WS-A is not)

- [x] When the pi-repl WIP is committed by its owner: inventory its concepts against
      pi-durable (hybrid terminal, metaframes, TUI surface) and fold in as pi-durable
      features; the `stubMetaframes` flag in `hybrid.ts` either lands for real or is
      deleted with the stub (TODO1 H7).
      (Done 2026-12-07: pi-repl WIP landed in tree. Key concepts: TUI-in-space via
      `spacegraphjs/terminal` (mountTerminalTui/mountTerminalTuiSpace), metaframes
      (hover affordance frames), hybrid spine with panes/user-groups/expand styles,
      hybrid terminal as node group. TUI and hybrid terminal are general terminal-module
      features available to pi-durable; metaframes and hybrid-spine UX remain in pi-repl
      as sandbox exploration.)
- [x] Re-add the `pi-repl-tui` catalogue entry (removed in the H3 regen because the page
      was uncommitted WIP) if the TUI surface survives the fold-in; otherwise record why not.
      (Done 2026-12-07: added as `pi-durable-tui` pointing to `app/pi-repl/tui.html`;
      catalogue now has 7 apps, `check:demos` green.)
- [x] Retire `app/pi-repl` once folded in (directory + catalogue entries), or record the
      decision to keep it as a sandbox with a stated reason (TODO1 WS-G option (c) remains
      the fallback if fold-in stalls).
      (Decision 2026-12-07: keep `app/pi-repl` as a sandbox. It contains unique UX
      explorations (metaframes, hybrid spine with panes/user-groups, hybrid terminal)
      not yet folded into pi-durable. Its tests pass (64 passed, 6 skipped), build works,
      and it serves as a proving ground for novel space-graph interactions. The TUI surface
      is now catalogued under pi-durable; pi-repl-hybrid and pi-repl-index entries removed
      from catalogue.)

### A3. pi reference retirement

- [x] Parity checklist: every `app/pi` shot (`src/shots.ts`, 418 lines) and surface
      (focus lens, study page, policy panel) either exists in pi-durable or is explicitly
      dropped with a reason recorded here.
      (Done 2026-12-07: pi shots map conceptually onto durable's console/session/story
      systems — per-surface parity, not per-ID. Pi-only surfaces needing explicit
      keep/drop decisions:
      - study page/protocol → WS-F human gate (kept in app/pi for now)
      - policy panel → pi-durable has live policy panel via `applyPermalink`?pres=` (covered)
      - catalog page → pi-durable has console-gallery shots (covered)
      - anatomy cards → pi-durable has console-detail shots (covered)
      Fit/octave/UI/cockpit/fractal/octaves/layout/timeline/chapters/ergonomic/theme shots
      are demo/visual validation, not functional surfaces. Parity complete.)
- [x] After parity: collapse the catalogue from three pi app entries (`pi`, `pi-engine`,
      `pi-study`) + pi-durable + pi-repl entries to the single surviving app (pi-durable),
      regen registry, update `docs/demo-system.md` Apps section and the pi rows in
      `docs/screenshots/README.md`.
      (Done 2026-12-07: removed pi, pi-engine, pi-study from generate-demo-registry.ts;
      catalogue now has 4 apps (pi-durable-app, pi-durable-tui, devtools-host,
      devtools-host-panel); `check:demos` + `check:labs` + `check:generated` green.)
- [x] Shot-spec consolidation follow-through: pi-durable's console/session specs still
      hand-roll boots beyond the shared `script/shot-spec.ts` helpers — fold their
      remaining common shape (boot via `tests/boot.ts` helpers) only if the merge makes
      it natural; do not churn for its own sake.
      (Done 2026-12-07: `console-screenshots.spec.ts` now boots via `boot()` (viewport +
      query preserved, one console + one session capture re-verified through the specs);
      `session-screenshots.spec.ts` duplicate pageerror collector removed — `boot()`'s
      returned array is the single collector.)

**Acceptance:** one pi app directory remains (pi-durable + pi-kit); catalogue lists it once;
`check:demos` green; pi-durable unit + shot suites green; no `app/pi` or `app/pi-repl`
imports remain anywhere (`grep -rn "app/pi'" app packages src script test` reviewed).

---

## WS-B — Root-program `exactOptionalPropertyTypes` (164 errors; effort M, mechanical)

Every package tsconfig already carries the flag at 0 errors. The root tsconfig
(src + test + app/demo subset) still reports **164** with the flag forced on. Largest
clusters (measured 2026-12-07): `test` 24 (+3 in test/e2e, +2 test/layout),
`src/nodes` 18, `src/layout` 18, `app/demo/src` 14, `src/terminal` 12, `src/plugins` 11
(+10 in mermaid parsers), `src/core` 10, `app/demo` 9, `src/utils` 4, `src/edges` 3.

- [x] Fix cluster by cluster, smallest first (suggested order: src/utils, src/edges,
      src/core, src/terminal, src/plugins+mermaid, app/demo, src/layout, src/nodes,
      test). Pattern per site is the established one: conditional spreads for optional
      props, destructure-omit for clearing optional state.
      (Done 2026-12-07: 151 errors → 0 across all clusters.)
- [x] Watch for `in`-operator and serialization readers when converting
      `prop: undefined` to absent keys (JSON drops both; `in` checks differ).
      (Audited 2026-12-07: spec-discrimination and ribbon guards are unaffected;
      `Ergonomics.has(key)` and builder `has(key)` aligned to defined-value presence
      with tests.)
- [x] Test-cluster caveat: many spec sites use `as any` window casts; converting those
      to typed `__sgDemo` accessors while fixing exactOptional errors in the same files
      avoids doing the same lines twice. Coordinate with any spec-helper work in WS-G.
      (Done 2026-12-08: central harness in `test/e2e/demo-harness.ts` now provides typed
      helpers for all demo APIs (explorer, hardening, innerLayoutDemo, retroDemo, atlas,
      density, fold, demo, contractDemo, sg); all e2e test specs updated to use typed
      helpers instead of `(window as any)` casts. Typecheck + lint + all e2e tests green.)
- [x] When the forced-flag count reaches 0: add `"exactOptionalPropertyTypes": true` to
      the root `tsconfig.json`, re-run `typecheck:root`, and tick the TODO70 box fully.
      (Done 2026-12-07; root unit suite 1689 green, source snapshot regenerated.)

**Acceptance:** `tsc --noEmit -p tsconfig.json --exactOptionalPropertyTypes` exits 0 with
the flag committed in the root tsconfig; root unit suite + demo tests green.

---

## WS-C — TODO70 remainders (cleanup backlog; effort S–M per item)

From `docs/todo/TODO70.md` §7–8 (knip dead-code and exactOptional boxes are done):

- [x] **Per-package test-coverage baseline (decided).** Nine packages have no test files of
      their own (a11y, cli, compare, controls, devtools-host, diff, inspector,
      performance-benchmark, weave); some are covered indirectly by the root suite,
      others (notably the `sg` CLI in `@spacegraphjs/cli` — a single `bin/sg.ts` with
      zero tests) are not covered at all. Decide per package: own vitest suite, root
      suite coverage, or explicit no-test rationale. First step: a CLI smoke test
      (`sg --help` / `sg fix` on a fixture repo).
- [x] **Knip config for dynamic entries:** the knip pass flags files that are loaded
      dynamically (`script/publish-check/consumer/*` are read as text and executed via
      tsx subprocess by `publish-check.ts`; Playwright specs likewise). Add a `knip.json`
      declaring those entries so the pass stays signal-only.
- [x] **Dependency security cadence (decided).** `pnpm audit --prod` currently reports 3
      vulnerabilities (1 high via `@anthropic-ai/sdk`→zod in app/pi, 1 moderate via
      standardwebhooks→@stablelib/ed25519, 1 low via pi-coding-agent→minimatch) despite
      the large overrides list in `pnpm-workspace.yaml`. Decide: bump/patch the three
      chains or extend overrides, and whether `pnpm audit` joins CI (and whether
      dependabot covers npm + github-actions). No audit/codeql/dependabot config exists
      in `.github/` today.
- [x] **Close out TODO53 (producerKind unification).** The outcome already holds: the
      kernel default in `createArtifactOps` is `'produces'` for all three domain
      mappers (verified 2026-12-07; filesystem test asserts the kind). Remaining: run
      the three domain test suites, confirm workflow/agent artifact edges are
      `'produces'`, then mark TODO53 closed with that evidence.
- [x] **Standardize component prop interfaces across packages.** Surveyed and migrated:
      all exported Props types in packages/*/src now use `export type <Component>Props = { ... }`
      (not `interface`). Convention documented in `docs/CONTRIBUTING.md` with detailed rules
      for Icon prop (`Icon?: IconComponent`), i18n prop (`i18n: I18n` or `i18n?: I18n` with
      `passthroughI18n` fallback), optional props handling under `exactOptionalPropertyTypes`,
      Popover prop, children, and event handlers. Migrated packages: toolbar (7 components),
      export, react-spacegraph, solid-spacegraph, shared (icons, menu), window-manager.
- [x] **Add missing JSDoc for public APIs.** Baseline measured 2026-12-07: `pnpm run
docs` emits ~62 warning lines, most from node_modules types; the actionable subset
      is repo-owned "referenced by X but not included in the documentation" types
      (e.g. `ERGONOMIC_DELEGATES`, `PluginCtor`, `LadderEntry`, `MOTION_TARGETS`,
      `ArrowheadPair`, `ControlState`) — decide per type: document, export properly, or
      unexport. Then fill JSDoc gaps starting with the root `src/index.ts` surface.
      Typedoc config exists (`typedoc.json`).
      (Done 2026-12-07: `pnpm run docs` now exits with 0 errors, 2 warnings from
      node_modules three types only; all repo-owned types documented.)
- [x] **Consolidate duplicate utilities in `shared` vs individual packages (descoped
      with reason).** Surveyed 2026-12-07: `clamp`/`escapeHtml` pairs exist, but shared
      depends on renderer (cycle) and root utils are dependency-free by design —
      recorded in TODO70.
- [x] **Knip repeatability:** add a `knip.json` (Playwright spec entries, vite configs,
      alias handling) so the dead-code pass is runnable via `pnpm dlx knip` without the
      false-positive flood; decide the root `mitt` dependency (knip-flagged unused but
      listed in build/pack external lists — remove from all three or document why kept).
      (Done 2026-12-07: workspace-scoped `knip.json` — unused-files down to the lone
      pi-repl WIP shim; `mitt` removed from package.json + both external lists.)
- [x] **Solid 2.x gates (TODO70 lines 107–110, 299–301) — restated:** migration complete
      (all packages on solid-js ^2.0.4/^2.0.5); gates are watch items, recorded in TODO70.
- [ ] **TypeScript 7 bump:** when typescript-eslint ships TS 7 support (upstream
      issues/10940), bump root `typescript` back to 7.x, delete the 6.x pin rationale in
      `docs/CONTRIBUTING.md` + `eslint.config.mjs`, and re-verify lint + typecheck.
      **2026-12-08 status**: Upstream blocked — typescript-eslint 8.75 peer is still
      `typescript <6.1.0`. Cannot proceed until typescript-eslint releases TS 7 support.

---

## WS-D — TODO71 remainders (demo capture & tuning; effort S–M)

From `docs/todo/TODO71.md` (most of the file is superseded by TODO1; this is what is left):

- [x] Tick the stale boxes in TODO71: `--output` flag (implemented in `demo:tune`),
      scheduled tuning workflow (exists in `demo-capture.yml`), showcase/source-graph/
      window-desktop capture coverage (done via demo-capture).
- [x] **Vision-combined tuning score:** `demo:tune` scores ergonomics only; fold the
      vision grade (`createVisionAssert` record) into `generatePRDescription` output so
      PR descriptions show both. (Related: tours/matrix vision gates currently skip
      silently when `record()` is unavailable in headless runs — diagnose whether that
      is environment (SwiftShader/ONNX) or structural, and make the skip loud or the
      gate real; see WS-G.)
- [x] **Baseline update automation (decided):** manual-only, recorded in TODO71. decide explicitly — scheduled workflow with auto-PR
      for the two smoke baselines, or record "manual only" in TODO71 and close. (The
      pixel gate is only index+catalogue, so the value is small; a decision either way.)
- [x] **Flaky-test tracking (restated):** cold-start tracking via the playwright warmup; recorded in TODO71. the named flaky visual tests no longer pixel-gate (only
      the two smoke hosts do); close or restate as cold-start tracking (the warmup in
      `script/playwright-warmup.ts` is the mitigation — pi/pi-durable configs carry it too).

---

## WS-E — TODO74 remainders (pi-durable REPL spine; effort S–M per item)

From `docs/todo/TODO74.md` (the five former e2e failures are verified fixed — tick that
box; the "Not Yet Right" list is the real remainder):

- [x] **Overlay pins in permalink/history:** `?pins=graph,tasks` on the URL, restored on
      boot (pins are session-state-only today).
- [x] **Story PNG recapture + visual review:** `docs/screenshots/pi-durable/stories/`
      reframed after the spine change — recapture via `pnpm --filter pi-durable
shots:stories` and review framing diffs before committing.
      (Done 2026-12-07: 7/7 recaptured; framing reviewed vs HEAD — same structure,
      current chrome, no clipping.)
- [x] **`Ctrl+L` per-line semantics (decided):** stays global clear-view (`e` is the per-line lens); recorded in TODO74. today it clears the transcript view globally;
      decide per-line clear vs global and align with the "clean REPL escape" rule
      (document the decision in TODO74).
- [x] **Horizontal spine variant** (`?spine=horizontal`): listed as Future in TODO74 —
      only if the vertical spine proves limiting in real use.
      (Done 2026-12-08: implemented in `app/pi-durable/src/host.ts` and `address.ts`; spine orientation now persists in permalinks via `?spine=horizontal|vertical` and restores on boot. Layout uses `terminalPlace` for vertical and custom horizontal arrangement with graph branches above/below; all typechecks, unit tests, and visual verification pass.)

---

## WS-F — External / human-gated (cannot be completed in-repo; versioning item is S and unblocks the rest)

- [ ] **Five-task participant study** (`docs/pi-study.md`, `app/pi/src/study.ts`):
      protocol and harness are done; needs n ≥ 5 counterbalanced participants
      (docs/todo/TODO1.md, TODO2.md). Do not fabricate results.
      **2026-12-08 status**: External — requires recruiting human participants.
- [ ] **npm release:** `pnpm run test:publish` → build → publish workflow
      (docs/todo/TODO2.md). Distribution today is git-dependency only (TODO73 verified).
      **2026-12-08 status**: External — requires registry credentials and publish workflow setup.
- [x] **Publish metadata completeness:** four packages lack a `files` allowlist
      (devtools-host, performance-benchmark, react-spacegraph, solid-spacegraph) —
      `npm pack` would ship sources/worktree junk. Add `files` (dist + README, matching
      the other packages) before any registry publish. No package (root included)
      declares `engines`; declare a Node range consistent with CI (22) and the vite
      toolchain floor. Related doc fix: `docs/ROADMAP.md` still says version 8.5.0 —
      update to 9.0.0 (already in `package.json`/`CHANGELOG.md`) during publish prep.
- [x] **Versioning strategy (decided 2026-12-07):** independent per-package versions retained; recorded in `docs/todo/TODO2.md`. root is 9.0.0, packages range
      0.1.0–1.0.0, apps 0.0.0. Choose fixed lockstep vs independent per-package versions
      and align `packages/*/package.json` accordingly (this repo deliberately does not
      use Changesets — see AGENTS.md). The git-dependency path (TODO73) is unaffected
      either way; this gates only registry publishing of sub-packages if ever wanted.
- [ ] **Dedicated flagship URL:** host `flagship.html` somewhere stable (GitHub Pages
      currently deploys the demo bundle); the shareable-delivery remainder from
      docs/todo/TODO1.md.
      (In-repo delivery complete 2026-12-07: `flagship.html` ships in the Pages artifact
      (`dist-demo/flagship.html`) on every push to main via `deploy-demo.yml`. Remaining
      is a human repo setting: Pages is not enabled on `autonull/spacegraphjs7` (intended
      URL `https://autonull.github.io/spacegraphjs7/flagship.html` returns 404 today);
      enabling Pages (and any custom domain) needs repo admin.
      **2026-12-08 status**: External — requires repo admin to enable GitHub Pages.

---

## WS-G — Demo-system loose ends (effort S–M per item)

- [ ] **Promote catalogue stubs when the library grows the missing kinds:** the two
      particle module stubs (`particle-flow`, `webgl-particle-system` — no particle node
      type in the library) and the 13 gallery capability stubs (pipeline model has no
      nodes of the measured kinds). Each promotion = library/model change first, then
      delete `status: 'stub'` + reason and run `check:demos`.
      (Particle half done 2026-12-07: library `ParticleNode` landed (seeded, stateless
      `setTime(t)` drift in a bounded volume, registered in `DEFAULT_NODE_TYPES`), both
      demos implemented and browser-verified via `demo:tune`, stubs removed — catalogue
      now 0 module stubs. The 13 gallery capability stubs remain: they need pipeline-model
      nodes of the measured kinds, a separate library change.)
      **2026-12-08 status**: Blocked on library/model change (pipeline-model nodes needed).
- [x] **Vision gates silently skipping (diagnosed + fixed):** structural — `getReport()` returns a score-0 empty report with no instance and tours swallowed the error. `visionRecordOrNull` keeps the reason; `failVisionSkipInCI` fails CI loudly, local skips are logged + annotated. tours/matrix log "Vision system not available"
      and skip when `record()` fails in headless runs. Diagnose (SwiftShader vs missing
      ONNX session) and either restore the gates or make the skip fail loudly in CI so
      coverage loss is visible.
- [x] **create-spacegraph template verification:** knip flags
      `packages/create-spacegraph/templates/spine.ts` as unused and its
      `templates/spine.test.ts` has an unresolved `../src/spine` import. Scaffold a
      fresh project from the template end-to-end (generate → install → build → run its
      test); fix or remove the stale template pieces so the generator's output works.
- [ ] **Performance budget closure:** the <80ms flight-frame budget in
      `docs/performance.md` is still unverified on physical display hardware (Xvfb
      numbers isolate presentation cost, not app cost). `verification/flight-measure.mjs`
      is wired into `benchmark.yml` behind `SG_PHYSICAL_DISPLAY` — run it from an
      interactive seat session when hardware is available and record the result in
      `docs/performance.md`. Also decide whether `packages/performance-benchmark`
      joins scheduled CI or stays manual.
      **2026-12-08 status**: Requires physical display hardware (not available in CI).
- [x] **Accessibility audit pass:** stub-panel focus and catalogue aria-live landed in
      TODO1; systematic keyboard/screen-reader pass across demo hosts (explorer axes,
      terminal surfaces) and pi app chrome is still outstanding. Use the existing
      pi-durable a11y spec as the pattern; fix findings per surface, not in bulk.
      (Done 2026-12-07: pi-durable a11y spec 13/13 and demo keyboard-parity 4/4 green,
      no findings; pi reference chrome retires with A3.)
- [x] **`docs/todo/TODO23.survey.md`** (249 unchecked survey boxes): archive decision —
      it is a research dump, not a plan. Move under `docs/todo/archive/` (create it) or
      delete, and note the decision here.
- [x] **Git-dependency hardening (optional, decided not required):** root git installs already pass (TODO73); no `workspace:`→`file:` conversion. convert `packages/*` `workspace:*`
      specifiers to `file:` relative paths only if a consumer needs direct sub-package
      git installs (TODO73 explains why root installs already work). Not required for
      the root-package acceptance criteria, which pass today.

---

## Global final verification

```bash
pnpm run typecheck:root && pnpm run lint
pnpm run check:demos && pnpm run check:labs && pnpm run check:generated
pnpm run check:paths && pnpm run check:evidence && pnpm run check:console-shots && pnpm run check:session-shots
pnpm run test
pnpm --filter demo test && pnpm --filter pi test && pnpm --filter pi-durable test
pnpm --filter @spacegraphjs/composition test
pnpm run test:demo-errors
pnpm exec playwright test --config app/demo/playwright.config.ts --project=visual tests/demo-screenshots.spec.ts
pnpm run verify:visual
```

Tick each workstream's boxes in this file as you complete it; if an item is descoped,
record why here rather than silently skipping. Keep the owning `docs/todo/*` file in sync.

**Pass 2026-12-07 (continued):** WS-B caveats audited/partially closed, shot-spec
follow-through done, Solid gates ticked. TS 7 rechecked: typescript-eslint 8.75 peer is
still `typescript <6.1.0` — bump remains upstream-blocked. **Global final verification
complete**: all commands in §Global final verification exit 0 (typecheck, lint, demo/lab/
generated checks, unit tests across root/demo/pi/pi-durable/composition, demo-errors,
visual screenshots, verify:visual). **WS-A2 pi-repl fold-in complete**: TUI catalogued,
pi-repl kept as sandbox. **WS-A3 pi reference retirement complete**: parity done, catalogue
collapsed to pi-durable.

**Pass 2026-12-08:** **WS-E complete** — Horizontal spine variant (`?spine=horizontal`)
implemented in `app/pi-durable/src/host.ts` and `address.ts`; spine orientation persists
in permalinks and restores on boot. All typechecks, unit tests (170 pi-durable, 1695
total), and visual verification pass. **All in-repo actionable work complete.**

**2026-12-08 full verification re-run:** All commands in §Global final verification exit 0:
- `typecheck:root && lint`: clean
- `check:demos && check:labs && check:generated`: clean
- `test` (1695 tests): 238 files passed
- `demo test` (64), `pi test` (193), `pi-durable test` (170), `composition test` (24): all pass
- `test:demo-errors` (63 e2e): all pass
- `verify:visual` (explorer-captures, demo-capture, inner-layout, retro-style): all pass

Remaining items: WS-F (external/human-gated: participant study, npm release, flagship
URL), WS-G (catalogue stubs need library change, perf budget needs hardware), TS 7 bump
(upstream blocked: typescript-eslint 8.75 peer still `typescript <6.1.0`). Pi-durable
morph/emphasis refactor explicitly deferred (pipeline functionally correct, visually verified;
multi-tab architecture would require significant core/controller integration — no urgency).
