import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright';
import { DEMOS, demoByKey, demoEntry, type DemoEntry } from '../app/demo/src/registry.js';
import { bootEntry } from '../test/e2e/demo-harness.js';
// Single replacement for the retired capture_{all,final,from_demo,screenshots}.ts and
// verify_demos.ts scripts. Usage: tsx verification/capture.ts [demo-id | kind:category:id ...]
// Defaults to the smoke hosts (`index`, `catalogue`); `all` captures every non-app
// catalogue entry. Resolution,
// boot flags and stub handling all come from the demo catalogue (docs/demo-system.md):
// modules capture through Showcase (stubs capture their notice panel), apps are skipped
// because they run from their own servers.
const args = process.argv.slice(2);
const port = Number(process.env.SG_CAPTURE_PORT ?? 5188);
const out = resolve(process.env.SG_CAPTURE_DIR ?? 'docs/screenshots/capture');
const resolveEntry = (id: string): DemoEntry | undefined =>
    id.includes(':') ? demoByKey(id) : demoEntry(id);
const entries: readonly DemoEntry[] = args.length
    ? args.flatMap((id) => {
          if (id === 'all') return DEMOS.filter((entry) => !entry.external);
          const entry = resolveEntry(id);
          if (!entry) console.warn(`skip ${id}: no catalogue entry with that id/key`);
          return entry ? [entry] : [];
      })
    : ['index', 'catalogue']
          .map(resolveEntry)
          .filter((entry): entry is DemoEntry => Boolean(entry));
const fileName = (entry: DemoEntry) => entry.path.replace(/\.(html|ts)$/, '.png');
const server = spawn(
    'pnpm',
    [
        'exec',
        'vite',
        '--config',
        'app/demo/vite.config.ts',
        '--port',
        String(port),
        '--strictPort',
        '--bypass-lock',
    ],
    {
        cwd: resolve('.'),
        stdio: 'ignore',
    },
);
async function main() {
    mkdirSync(out, { recursive: true });
    for (let attempt = 0; attempt < 40; attempt++) {
        try {
            const probe = await fetch(`http://localhost:${port}/index.html`);
            if (probe.ok) break;
        } catch {}
        await new Promise((done) => setTimeout(done, 250));
    }
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    for (const entry of entries) {
        if (entry.external) {
            console.warn(`skip ${entry.key}: separate app, run its own dev server (${entry.path})`);
            continue;
        }
        await bootEntry(page, entry, { baseURL: `http://localhost:${port}` });
        await page.waitForTimeout(300);
        const target = resolve(out, fileName(entry));
        mkdirSync(dirname(target), { recursive: true });
        await page.screenshot({ path: target });
        console.log(
            `captured ${entry.key}${entry.status === 'stub' ? ' (stub notice)' : ''}${entry.live ? ' (live)' : ''}`,
        );
    }
    await browser.close();
}
main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => server.kill());
