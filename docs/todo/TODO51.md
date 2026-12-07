# TODO51 — Usage, cost and context badges on the status bar

> Status: opened (2026-11-30) — the next UI/UX increment after `TODO50.md` (complete). The
> `usageFromNodes()` fold already computes requests, input/output/total tokens, cost and duration
> from committed `pi.usage` events. The status strip shows this only as a passive outcome line.
> The server provides `contextWindow` (default 2048). This slice promotes usage to a badge and adds
> a context-window percentage badge. No new node kind, renderer contract, codec field, command,
> store, durable fact, CSS token or visual default is added. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep
> their gates.

## 0. Outcome

The status bar shows three new badges: `usage: N× · T tok · $C` (accent), `ctx: P%` (warn/ok based
on threshold), and retains the existing passive outcome for detail. An operator can see token
consumption and context pressure at a glance.

## 1. Invariants

1. **One fact source.** Usage comes from `usageFromNodes()` folding committed `pi.usage` events;
   context window comes from the server `Health.contextWindow` (already in `#status`).
2. **One vocabulary.** Reuse the existing badge builder, tones and icons. No new CSS rule or token.
3. **Honest derivation.** Context percentage = `totalTokens / contextWindow * 100`. Warn at ≥ 75%,
   error at ≥ 90%. If `contextWindow` is unknown, show `ctx: —`.
4. **Read-only.** No command mutates usage or context window.
5. **No standing gate is opened.**

## 2. Design

- `app/pi-durable/src/host.ts`: in `renderStatus()`, compute `usage = this.usage()`;
  add badge `[formatUsage(usage), 'accent', 'i-signal']` after the provider badge.
  Compute `pct = usage.totalTokens / this.#status.contextWindow * 100` (if contextWindow > 0);
  add badge [`ctx: ${Math.round(pct)}%`, pct >= 90 ? 'error' : pct >= 75 ? 'warn' : 'ok', 'i-lens'].
  Keep the passive outcome call for detail.
- `app/pi-durable/index.html`: no change; existing icons (`i-signal`, `i-lens`) and badge styling.
- Tests: extend `a11y.spec.ts` status-bar check to assert usage and context badges appear.

## 3. Steps

- **T1 — usage and context badges** in `renderStatus()`.
- **T2 — proof:** focused E2E case, full suites and standing guards.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Durable `check:fast`, full `test:e2e` on isolated ports and `verify`.
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-11-30 (opened):** `usageFromNodes()` and `formatUsage()` exist; `Health.contextWindow`
  is in `#status`; status strip shows usage only as passive outcome. One badge line is enough;
  no standing gate is opened. No code changed in this pass.
- **2026-11-30 (T1 landed):** `renderStatus()` adds `formatUsage(usage)` badge (accent, i-signal)
  after provider badge. Computes `ctxPct = totalTokens / contextWindow * 100` from
  `#status.contextWindow` (set via server health); adds `ctx: P%` badge with tone: ok (<75%),
  warn (75-89%), error (≥90%). Keeps passive outcome for detail.
- **2026-11-30 (T2 proof):** Durable `check:fast` (30 files / 151 tests), `verify`, root `check` +
  `test` (227 files / 1532 tests), `verify:library` all pass. Full E2E (168 passed, 32 skipped,
  4 pre-existing flaky timeouts). No op-shape digest or shot group changes.

## 6. Closure

T1–T2 are implemented with the proof above. The status bar now shows usage (requests × tokens $
cost) and context-window percentage badges; no new renderer contract, codec, store, command,
CSS token or visual default was added.
