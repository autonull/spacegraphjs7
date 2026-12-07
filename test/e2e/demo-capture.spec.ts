import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CATEGORIES, DEMOS, demoEntry, demoPath } from '../../app/demo/src/registry.js';
import {
    boot,
    EXPECTED_ERRORS,
    htmlDemos,
    isExpectedError,
    settle,
    VIEWPORT,
} from './demo-harness.js';
import type { ReportEntry, ReportGroup } from './demo-harness.js';

// Full-scope demo capture. Discovery comes from the demo registry (one source of truth for the
// folder tree) plus __sgDemo.api.demo capabilities() at runtime. SG_DEMO_CAPTURES_DIR moves output;
// SG_DEMO_CAPTURES_FILTER limits ids for fast iteration.

const OUT = process.env.SG_DEMO_CAPTURES_DIR ?? resolve('docs/screenshots/demo-capture');
const FILTER = process.env.SG_DEMO_CAPTURES_FILTER ?? '';
const TIMEOUT = 600_000;

const showcaseDemos = DEMOS.filter((entry) => entry.kind === 'module');

const selected = (id: string) => id.toLowerCase().includes(FILTER.toLowerCase());
// A targeted capture legitimately produces zero entries in the other two surfaces. Full runs still
// assert coverage; filtered iterations stay fast instead of failing on an empty subset.
const expectCoverage = (entries: readonly unknown[]) => {
    if (!FILTER) expect(entries.length).toBeGreaterThan(0);
};
const categoryOf = (id: string) => CATEGORIES[demoEntry(id)?.category ?? 'core'];

type DemoApi = {
    capabilities(): string[];
    run(id: string): void;
    evidence(): string[];
    view(): string;
    setView(view: string): void;
};

async function resetHost(page: Page) {
    await page.evaluate(() => {
        document.querySelector<HTMLElement>('[data-depth="flat"]')?.click();
        document.querySelector<HTMLElement>('#renderer-spacegraph')?.click();
        document.querySelector<HTMLElement>('#theme-dark')?.click();
        for (const id of ['overlay-close', 'diff-close']) {
            const button = document.getElementById(id) as HTMLElement | null;
            if (button?.offsetParent) button.click();
        }
    });
    const view = await page.evaluate(() =>
        (window as unknown as { __sgDemo: { api: { demo: DemoApi } } }).__sgDemo.api.demo.view(),
    );
    if (view !== 'ribbon')
        await page.evaluate(() =>
            (
                window as unknown as { __sgDemo: { api: { demo: DemoApi } } }
            ).__sgDemo.api.demo.setView('ribbon'),
        );
}

function tracker(page: Page) {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
    });
    return {
        clear: () => (errors.length = 0),
        errors: () => errors.filter((error) => !isExpectedError(error, EXPECTED_ERRORS.capture)),
    };
}

async function capture(entry: Omit<ReportEntry, 'bytes' | 'errors'>, errors: string[], page: Page) {
    const frame = await page.screenshot();
    mkdirSync(dirname(resolve(OUT, entry.file)), { recursive: true });
    writeFileSync(resolve(OUT, entry.file), frame);
    return { ...entry, bytes: frame.length, errors };
}

async function heading(page: Page) {
    return page.evaluate(() => {
        const element = document.querySelector<HTMLElement>('h1, h2, #demo-title');
        return (element?.textContent ?? document.title).trim().slice(0, 160);
    });
}

async function attempt<T>(work: () => Promise<T>): Promise<{ value?: T; error?: string }> {
    try {
        return { value: await work() };
    } catch (error) {
        return { error: error instanceof Error ? error.message.split('\n')[0] : String(error) };
    }
}

test.describe('full-scope demo capture', () => {
    test('captures every standalone HTML demo', async ({ context }) => {
        test.setTimeout(TIMEOUT);
        mkdirSync(resolve(OUT, 'html'), { recursive: true });
        const entries: ReportEntry[] = [];
        for (const demo of htmlDemos.filter((entry) => selected(entry.id))) {
            const id = demo.id;
            const started = Date.now();
            // One page per demo releases each WebGL context; a single long-lived page exhausts the
            // browser's live-context budget near the end of the full HTML sequence.
            const demoPage = await context.newPage();
            const errors = tracker(demoPage);
            const result = await attempt(async () => {
                await boot(demoPage, demoPath(id));
                // Folded in from the retired root screenshots spec: the delta demo
                // starts at its smallest state, so capture the layer switch mid-flight.
                if (id === 'delta-animation') {
                    await demoPage.getByRole('button', { name: 'Switch layer' }).click();
                    await demoPage.evaluate(() =>
                        (
                            window as unknown as {
                                __sgDemo?: { api: Record<string, { draw(t: number): void }> };
                                deltaDemo?: { draw(t: number): void };
                            }
                        ).__sgDemo?.api?.deltaDemo?.draw?.(0.5),
                    );
                }
                await settle(demoPage);
                return {
                    title: await heading(demoPage),
                    description: `${categoryOf(id)} · ${demoPath(id)} — ${await demoPage.title()}`,
                };
            });
            const failure = result.error ? [result.error] : [];
            const entry = await capture(
                {
                    id,
                    title: result.value?.title ?? id,
                    description: result.value?.description ?? categoryOf(id),
                    file: demo.path.replace(/\.html$/, '.png'),
                    ms: Date.now() - started,
                },
                [...failure, ...errors.errors()],
                demoPage,
            );
            // A screenshot should show what a demo is for; a near-empty PNG is a blank page.
            expect(entry.bytes, `${id}: screenshot bytes`).toBeGreaterThan(1024);
            entries.push(entry);
            await demoPage.close();
        }
        const group: ReportGroup = {
            id: 'html',
            title: 'Standalone HTML demos',
            summary:
                'Every capability demo under app/demo/*.html, loaded from the same Vite server CI uses. Runner and documentation pages are covered on their own surfaces below.',
            entries,
        };
        writeFileSync(resolve(OUT, 'html.json'), JSON.stringify(group, null, 2));
        expectCoverage(entries);
    });

    test('captures every showcase demo', async ({ page }) => {
        test.setTimeout(TIMEOUT);
        mkdirSync(resolve(OUT, 'showcase'), { recursive: true });
        const errors = tracker(page);
        const entries: ReportEntry[] = [];
        for (const demo of showcaseDemos.filter((entry) => selected(entry.id))) {
            const id = demo.id;
            const started = Date.now();
            errors.clear();
            const result = await attempt(async () => {
                await page.setViewportSize(VIEWPORT);
                await page.goto(`/showcase.html?demo=${id}`, { waitUntil: 'domcontentloaded' });
                await page.waitForFunction(
                    () => (window as { __DEMO_READY?: boolean }).__DEMO_READY === true,
                    undefined,
                    { timeout: 10_000 },
                );
                await page.evaluate(() => document.fonts.ready);
                await settle(page);
                await page.waitForTimeout(250);
                return (await heading(page)) || id;
            });
            entries.push(
                await capture(
                    {
                        id,
                        title: result.value ?? id,
                        description: `${categoryOf(id)} · ${demoEntry(id)?.path ?? id} via showcase.html`,
                        file: demo.path.replace(/\.ts$/, '.png'),
                        ms: Date.now() - started,
                    },
                    [...(result.error ? [result.error] : []), ...errors.errors()],
                    page,
                ),
            );
        }
        const group: ReportGroup = {
            id: 'showcase',
            title: 'Showcase demo modules',
            summary:
                'All demos/*.ts modules through showcase.html — WebGL meshes, cameras, physics, HTML nodes, widgets, plugins and interactions.',
            entries,
        };
        writeFileSync(resolve(OUT, 'showcase.json'), JSON.stringify(group, null, 2));
        expectCoverage(entries);
    });

    test('captures every main-app capability', async ({ page }) => {
        test.setTimeout(TIMEOUT);
        mkdirSync(resolve(OUT, 'capabilities'), { recursive: true });
        const errors = tracker(page);
        await page.setViewportSize(VIEWPORT);
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
        const capabilities = await page.evaluate(() =>
            (
                window as unknown as { __sgDemo: { api: { demo: DemoApi } } }
            ).__sgDemo.api.demo.capabilities(),
        );
        const entries: ReportEntry[] = [];
        for (const id of capabilities.filter(selected)) {
            const started = Date.now();
            errors.clear();
            const result = await attempt(async () => {
                await resetHost(page);
                await page.evaluate((capability) => {
                    (
                        window as unknown as { __sgDemo: { api: { demo: DemoApi } } }
                    ).__sgDemo.api.demo.run(capability);
                }, id);
                await expect(page.locator('.evidence-line').first()).toBeVisible({
                    timeout: 5_000,
                });
                await settle(page);
                return page.evaluate(() =>
                    (
                        window as unknown as { __sgDemo: { api: { demo: DemoApi } } }
                    ).__sgDemo.api.demo.evidence(),
                );
            });
            const evidence = result.value ?? [];
            entries.push(
                await capture(
                    {
                        id,
                        title:
                            (
                                await page.locator(`[data-capability="${id}"]`).textContent()
                            )?.trim() || id,
                        description: evidence[0] ?? `Capability: ${id}`,
                        file: `capabilities/${id}.png`,
                        ms: Date.now() - started,
                        evidence,
                    },
                    [...(result.error ? [result.error] : []), ...errors.errors()],
                    page,
                ),
            );
        }
        const group: ReportGroup = {
            id: 'capabilities',
            title: 'Main-app capabilities',
            summary:
                'Every capability on index.html, run through __sgDemo.api.demo with its evidence lines rendered beside the graph.',
            entries,
        };
        writeFileSync(resolve(OUT, 'capabilities.json'), JSON.stringify(group, null, 2));
        expectCoverage(entries);
    });
});
