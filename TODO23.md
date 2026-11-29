# TODO23 — Prompt and verbs inside the fractal zoom surface

> Status: complete — R1–R4 landed as `072f5d9`. Opens and closes the "Fractal phase 4" item from
> `TODO21.md` §9. It does not reopen any slice and adds no second grammar, composer, command registry
> or kernel fact.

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
