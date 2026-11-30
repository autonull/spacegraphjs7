# TODO39 — Explicit turn rewind in Pi Durable

> Status: complete — T1–T3 landed in `34a59a6` (2026-11-29), from `TODO23.survey.md` §6 (undo/redo
> last user turn; reverted prompt returns to composer). pi-durable 1.6.0 entries are append-only and
> the server has no remove or edit route, so this slice implements an **explicit fork-based rewind**,
> not in-place deletion: it forks at the entry before the last `pi.user` turn, switches to the child,
> and fills the composer with the original prompt for editing. "Redo" returns to the parent tab. The
> UI and announcement name this behaviour. No new durable fact, transport or command was added.

## 0. Outcome

An operator can take back the last prompt, edit it, and return to the original conversation, with the
recorded fork visible in the tab strip rather than hidden rewrite.

## 1. Invariants

1. **Committed state is truth.** No entry is removed or rewritten; `fork`/`forkedFrom` edges remain
   the only new graph facts and come from the existing `forkOps`/server fork route.
2. **One commit path.** Prefilling the composer never submits; `onSubmit` remains the only way to
   commit a new turn.
3. **No hidden history.** Rewind/redo uses a small client-local child→parent map for the return
   target; it survives neither reload nor a tab the operator closes.
4. **Named controls.** Both buttons state disabled reasons through `title` and `aria-label`.

## 2. Design

- `app/pi-durable/src/client.ts`: factor the existing fork path into `forkAt()`; add `rewindTurn()`,
  `redoTurn()` and `syncTurnControls()`; bind two footer buttons and a local composer fill helper.
- `app/pi-durable/index.html`: add Undo/Redo buttons with 44px targets and disabled styling.
- `app/pi-durable/tests/turn-rewind.spec.ts`: prove the fork, the prefilled draft and the return.

## 3. Steps

- **T1 — fork factoring and composer fill.**
- **T2 — rewind/redo controls and state sync.**
- **T3 — proof:** targeted E2E, full Durable E2E, root `check` and `test`, all shot groups.

## 4. Verification

- Root `check`, `test`, `check:plan-status`, `check:generated`, `check:paths`, full Durable E2E and
  Durable `verify`.
- No prompt is sent by a rewind; the original conversation is retrievable after redo.

## 5. Progress

- **2026-11-29 (opened):** scope and the append-only constraint recorded above. No code changed in
  this pass.
- **2026-11-29 (T1 landed in `34a59a6`):** the existing fork body became `forkAt(entryID, version)`,
  returning the new tab id; `forkConversation()` keeps its old announcement. A local `fillComposer()`
  writes the prompt text and dispatches `input` — the shared `ComposerController` API stays unchanged
  because TypeScript resolves `spacegraphjs/composer` to the tracked `dist` declaration, and no
  generated file was edited.
- **2026-11-29 (T2 landed in `34a59a6`):** `lastUserTurn()` reads the last `message` node with role
  `user` from the active tab and walks the op log back to the preceding entry id. Undo forks there,
  switches to the child, fills and focuses the composer, and announces the recorded fork; Redo
  returns to the remembered parent. Both buttons expose disabled reasons, and `syncTurnControls()`
  runs at boot and on kernel changes. The composer is filled, never submitted.
- **2026-11-29 (T3 proof):** new `turn-rewind.spec.ts` proves a different tab, the restored prompt
  text, the fork announcement and the return (1 passed). Root `check` and root `test` (226 files /
  1526 tests) pass; full Durable E2E passes (166 passed, 31 skipped; alternate ports because 5176 was
  occupied); `check:console-shots` (17), `check:session-shots` (7), `check:plan-status`,
  `check:generated`, `check:paths` and Durable `verify` pass. `shots:all` recaptured every group after
  the footer changed.
- **Remaining work, outside this plan:** true in-place undo still needs a durable-fact decision and a
  server route; this plan deliberately does not add one. The child→parent redo map is session-local
  by design. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep their gates.

## 6. Closure

T1–T3 are committed in `34a59a6` with the proof above. The rewind is a recorded fork, not an
in-place rewrite; any future in-place undo needs its own plan and durability decision.
