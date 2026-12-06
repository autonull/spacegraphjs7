# TODO57 — Light-theme contrast parity

> Status: closed (2026-12-01) — the next UI/UX increment after `TODO56.md` (complete).
> The Durable stylesheet still hard-codes dark role accents (`#7aa2f7`, `#7ec87e`,
> `#6cc7d4`, `#d1a45a`, `#b48ead`, `#e06c75`), dark badge borders (`#40563c`,
> `#655130`, `#663a35`) and dark primary text (`#241a0d`). On the light theme those
> pairs measure 1.8–3.0:1 for the role accents and 3.29:1 for the primary action,
> below the 4.5:1 text threshold. This slice maps every role accent and grow-chip
> kind to an existing semantic token, derives the badge border from `currentColor`
> and `--line`, and paints primary-action text with `--bg`. No new node kind,
> renderer contract, codec field, command grammar, store, durable fact or CSS token
> role is added. Q5–Q8, U3–U5, C5/C6 and F4–F11 keep their gates.

## 0. Outcome

`?theme=light` role accents, grow chips, primary actions and badge borders come from
the existing semantic tokens:

- **Role accents** — user/approval → `--selection`, assistant → `--ok`,
  system/state → `--muted`, action → `--accent`, boundary → `--warn`,
  failed → `--error`.
- **Primary text** — `#prompt-submit` and `.action.primary` use `--bg` on the
  accent fill; the light pair reaches 4.89:1 and the dark pair 7.55:1.
- **Badge border** — `color-mix(in srgb, currentColor 40%, var(--line))`; the
  legacy dark borders disappear in both themes.

Labels, geometry, commands, state and durable facts are unchanged. Absent the light
theme the legacy look is preserved except for the small hue shifts the token
mapping gives the dark accents.

## 1. Invariants

1. **One vocabulary.** Reuse `--selection`, `--ok`, `--muted`, `--accent`,
   `--warn`, `--error`, `--bg` and `--line`; no new token role, no second palette
   and no parallel theme block.
2. **Honest tone.** A role keeps its semantic family: user/approval are selection,
   assistant is ok, system/state are muted, action is accent, boundary is warn and
   failure is error.
3. **No behavioural change.** Only colour sources change; text, labels, geometry,
   commands, stores and durable facts stay the same.
4. **No standing gate is opened.**

## 2. Design

- `app/pi-durable/index.html`:
    - terminal role/kind accents and grow-chip kinds use the six semantic tokens;
    - `#prompt-submit` and `.action.primary` use `color: var(--bg)`;
    - the three dark badge borders collapse into one
      `color-mix(in srgb, currentColor 40%, var(--line))` rule.
- `app/pi-durable/tests/light-theme.spec.ts`: computed-style and contrast proof
  for the light and dark themes.
- No production TypeScript, generated API, codec, durable fact or shot-group change.

### 2.1 Deliberate non-goals

- No new `--role-*` tokens. The existing semantic tokens are sufficient and keep
  the theme surface fixed.
- No custom light-theme hue block. A per-theme override would duplicate every role
  selector and leave the dark literals in place.
- No `app/pi` change. The Pi Agent palette is a separate stylesheet and a separate
  slice.
- No screenshot regeneration. The captures are opt-in fixtures; this slice does not
  add a shot group.

## 3. Steps

- **T1 — role accents:** terminal role/kind accents and grow-chip kinds map to the
  six semantic tokens.
- **T2 — primary and badges:** primary text uses `--bg`; one badge-border mix
  replaces the three dark literals.
- **T3 — proof:** light and dark computed-style plus 4.5:1 contrast checks.
- **T4 — standing guards:** durable `check:fast`, focused E2E and the root gates.

## 4. Verification

- Durable `check:fast`, focused `tests/light-theme.spec.ts`.
- `a11y`, `first-run`, `doctor` and `surface` E2E suites.
- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports` and
  `verify:library`.
- No op-shape digest, URL field, generated API entry or shot group changes.

## 5. Progress

- **2026-12-01 (opened):** D9's light-theme leak and S4's remaining chrome half
  are the honest next increment; the contrast failure is measurable in the current
  stylesheet.
- **2026-12-01 (T1 landed):** terminal role/kind accents and grow-chip kinds now
  use `--selection`, `--ok`, `--muted`, `--accent`, `--warn` and `--error`; the
  hard-coded role literals are gone. System and state share `--muted`; user and
  approval share `--selection`.
- **2026-12-01 (T2 landed):** `#prompt-submit` and `.action.primary` use
  `color: var(--bg)`; the three dark badge borders became one
  `color-mix(in srgb, currentColor 40%, var(--line))` rule. No hex colour remains
  outside the two theme token blocks.
- **2026-12-01 (T3 landed):** `tests/light-theme.spec.ts` proves the role and chip
  mapping, primary contrast and the absent legacy borders in light and dark themes
  (2 passed). The light primary pair is 4.89:1 and the dark pair 7.55:1.
- **2026-12-01 (T4 proof):** durable `check:fast` (32 files / 162 tests); the new
  focused spec (2 passed); `a11y` + `first-run` + `doctor` + `surface` + `grow`
  (28 passed). Root `check`, root `test` (230 files / 1547 tests),
  `check:generated`, `check:paths`, `check:plan-status`, `check:survey-coverage`,
  `check:op-shapes`, `check:labs`, `test:exports` and `verify:library` pass. No
  op-shape digest, URL field, generated API entry or shot group changed.

## 6. Closure

T1–T4 are implemented with the proof above. The light theme now derives every
role accent, grow-chip kind, primary text and badge border from the existing
semantic tokens; the measured pairs reach 4.5:1 in both themes. No renderer
contract, codec, store, durable fact, command grammar or new CSS token role was
added.

## 7. Remaining work (queued, not authorised by this plan)

| Item                        | Blocker                                                                |
| --------------------------- | ---------------------------------------------------------------------- |
| U4 / O6 study evidence card | F10 published study and ADR 0008                                       |
| §1 remote handoff/sharing   | gated sign-off                                                         |
| §4 editable memory          | needs an explicit memory event and host policy                         |
| §8 MCP/shell consumer       | needs a real consumer                                                  |
| Localised copy              | needs a real translation source; the locale slice formats numbers only |
| Pi Agent role palette       | separate stylesheet; no trigger                                        |
| Distinct gate token         | would add a token role; user and approval share `--selection`          |
| Dark console captures       | opt-in fixtures; recapture when the shot pipeline next runs            |
