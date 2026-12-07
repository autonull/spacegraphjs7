// The one demo window protocol: every standalone demo page publishes `window.__sgDemo`
// ({ ready, entry, sg, api }) and tests/capture read only that shape. Standalone pages load
// this module for the skeleton + ready flip (the catalogue's `ready: '__ready'` flag, kept
// as a legacy alias during transition); TS hosts import the helpers below. Creation is
// create-or-get so publisher/boot load order never matters.
//
// Fires `ready` on window load (after deferred module scripts and assets), so capture
// scripts can wait for a real boot instead of guessing with sleeps. Pages that publish
// their own __ready earlier (scopes, hardening) keep theirs — setting it again is harmless.

export interface SgDemo {
    ready: boolean;
    entry?: string;
    sg?: unknown;
    api: Record<string, unknown>;
    error?: string;
}

declare global {
    interface Window {
        __sgDemo: SgDemo;
        __ready?: boolean;
    }
}

/** The page's `__sgDemo` surface, created on first use. */
export function sgDemo(): SgDemo {
    return (window.__sgDemo ??= { ready: false, api: {} });
}

/** Publish a named test/debug surface at `__sgDemo.api[name]`. */
export function publishApi(name: string, api: unknown): void {
    sgDemo().api[name] = api;
}

/** Mark the demo ready (also flips the legacy `__ready` alias). */
export function markSgDemoReady(): void {
    sgDemo().ready = true;
    window.__ready = true;
}

const mark = () => markSgDemoReady();
if (document.readyState === 'complete') mark();
else window.addEventListener('load', mark, { once: true });
