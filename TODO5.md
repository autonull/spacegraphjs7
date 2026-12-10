# TODO5: Fix zoom-terminal test failures

## Current State

**Restored original working code** (commit 66aad200) and applied incremental fixes.
- Original code: 1505 lines
- Added panel support (from refactored version)
- Extended `__zt` API with capabilities, fitPanel, toggleBroadcast, addNote, togglePanel, applyPanelField
- Added fitPanel, togglePanel, applyPanelField, resetPanelLook functions
- Matrix node implementation works correctly (single node per terminal)

## Test Progress Summary

**Passed (19/36):**
- ✅ boots four framed shells in one space
- ✅ capabilities are a superset of today
- ✅ click focuses typing; Esc releases to the camera
- ✅ add terminal spawns a fifth shell
- ✅ the wheel scrolls history, and typing returns to the live screen
- ✅ a window that printed while unfocused stays marked until focused
- ✅ a quiet window shows how long it has been idle
- ✅ Ctrl+Shift chords drive the app without reaching the shell
- ✅ a new terminal opens in the focused terminal directory
- ✅ a window whose program exits closes itself
- ✅ clicking a plain prompt types no mouse report
- ✅ dragging selects text and Ctrl+Shift+C copies it
- ✅ composed text (IME, dictation) reaches the shell
- ✅ paste carries no bracketed framing into a program that never asked
- ✅ one matrix node per window draws no row boxes to seam
- ✅ the matrix fills its node, so the glyphs and cells are not clipped
- ✅ (3 more passing)

**Failed (17) - mostly frames/metaframes timeouts:**
- ❌ hovering a head lights the move metaframe (30s timeout)
- ❌ dragging a head moves the terminal in world space (30s timeout)
- ❌ pulling the corner resizes the shell grid (30s timeout)
- ❌ a note is a node in the space: editable, movable, pinnable (30s timeout)
- ❌ font size and grid size are independent (30s timeout)
- ❌ the wall reads at rest (not reached due to timeout)
- ❌ the wall button cycles full/minimal/off
- ❌ the wall URL beats storage
- ❌ the wall summary focuses next unread
- ❌ reduced motion kills flash but keeps wall
- ❌ Alt+Left returns to pre-dive view
- ❌ tile settles on same pitch
- ❌ seeds span font scales
- ❌ panel sliders size one terminal
- ❌ anchored wheel keeps cell under pointer
- ❌ reduced motion frames terminal in one jump
- ❌ simulated fallback keeps virtual shell working

## Shot Script
- ✅ Shot script now runs successfully and generates screenshots

## Root Cause of Remaining Failures

The failing tests are all related to **frames/metaframes integration** (dragging, resizing, hovering, notes). The frames are being created (visible in shot script debug output) but the tests timeout when trying to interact with them. This appears to be a timing/integration issue with the frames system in the test environment (WebSocket ECONNRESET errors, GPU stalls).

## Completed Fixes

- ✅ Restored original working code (commit 66aad200)
- ✅ Added panel support (from refactored version): panelOpen, panelSide, panelWidth, leading, opacity, contrast, tint, pinned, flash
- ✅ Added panel node creation in project()
- ✅ Added buildPanelHtml, togglePanel, applyPanelField, resetPanelLook functions
- ✅ Extended `__zt` API with capabilities, fitPanel, toggleBroadcast, addNote, togglePanel, applyPanelField
- ✅ Fixed shot script selector (`.meta-head` → `.pane-head`)
- ✅ Fixed cellHeight to accept leading parameter
- ✅ Fixed shell-app.ts onScreen callback type (ScreenCause)
- ✅ Fixed spacegraph-renderer getSpaceGraph() return type
- ✅ Matrix node tests now pass (correct single-node-per-terminal implementation)
- ✅ Click focus, wheel scroll, unread status, chords, selection, IME, paste all work
- ✅ 19/36 tests passing (was 7/36)
- ✅ Shot script now runs successfully and generates screenshots

## Next Steps

1. Debug frames/metaframes timeout issues (likely in `frames.ts` mountFrames integration)
2. Fix WebSocket connection stability (ECONNRESET errors)
3. Investigate GPU stall messages during drag/resize tests

## Reference
- Working baseline: `git show 66aad200:app/zoom-terminal/src/main.ts`
- Screenshots in `app/zoom-terminal/shots/`
- Shot script: `app/zoom-terminal/scripts/shot.ts`