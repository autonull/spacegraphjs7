import { expect, test, type Page } from '@playwright/test';
import { boot } from './boot';

type Summary = { readonly nodes: number; readonly edges: number; readonly groups: readonly string[] };
type Viewport = { readonly zoom: number; readonly center: readonly [number, number, number] };

const summary = (page: Page): Promise<Summary> =>
    page.evaluate(() => (window as unknown as { __fractal: { summary: () => Summary } }).__fractal.summary());
const viewport = (page: Page): Promise<Viewport | undefined> =>
    page.evaluate(() =>
        (window as unknown as {
            __fractal: { surface: () => { getViewport: () => Viewport | undefined } };
        }).__fractal.surface().getViewport());

test('the opt-in fractal workspace folds the same Pi kernel', async ({ page }) => {
    const errors = await boot(page, '?scenario=rich&fractal=1');
    await expect(page.locator('#fractal-stage')).toBeVisible();
    await page.waitForFunction(() => Boolean((window as unknown as { __fractal?: unknown }).__fractal));
    await expect.poll(async () => (await summary(page)).nodes).toBeGreaterThan(0);
    const facts = await summary(page);
    expect(facts.edges).toBeGreaterThan(0);
    const id = await page.evaluate(() =>
        (window as unknown as { __pi: { portalNodes: () => readonly string[] } }).__pi.portalNodes()[0]!);
    await page.evaluate((target) =>
        (window as unknown as { __pi: { reveal: (id: string) => void } }).__pi.reveal(target), id);
    await expect(page.locator('#fractal-detail')).toBeVisible();
    await expect(page.locator('#fractal-detail')).toContainText(id);

    const params = (): URLSearchParams => new URL(page.url()).searchParams;
    await expect.poll(() => params().get('fzoom')).not.toBeNull();
    await expect.poll(() => params().get('fcenter')).not.toBeNull();
    const zoomBefore = (await viewport(page))!.zoom;
    await page.evaluate(() =>
        (window as unknown as { __fractal: { surface: () => { zoomBy: (delta: number) => void } } })
            .__fractal.surface().zoomBy(0.05));
    await expect.poll(async () => (await viewport(page))!.zoom).toBeGreaterThan(zoomBefore);
    await expect.poll(() => Number(params().get('fzoom'))).toBeCloseTo((await viewport(page))!.zoom, 5);
    const centerBefore = params().get('fcenter');
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => params().get('fcenter')).not.toBe(centerBefore);

    const saved = (await viewport(page))!;
    await page.reload();
    await page.waitForFunction(() => Boolean(
        (window as unknown as { __fractal?: { surface?: () => unknown } }).__fractal?.surface));
    await expect.poll(async () => (await summary(page)).nodes).toBeGreaterThan(0);
    await expect.poll(async () => (await viewport(page))?.zoom).toBeCloseTo(saved.zoom, 5);
    expect((await viewport(page))!.center).toEqual(saved.center);

    const railButton = page.locator('#surface-fractal');
    await railButton.click();
    await expect(page.locator('#fractal-stage')).toBeHidden();
    expect(new URL(page.url()).searchParams.has('fractal')).toBe(false);
    expect(new URL(page.url()).searchParams.has('fzoom')).toBe(false);
    expect(new URL(page.url()).searchParams.has('fcenter')).toBe(false);
    await railButton.click();
    await expect(page.locator('#fractal-stage')).toBeVisible();
    expect(errors).toEqual([]);
});
