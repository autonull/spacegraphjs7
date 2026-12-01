# TODO55 — Doctor panel from server health

> Status: closed (2026-12-01) — the next UX increment after `TODO54.md` (complete).
> The client fetches `Health` and forwards only provider, storage, sleeping tasks and the
> context window to the host. `Health` also carries `ok`, `providerMode`, `model`,
> `providerError` (error and recovery), `conversations`, `recovered`, `observer`,
> `readOnly`, `observerURL`, `orchestration` and `capabilities` (`codemode`, `images`).
> This slice surfaces the committed health facts in a Doctor dialog. No new node kind,
> renderer contract, codec field, store, durable fact or CSS token is added. Q5–Q8,
> U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

A **Doctor** dialog (`doctor` command, `?` help button) reads the last committed `Health`
and renders three sections:

- **Server** — healthy, storage, conversations, recovered, sleeping tasks.
- **Provider** — provider, mode, model, and the server's provider error plus recovery
  instructions verbatim when present.
- **Capabilities** — orchestration, code mode, images, observer, read-only, observer URL
  and context window.

Tone is `error` when the server is unhealthy or reports a provider error, `warn` when the
session is an observer, read-only or running from a local fixture, and `ok` otherwise.
Offline/fixture boot shows one honest "start the server for live health" row. `Escape` and
the close button dismiss it and return focus.

## 1. Invariants

1. **One fact source.** Rows come from the last `Health` returned by `/api/health`; no
   field is inferred or invented. A missing field hides its row.
2. **One vocabulary.** Reuse the existing dialog, row, tone and announcer patterns and the
   existing `--ok`/`--warn`/`--error` tokens. No new CSS token.
3. **Honest derivation.** The provider error and recovery are shown exactly as the server
   reported them. Offline is labelled, not disguised as healthy.
4. **Read-only.** The dialog does not mutate health, provider or server state.
5. **No standing gate is opened.**

## 2. Design

- `app/pi-durable/src/doctor.ts`: pure `doctorModel(health)` building the status, title
  and section rows, plus the section types.
- `app/pi-durable/src/host.ts`: `#health`, `#doctorTrigger` and `#doctorOpen`,
  `setHealth()`, `openDoctor()`, `closeDoctor()`, `toggleDoctor()`, `renderDoctor()`,
  the `doctor` console command, and `hooks()` entries.
- `app/pi-durable/src/client.ts`: forward the full `Health` on connect; clear it on the
  offline and fallback paths.
- `app/pi-durable/index.html`: `#lab-doctor` dialog, its styles, and a `Doctor` button in
  `#help-docs`.
- Tests: `tests/doctor.test.ts` for the pure model and `tests/doctor.spec.ts` for the E2E
  open, offline warning, Escape close and no page errors.

## 3. Steps

- **T1 — model** `doctorModel()` and row/section types.
- **T2 — host** `setHealth()`, dialog methods, `doctor` command and hooks.
- **T3 — client and markup** forward health, `#lab-doctor`, help button and CSS.
- **T4 — a11y** dialog role, label, focus, Escape and read-only copy.
- **T5 — proof** unit, focused E2E, root and durable guards.

## 4. Verification

- Durable `check:fast`, focused E2E, `a11y` and `first-run` suites.
- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-12-01 (opened):** `Health` is fetched but most fields are discarded by the
  host. A doctor dialog is the honest operator surface for the committed health facts.
- **2026-12-01 (T1 landed):** `doctorModel()` maps the committed `Health` to three
  sections, hides absent fields, shows `providerError.error`/`recovery` verbatim, and marks
  offline as `warn` with one explicit row.
- **2026-12-01 (T2 landed):** `setHealth()`, `openDoctor()`, `closeDoctor()`,
  `toggleDoctor()` and `renderDoctor()`; `doctor` is a console command and `hooks()` exposes
  `openDoctor`, `closeDoctor`, `toggleDoctor`, `doctorOpen`, `doctorStatus` and `doctorRows`.
- **2026-12-01 (T3 landed):** `client.ts` forwards the full `Health` and clears it on the
  offline/fallback paths; `#lab-doctor` and a `Doctor` button in `#help-docs` open the dialog.
- **2026-12-01 (T4 landed):** the dialog is `role="dialog"`, labelled, focusable, closes
  by `Escape` or its button and restores focus to the opener.
- **2026-12-01 (T5 proof):** durable `check:fast` (32 files / 161 tests). Focused E2E
  doctor (2 passed); `a11y` + `first-run` + `context-canvas` + `fractal` (22 passed). Root
  `check`, `test` (229 files / 1542 tests). `check:generated`, `check:paths`,
  `check:plan-status`, `check:survey-coverage`, `check:op-shapes`, `check:labs`,
  `test:exports` and `verify:library` pass. No op-shape digest, URL field or shot group
  changed.

## 6. Closure

T1–T5 implemented with proof. The Doctor dialog shows the committed server, provider and
capability facts, including the provider's error and recovery verbatim, without mutating them.
No new node kind, renderer contract, codec, store, durable fact or CSS token was added.

## 7. Remaining work (queued, not authorised by this plan)

| Item                          | Blocker                                          |
| ----------------------------- | ------------------------------------------------ |
| U4/ O6 study evidence card    | F10 published study and ADR 0008                 |
| O8 plan-drift guard extension | keep `check:plan-status` current; no new trigger |
| §1 remote handoff/sharing     | gated sign-off                                   |
| §4 editable memory            | needs an explicit memory event and host policy   |
| §8 MCP/shell consumer         | needs a real consumer                            |
| §17 localisation              | separate slice; no trigger yet                   |
