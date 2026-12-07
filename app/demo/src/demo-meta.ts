// The demo metamodel's hand-kept half. `script/generate-demo-registry.ts` walks the folder tree
// (every HTML page, every module demo, the hosts, the sibling apps) and joins this overlay by
// path to emit `registry.ts`. Defaults live in the generator; this file records only the facts a
// folder walk cannot know:
//
// - `status: 'stub'` — the entry is listed in menus but is not implemented yet. Every surface
//   (showcase menu, capability gallery, labs index, learn table) renders the stub reason instead
//   of a blank canvas, and `check:demos` requires a reason.
// - `tune: true` — the aesthetic-tuning loop (`scripts/tune.ts`) targets this entry.
// - `ready` — the window flag the entry sets when its first frame is ready, for capture scripts.
//   Defaults by kind: hosts `__ready`, module demos `__DEMO_READY` (set by showcase.html),
//   HTML pages `dom` (no flag; wait for DOMContentLoaded plus a settle frame).
//
// Keyed by the path the generator emits (relative to `app/demo/`; apps use their repo path).

export type DemoStatus = 'implemented' | 'stub';

export type DemoReady = '__ready' | '__DEMO_READY' | 'dom';

export interface DemoMeta {
    /** Menu title override; defaults to the page <title> (brand suffix stripped) or the prettified id. */
    readonly title?: string;
    readonly status?: DemoStatus;
    /** Why the entry is a stub; required when `status` is `'stub'`. Shown in every menu. */
    readonly reason?: string;
    readonly ready?: DemoReady;
    readonly tune?: boolean;
    /** Keep a pixel baseline for this entry (the smoke set); geometry is unit-tested instead. */
    readonly smoke?: boolean;
    /**
     * Override the generator's source scan for `live` (animated or nondeterministic source:
     * `Math.random`, `Date.now`, `requestAnimationFrame`). Set only when the scan misses —
     * e.g. a demo whose library-side physics animates without any of those literals.
     */
    readonly live?: boolean;
}

export const DEMO_META: Readonly<Record<string, DemoMeta>> = {
    // Hosts that publish the boot flag themselves.
    'index.html': { ready: '__ready', tune: true, smoke: true },
    'catalogue.html': { ready: '__ready', smoke: true },
    'explorer.html': { ready: '__ready', tune: true },
    // live: the default module (system-architecture) animates; the scan reads showcase.html only.
    'showcase.html': {
        ready: '__DEMO_READY',
        tune: true,
        title: 'Showcase — module demos',
        live: true,
    },
    'html/interaction/scopes.html': { ready: '__ready' },
    'html/smoke/hardening.html': { ready: '__ready' },

    // Aesthetic-tuning targets (was a hand list in demo-capture.config.ts).
    'html/core/source-graph.html': { tune: true },
    'html/interaction/window-desktop.html': { tune: true },
    'html/layout/layouts.html': { tune: true },
    'html/layout/graph-ide.html': { tune: true },
    // live: HUD animates on the library clock; no scan literals in the page source.
    'html/rendering/complex-hud-layout.html': { live: true },

    // The library has no particle node type; both demos spec fictional
    // ParticleNode/ParticleSystemNode types and cannot load until one exists.
    'demos/rendering/particle-flow.ts': {
        status: 'stub',
        reason: 'no particle node type in the library yet',
    },
    'demos/rendering/webgl-particle-system.ts': {
        status: 'stub',
        reason: 'no particle system node type in the library yet',
    },
};
