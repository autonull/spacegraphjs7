# pi-repl — Pi Durable rethink prototype

A fresh start for the Pi Durable UI, reusing the proven data layer from
`app/pi-durable` and discarding its view machinery.

## Design

- **One surface**: a DOM transcript spine is the app. There is no canvas-as-home,
  no `ViewName` state machine, and no mode catalogue.
- **Composer** is fixed at the bottom; sending appends committed user/assistant
  lines to the spine.
- **Selection** is a line. The side panel shows its committed facts and links.
- **Progressive disclosure**: foldable lines (those with attached neighbours —
  fork children, checkpoint targets, tool actions, other facts) expand inline.
  Fold state persists per line in `localStorage`.
- **Graph is a lens, not a view**: `e` / Graph lens shows the selected line's
  neighbours as a small SVG around it; `Esc` closes it. The spine never moves.
- **Fork** copies committed ops up to the selected entry and adds recorded
  `fork`/`forkedFrom` edges — a new tab, never a view change.
- **Tasks** appear as a strip; approving a sleeping task commits a terminal
  task fact.
- **Time travel** is a slider over committed lines (`asOf`); earlier points are
  read-only.

State is deliberately small: tabs (ops + folded kernel), `selectedID`,
`expandedLines`, `lensOpen`, `asOf`.

## Reused from `app/pi-durable/src` (copied to `src/data/`)

- `translator.ts` — `DurableView → KernelOp` translation, `forkOps`
- `scenarios.ts` — deterministic scenario fixtures (+ `source-plan.ts`, `profile.ts`, `rungs.ts`)
- `local-feed.ts` — offline feeds built from scenarios

Dropped: `host.ts`/`client.ts` god objects, canvas camera as home, the eight
views + overlay pins, modes/lens/rungs/octaves/weave/labs/density/atlas/team
windows and their specs. The server (`app/pi-durable/src/server.ts`) is not
needed by this offline prototype.

## Run

```bash
pnpm install            # from the workspace root, once
pnpm -C app/pi-repl dev # http://localhost:5177
pnpm -C app/pi-repl typecheck
pnpm -C app/pi-repl test:e2e
```

Boot URLs: `/` (basic-turn fixture) or `/?shot=sleeping-approval`.
