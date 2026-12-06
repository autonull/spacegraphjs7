import { expect, test } from '@playwright/test';
import { boot } from './boot';

test.describe('graph arrangements', () => {
    test('every view is reachable by URL and by hook without dropping the default', async ({
        page,
    }) => {
        await boot(page);
        expect(await page.evaluate(() => (window as any).__pi.graphLayout())).toBe('freeform');
        expect(await page.evaluate(() => (window as any).__pi.graphLayouts())).toEqual([
            'freeform',
            'timeline',
            'timeline-rows',
            'chapters',
            'ergonomic',
            'lanes',
            'tree',
            'force',
            'octaves',
        ]);

        for (const mode of [
            'timeline',
            'timeline-rows',
            'chapters',
            'ergonomic',
            'lanes',
            'tree',
            'force',
            'octaves',
            'freeform',
        ]) {
            await page.evaluate((value) => (window as any).__pi.setGraphLayout(value), mode);
            expect(await page.evaluate(() => (window as any).__pi.graphLayout())).toBe(mode);
            expect(
                await page.evaluate(() => (window as any).__pi.graphShape().nodes),
            ).toBeGreaterThan(0);
        }
    });

    test('chapters render turns as subgraphs with internal work and no duplicated lane', async ({
        page,
    }) => {
        await boot(page, '?graphLayout=chapters');
        await expect.poll(() => page.locator('[data-rung="chapter"]').count()).toBeGreaterThan(1);
        await expect(page.locator('.chapter-chip').first()).toBeVisible();
        await expect(page.locator('.field-hull')).toHaveCount(0);
        expect(await page.evaluate(() => (window as any).__pi.graphShape().nodes)).toBeGreaterThan(
            0,
        );
    });

    test('an appended turn keeps existing chapter card centres', async ({ page }) => {
        await boot(page, '?scenario=rich&graphLayout=chapters');
        const ids = ['pi:local:1', 'pi:local:2', 'pi:local:x3', 'pi:local:x4', 'pi:local:x6'];
        const centres = () =>
            page.evaluate((list) => list.map((id) => (window as any).__pi.positionOf(id)), ids);
        await page.evaluate(() => (window as any).__pi.settle());
        const before = await centres();
        const added = await page.evaluate(() => (window as any).__pi.appendTurn());
        expect(added).toContain('streamed-');
        await page.evaluate(() => (window as any).__pi.settle());
        expect(await centres()).toEqual(before);
        expect(
            await page.evaluate((id) => Boolean((window as any).__pi.positionOf(id)), added),
        ).toBe(true);
    });

    test('palette commands and keys select graph views without a URL', async ({ page }) => {
        await boot(page);
        await page.locator('#command-open').click();
        await page.locator('#command-input').fill('Graph view · timeline');
        await page.locator('.command-row[data-command-id="view.graphLayout.timeline"]').click();
        expect(await page.evaluate(() => (window as any).__pi.graphLayout())).toBe('timeline');
        expect(await page.locator('#hud').getAttribute('data-graph-layout')).toBe('timeline');

        await page.locator('#canvas').focus();
        await page.keyboard.press('g');
        expect(await page.evaluate(() => (window as any).__pi.graphLayout())).toBe('timeline-rows');
        await page.keyboard.press('a');
        expect(await page.evaluate(() => (window as any).__pi.graphLayoutAligned())).toBe(true);
        await page.keyboard.press('r');
        expect(await page.evaluate(() => (window as any).__pi.ribbonCorridor())).toBe(true);
        expect(await page.locator('#hud').getAttribute('data-graph-flags')).toBe('11');
        await expect(page.locator('#hud')).toContainText('timeline-rows+aligned+corridor');

        await page.locator('#command-open').focus();
        await page.keyboard.press('g');
        expect(await page.evaluate(() => (window as any).__pi.graphLayout())).toBe('chapters');

        await page.locator('#command-open').click();
        await page.locator('#command-input').fill('g');
        expect(await page.evaluate(() => (window as any).__pi.graphLayout())).toBe('chapters');
    });

    test('the palette focuses a turn without clicking a card', async ({ page }) => {
        await boot(page, '?scenario=rich&graphLayout=timeline');
        await page.locator('#command-open').click();
        await page.locator('#command-input').fill('Focus turn 3');
        await page.locator('.command-row[data-command-id="view.turn.pi:local:x4"]').click();
        expect(await page.evaluate(() => (window as any).__pi.revealed())).toBe('pi:local:x4');
    });

    test('graph morph springs between views and snaps under reduced motion', async ({ page }) => {
        await boot(page, '?scenario=rich&graphLayout=timeline&graphMorph=1');
        expect(await page.evaluate(() => (window as any).__pi.graphMorph())).toBe(true);
        await page.evaluate(() => (window as any).__pi.pause(true));
        const before = await page.evaluate(() => (window as any).__pi.positionOf('pi:local:x3'));
        await page.evaluate(() => (window as any).__pi.setGraphLayout('lanes'));
        expect(await page.evaluate(() => (window as any).__pi.simulation().settled)).toBe(false);
        for (let frame = 0; frame < 6; frame++)
            await page.evaluate(() => (window as any).__pi.advance(0.05));
        const during = await page.evaluate(() => (window as any).__pi.positionOf('pi:local:x3'));
        expect(during).not.toEqual(before);
        await page.evaluate(() => (window as any).__pi.settle());
        expect(
            await page.evaluate(() => (window as any).__pi.positionOf('pi:local:x3')),
        ).not.toEqual(during);
    });

    test('reduced motion ignores graph morph', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await boot(page, '?scenario=rich&graphLayout=timeline&graphMorph=1');
        await page.evaluate(() => (window as any).__pi.setGraphLayout('lanes'));
        expect(await page.evaluate(() => (window as any).__pi.simulation().settled)).toBe(true);
    });

    test('a URL selects the view on load and switching keeps focus and camera', async ({
        page,
    }) => {
        await boot(page, '?scenario=rich&graphLayout=timeline');
        expect(await page.evaluate(() => (window as any).__pi.graphLayout())).toBe('timeline');
        await page.evaluate(() => (window as any).__pi.reveal('pi:local:x3'));
        const before = await page.evaluate(() => ({
            revealed: (window as any).__pi.revealed(),
            viewport: (window as any).__pi.viewport(),
        }));

        await page.evaluate(() => (window as any).__pi.setGraphLayout('lanes'));

        expect(await page.evaluate(() => (window as any).__pi.graphLayout())).toBe('lanes');
        const after = await page.evaluate(() => ({
            revealed: (window as any).__pi.revealed(),
            viewport: (window as any).__pi.viewport(),
        }));
        expect(after.revealed).toBe(before.revealed);
        expect(after.viewport).toEqual(before.viewport);
    });

    test('timeline stays independent of transcript placement and supports tracing', async ({
        page,
    }) => {
        await boot(page, '?scenario=rich&graphLayout=timeline');
        for (const arrangement of ['stacked', 'side', 'floating']) {
            await page.evaluate((value) => (window as any).__pi.setArrangement(value), arrangement);
            expect(await page.evaluate(() => (window as any).__pi.arrangement())).toBe(arrangement);
            expect(
                await page.evaluate(() => (window as any).__pi.graphShape().nodes),
            ).toBeGreaterThan(0);
        }
        for (const depth of ['flat', 'layered', 'depth-stack', 'orbit']) {
            await page.evaluate((value) => (window as any).__pi.setDepth(value), depth);
            expect(await page.evaluate(() => (window as any).__pi.depth())).toBe(depth);
            expect(await page.evaluate(() => (window as any).__pi.graphLayout())).toBe('timeline');
        }
        await page.evaluate(() => (window as any).__pi.trace('pi:local:x3'));
        expect(await page.evaluate(() => (window as any).__pi.tracePath().length)).toBeGreaterThan(
            0,
        );
    });

    test('the octave palette is an opt-in colour seam with no position change', async ({
        page,
    }) => {
        const ids = [
            'pi:local:oroot',
            'pi:local:obranch1',
            'pi:local:obranch2',
            'pi:local:oleaf1-1',
        ];
        const shape = async () =>
            page.evaluate((list) => {
                const pi = (window as any).__pi;
                return {
                    palette: pi.octavePalette(),
                    layout: pi.graphLayout(),
                    positions: list.map((id) => pi.positionOf(id)),
                };
            }, ids);
        await boot(page, '?shot=octaves');
        const incumbent = await shape();
        expect(incumbent.palette).toBe(false);
        expect(incumbent.layout).toBe('octaves');

        await boot(page, '?shot=octaves-palette');
        const variant = await shape();
        expect(variant.palette).toBe(true);
        expect(variant.layout).toBe('octaves');
        expect(variant.positions).toEqual(incumbent.positions);
    });

    test('scope hulls, aligned rows and the corridor bundle are host-side overlays', async ({
        page,
    }) => {
        await boot(page, '?scenario=rich&graphLayout=timeline&graphAligned=1&ribbonCorridor=1');
        await expect(page.locator('#structure .field-hull').first()).toBeVisible();
        expect(await page.locator('#structure .field-hull').count()).toBeGreaterThan(0);
        const labels = await page
            .locator('#structure .field-hull[data-scope^="unit-"]')
            .evaluateAll((hulls) =>
                hulls.map((hull) =>
                    (hull as HTMLElement).style
                        .getPropertyValue('--hull-label')
                        .replace(/^"|"$/g, ''),
                ),
            );
        expect(labels.length).toBeGreaterThan(0);
        for (const label of labels) expect(label).toMatch(/^[✓▸!✕·] \d+$/);
        expect(await page.locator('#transcript-list[data-aligned="true"]').count()).toBe(1);
        expect(await page.evaluate(() => (window as any).__pi.ribbonCorridor())).toBe(true);

        await page.evaluate(() => (window as any).__pi.setRibbonCorridor(false));
        expect(await page.evaluate(() => (window as any).__pi.ribbonCorridor())).toBe(false);
        await page.evaluate(() => (window as any).__pi.setGraphLayoutAligned(false));
        expect(await page.locator('#transcript-list[data-aligned="false"]').count()).toBe(1);
    });
});
