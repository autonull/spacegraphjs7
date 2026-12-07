# TODO2 — Remaining work after the demo unification

**Status:** plan only. Collected 2026-12-07 from `TODO1.md` (root, completed), follow-up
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

---

## WS-A — Pi convergence completion: one app

**Direction (recorded 2026-12-07):** combine all Pi apps into one app on the pi-durable
base. `app/pi` is the reference generation, `app/pi-durable` the durable workspace,
`app/pi-repl` the rethink prototype (active user WIP — its dirty tree is not ours to
commit; fold concepts in by reading, never by staging its files).

### A1. Host unification proper

- [ ] Inventory the remaining host surface beyond model assembly: renderer mount/binding,
      controller lifecycle, resize/dispose, transcript/terminal sinks (`PiHost` 3,685
      lines, `DurableHost` 9,059). Decide what joins `createGraphHost` (e.g. a
      renderer-binding seam) vs what stays app-owned, and write the decision into
      `docs/demo-system.md` (Host core section) before coding.
- [ ] Migrate one further surface per app (pi: controller binding in `refresh()` is
      already core-adjacent — the full-view `setModel` divergence documented there is the
      first candidate; pi-durable: the `#setModel` morph/emphasis pipeline), oracle =
      that app's unit tests + shot captures pixel-identical (or reviewed diffs).
- [ ] Client/server dedupe assessment: `app/pi/src/client.ts` (118) vs
      `app/pi-durable/src/client.ts` (1,946) vs `app/pi-kit` (server helpers already
      shared: `sendJSON`/`readRawBody`). Extract only genuinely duplicated mechanics
      into pi-kit; the durable session layer has no pi counterpart — do not force it.

### A2. pi-repl fold-in (gated on the WIP landing)

- [ ] When the pi-repl WIP is committed by its owner: inventory its concepts against
      pi-durable (hybrid terminal, metaframes, TUI surface) and fold in as pi-durable
      features; the `stubMetaframes` flag in `hybrid.ts` either lands for real or is
      deleted with the stub (TODO1 H7).
- [ ] Re-add the `pi-repl-tui` catalogue entry (removed in the H3 regen because the page
      was uncommitted WIP) if the TUI surface survives the fold-in; otherwise record why not.
- [ ] Retire `app/pi-repl` once folded in (directory + catalogue entries), or record the
      decision to keep it as a sandbox with a stated reason (TODO1 WS-G option (c) remains
      the fallback if fold-in stalls).

### A3. pi reference retirement

- [ ] Parity checklist: every `app/pi` shot (`src/shots.ts`, 418 lines) and surface
      (focus lens, study page, policy panel) either exists in pi-durable or is explicitly
      dropped with a reason recorded here.
- [ ] After parity: delete `app/pi` (or reduce it to a redirect/stub page), collapse the
      catalogue from three pi app entries (`pi`, `pi-engine`, `pi-study`) + pi-durable +
      pi-repl entries to the single surviving app, regen registry, update
      `docs/demo-system.md` Apps section and the pi rows in `docs/screenshots/README.md`.
- [ ] Shot-spec consolidation follow-through: pi-durable's console/session specs still
      hand-roll boots beyond the shared `script/shot-spec.ts` helpers — fold their
      remaining common shape (boot via `tests/boot.ts` helpers) only if the merge makes
      it natural; do not churn for its own sake.

**Acceptance:** one pi app directory remains (plus pi-kit); catalogue lists it once;
`check:demos` green; pi-durable unit + shot suites green; no `app/pi` or `app/pi-repl`
imports remain anywhere (`grep -rn "app/pi'" app packages src script test` reviewed).

---

## WS-B — Root-program `exactOptionalPropertyTypes` (164 errors)

Every package tsconfig already carries the flag at 0 errors. The root tsconfig
(src + test + app/demo subset) still reports **164** with the flag forced on. Largest
clusters (measured 2026-12-07): `test` 24 (+3 in test/e2e, +2 test/layout),
`src/nodes` 18, `src/layout` 18, `app/demo/src` 14, `src/terminal` 12, `src/plugins` 11
(+10 in mermaid parsers), `src/core` 10, `app/demo` 9, `src/utils` 4, `src/edges` 3.

- [ ] Fix cluster by cluster, smallest first (suggested order: src/utils, src/edges,
      src/core, src/terminal, src/plugins+mermaid, app/demo, src/layout, src/nodes,
      test). Pattern per site is the established one: conditional spreads for optional
      props, destructure-omit for clearing optional state.
- [ ] Watch for `in`-operator and serialization readers when converting
      `prop: undefined` to absent keys (JSON drops both; `in` checks differ).
- [ ] When the forced-flag count reaches 0: add `"exactOptionalPropertyTypes": true` to
      the root `tsconfig.json`, re-run `typecheck:root`, and tick the TODO70 box fully.

**Acceptance:** `tsc --noEmit -p tsconfig.json --exactOptionalPropertyTypes` exits 0 with
the flag committed in the root tsconfig; root unit suite + demo tests green.

---

## WS-C — TODO70 remainders (cleanup backlog)

From `docs/todo/TODO70.md` §7–8 (knip dead-code and exactOptional boxes are done):

- [ ] **Standardize component prop interfaces across packages.** Survey first: list every
      exported Props type in packages/*/src and group by shape convention (required vs
      optional-with-undefined, `Icon`/`i18n` naming, children types). Write the convention
      into `docs/CONTRIBUTING.md`, then migrate package by package. Do not churn types
      that are already consistent.
- [ ] **Add missing JSDoc for public APIs.** Measure first (`pnpm run docs` / typedoc
      warnings count), then fill gaps starting with the root `src/index.ts` export
      surface. Typedoc config exists (`typedoc.json`).
- [ ] **Consolidate duplicate utilities in `shared` vs individual packages.** Survey for
      same-named helpers (clamp/escape/link were consolidated earlier — look for the
      next tier: formatting, id generation, debounce/throttle, path helpers). Extract
      into `@spacegraphjs/shared` only when two+ real consumers exist.
- [ ] **Knip repeatability:** add a `knip.json` (Playwright spec entries, vite configs,
      alias handling) so the dead-code pass is runnable via `pnpm dlx knip` without the
      false-positive flood; decide the root `mitt` dependency (knip-flagged unused but
      listed in build/pack external lists — remove from all three or document why kept).
- [ ] **Solid 2.x gates (TODO70 lines 107–110, 299–301):** packages already depend on
      solid-js ^2.0.4/^2.0.5 — verify what remains of the upgrade checklist and close or
      restate the gates accordingly (security-advisory and tooling-support items are
      watch items, not work).
- [ ] **TypeScript 7 bump:** when typescript-eslint ships TS 7 support (upstream
      issues/10940), bump root `typescript` back to 7.x, delete the 6.x pin rationale in
      `docs/CONTRIBUTING.md` + `eslint.config.mjs`, and re-verify lint + typecheck.

---

## WS-D — TODO71 remainders (demo capture & tuning)

From `docs/todo/TODO71.md` (most of the file is superseded by TODO1; this is what is left):

- [ ] Tick the stale boxes in TODO71: `--output` flag (implemented in `demo:tune`),
      scheduled tuning workflow (exists in `demo-capture.yml`), showcase/source-graph/
      window-desktop capture coverage (done via demo-capture).
- [ ] **Vision-combined tuning score:** `demo:tune` scores ergonomics only; fold the
      vision grade (`createVisionAssert` record) into `generatePRDescription` output so
      PR descriptions show both. (Related: tours/matrix vision gates currently skip
      silently when `record()` is unavailable in headless runs — diagnose whether that
      is environment (SwiftShader/ONNX) or structural, and make the skip loud or the
      gate real; see WS-G.)
- [ ] **Baseline update automation:** decide explicitly — scheduled workflow with auto-PR
      for the two smoke baselines, or record "manual only" in TODO71 and close. (The
      pixel gate is only index+catalogue, so the value is small; a decision either way.)
- [ ] **Flaky-test tracking:** the named flaky visual tests no longer pixel-gate (only
      the two smoke hosts do); close or restate as cold-start tracking (the warmup in
      `script/playwright-warmup.ts` is the mitigation — pi/pi-durable configs carry it too).

---

## WS-E — TODO74 remainders (pi-durable REPL spine)

From `docs/todo/TODO74.md` (the five former e2e failures are verified fixed — tick that
box; the "Not Yet Right" list is the real remainder):

- [ ] **Overlay pins in permalink/history:** `?pins=graph,tasks` on the URL, restored on
      boot (pins are session-state-only today).
- [ ] **Story PNG recapture + visual review:** `docs/screenshots/pi-durable/stories/`
      reframed after the spine change — recapture via `pnpm --filter pi-durable
    shots:stories` and review framing diffs before committing.
- [ ] **`Ctrl+L` per-line semantics:** today it clears the transcript view globally;
      decide per-line clear vs global and align with the "clean REPL escape" rule
      (document the decision in TODO74).
- [ ] **Horizontal spine variant** (`?spine=horizontal`): listed as Future in TODO74 —
      only if the vertical spine proves limiting in real use.

---

## WS-F — External / human-gated (cannot be completed in-repo)

- [ ] **Five-task participant study** (`docs/pi-study.md`, `app/pi/src/study.ts`):
      protocol and harness are done; needs n ≥ 5 counterbalanced participants
      (docs/todo/TODO1.md, TODO2.md). Do not fabricate results.
- [ ] **npm release:** `pnpm run test:publish` → build → publish workflow
      (docs/todo/TODO2.md). Distribution today is git-dependency only (TODO73 verified).
- [ ] **Dedicated flagship URL:** host `flagship.html` somewhere stable (GitHub Pages
      currently deploys the demo bundle); the shareable-delivery remainder from
      docs/todo/TODO1.md.

---

## WS-G — Demo-system loose ends

- [ ] **Promote catalogue stubs when the library grows the missing kinds:** the two
      particle module stubs (`particle-flow`, `webgl-particle-system` — no particle node
      type in the library) and the 13 gallery capability stubs (pipeline model has no
      nodes of the measured kinds). Each promotion = library/model change first, then
      delete `status: 'stub'` + reason and run `check:demos`.
- [ ] **Vision gates silently skipping:** tours/matrix log "Vision system not available"
      and skip when `record()` fails in headless runs. Diagnose (SwiftShader vs missing
      ONNX session) and either restore the gates or make the skip fail loudly in CI so
      coverage loss is visible.
- [ ] **`docs/todo/TODO23.survey.md`** (249 unchecked survey boxes): archive decision —
      it is a research dump, not a plan. Move under `docs/todo/archive/` (create it) or
      delete, and note the decision here.
- [ ] **Git-dependency hardening (optional):** convert `packages/*` `workspace:*`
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
