import { expect, test, type Page } from '@playwright/test';
import { boot } from './boot';

type Summary = { readonly nodes: number; readonly edges: number; readonly groups: readonly string[] };
type Viewport = { readonly zoom: number };

const summary = (page: Page): Promise<Summary> =>
    page.evaluate(() => (window as unknown as { __fractal: { summary: () => Summary } }).__fractal.summary());
const viewport = (page: Page): Promise<Viewport | undefined> =>
    page.evaluate(() => (window as unknown as { __fractal: { surface: { getViewport: () => Viewport | undefined } } }).__fractal.surface.getViewport());

test('the opt-in fractal workspace folds the same committed kernel', async ({ page }) => {
    const errors = await boot(page, '?scenario=orchestration&fractal=1');
    await expect(page.locator('#fractal-stage')).toBeVisible();
    await expect.poll(async () => (await summary(page)).nodes).toBeGreaterThan(0);
    const facts = await summary(page);
    expect(facts.edges).toBeGreaterThan(0);
    const committed = await page.evaluate(() =>
        (window as unknown as { __durable: { kernel: () => { nodes: readonly unknown[] } } }).__durable.kernel().nodes.length);
    expect(committed).toBeGreaterThan(0);

    const before = await viewport(page);
    expect(before?.zoom).toBeGreaterThan(0);
    await page.evaluate(() => (window as unknown as { __fractal: { surface: { zoomBy: (delta: number) => void } } }).__fractal.surface.zoomBy(0.05));
    expect((await viewport(page))?.zoom).toBeGreaterThan(before!.zoom);
    const depths = await page.evaluate(() =>
        [0.05, 0.3, 1, 4].map((zoom) =>
            (window as unknown as {
                __fractal: { scale: (zoom: number) => { depth: number } };
            }).__fractal.scale(zoom).depth));
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
    expect(errors).toEqual([]);
});
