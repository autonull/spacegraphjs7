# Handoff: make `spacegraphjs` installable as a git dependency

**Consumer**: `@senars/ui-components` in the `senars12` monorepo.
**Source**: this repo (`autonull/spacegraphjs7`, `spacegraphjs@9.0.0`).
**Goal**: `"spacegraphjs": "github:autonull/spacegraphjs7#<sha>"` installs with a plain
`pnpm install`, without submodules and without a manual build.

**Environment used**: pnpm 10.33.0, Node 26.13.1.

---

## Status (verified 2026-12-07)

All acceptance criteria pass against this repo. Verified locally with a `git+file://`
snapshot of the worktree (same fetch/prepare path as the GitHub tarball):

```
mkdir /tmp/sg-accept && cd /tmp/sg-accept
printf '{"name":"sg-accept","version":"1.0.0","private":true,"dependencies":{"spacegraphjs":"git+file:///path/to/spacegraphjs7"}}' > package.json
printf 'allowBuilds:\n  spacegraphjs: true\n' > pnpm-workspace.yaml
pnpm install   # exit 0, no ERR_PNPM_PREPARE_PACKAGE

node -e "import('spacegraphjs').then(m => console.log(typeof m.SpaceGraph, typeof m.createSpaceGraph, m.VERSION))"
# function function 9.0.0
```

1. `pnpm install` exits 0. ✅
2. `node_modules/spacegraphjs/dist/index.js` and `dist/index.d.ts` exist. ✅
3. Import prints `function function 9.0.0`. ✅
4. Root `package.json` contains no `workspace:` specifier (count 0). ✅
5. `spacegraphjs/SpaceGraph` and `spacegraphjs/plugins/MinimapPlugin` resolve. ✅

Runtime `@spacegraphjs/*` imports in `dist`: **0** (the lib build inlines
`@spacegraphjs/shared` and `@spacegraphjs/renderer`).

## How it works

- Root `package.json` has **no** `@spacegraphjs/*` dependencies (only registry deps:
  monaco loader, gsap, mitt, onnxruntime-web, three-mesh-bvh), so consumer resolution
  never touches `workspace:` specifiers. `packages/*/package.json` still use
  `workspace:*`, but those only resolve inside the prepare step's own workspace install.
- `prepare` builds in dependency order before the root library:
  `pnpm --filter @spacegraphjs/renderer build && pnpm --filter @spacegraphjs/shared build && pnpm run build:lib`
  (`shared` imports `renderer`; both `dist/` dirs are untracked build output).
- `"files": ["dist", "README.md", "LICENSE"]` ships the built library.

History: the original failure was `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND` on
`@spacegraphjs/shared@workspace:*` when the root manifest still depended on workspace
packages, then `ERR_PNPM_PREPARE_PACKAGE` because `prepare` ran `build:lib` before the
workspace packages existed. Both are fixed above; this file supersedes the former
TODO75 duplicate handoff.

## Optional hardening (not required by the criteria)

- Convert `packages/*` + `app/*` `workspace:*` specifiers to `file:` relative paths
  (as an earlier fork copy did for root/shared/renderer) **only if** a consumer needs to
  install a sub-package directly from git. Root-install consumers do not need it, and
  the conversion changes local dev linking for every workspace package.

## Notes for the consumer

- `allowBuilds: spacegraphjs: true` is required because pnpm 10 blocks lifecycle
  scripts by default. This is a consumer-side setting.
- Nothing is published to npm: `spacegraphjs`, `spacegraph-zui`,
  `@spacegraphjs/shared`, and `@spacegraphjs/renderer` all return 404. A git
  dependency is the only distribution path without vendoring.
- `github:autonull/spacegraphjs#main` resolves to `spacegraph-zui@0.1.0`, an earlier
  generation with an incompatible API. It is not a substitute for `spacegraphjs7`.
