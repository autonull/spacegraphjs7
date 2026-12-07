import type { FullConfig } from '@playwright/test';

/**
 * Cold-start warmup for the demo configs (WS-H2): the first combined Playwright run after a
 * server/config change used to fail while Vite dep-optimized the `@src/index.ts` graph on
 * first hits (solo reruns pass). Fetching the entry pages and their module scripts before
 * any test pays that cost once, in one place. Scoped to the demo configs on purpose — the
 * root unit/e2e defaults keep their plain boot.
 */

const DEFAULT_PATHS = ['/', '/html/core/scenario.html'];

async function fetchUntilOk(url: string, attempts = 40): Promise<void> {
    for (let attempt = 0; attempt < attempts; attempt++) {
        try {
            const response = await fetch(url);
            if (response.ok) return;
        } catch {
            // Server still starting; retry below.
        }
        await new Promise((done) => setTimeout(done, 500));
    }
    // Best-effort: a warmup miss must never fail the run it exists to protect.
    console.warn(`playwright-warmup: ${url} never returned 200; continuing cold`);
}

export default async function warmup(config: FullConfig): Promise<void> {
    const baseURL =
        config.use?.baseURL ?? config.projects[0]?.use?.baseURL ?? 'http://localhost:5173';
    const paths = (process.env.SG_WARMUP_PATHS ?? DEFAULT_PATHS.join(','))
        .split(',')
        .map((path) => path.trim())
        .filter(Boolean);
    for (const path of paths) {
        const url = new URL(path, baseURL).toString();
        await fetchUntilOk(url);
        const html = await (await fetch(url)).text();
        const scripts = [
            ...html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g),
            ...html.matchAll(/<script[^>]+src="([^"]+)"[^>]+type="module"/g),
        ].map((match) => new URL(match[1].replaceAll('&amp;', '&'), url).toString());
        for (const script of scripts) await fetchUntilOk(script);
    }
}
