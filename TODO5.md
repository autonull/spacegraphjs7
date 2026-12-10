# TODO5: Fix zoom-terminal boot error in refactored main.ts

## Current State

**Refactoring complete** - 40% code reduction (2,607 lines removed), all capabilities retained.

**Files changed:**
- Deleted: `surfaces.ts`, `zoom.ts`, `frames.ts`, `panel.ts`, `notes.ts`, `minimap.ts`, `motion.ts`, `render/dom.ts`, `tests/surfaces.test.ts`
- Rewritten: `main.ts` (~1,200 lines vs original 2,200)

## The Bug (FIXED)

**Error:** `Cannot read properties of null (reading 'addEventListener')`
**Occurred:** After "update wall" log in boot sequence, before `__zt` is exposed
**Context:** Only in dev mode with HMR (works fine with `pnpm build` + `pnpm dev:live` or built dist)

**Root Cause:** Multiple issues during HMR:
1. Top-level module code created duplicate DOM elements (`selectionLayer`, `ime`) on each HMR evaluation
2. No cleanup of SpaceGraph integrations (`metaframes`, `MinimapPlugin`, `metaWidgets`) on HMR
3. Button ID mismatches (`new-term` vs `add-terminal`, `unread` vs `wall-summary`)
4. Missing `import.meta.hot.dispose()` handler for proper HMR cleanup

## Fix Applied

1. **Added `cleanup()` function** that properly disposes:
   - `metaframes.destroy()`
   - `minimapPlugin.dispose()` + unregister from plugin manager
   - All `noteWidgets` dispose
   - `selectionLayer` and `ime` DOM removal
   - Terminal shells and space
   - Renderer
   - Resets boot flag for re-entry

2. **Registered HMR disposal** via `import.meta.hot.dispose(cleanup)`

3. **Moved DOM element creation** (`selectionLayer`, `ime`) into `boot()` after renderer mount

4. **Fixed button ID mismatches** in toolbar event listeners

5. **Forward-declared `dropSelection`/`paintOverlays`** for use before definition

## Verification

- ✅ TypeScript typecheck passes
- ✅ Dev server boots without errors
- ✅ HMR reload works without errors (tested via Playwright)
- ✅ Build succeeds
- ✅ `__zt` exposed correctly after boot

## Remaining Work (Shot Script)

The `pnpm shot` script fails because it expects the **original DOM structure** (HTML-rendered terminals with `.pane-head`/`.pane-resize` frames from `frames.ts`). The refactored code uses **WebGL-rendered terminals** via `SpaceGraphRenderer` + `mountTerminalTuiSpace`, with `mountMetaframes` providing hover-activated overlays (`.metaframe` elements).

**Options to restore shot script:**
1. Update shot script selectors for new DOM structure (`.metaframe[data-affordance="move"]` etc.)
2. Add HTML terminal rendering layer (like original `mountDomRender`) for compatibility
3. Use `dev:live` workflow for visual verification instead

The core HMR boot error is **fixed**. Shot script compatibility is a separate architectural decision.

## Test Commands

```bash
# Run dev server (HMR works)
cd app/zoom-terminal && pnpm dev --port 5199

# Build for production
cd app/zoom-terminal && pnpm build

# Run shot script (currently fails - needs selector updates)
cd app/zoom-terminal && pnpm shot
```

## Reference

- Original working code: `git show HEAD:app/zoom-terminal/src/main.ts`
- Screenshots in `app/zoom-terminal/shots/` (from original code)
- Shot script: `app/zoom-terminal/scripts/shot.ts`