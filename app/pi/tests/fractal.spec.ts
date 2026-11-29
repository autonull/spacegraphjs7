import { expect, test, type Page } from '@playwright/test';
import { boot } from './boot';

type Summary = { readonly nodes: number; readonly edges: number; readonly groups: readonly string[] };

const summary = (page: Page): Promise<Summary> =>
    page.evaluate(() => (window as unknown as { __fractal: { summary: () => Summary } }).__fractal.summary());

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
    const railButton = page.locator('#surface-fractal');
    await railButton.click();
    await expect(page.locator('#fractal-stage')).toBeHidden();
    expect(new URL(page.url()).searchParams.has('fractal')).toBe(false);
    await railButton.click();
    await expect(page.locator('#fractal-stage')).toBeVisible();
    expect(errors).toEqual([]);
});
