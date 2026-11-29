import { expect, test, type Page } from '@playwright/test';
import { boot, call } from './boot';

type Summary = { readonly nodes: number; readonly edges: number; readonly groups: readonly string[] };
type Viewport = { readonly zoom: number; readonly center: readonly [number, number, number] };

const summary = (page: Page): Promise<Summary> =>
    page.evaluate(() => (window as unknown as { __fractal: { summary: () => Summary } }).__fractal.summary());
const viewport = (page: Page): Promise<Viewport | undefined> =>
    page.evaluate(() => (window as unknown as { __fractal: { surface: () => { getViewport: () => Viewport | undefined } } }).__fractal.surface().getViewport());
const selection = (page: Page): Promise<readonly string[]> =>
    page.evaluate(() => (window as unknown as { __fractal: { surface: () => { getSelection: () => readonly string[] } } }).__fractal.surface().getSelection());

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
    await page.evaluate(() => (window as unknown as { __fractal: { surface: () => { zoomBy: (delta: number) => void } } }).__fractal.surface().zoomBy(0.05));
    expect((await viewport(page))?.zoom).toBeGreaterThan(before!.zoom);
    const depths = await page.evaluate(() =>
        [0.05, 0.3, 1, 4].map((zoom) =>
            (window as unknown as {
                __fractal: { scale: (zoom: number) => { depth: number } };
            }).__fractal.scale(zoom).depth));
    expect(depths).toEqual([...depths].sort((a, b) => a - b));

    await call(page, 'focus', 'd:1:task:3');
    expect(await selection(page)).toContain('d:1:task:3');
    await expect(page.locator('#fractal-detail')).toBeVisible();
    await expect(page.locator('#fractal-detail')).toContainText('d:1:task:3');
    const beforePan = await viewport(page);
    const centerBefore = new URL(page.url()).searchParams.get('fcenter');
    await expect.poll(() => new URL(page.url()).searchParams.get('fzoom')).not.toBeNull();
    await expect.poll(() => Number(new URL(page.url()).searchParams.get('fzoom'))).toBeCloseTo((await viewport(page))!.zoom, 5);
    await page.keyboard.press('ArrowRight');
    expect((await viewport(page))?.center[0]).not.toBe(beforePan?.center[0]);
    await expect.poll(() => new URL(page.url()).searchParams.get('fcenter')).not.toBe(centerBefore);

    const saved = (await viewport(page))!;
    await page.reload();
    await expect(page.locator('#fractal-stage')).toBeVisible();
    await expect
        .poll(() => page.evaluate(() => Boolean(
            (window as unknown as { __fractal?: { surface?: () => unknown } }).__fractal?.surface)))
        .toBe(true);
    await expect.poll(async () => (await viewport(page))?.zoom).toBeCloseTo(saved.zoom, 5);
    expect((await viewport(page))!.center).toEqual(saved.center);

    const repl = page.locator('#fractal-stage .fractal-repl');
    await expect(repl).toBeVisible();
    await expect(repl.locator('#prompt-form')).toBeVisible();
    await expect(repl.locator('#prompt-error')).toHaveCount(1);
    await expect(repl.locator('#prompt-error')).toHaveAttribute('role', 'alert');
    const catalog: readonly string[] = await page.evaluate(() => {
        const commands = (window as unknown as {
            __durable: { consoleCommands: () => readonly {
                id: string; label: string; disabledReason?: string; run?: () => void;
            }[] };
        }).__durable.consoleCommands().filter((command) => command.run && !command.disabledReason);
        return [...new Map(commands.map((command) => [command.id, command.label])).values()];
    });
    expect(await repl.locator('.fractal-verb').allTextContents()).toEqual(catalog);
    await expect(page.locator('[data-action="fractal"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#fractal-stage')).toHaveAttribute('data-reduced-motion', /^(true|false)$/);
    await repl.locator('summary').click();
    const filter = repl.locator('.fractal-verb-filter');
    await filter.fill('help');
    await expect.poll(() => repl.locator('.fractal-verb:visible').count()).toBeGreaterThan(0);
    expect((await repl.locator('.fractal-verb:visible').allTextContents())
        .every((label) => label.toLowerCase().includes('help'))).toBe(true);
    await filter.fill('');
    await expect(repl.locator('.fractal-verb:visible')).toHaveCount(catalog.length);
    await repl.locator('.fractal-verb', { hasText: 'help' }).first().click();
    await expect(page.locator('#help')).toBeVisible();
    await page.locator('#help-close').click();
    await expect(page.locator('#help')).toBeHidden();

    expect(await page.evaluate(() => (window as unknown as { __fractal: { deactivate: () => boolean } }).__fractal.deactivate())).toBe(false);
    await expect(page.locator('#fractal-stage')).toBeHidden();
    await expect(page.locator('footer #prompt-form')).toBeVisible();
    await expect(page.locator('footer #prompt-error')).toHaveCount(1);
    expect(await page.evaluate(() => (window as unknown as { __fractal: { activate: () => Promise<boolean> } }).__fractal.activate())).toBe(true);
    await expect(page.locator('#fractal-stage')).toBeVisible();
    await expect(repl.locator('#prompt-form')).toBeVisible();
    const railButton = page.getByRole('button', { name: 'Fractal workspace' });
    await railButton.click();
    await expect(page.locator('#fractal-stage')).toBeHidden();
    await expect(railButton).toHaveAttribute('aria-pressed', 'false');
    expect(new URL(page.url()).searchParams.has('fractal')).toBe(false);
    expect(new URL(page.url()).searchParams.has('fzoom')).toBe(false);
    expect(new URL(page.url()).searchParams.has('fcenter')).toBe(false);
    await railButton.click();
    await expect(page.locator('#fractal-stage')).toBeVisible();
    await expect(railButton).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
});
