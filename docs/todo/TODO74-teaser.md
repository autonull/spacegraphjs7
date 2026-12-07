# TODO74 — Teaser Video Plan: Pi Durable App (Short, ~2–3 min)

## Goal
Produce a **draft-quality teaser** (1280×800, ~2–3 min) showing the *core loop*: prompt → durable answer → fork → approve → time-travel → resume. No exhaustive feature tour — just the "aha" moments.

## Output
- Video file: `app/pi-durable/proof/teaser-demo.webm`
- Quick record: `SG_DURABLE_PROOF=1 SG_DURABLE_SHOTS=app/pi-durable/proof pnpm -C app/pi-durable test proof-video.spec.ts`

---

## Teaser Narrative (6 segments)

| # | Segment | Duration | Shot / State | Action | Camera / Focus | Hook |
|---|---------|----------|--------------|--------|----------------|------|
| **1** | **Cold boot + canvas tour** | 0:00–0:15 | `?shot=basic-turn` | Page loads → **pan/zoom** across canvas → settle on seeded turn | Smooth pan from overview → zoom into entry node | "Infinite canvas, instant load — no spinner" |
| **2** | **Prompt → committed** | 0:15–0:40 | `basic-turn` | Type `Reply with exactly: ready.` → Enter → **auto-focus** on new answer node | Camera follows new node; brief zoom to rail | "Answer commits as addressable `entry`; camera tracks it" |
| **3** | **Inspect & switch views** | 0:40–1:05 | Graph → `T` Transcript → `G` Graph | Click answer → **rail opens** → View menu → Transcript → **zoom out** → Graph | Rail detail (zoom), then canvas zoom-out to show full transcript projection | "Every fact has an address; transcript is a projection, not source" |
| **4** | **Fork the conversation** | 1:05–1:35 | `?shot=fork-tabs` | Right-click entry → Fork → **new tab animates in** → `←/→` switch → **pan to fork edge** | Tab transition, then camera pans to fork edge connecting parent↔child | "Fork inherits boundary; tabs are first-class; edge is durable" |
| **5** | **Approve a sleeping task** | 1:35–2:05 | `?shot=sleeping-approval` | Click Approve → **task node settles** (color change) → Tasks view → **zoom into task hierarchy** | Focus lens on task node, then Tasks view layout | "Approvals are durable edges; task graph updates live" |
| **6** | **Time travel & resume** | 2:05–2:45 | `?shot=compaction&asOf=2` → `?shot=resumed` | Slider to step 2 → **graph rewinds** → `?shot=resumed` → **boundary highlighted** | Smooth temporal transition; focus lens on compaction boundary | "History is queryable; compaction boundary survives resume" |

---

## Camera Controls to Demonstrate

| Control | Key / UI | Use in Teaser |
|---------|----------|---------------|
| **Pan** | Drag canvas | Segment 1 (tour), 4 (fork edge) |
| **Zoom** | Scroll / pinch | Segment 1 (overview→detail), 3 (zoom out), 5 (task hierarchy) |
| **Focus lens** | `Ctrl+L` / click node | Segment 2 (auto-focus), 6 (boundary highlight) |
| **Fit to view** | `0` (reset) | Segment 3 (after transcript) |
| **Center on selection** | Click node | Segment 2, 4, 5 |

---

## Recording (Pick One)

**A. Playwright (fastest, CI-ready)**
```bash
cd app/pi-durable
SG_DURABLE_PROOF=1 SG_DURABLE_SHOTS=../proof pnpm test proof-video.spec.ts
# Extend the existing test with the 6 segments above
# Use page.mouse.wheel() for zoom, page.mouse.drag() for pan
```

**B. Manual + OBS (better pacing, natural camera)**
```bash
cd app/pi-durable
pnpm run dev -- --port=5173
# Open each ?shot= URL in sequence, record 1280×800
# Use mouse: drag to pan, scroll to zoom, click to focus
```

---

## Minimal Test Extension (for Option A)

Edit `app/pi-durable/tests/proof-video.spec.ts`:
```ts
test('teaser tour: prompt → fork → approve → time-travel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const canvas = page.locator('#canvas');
  
  // 1. Cold boot + canvas tour (pan/zoom)
  await boot(page, '?shot=basic-turn');
  await page.waitForTimeout(500);
  await canvas.hover(); // ensure canvas focused
  await page.mouse.wheel(0, -500); // zoom in
  await page.waitForTimeout(400);
  await page.mouse.wheel(0, 500); // zoom out
  await page.waitForTimeout(400);
  
  // 2. Send prompt → auto-focus on new answer
  await call(page, 'prompt', 'Reply with exactly: ready.');
  await page.waitForTimeout(1200); // wait for answer + camera settle
  
  // 3. Inspect + switch views
  await call(page, 'reveal', 'd:1:entry:local-1-assistant');
  await page.waitForTimeout(800); // rail open
  await call(page, 'setView', 'transcript');
  await page.waitForTimeout(600);
  await call(page, 'setView', 'graph');
  await page.waitForTimeout(400);
  await page.keyboard.press('0'); // reset view (fit)
  await page.waitForTimeout(400);
  
  // 4. Fork conversation
  await page.goto('/?shot=fork-tabs');
  await page.waitForTimeout(500);
  await call(page, 'forkAtSelection'); // or click UI
  await page.waitForTimeout(800);
  await call(page, 'setTab', '2');
  await page.waitForTimeout(600);
  // Pan to fork edge
  await canvas.click({ position: { x: 400, y: 300 } }); // approx fork edge area
  await page.waitForTimeout(400);
  
  // 5. Approve sleeping task
  await page.goto('/?shot=sleeping-approval');
  await page.waitForTimeout(500);
  await page.click('[data-action="approve"]'); // or call(page, 'approve')
  await page.waitForTimeout(1200); // task settles
  await call(page, 'setView', 'tasks');
  await page.waitForTimeout(600);
  await page.mouse.wheel(0, -300); // zoom into task hierarchy
  await page.waitForTimeout(400);
  
  // 6. Time travel + resume
  await page.goto('/?shot=compaction&asOf=2');
  await page.waitForTimeout(1000); // graph rewinds
  await page.goto('/?shot=resumed');
  await page.waitForTimeout(1000); // boundary highlighted
  await call(page, 'toggleFocusLens', 'd:1:conversation'); // focus lens on boundary
  await page.waitForTimeout(800);
});
```

---

## DoD (Teaser)
- [x] Video ≤3 min, plays smoothly (~104s / 1:44 — core loop + spine view at near-target pacing)
- [x] 6 segments + spine view in order, no gaps >1.5s
- [x] Text readable at 1280×800
- [x] No console errors
- [x] File at `app/pi-durable/proof/teaser-demo.webm`

**Recording**: `SG_DURABLE_PROOF=1 SG_DURABLE_SHOTS=../proof pnpm -C app/pi-durable exec playwright test --config playwright.config.ts tests/proof-video.spec.ts` (video lands in `test-results/…/video.webm`; copy to `proof/teaser-demo.webm`)  
**Time stretch**: `SG_DURABLE_TIME_STRETCH=1.5` for slower pacing (CI-friendly parameterized test)

---

## After Teaser
✅ Teaser works — core loop + spine view recorded at `app/pi-durable/proof/teaser-demo.webm` (~104s).  
✅ UI/UX improvements applied:
- Parameterized proof test utilities (`proof-utils.ts`)
- **New "spine" view** — hybrid transcript column with graph branches (bridges REPL ↔ graph paradigms)
- Consolidated status badges (provider+storage, model+effort, tasks+pending)
- Improved empty console state with scenario launcher
- Prompt form: grouped turn nav, hidden cancel until busy
- Survey plate (minimap) now toggleable via `m` key / preference
- Card templates show more context at each zoom band
- History suppression for transient views (spine, asOf) to avoid recursion

**Teaser complete.** The current spine implementation is a "mode" — not the home.

**Next session**: See `TODO74.md` — make the transcript/REPL the **default home**, with all subgraphs attaching via progressive disclosure from transcript lines. The spine becomes the spine, not a view.

---

## Follow-up completed (TODO74)

✅ Transcript/REPL is now the default home; spine/graph/tasks/etc. attach via overlay pins (`g`, drawer in transcript) and per-line progressive disclosure (fold button, `e` focus lens, drag-to-grow). `Esc` returns to the clean transcript.

✅ Teaser re-recorded (~106s at `app/pi-durable/proof/teaser-demo.webm`) with segment 3 showing: transcript home → expand answer line → pin graph overlay → `Esc` back to clean REPL. Remaining work is tracked in `TODO74.md` ("Remaining work").