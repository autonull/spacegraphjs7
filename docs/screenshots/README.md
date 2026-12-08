# Screenshots

One curated, tracked gallery under `pi/`. Generated experiment pairs under `labs/` are
disposable. Screenshots are plain PNGs (plus small JSON manifests) — there is no HTML
contact sheet or studio index to generate.

## Directory layout

| Path                                                                      | Contents                                                                                                                                                                                                                         | Git            |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `pi/`                                                                     | Curated flagship shots named by `app/pi/src/shots.ts`                                                                                                                                                                            | tracked        |
| `pi-durable/`                                                             | Curated durable-workspace shots named by `app/pi-durable/src/shots.ts`                                                                                                                                                           | tracked        |
| `transcript/`                                                             | Transcript-emulation demo: vertical spine, attached subgraphs, palettes and prompt states                                                                                                                                        | local captures |
| `labs/`                                                                   | Generated incumbent/variant pairs (`ui-presets/`, `scenario-workflow-chapters/`, `scale-lab/`)                                                                                                                                   | ignored        |
| `experiments.json`, `review.json`                                         | Decision records hashed by `script/evidence.ts` (`pnpm run check:evidence`)                                                                                                                                                      | tracked        |
| `reports/`                                                                | Comparison decisions and baselines with stable names (`graph-baseline.json`, `graph-layout-comparison.json`, `scenario-comparison.json`, `motion-comparison.json`, `edges-comparison.json`, `edges-decision.json`, `audit.json`) | tracked        |
| `explorer/`, `demo-capture/`, `inner-layout/`, `retro-style/`, `capture/` | Visual-gate output (mirrored PNGs + `ReportGroup` JSON manifests; no HTML indexes)                                                                                                                                               | ignored        |

## Transcript captures

`/html/interaction/transcript.html` draws the transcript as a vertical spine: user, assistant,
approval and error cards form the spine; file, artifact and tool cards attach as branches beside
their parent. `transcript/` holds `hybrid-dark.png`, `expanded-row.png`, `zoom-detail.png`,
`hybrid-light.png`, `errors-pastel.png`, `transcript-only.png` and `prompt-loop.png`. Rows toggle an
expanded panel with Center, Next, Parent, Children and Collapse actions; the full message text sits
above the metadata. Attached context uses `transcriptLane` at 1×, 1/2× and 1/4×, so zooming promotes a small detail card to a readable one.
Spine cards are tightly stacked, left-aligned terminal lines: monospace text sets each card's width
and wraps before it clips, every left edge stays fixed, and status is a single glyph. Attached
context stays spatial: octave-sized satellites sit in a clear gutter beside their parent line, with
nested details one column further out; the spine-chain edges are nearly invisible because position
carries the sequence. Arrow keys, Home and End move through the rail. The prompt loop appends spine
cards downward, so new work extends the transcript instead of reshuffling an existing grid.

## Curated Pi shots (archival — app/pi retired 2026-12-07)

Every tracked Pi image comes from a named shot in `app/pi/src/shots.ts`. A shot is pure data: scenario,
preset, policy overrides, surface, camera framing and the evidence to show. `?shot=<id>` launches the
same state in a browser; no screenshot script encodes a special camera path.

**Status (2026-12-07):** `app/pi` retired from catalogue; shots retained as archival reference.
Functional parity established: surfaces map to pi-durable's console/session/story systems.
Current curated shots live under `pi-durable/`.

| File                              | Shot              | What it shows                                                                                                            |
| --------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `pi/pi-agent-in-action.png`       | `cockpit`         | The dense multi-turn run as fluid flux filaments and merged field halos, with grid-packed scopes and the grayscale HUD.  |
| `pi/pi-agent-node-detail.png`     | `node-detail`     | A camera fit onto one failing node: LOD detail rung, telemetry, per-kind accents and glow.                               |
| `pi/pi-agent-deep-focus.png`      | `deep-focus`      | The opt-in focus lens: the node enlarges, context dims, and a fixed-size cockpit shows neighbors and actions.            |
| `pi/pi-agent-fractal.png`         | `fractal`         | A two-level inner layout inside the focus lens — directed spokes with ports and status, without enlarging the node.      |
| `pi/pi-agent-recursion.png`       | `recursion`       | Bounded depth-3 recursion: chips stay graph nodes with direction and status, and the lens autoscales with the host node. |
| `pi/pi-agent-fit-wide-far.png`    | `fit-wide-far`    | Adaptive fit at 2^-1× on a wide canvas — topology at the scale floor.                                                    |
| `pi/pi-agent-fit-wide-mid.png`    | `fit-wide-mid`    | Adaptive fit at 2^0× on a wide canvas — cards and labels at the ergonomic target.                                        |
| `pi/pi-agent-fit-wide-near.png`   | `fit-wide-near`   | Adaptive fit at 2^1× on a wide canvas — detail rung at the near octave.                                                  |
| `pi/pi-agent-fit-narrow-far.png`  | `fit-narrow-far`  | The far octave on a narrow (900×1000) canvas.                                                                            |
| `pi/pi-agent-fit-narrow-mid.png`  | `fit-narrow-mid`  | The target octave on the narrow canvas — aspect-derived insets keep the graph framed.                                    |
| `pi/pi-agent-fit-narrow-near.png` | `fit-narrow-near` | The near octave on the narrow canvas.                                                                                    |
| `pi/pi-agent-dense-type.png`      | `dense-type`      | Opt-in denser cards: tighter interior padding, shorter card height and a raised label floor.                             |
| `pi/pi-agent-living-graph.png`    | `living-graph`    | The opt-in motion preset: longer activity tail and slower rung/camera blends; pulse evidence in `motion/`.               |
| `pi/pi-agent-dynamic-range.png`   | `dynamic-range`   | The same graph near the zoom-out floor, on a starfield backdrop — the scale dynamic range.                               |
| `pi/pi-agent-octaves.png`         | `octaves`         | One hierarchy at 1x, 1/2x and 1/4x world scale in a single frame.                                                        |
| `pi/pi-agent-octaves-palette.png` | `octaves-palette` | The same layout with step colouring per octave — opt-in, pending verdict.                                                |
| `pi/pi-agent-octaves-near.png`    | `octaves-near`    | Zoom into one second-octave branch to promote its smallest cards to legible detail.                                      |
| `pi/pi-agent-layout-stacked.png`  | `layout-stacked`  | Hybrid surface with the transcript below the graph (ember palette).                                                      |
| `pi/pi-agent-layout-floating.png` | `layout-floating` | Floating transcript, collapsed to give the graph the full canvas (circuit palette).                                      |
| `pi/pi-agent-neon-cockpit.png`    | `neon-cockpit`    | The emissive palette with a grid backdrop; color in the view, not the chrome.                                            |
| `pi/pi-agent-aurora-map.png`      | `aurora-map`      | Full-scope map on the cool aurora palette and starfield backdrop.                                                        |
| `pi/pi-agent-light.png`           | `light-theme`     | The light theme variant on the canonical structure.                                                                      |
| `pi/pi-agent-catalog.png`         | `catalog`         | The proof surface: launchable presets and sampled experiments with their questions.                                      |
| `pi/pi-agent-preset.png`          | `policy`          | A launched `quiet` preset with provenance badges in the live policy panel.                                               |
| `full_gui.png`                    | —                 | Design reference: the dense rectangle workspace at the detail rung.                                                      |
| `graph_view.png`                  | —                 | Design reference: the same structure seen from far away.                                                                 |

## Curated Pi Durable shots

`app/pi-durable/src/shots.ts` derives its URL catalog from `scenarios.ts` in `app/pi-kit/src/durable/`. Each `?shot=<id>` boots
the same deterministic local feed, so no capture script carries a private camera path. Six
heroes stay at full resolution; `src/stories.ts` defines seven composites that show a sequence of
motion instead of one near-duplicate frame per scenario. `SG_DURABLE_SHOTS` redirects output,
`SG_DURABLE_SHOT` filters heroes and `SG_DURABLE_STORY` filters stories.

| File                                    | Shot or story       | Question                                                  |
| --------------------------------------- | ------------------- | --------------------------------------------------------- |
| `pi-durable/basic-turn.png`             | `basic-turn`        | Can I finish a chat turn with no provider and no API key? |
| `pi-durable/sleeping-approval.png`      | `sleeping-approval` | Can I see why a task sleeps and wake it?                  |
| `pi-durable/fork-tabs.png`              | `fork-tabs`         | Can two conversations stay open with independent state?   |
| `pi-durable/resumed.png`                | `resumed`           | Does a retried request id produce one answer?             |
| `pi-durable/orchestration.png`          | `orchestration`     | Can I read a plan as committed tasks?                     |
| `pi-durable/source.png`                 | `source`            | Which file did the tool touch?                            |
| `pi-durable/stories/turn-flow.png`      | `turn-flow`         | How does a prompt become a durable answer?                |
| `pi-durable/stories/task-wake.png`      | `task-wake`         | How does a sleeping approval settle?                      |
| `pi-durable/stories/fork-journey.png`   | `fork-journey`      | How does a child conversation inherit a boundary?         |
| `pi-durable/stories/resume-journey.png` | `resume-journey`    | Does a resumed turn keep its boundary and answer?         |
| `pi-durable/stories/inspect-flow.png`   | `inspect-flow`      | Can usage, traces and host documents stay distinct?       |
| `pi-durable/stories/host-boundary.png`  | `host-boundary`     | Can a second process read without owning the directory?   |
| `pi-durable/stories/child-flow.png`     | `child-flow`        | How do child tasks and failures read as durable facts?    |

Recapture the heroes with `pnpm --filter pi-durable shots:focus`, the composites with
`shots:stories`, or both with `shots:all`. A story captures four states from pure shot state in one
page, then composes them into a 1600×1000 canvas with captions. `scripts/shot.ts` captures the shots plainly: PNG files only, no contact sheet.

## Regenerate and iterate

From the repository root:

```
pnpm --filter pi shots:all            # all shots -> pi/
pnpm --filter pi shot node-detail     # one shot (comma-separate ids for a few)
pnpm --filter pi shot --watch         # recapture on source change
```

Pairs are regenerated from their owning test: `tests/ui-compare.spec.ts` writes
`labs/ui-presets/<id>/`, `app/demo/tests/scenario-compare.spec.ts` writes
`labs/scenario-workflow-chapters/`, and `app/demo/tests/scale-lab.spec.ts` writes
`labs/scale-lab/<candidate>/`. Each candidate has one hypothesis, one URL state and one
incumbent/variant pair.

`pnpm --filter pi shots:all` runs `tests/screenshots.spec.ts`, which boots `?shot=<id>`, waits for
`__pi.shotReady()` and for the camera viewport to stop moving, then writes `<shot.file>` here. The
suite asserts there are no page errors. `SG_PI_SHOTS` redirects output; `SG_PI_SHOT` filters ids.

The watch mode polls source mtimes and recaptures the selected shots, so the loop is:
edit CSS/policy → shots recapture → inspect the PNGs. No server restart and no manual
browser driving.

Generated visual-gate output shares this root but stays out of git: `explorer/`, `demo-capture/`,
`inner-layout/`, `retro-style/` from `pnpm run verify:visual`, and `capture/` from `pnpm run verify`.
Demo-capture mirrors the demo tree (`html/<category>/<id>.png`, `demos/<category>/<id>.png`);
JSON manifests sit beside the PNGs. Pixel-gate baselines live with their spec under
`app/demo/tests/demo-screenshots.spec.ts-snapshots/`, mirroring demo paths.

## Other curated captures and their provenance

| Path                                    | Referenced by                                                                | Regeneration                                                                                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `edges/{with,without}.png`              | `reports/edges-comparison.json` (evidence), `docs/todo/TODO6.md`             | Recapture the pi cockpit shot with/without source-scope causal tints; the comparison JSON names the exact pair.                                                        |
| `motion/{with,without}.png`             | `docs/motion.md`, `reports/motion-comparison.json`                           | `app/pi/tests/motion.spec.ts` writes both frames plus `comparison.json`.                                                                                               |
| `spacegraphj/{full_gui,graph_view}.png` | `docs/POSSIBILITIES.md` (design references)                                  | Curated copies of the retro-style surface; regenerate live frames with `pnpm run test:retro-style` (writes gitignored `retro-style/`) and copy the chosen frames here. |
| `transcript/*.png`                      | This file (Transcript captures above)                                        | Local captures of `/html/interaction/transcript.html`; recapture from the demo page.                                                                                   |
| `../../public/flagship/*`               | `app/demo/flagship.html` (served at `/flagship/*` from the demo `publicDir`) | Flagship landing assets; frames come from the flagged demo captures.                                                                                                   |
| `../../public/pi-durable/*`             | `app/demo/pi-durable.html` (served at `/pi-durable/*`)                       | Same shot specs as `pi-durable/` above, published for the demo host page.                                                                                              |
