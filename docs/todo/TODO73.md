# Handoff: make `spacegraphjs` installable as a git dependency

**Consumer**: `@senars/ui-components` in the `senars12` monorepo.
**Source**: submodule `ui/spacegraphjs7` at `bda24fe40bd3d7cf17184d52d0e8888731aa787d` (`spacegraphjs@9.0.0`).
**Goal**: replace the vendored submodule with `"spacegraphjs": "github:autonull/spacegraphjs7#<sha>"`, so a plain `pnpm install` works in CI without submodules and without a local build step.

**Environment used**: pnpm 10.33.0, Node 26.13.1.

---

## Reproduction

```bash
mkdir /tmp/sgtest && cd /tmp/sgtest
printf '{"name":"sgtest","version":"1.0.0","private":true,"dependencies":{"spacegraphjs":"github:autonull/spacegraphjs7#bda24fe4"}}' > package.json
pnpm install
```

Result:

```
ERR_PNPM_WORKSPACE_PKG_NOT_FOUND  In : "@spacegraphjs/shared@workspace:*" is in the dependencies
but no package named "@spacegraphjs/shared" is present in the workspace

This error happened while installing the dependencies of spacegraphjs@9.0.0
```

Adding an override lets resolution pass:

```json
"pnpm": { "overrides": { "@spacegraphjs/shared": "link:/path/to/spacegraphjs7/packages/shared" } }
```

but the installed package is still unusable:

```
node_modules/spacegraphjs/  ->  LICENSE  package.json  README.md      # no dist/
package.json "main": "./dist/index.js"                                # target does not exist
```

pnpm also reports:

```
WARN  The git-hosted package fetched from ".../bda24fe4..." has to be built
      but the build scripts were ignored.
```

---

## Blocker 1 — `workspace:` protocol in a published dependency

`package.json:329`:

```json
"@spacegraphjs/shared": "workspace:*"
```

The workspace protocol is valid only inside a pnpm workspace. A git tarball is not a workspace, so resolution fails before any build runs.

**Requested change**: replace with a resolvable specifier, for example:

```json
"@spacegraphjs/shared": "file:packages/shared"
```

`packages/shared` is present in the repository tarball, so `file:` resolves from the package root. Alternatively, remove the dependency entirely — the built library does not import it:

```bash
$ grep -oh 'from "@spacegraphjs/' dist/*.js | wc -l
0
```

`dist` inlines `@spacegraphjs/shared`. Keeping it as a runtime dependency is unnecessary.

---

## Blocker 2 — the git tarball contains no `dist`

`package.json:5` and `package.json:195`:

```json
"main": "./dist/index.js",
"files": ["dist", "README.md", "LICENSE"]
```

`dist` is not tracked:

```bash
$ git ls-files dist | wc -l
0
```

`package.json:227` defines only `prepublishOnly`, which pnpm does not run when installing a git dependency:

```json
"prepublishOnly": "pnpm run clean && pnpm run build && pnpm run test"
```

So the tarball ships source, README, and LICENSE, but `main` and `types` point at files that do not exist.

**Requested change**: add a `prepare` script so git installs produce the build output:

```json
"prepare": "pnpm run build:lib"
```

pnpm installs a git dependency's devDependencies before running `prepare`, so `vite` and `tsx` are available. `build:lib` is the correct subset; `build` also builds demos and every workspace package, which is unnecessary for consumers.

If adding `prepare` is not acceptable, commit `dist` to the repository. `dist` is 3.1 MB and changes on every release, so `prepare` is preferred.

---

## Blocker 3 — build scripts are gated in the consumer

pnpm 10 blocks lifecycle scripts by default. Even after blockers 1 and 2 are fixed, the consumer must allow the build:

```yaml
# consumer pnpm-workspace.yaml
allowBuilds:
  spacegraphjs: true
```

This is a consumer-side change and is listed here only so the full install path is documented. No action is required upstream.

---

## Export map gaps

`package.json` declares 37 export subpaths. Two that consumers expect are absent:

| Import | Status |
|---|---|
| `spacegraphjs` | present |
| `spacegraphjs/SpaceGraph` | **absent** |
| `spacegraphjs/plugins/MinimapPlugin` | **absent** |
| `spacegraphjs/plugins` | present |
| `spacegraphjs/plugins/mermaid` | present |

`SpaceGraph` is exported from the root barrel, so `import { SpaceGraph, createSpaceGraph, SimpleGraph } from 'spacegraphjs'` works. Consumers currently import `spacegraphjs/SpaceGraph`, which fails under `exports` enforcement.

**Requested change** (either is sufficient):

1. Document that `SpaceGraph` is available from the root; or
2. Add `"./SpaceGraph"` and `"./plugins/MinimapPlugin"` entries to `exports`.

Option 2 avoids breaking existing consumers. It also allows importing `SpaceGraph` without loading the full root barrel, which matters because the barrel pulls the vision analyzer.

---

## Metadata inconsistency

`src/SpaceGraph.ts:41` exports:

```ts
export const VERSION = '8.5.0';
```

`package.json:3` declares:

```json
"version": "9.0.0"
```

The runtime version constant does not match the package version. Any consumer that logs or gates on `VERSION` will report the wrong value.

**Requested change**: derive the constant from the package metadata, or update it with the release.

---

## Minimal patch

```diff
--- a/package.json
+++ b/package.json
@@ -2,7 +2,7 @@
-    "version": "9.0.0",
+    "version": "9.0.1",
@@
-        "prepublishOnly": "pnpm run clean && pnpm run build && pnpm run test",
+        "prepare": "pnpm run build:lib",
+        "prepublishOnly": "pnpm run clean && pnpm run build && pnpm run test",
@@
-        "@spacegraphjs/shared": "workspace:*",
+        "@spacegraphjs/shared": "file:packages/shared",
```

```diff
--- a/src/SpaceGraph.ts
+++ b/src/SpaceGraph.ts
@@
-export const VERSION = '8.5.0';
+export const VERSION = '9.0.1';
```

---

## Acceptance criteria

Run in a clean directory, with no overrides and no submodule:

```bash
mkdir /tmp/sg-accept && cd /tmp/sg-accept
printf '{"name":"sg-accept","version":"1.0.0","private":true,"dependencies":{"spacegraphjs":"github:autonull/spacegraphjs7#<sha>"}}' > package.json
printf 'allowBuilds:\n  spacegraphjs: true\n' > pnpm-workspace.yaml
pnpm install
```

1. `pnpm install` exits 0 with no `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`.
2. `node_modules/spacegraphjs/dist/index.js` and `dist/index.d.ts` exist.
3. `node -e "import('spacegraphjs').then(m => console.log(typeof m.SpaceGraph, typeof m.createSpaceGraph))"` prints `function function`.
4. `pnpm pack` in the source repo produces a tarball whose `package.json` contains no `workspace:` specifier and whose file list includes `dist/index.js`.
5. `VERSION` equals `package.json` `version`.

---

## Notes

- The consumer currently uses tsconfig path aliases and Vite externalization, not the package `exports` map. Those aliases point at a stale path and will be replaced once the dependency resolves.
- `@spacegraphjs/shared`, `@spacegraphjs/renderer`, `spacegraphjs`, and `spacegraph-zui` are not published to npm (all return 404). A git dependency is the only distribution path without vendoring, which is why blockers 1 and 2 are release-critical.
- Related: `github:autonull/spacegraphjs#main` resolves to `spacegraph-zui@0.1.0`, an earlier generation with an incompatible API (`addNode(nodeInstance)`, `focusOnNode`, `exportGraphToJSON`). It is not a substitute for `spacegraphjs7`.
