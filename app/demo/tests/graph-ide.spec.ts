import { expect, test } from '@playwright/test';
import { bootEntry } from '../../../test/e2e/demo-harness.js';
import { demoEntry } from '../src/registry';

type GraphIdeProbe = {
    ready: boolean;
    surface: () => string;
    setSurface: (value: string) => string;
    files: () => { id: string; label: string; path: string; change?: string }[];
    changes: () => { id: string; path: string; producers: string[] }[];
    dependencies: () => Record<string, string[]>;
    features: () => string[];
    nodes: () => string[];
    instruments: () => number;
    selected: () => string;
    selectFile: (id: string) => void;
    sensorySupport: () => boolean;
    register: () => void;
    unregister: () => void;
    events: () => string[];
};

test.describe('Graph IDE reference host', () => {
    test('shows filesystem panels and gates the console sensory adapter', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await bootEntry(page, demoEntry('graph-ide')!);
        await page.waitForFunction(
            () =>
                (window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }).__sgDemo
                    .api.graphIde?.ready === true,
            {
                timeout: 20_000,
            },
        );

        const files = await page.evaluate(() =>
            (
                window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
            ).__sgDemo.api.graphIde.files(),
        );
        const changes = await page.evaluate(() =>
            (
                window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
            ).__sgDemo.api.graphIde.changes(),
        );
        const nodes = await page.evaluate(() =>
            (
                window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
            ).__sgDemo.api.graphIde.nodes(),
        );
        expect(files.map((file) => file.path)).toEqual(['src/auth/session.ts']);
        expect(files[0].change).toBeTruthy();
        expect(changes[0].producers).toEqual(['refresh']);
        expect(nodes.length).toBeGreaterThan(3);

        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.features(),
            ),
        ).toEqual(['trails']);
        await expect(page.locator('#diff')).toContainText('dependency trail overlay: on');
        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.setSurface('detail'),
            ),
        ).toBe('detail');
        await expect(page.locator('[data-set-surface="detail"]')).toHaveAttribute(
            'data-active',
            'true',
        );
        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.instruments(),
            ),
        ).toBeGreaterThan(0);
        await expect(page.locator('[data-instrument-for]').first()).toBeVisible();
        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.setSurface('execution'),
            ),
        ).toBe('execution');
        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.instruments(),
            ),
        ).toBe(0);
        await page.evaluate(() =>
            (
                window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
            ).__sgDemo.api.graphIde.setSurface('detail'),
        );

        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.sensorySupport(),
            ),
        ).toBe(false);
        await expect(page.locator('#sensory')).toContainText('unsupported');
        const selected = files[0].id;
        await page.evaluate(
            (id) =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.selectFile(id),
            selected,
        );
        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.events(),
            ),
        ).toEqual([]);

        await page.evaluate(() =>
            (
                window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
            ).__sgDemo.api.graphIde.register(),
        );
        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.sensorySupport(),
            ),
        ).toBe(true);
        await expect(page.locator('#sensory')).toContainText('supported');
        await page.evaluate(
            (id) =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.selectFile(id),
            selected,
        );
        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.events(),
            ),
        ).toEqual([`reveal:${selected}`]);

        await page.evaluate(() =>
            (
                window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
            ).__sgDemo.api.graphIde.unregister(),
        );
        expect(
            await page.evaluate(() =>
                (
                    window as unknown as { __sgDemo: { api: { graphIde: GraphIdeProbe } } }
                ).__sgDemo.api.graphIde.sensorySupport(),
            ),
        ).toBe(false);
        expect(errors).toEqual([]);
    });
});
