# Contributing to SpaceGraphJS

Welcome to SpaceGraphJS! We're thrilled that you want to contribute to the first self-building UI framework. This guide
provides an overview of our architecture, workflows, and the Vision-Closed Dev Loop.

## 🌟 The Vision-Closed Dev Loop

Before contributing, it's vital to understand the **Vision-Closed** development paradigm. In traditional UI development,
developers write code, check the browser, adjust logic, and repeat.

In SpaceGraphJS, **the AI builds with you**.

When you boot the local dev server (`pnpm run dev`), the `VisionManager` automatically layers on top of your graph. The
manager continuously feeds screenshots of the DOM to ONNX machine-learning models (like LQ-Net for layout, ODN for
overlap, etc.). When a visual regression is detected—such as poorly contrasted text or overlapping nodes—the AI
generates semantic DOM patches automatically.

**As a contributor**, your goal is to _extend_ the graph rendering engine and _trust_ the AI to verify visual
invariants.

## 🛠 Local Setup

To start contributing, set up your standard NodeJS environment.

1. **Fork & Clone**

    ```bash
    git clone https://github.com/autonull/spacegraphjs.git
    cd spacegraphjs
    ```

2. **Install Dependencies**

    ```bash
    pnpm install
    ```

3. **Run the Interactive Examples**
    ```bash
    pnpm run dev:demo
    ```
    Navigate to `http://localhost:5173/` for the gallery, `/showcase.html` for programmatic demos,
    and the standalone pages under `/html/` for individual features.

## 🎪 Demos

The demo catalogue (`app/demo/src/registry.ts`) is generated from the demo folder tree plus
`app/demo/src/demo-meta.ts` — never edit it by hand. After adding or removing a demo file,
regenerate and format it, then run the guard:

```bash
pnpm exec tsx script/generate-demo-registry.ts
pnpm exec prettier --write app/demo/src/registry.ts
pnpm run check:demos
```

`docs/demo-system.md` describes the catalogue, the boot/capture harness and the capture
collections; start there before adding a demo-adjacent surface.

## 🏗 Project Architecture

The workspace is split into core rendering and CLI tooling:

- `src/`: Core framework
    - `src/core/`: The `SpaceGraph` engine, camera controllers, and event dispatchers.
    - `src/nodes/`: Available 3D UI objects (`ShapeNode`, `TextMeshNode`, `IFrameNode`).
    - `src/edges/`: Linking behaviors (`DottedEdge`, `DynamicThicknessEdge`).
    - `src/plugins/`: Auto-layouts, Physics algorithms, and the `VisionOverlayPlugin`.
    - `src/quality/`: the published quality floor and the `spacegraphVision` / `visionAssert` helpers.
    - `src/vision/`: analyzers, the vision loop, the browser test helper and the ML analyzer.
- `packages/`: Additional workspaces
    - `packages/cli/`: `sg fix` CLI tool for reviewing vision-generated patches.
    - `packages/create-spacegraph/`: `sg6 create` scaffolding tool.
- `app/demo/html/`: standalone HTML pages served by `pnpm run dev:demo`.

## ✅ Pull Request Process

We maintain high quality standards. Before opening a PR, ensure you have:

1. **Written specific types** for any new payloads or options interfaces.
2. **Added unit tests**.
    - If adding rendering logic, update `test/spacegraph.test.ts`.
    - If adding visual layout logic, add a focused invariant test using `visionAssert` from `spacegraphjs/quality`.
3. **Run CI checks locally**.

    ```bash
    pnpm run lint
    pnpm run format:check
    pnpm run test
    pnpm run vision
    ```

    `lint` runs against TypeScript 6: `typescript-eslint` throws on load under
    TypeScript 7 (`does not support TS 7.0`, upstream typescript-eslint#10940), so
    the root `typescript` devDependency is pinned to 6.x — the side-by-side setup
    the TypeScript 7 announcement recommends — until typescript-eslint supports
    TS 7. Typecheck (`pnpm run check`) is the stronger gate either way; bump
    `typescript` back to 7.x when upstream ships support. (Still blocked at
    typescript-eslint 8.74: its peer range is `typescript <6.1.0`.)

### Component props convention

Export props as `export type <Component>Props = { … }` (not `interface`), name the icon
prop `Icon` and the i18n prop `i18n`, and keep optional props absent rather than
`undefined`-valued — the repo compiles under `exactOptionalPropertyTypes`, so pass
optionals with conditional spreads (`...(x !== undefined ? { x } : {})`). Legacy
`controls/*` wrappers keep their `Omit<ComponentProps<…>>` shape until migrated.

#### Detailed convention

**Type declaration**
- Use `export type <Component>Props = { ... }` (not `interface`) for all new component props
- Name the type `<ComponentName>Props` matching the component export

**Icon prop**
- Name: `Icon` (capital I)
- Type: `IconComponent` from `@spacegraphjs/shared/icons`
- Optional by default: `Icon?: IconComponent`
- Required only when the component cannot function without a custom icon renderer
- Default fallback: use `createIconRenderer()` inside the component

**i18n prop**
- Name: `i18n` (lowercase)
- Type: `I18n` from `@spacegraphjs/shared/i18n`
- Prefer passing the full `I18n` object over destructured `t`/`plural`
- Optional when a sensible no-op default exists: `i18n?: I18n` with `passthroughI18n` fallback
- For leaf components that only need `t`/`plural`, destructured is acceptable

**Optional props & exactOptionalPropertyTypes**
- Declare optional props with `?` (e.g., `disabled?: boolean`)
- When spreading optional props to child components, use conditional spreads:
  ```ts
  {...(props.Icon !== undefined ? { Icon: props.Icon } : {})}
  ```
- Do not pass `undefined` explicitly — it violates `exactOptionalPropertyTypes`

**Popover prop (when applicable)**
- Name: `Popover`
- Type: `PopoverComponent` from `@spacegraphjs/shared/popover`
- Optional: `Popover?: PopoverComponent`
- Default fallback: use `DefaultPopover` inside the component

**Children prop**
- When a component accepts arbitrary children, use `children: JSX.Element` (not `children?: JSX.Element[]`)
- For multiple named slots, prefer explicit props over `children`

**Event handler naming**
- Use `on<Event>` pattern: `onClick`, `onChange`, `onClose`, `onSelect`
- Callbacks receive only the data needed, not the full event object

4. **Tested the build output**
    ```bash
    pnpm run build
    ```

After submitting a PR, wait for the GitHub Actions to complete. If the `Playwright Vision Tests` fail, it means your
pull request introduced a visual defect (e.g. contrast failure) globally!

## 🚀 Good First Issues

If you are new to the project, the easiest way to start contributing is by adding or improving **Nodes**. Nodes are
self-contained rendering primitives that extend `DOMNode` or `Node`.

1. **Check the [
   `good-first-issue` label](https://github.com/autonull/spacegraphjs/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)**
   on GitHub.
2. **Add a new Node type:** Look at simple implementations like [
   `src/nodes/ShapeNode.ts`](https://github.com/autonull/spacegraphjs/blob/main/src/nodes/ShapeNode.ts) or [
   `src/nodes/ImageNode.ts`](https://github.com/autonull/spacegraphjs/blob/main/src/nodes/ImageNode.ts). You can build
   new nodes (e.g., `CodeSnippetNode`, `BadgeNode`) by extending `DOMNode` and registering them in `PluginManager`.
3. **Enhance existing Nodes:** Help us add more configuration options to complex nodes like [
   `src/nodes/ChartNode.ts`](https://github.com/autonull/spacegraphjs/blob/main/src/nodes/ChartNode.ts) or [
   `src/nodes/GlobeNode.ts`](https://github.com/autonull/spacegraphjs/blob/main/src/nodes/GlobeNode.ts).

## 🧠 Training ONNX Vision Models

SpaceGraphJS relies on localized ONNX models to evaluate UI quality (Layout, Contrast, Overlap). If you are interested
in ML/AI contributions, you can help improve our heuristics:

1. **Prerequisites:** You need Python 3 installed.
2. **Install ML dependencies:**
    ```bash
    pip install numpy scikit-learn skl2onnx
    ```
3. **Modify Training Data:** Open `train_vision_models.py`. You can adjust the synthetic data generation logic (e.g.,
   inside `train_tla()` for Text Legibility or `train_odn()` for Overlap Detection) to better represent complex edge
   cases.
4. **Train and Export:**
    ```bash
    python3 train_vision_models.py
    ```
    This will output new `.onnx` files into the `public/` directory.
5. **Test locally:** Run `pnpm run test:vision` to see if your new weights improve the Playwright assertions.

## 🐞 Reporting Bugs

When reporting an issue, please answer the following:

1. Did the Vision API pick up the bug as poor telemetry? (e.g., was the Layout Score < 80?)
2. Does it replicate in a fresh `sg6 create` template?
3. Include your browser console output if available.

---

> **Built with ❤️ for a visible, comprehensible, open future. Stop describing. Start specifying.**
