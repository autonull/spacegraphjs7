import { expect, test } from '@playwright/test';
import { boot } from './helpers';

const hybrid = (page: import('@playwright/test').Page) =>
    page.evaluate(() => (window as { __piHybrid?: Record<string, (...args: never[]) => unknown> }).__piHybrid);

test('hybrid spine: lines are graph nodes, expand attaches subgraph, zoom bands retemplate', async ({
    page,
}) => {
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await expect(page.locator('#graph canvas')).toBeVisible();
    const api = await hybrid(page);
    expect(api).toBeTruthy();

    const before = (await page.evaluate(() => (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid.nodes())).length;
    expect(before).toBeGreaterThan(10);

    await page.evaluate(() =>
        (window as never as { __piHybrid: { toggleExpand: (id: string) => void } }).__piHybrid.toggleExpand(
            'd:1:entry:1-answer',
        ),
    );
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid.nodes()
                        .length,
            ),
        )
        .toBeGreaterThan(before);

    await page.evaluate(() =>
        (window as never as { __piHybrid: { setZoomBand: (b: string) => void } }).__piHybrid.setZoomBand('dot'),
    );
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid.nodes()
                        .some((id: string) => id.startsWith('chapter:')),
            ),
        )
        .toBe(true);

    await page.fill('#prompt-input', 'Reply with exactly: ready.');
    await page.click('#send');
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid.nodes()
                        .includes('d:1:entry:local-1-assistant'),
            ),
        )
        .toBe(true);
    expect(errors).toEqual([]);
});
