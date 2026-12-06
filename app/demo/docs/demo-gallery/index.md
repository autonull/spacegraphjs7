# SpaceGraphJS Demo Gallery

Interactive demonstrations of SpaceGraphJS capabilities with automated visual regression, interaction tours, and self-tuning.

## Quick Links

| Command                 | Description                                      |
| ----------------------- | ------------------------------------------------ |
| `pnpm demo:visual`      | Visual regression tests (108 demos)              |
| `pnpm demo:tour`        | Interaction tours with video + ergonomics gates  |
| `pnpm demo:matrix`      | Matrix capture (36 layout×LOD×projection combos) |
| `pnpm demo:tune <demo>` | Self-tuning loop with PR-ready diffs             |
| `pnpm demo:gallery`     | Build & preview this gallery                     |

## Categories

### Core Hosts

- **Explorer** — Full-featured explorer with layout switching
- **Showcase** — Capability gallery with live demos
- **Source Graph** — Code structure visualization

### Interaction & Navigation

- **Window Desktop** — Multi-window management
- **Transcript** — Execution timeline
- **Scopes** — Hierarchical scope navigation

### Layout & Structure

- **Layouts** — 10+ layout algorithms with live switching
- **Graph IDE** — Code-like graph editor
- **Compositional Wrappers** — Nested layout compositions

### Plugins & Diagrams

- **Vision AI** — AI-powered layout analysis
- **Physics** — Force-directed simulation
- **Widgets** — Interactive UI components

## Automated Quality Gates

### Visual Regression

All 108 demos captured as baselines in `test-results/baselines/`. CI runs `demo:visual` on every PR.

### Ergonomics Metrics

Matrix and tour tests validate:

- **Overlap count** = 0
- **Occupancy** ≥ 40%
- **Score** ≥ 70
- **Mean edge length** minimized

### Self-Tuning

Run `pnpm demo:tune layouts` to automatically optimize layout parameters and generate a PR with improvements.

## Gallery Screenshots

Screenshots are auto-generated from Playwright tests and committed to git. The gallery rebuilds on each CI run.

---

_Generated from `pnpm demo:gallery` — see `app/demo/docs/demo-gallery/` for source._
