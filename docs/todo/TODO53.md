# TODO53 — Unify artifact producerKind across domains

> Status: **closed** (2026-12-07). Kernel default `producerKind ?? 'produces'`
> (`packages/kernel/src/domain.ts:176`); filesystem/workflow/agent suites green
> (18/18, 18/18, 35/35). Note: the kernel package's own suite has one pre-existing
> failure at HEAD (`collapse.test.ts` activeTurn) unrelated to this slice.

> Opened (2026-11-30) — from `TODO23.md` §14.3 C1. The kernel provides a shared
> `createArtifactOps()` used by filesystem, workflow, and agent mappers. Filesystem explicitly
> passes `producerKind: 'produces'`; workflow and agent rely on the default `'writes'`. This
> slice standardizes the terminology. No new node kind, renderer contract, codec field, command,
> store, durable fact, CSS token or visual default is added. Q5–Q7, U3–U5, C5/C6 and F4–F11 keep
> their gates.

## 0. Outcome

All three domain mappers use a consistent producer edge kind for artifacts. The kernel default
is updated to `'produces'` (more accurate semantically: an artifact is produced by its creator),
and all call sites are made explicit.

## 1. Invariants

1. **One shared utility.** `createArtifactOps()` in `packages/kernel/src/domain.ts` remains the
   single artifact op builder.
2. **Consistent vocabulary.** All domains use `'produces'` for the producer→artifact edge.
3. **No behavior change.** The edge kind is a label only; no consumer depends on the specific
   string value.
4. **No standing gate is opened.**

## 2. Design

- `packages/kernel/src/domain.ts`: change default `producerKind` from `'writes'` to `'produces'`
  in `createArtifactOps()`.
- `packages/domain/filesystem/src/mapping.ts`: remove explicit `producerKind: 'produces'` (now
  default).
- `packages/domain/workflow/src/mapping.ts`: no change needed (will inherit new default).
- `packages/domain/agent/src/mapping.ts`: no change needed (will inherit new default).
- Tests: existing domain mapper tests cover artifact creation.

## 3. Steps

- **T1 — kernel default** change in `createArtifactOps()`.
- **T2 — filesystem cleanup** remove now-redundant explicit parameter.
- **T3 — proof:** domain package tests, root check/test, verify:library.

## 4. Verification

- Root `check`, `test`, `check:generated`, `check:paths`, `check:plan-status`,
  `check:survey-coverage`, `check:op-shapes`, `check:labs`, `test:exports`, `verify:library`.
- Domain package tests (`packages/domain/*/test`).
- No op-shape digest, URL field or shot group changes.

## 5. Progress

- **2026-11-30 (opened):** three domain mappers call shared `createArtifactOps()`; filesystem
  passes explicit `producerKind: 'produces'`, others use default `'writes'`. Kernel default
  should be `'produces'` for consistency. No code changed in this pass.
- **2026-11-30 (T1 landed):** kernel `createArtifactOps()` default changed from `'writes'` to
  `'produces'`.
- **2026-11-30 (T2 landed):** filesystem mapping removed now-redundant explicit `producerKind`.
- **2026-11-30 (T3 fix):** agent selectors updated `TRACE_KINDS` from `'writes'` to `'produces'`
  for `why`, `downstream`, `related` traversals; app/pi pipeline test updated.
- **2026-11-30 (T4 proof):** Root `check`, `test` (227/1532), `verify:library` all pass.
  `check:op-shapes` updated workflow digest. `check:generated` updated source-api.json.
  No URL field or shot group changes.

## 6. Closure

T1–T4 are implemented with the proof above. All three domain mappers now consistently use
`'produces'` for the producer→artifact edge; kernel default updated, filesystem explicit
parameter removed, agent traversals aligned. No new renderer contract, codec, store, command
or visual default was added.
