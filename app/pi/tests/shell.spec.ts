import { expect, test } from '@playwright/test';
import { boot } from './boot';

test.describe('the one-surface shell', () => {
    test('injects tokens and keeps both themes resolvable', async ({ page }) => {
        const errors = await boot(page);
        const dark = await page.evaluate(() =>
            getComputedStyle(document.documentElement)
                .getPropertyValue('--sg-colors-background')
                .trim(),
        );
        expect(dark).toBe('#000000');
        await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
        const light = await page.evaluate(() =>
            getComputedStyle(document.documentElement)
                .getPropertyValue('--sg-colors-background')
                .trim(),
        );
        expect(light).toBe('#f7f7f7');
        expect(errors).toEqual([]);
    });

    test('the compact bar keeps three controls and moves the rest to settings', async ({
        page,
    }) => {
        await boot(page);
        await expect(page.locator('#command-bar > #surface-buttons')).toBeVisible();
        await expect(page.locator('#command-bar > #depth-mode')).toBeVisible();
        await expect(page.locator('#command-bar > #focus-primary')).toBeVisible();
        await expect(page.locator('#command-bar > #follow-mode')).toHaveCount(0);
        await page.locator('#settings-menu summary').click();
        await expect(page.locator('#settings-menu #follow-mode')).toBeVisible();
        await expect(page.locator('#settings-menu #catalog-toggle')).toBeVisible();
    });

    test('the proof menu groups catalogue entries and attention sits in the status strip', async ({
        page,
    }) => {
        const errors = await boot(page);
        await expect(page.locator('#command-bar > #proof-menu')).toBeVisible();
        await expect(page.locator('#status-strip > #attention')).toBeVisible();
        // Clipped one-line status segments keep their full text in the title tooltip.
        await expect
            .poll(() =>
                page.evaluate(() => {
                    const attention = document.querySelector<HTMLElement>('#attention')!;
                    const outcome = document.querySelector<HTMLElement>('.status-outcome');
                    const message = outcome?.querySelector('.status-message')?.textContent;
                    return (
                        attention.title === attention.textContent &&
                        attention.textContent.length > 0 &&
                        (!outcome || (outcome.title === message && message.length > 0))
                    );
                }),
            )
            .toBe(true);

        await page.locator('#proof-line').click();
        await expect(page.locator('#proof-menu > div')).toBeVisible();
        await page.locator('#proof-menu [data-proof-group="experiments"]').click();
        await expect(page.locator('body')).toHaveAttribute('data-catalog', 'open');
        await expect(
            page.locator('#catalog [data-group="experiments"] > details').first(),
        ).toBeVisible();
        await expect(page.locator('#proof-menu')).not.toHaveAttribute('open', '');
        expect(errors).toEqual([]);
    });

    test('pulldowns report expanded state and close on Escape', async ({ page }) => {
        const errors = await boot(page);
        const proof = page.locator('#proof-menu');
        const proofSummary = page.locator('#proof-line');
        await expect(proofSummary).toHaveAttribute('aria-haspopup', 'true');
        await expect(proofSummary).toHaveAttribute('aria-expanded', 'false');

        await proofSummary.focus();
        await page.keyboard.press('Enter');
        await expect(proof).toHaveAttribute('open', '');
        await expect(proofSummary).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Escape');
        await expect(proof).not.toHaveAttribute('open', '');
        await expect(proofSummary).toBeFocused();
        await expect(proofSummary).toHaveAttribute('aria-expanded', 'false');

        const settings = page.locator('#settings-menu');
        await page.locator('#settings-menu summary').focus();
        await page.keyboard.press('Enter');
        await expect(settings).toHaveAttribute('open', '');
        await page.keyboard.press('ArrowDown');
        await expect(page.locator('#settings-menu #follow-mode')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(settings).not.toHaveAttribute('open', '');
        expect(errors).toEqual([]);
    });

    test('the command bar stays on one row at narrow widths', async ({ page }) => {
        const errors = await boot(page);
        await page.setViewportSize({ width: 900, height: 1000 });
        const measure = () =>
            page.evaluate(() => ({
                header: document.querySelector('#command-bar')!.getBoundingClientRect().height,
                canvasTop: document.querySelector('#canvas')!.getBoundingClientRect().top,
            }));
        await expect.poll(() => measure().then((value) => value.header)).toBeLessThanOrEqual(48);
        await expect.poll(() => measure().then((value) => value.canvasTop)).toBeLessThanOrEqual(64);
        for (const selector of [
            '#command-open',
            '#proof-line',
            '#settings-menu summary',
            '#attention',
        ]) {
            await expect(page.locator(selector)).toBeVisible();
        }
        expect(errors).toEqual([]);
    });

    test('the readout stays on the canvas when the transcript moves below it', async ({ page }) => {
        await boot(page);
        await page.evaluate(() => (window as any).__pi.setArrangement('stacked'));
        const bounds = await page.evaluate(() => {
            const rect = (id: string) => document.getElementById(id)!.getBoundingClientRect();
            return { hud: rect('hud'), canvas: rect('canvas'), transcript: rect('transcript') };
        });
        expect(bounds.hud.top).toBeGreaterThanOrEqual(bounds.canvas.top);
        expect(bounds.hud.bottom).toBeLessThanOrEqual(bounds.canvas.bottom);
        expect(bounds.hud.bottom).toBeLessThanOrEqual(bounds.transcript.top);
    });

    test('adaptive fit refits on a material aspect change only', async ({ page }) => {
        await page.setViewportSize({ width: 1600, height: 1000 });
        const errors = await boot(page);
        await page.waitForFunction(() => (window as any).__pi.adaptiveFit()?.refits >= 1);
        const canvasAspect = (): Promise<number> =>
            page.evaluate(() => {
                const canvas = document.getElementById('canvas')!;
                return canvas.clientWidth / canvas.clientHeight;
            });
        const wide = await page.evaluate(() => (window as any).__pi.adaptiveFit());
        expect(wide.aspect).toBeCloseTo(await canvasAspect(), 2);
        expect(wide.insets.top).toBeGreaterThan(0);
        expect(wide.octaves).toEqual([-1, 0, 1]);

        await page.setViewportSize({ width: 1560, height: 1000 });
        const afterSmall = await page.evaluate(() => (window as any).__pi.adaptiveFit().refits);
        expect(afterSmall).toBeLessThanOrEqual(wide.refits + 1);

        await page.setViewportSize({ width: 900, height: 1000 });
        await page.waitForFunction(
            (count) => (window as any).__pi.adaptiveFit().refits > count,
            wide.refits,
        );
        const narrow = await page.evaluate(() => (window as any).__pi.adaptiveFit());
        expect(narrow.aspect).toBeCloseTo(await canvasAspect(), 2);
        expect(narrow.insets.left).toBeLessThan(narrow.insets.top);
        expect(errors).toEqual([]);
    });

    test('readout diagnostics are disclosed on demand, not in the default frame', async ({
        page,
    }) => {
        await boot(page);
        const hud = page.locator('#hud');
        await expect(hud).not.toContainText('fps');
        await expect(hud).toHaveAttribute('title', /energy .* overlap .* fps/);
        await page.locator('#settings-menu summary').click();
        await page.locator('#diagnostics-toggle').click();
        await expect(hud).toContainText('fps');
        await expect(page.locator('#diagnostics-toggle')).toHaveAttribute('aria-pressed', 'true');
        await page.goto('/?debug=1');
        await page.waitForFunction(() => (window as any).__pi?.ready === true);
        await expect(page.locator('#hud')).toContainText('fps');
    });

    test('one primary index is expanded at boot; secondary indexes stay in a closed drawer', async ({
        page,
    }) => {
        const errors = await boot(page);
        await expect(page.locator('#surface')).toHaveAttribute('data-primary-index', 'transcript');
        await expect(page.locator('#rail-navigate')).not.toHaveAttribute('open', '');
        await expect(page.locator('#rail-inspect')).toHaveAttribute('open', '');
        await expect(page.locator('#rail-share')).not.toHaveAttribute('open', '');
        await expect(page.locator('#rail-learn')).not.toHaveAttribute('open', '');
        await expect(page.locator('#annotation-input')).toBeHidden();

        const target = await page.evaluate(() =>
            Math.min(
                ...['#rail-navigate', '#rail-inspect', '#rail-share', '#rail-learn'].map((id) => {
                    const rect = document.querySelector(`${id} > summary`)!.getBoundingClientRect();
                    return Math.min(rect.width, rect.height);
                }),
            ),
        );
        expect(target).toBeGreaterThanOrEqual(44);

        await page.locator('#rail-share > summary').click();
        await expect(page.locator('#annotation-input')).toBeVisible();
        await page.locator('#canvas').focus();
        await page.keyboard.press('n');
        await expect(page.locator('#rail-navigate')).toHaveAttribute('open', '');
        expect(errors).toEqual([]);
    });

    test('the transcript states event kinds and the attention chip says what changed', async ({
        page,
    }) => {
        const errors = await boot(page);
        const legend = page.locator('#transcript-legend span');
        await expect(legend).toHaveCount(4);
        await expect(legend).toHaveText(['user', 'tool', 'artifact', 'error']);
        const fits = () =>
            page.evaluate(() => {
                const rect = (id: string) =>
                    document.querySelector<HTMLElement>(id)!.getBoundingClientRect();
                const legendElement = document.querySelector<HTMLElement>('#transcript-legend')!;
                const items = [...legendElement.querySelectorAll('span')].map((node) =>
                    node.getBoundingClientRect(),
                );
                return {
                    overflow: legendElement.scrollWidth - legendElement.clientWidth,
                    right: Math.max(...items.map((item) => item.right)),
                    contentRight: rect('#transcript').right - 26,
                    barBottom: rect('#transcript-bar').bottom,
                    overviewTop: rect('#transcript-overview').top,
                    listTop: rect('#transcript-list').top,
                };
            });
        for (const [width, height] of [
            [1600, 900],
            [900, 1000],
        ]) {
            await page.setViewportSize({ width, height });
            const bounds = await fits();
            expect(bounds.overflow).toBeLessThanOrEqual(1);
            expect(bounds.right).toBeLessThanOrEqual(bounds.contentRight + 1);
            expect(bounds.barBottom).toBeLessThanOrEqual(bounds.listTop + 1);
            expect(bounds.overviewTop).toBeGreaterThanOrEqual(bounds.barBottom - 1);
        }
        await expect(page.locator('#attention')).toContainText(/files? changed/);
        const failures = await page.evaluate(
            () => (window as any).__pi.attention().failures as number,
        );
        if (failures > 0) await expect(page.locator('#attention')).toContainText('latest:');
        expect(errors).toEqual([]);
    });

    test('transcript disclosures announce their state and target', async ({ page }) => {
        const errors = await boot(page);
        const expand = page.locator('.spine-expand').first();
        await expect(expand).toHaveAttribute('aria-expanded', /true|false/);
        expect(await expand.getAttribute('aria-label')).toMatch(/^(Expand|Collapse) detail for /);
        const controls = await expand.getAttribute('aria-controls');
        await expect(page.locator(`#${controls}`)).toHaveCount(1);
        const before = await expand.getAttribute('aria-expanded');
        await expand.click();
        await expect(page.locator('.spine-expand').first()).toHaveAttribute(
            'aria-expanded',
            before === 'true' ? 'false' : 'true',
        );
        const target = await expand.getAttribute('data-expand');
        await expand.focus();
        await page.keyboard.press('Enter');
        expect(
            await page.evaluate(() => (document.activeElement as HTMLElement)?.dataset.expand),
        ).toBe(target);
        expect(errors).toEqual([]);
    });

    test('one announcer, passive counters and retryable failures', async ({ page }) => {
        const errors = await boot(page);
        await expect(page.locator('#announcer')).toHaveAttribute('role', 'status');
        await expect(page.locator('#announcer')).toHaveAttribute('aria-live', 'polite');
        await expect(page.locator('#status')).toHaveAttribute('aria-live', 'off');
        await expect(
            page.locator('#status-strip [data-status-key="usage"] .status-message'),
        ).toContainText('tok');
        await expect(
            page.locator('#status-strip [data-status-key="usage"] .status-count'),
        ).toBeHidden();
        expect(await page.evaluate(() => (window as any).__pi.usage().totalTokens)).toBeGreaterThan(
            0,
        );
        await page.evaluate(() => (window as any).__pi.setFrame('failed', 'stream gone'));
        await expect(page.locator('#state-frame .state-frame-card')).toHaveAttribute(
            'role',
            'alert',
        );
        await expect(page.locator('[data-frame-retry]')).toBeVisible();
        await page.evaluate(() => {
            const region = document.querySelector('#announcer')!;
            (window as any).__announcerMutations = [] as string[];
            new MutationObserver(() => {
                (window as any).__announcerMutations.push(region.textContent ?? '');
            }).observe(region, { childList: true, characterData: true, subtree: true });
        });
        await page.click('#surface-map');
        await page.click('#surface-map');
        await expect
            .poll(() =>
                page.evaluate(
                    () =>
                        ((window as any).__announcerMutations as string[]).filter(
                            (text) => text === 'map surface',
                        ).length,
                ),
            )
            .toBeGreaterThanOrEqual(2);
        await expect(
            page.locator('#status-strip [data-status-key="map surface"] .status-count'),
        ).toHaveText('×2');
        await page.evaluate(() =>
            (window as any).__pi.announce('Stream lost', {
                tone: 'error',
                actions: [{ label: 'Retry', run: () => {} }],
            }),
        );
        await expect(page.locator('#status-strip [data-status-key="Stream lost"]')).toHaveAttribute(
            'data-tone',
            'error',
        );
        await expect(page.locator('[data-status-action="retry"]')).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('focus collapses the transcript to one row per turn and reveals thinking', async ({
        page,
    }) => {
        const errors = await boot(page);
        const full = await page.locator('#transcript-list .spine-row').count();
        await page.click('#transcript-compact');
        await expect(page.locator('#transcript-compact')).toHaveAttribute('aria-pressed', 'true');
        expect(await page.evaluate(() => (window as any).__pi.transcriptCompact())).toBe(true);
        const compact = await page.locator('#transcript-list .spine-row').count();
        expect(compact).toBeLessThan(full);
        await page.locator('.spine-expand').first().click();
        await expect(page.locator('.transcript-detail').first()).toContainText('thinking:');
        await page.click('#transcript-compact');
        await expect(page.locator('#transcript-compact')).toHaveAttribute('aria-pressed', 'false');
        await expect(page.locator('#transcript-list .spine-row')).toHaveCount(full);
        expect(errors).toEqual([]);
    });

    test('a pending prompt can be cancelled before it resolves', async ({ page }) => {
        const errors = await boot(page);
        let release!: () => void;
        const pending = new Promise<void>((resolve) => {
            release = resolve;
        });
        await page.route('**/prompt', async (route) => {
            await pending;
            await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        });
        await page.locator('#prompt-input').fill('Still thinking');
        await page.locator('#prompt-send').click();
        await expect(page.locator('#prompt-cancel')).toBeVisible();
        await expect(
            page.locator('#status-strip [data-status-key="prompt"] [data-status-action="cancel"]'),
        ).toBeVisible();
        await page.locator('#prompt-cancel').click();
        await expect(page.locator('#prompt-cancel')).toBeHidden();
        await expect(page.locator('#status-strip [data-status-key="prompt"]')).toHaveCount(0);
        await expect(page.locator('#announcer')).toContainText('Prompt cancelled');
        release();
        expect(errors).toEqual([]);
    });

    test('keyboard opens verbs, knobs and help, and Enter runs a command', async ({ page }) => {
        const errors = await boot(page);
        await page.locator('#canvas').focus();
        await page.keyboard.press('/');
        await expect(page.locator('#command-surface')).toBeVisible();
        expect(await page.evaluate(() => (window as any).__pi.commandMode())).toBe('palette');
        await page.keyboard.press(':');
        expect(await page.evaluate(() => (window as any).__pi.commandMode())).toBe('commands');
        await page.keyboard.press('?');
        expect(await page.evaluate(() => (window as any).__pi.commandMode())).toBe('help');
        await page.keyboard.press('Escape');
        await expect(page.locator('#command-surface')).toBeHidden();

        await expect(page.getByRole('button', { name: 'Keyboard help' })).toBeVisible();
        await page.locator('#help-open').click();
        expect(await page.evaluate(() => (window as any).__pi.commandMode())).toBe('help');
        await expect(page.locator('#command-input')).toHaveAttribute(
            'placeholder',
            'Search shortcuts…',
        );
        await page.keyboard.press('Escape');
        await expect(page.locator('#command-surface')).toBeHidden();

        await page.locator('#command-open').click();
        await page.locator('#command-input').fill('Toggle catalog');
        const matches = await page.locator('.command-row').count();
        expect(matches).toBeGreaterThan(0);
        expect(matches).toBeLessThanOrEqual(3);
        await page.keyboard.press('Enter');
        await expect(page.locator('body')).toHaveAttribute('data-catalog', 'open');
        expect(errors).toEqual([]);
    });

    test('the inspector tabs and pin stay inside the existing lens', async ({ page }) => {
        const errors = await boot(page);
        await page.evaluate(() => {
            const pi = (window as any).__pi;
            pi.reveal(pi.edges()[0].target);
        });
        await expect(page.locator('#focus-lens')).toBeVisible();
        await expect(page.locator('#focus-lens .focus-chip').first()).toBeVisible();
        await page.locator('#focus-lens [data-tab-target="inner"]').click();
        expect(await page.evaluate(() => (window as any).__pi.inspectorTab())).toBe('inner');
        await expect(page.locator('#focus-lens .focus-detail')).toBeHidden();
        await page.locator('#inspector-pin').click();
        expect(await page.evaluate(() => (window as any).__pi.inspectorPinned())).toBe(true);
        await expect(page.locator('#focus-lens')).toHaveAttribute('data-pinned', 'true');
        await page.locator('#inspector-pin').click();
        expect(await page.evaluate(() => (window as any).__pi.inspectorPinned())).toBe(false);
        expect(errors).toEqual([]);
    });

    test('the rail never shows more than two contextual instruments', async ({ page }) => {
        await boot(page);
        await page.evaluate(() => {
            const pi = (window as any).__pi;
            pi.setLevel('detail');
            pi.reveal(pi.edges()[0].target);
        });
        expect(
            await page.evaluate(() => (window as any).__pi.railInstruments()),
        ).toBeLessThanOrEqual(2);
    });

    test('primary controls keep a 44px hit area', async ({ page }) => {
        await boot(page);
        await page.evaluate(() => {
            const pi = (window as any).__pi;
            pi.reveal(pi.edges()[0].target);
        });
        await expect(page.locator('.focus-button').first()).toBeVisible();
        const smallest = await page.evaluate(() =>
            [
                '#command-open',
                '#help-open',
                '#transcript-compact',
                '#depth-mode',
                '#rail #vision-loop-toggle',
                '.focus-button',
            ]
                .map((selector) => {
                    const rect = document.querySelector(selector)!.getBoundingClientRect();
                    return Math.min(rect.width, rect.height);
                })
                .reduce((a, b) => Math.min(a, b)),
        );
        expect(smallest).toBeGreaterThanOrEqual(44);
    });

    test('graph shots use a quiet frame and chrome shots restore the rail', async ({ page }) => {
        await page.goto('/?shot=cockpit');
        await page.waitForFunction(() => (window as any).__pi?.ready === true);
        await expect(page.locator('#rail')).toBeHidden();
        const quietWidth = await page.locator('#canvas').boundingBox();

        await page.evaluate(() => (window as any).__pi.applyShot('policy'));
        await expect(page.locator('#rail')).toBeVisible();
        const chromeWidth = await page.locator('#canvas').boundingBox();
        expect(quietWidth!.width).toBeGreaterThan(chromeWidth!.width);
    });

    test('the palette exposes focused-node actions and reaches the inspector', async ({ page }) => {
        const errors = await boot(page);
        await page.waitForFunction(() => (window as any).__pi.edges().length > 0);
        await page.evaluate(() => {
            const pi = (window as any).__pi;
            pi.reveal(pi.edges()[0].target);
        });
        await expect(page.locator('#focus-lens')).toBeVisible();
        await page.locator('#command-open').click();
        await page.locator('#command-input').fill('focused node');
        expect(await page.locator('.command-row').count()).toBeGreaterThanOrEqual(3);
        await page.keyboard.press('Escape');

        await page.locator('#command-open').click();
        await page.locator('#command-input').fill('Focus the inspector');
        await page.keyboard.press('Enter');
        await expect(page.locator('#focus-lens [role="tab"][aria-selected="true"]')).toBeFocused();
        expect(errors).toEqual([]);
    });

    test('chrome follows direction without losing tab order', async ({ page }) => {
        const errors = await boot(page);
        await page.evaluate(() => {
            document.documentElement.dir = 'rtl';
            const pi = (window as any).__pi;
            pi.reveal(pi.edges()[0].target);
        });
        await expect(page.locator('#focus-lens')).toBeVisible();
        expect(
            await page.evaluate(() => getComputedStyle(document.documentElement).direction),
        ).toBe('rtl');
        expect(
            await page.evaluate(() => {
                (document.querySelector('#settings-menu') as HTMLElement).setAttribute('open', '');
                return getComputedStyle(document.querySelector('#settings-menu > div')!)
                    .insetInlineEnd;
            }),
        ).toBe('0px');
        await page.locator('#focus-lens [data-tab-target="detail"]').focus();
        await page.keyboard.press('ArrowLeft');
        expect(await page.evaluate(() => (window as any).__pi.inspectorTab())).toBe('inner');
        expect(errors).toEqual([]);
    });

    test('the transcript resizer reports its size and keyboard changes', async ({ page }) => {
        await boot(page);
        const handle = page.locator('#transcript-resize');
        await expect(handle).toHaveAttribute('aria-orientation', 'vertical');
        const before = Number(await handle.getAttribute('aria-valuenow'));
        expect(Number(await handle.getAttribute('aria-valuemax'))).toBeGreaterThan(before);
        await handle.focus();
        await page.keyboard.press('ArrowRight');
        await expect
            .poll(async () => Number(await handle.getAttribute('aria-valuenow')))
            .toBeGreaterThan(before);
    });

    test('chrome announces view, transcript and reading outcomes on one channel', async ({
        page,
    }) => {
        const errors = await boot(page);
        const announcer = page.locator('#announcer');
        await expect(announcer).toHaveAttribute('role', 'status');
        await expect(announcer).toHaveAttribute('aria-live', 'polite');

        await page.locator('#transcript-toggle').click();
        await expect(announcer).toContainText('Transcript collapsed');
        await page.locator('#transcript-toggle').click();
        await expect(announcer).toContainText('Transcript expanded');
        await page.locator('#settings-menu summary').click();
        await page.locator('#read-toggle').click();
        await expect(announcer).toContainText('Reading view opened');
        await page.locator('#reading-close').click();
        await expect(announcer).toContainText('Reading view closed');
        await page.locator('#surface-map').click();
        await expect(announcer).toContainText('map surface');
        await page.evaluate(() => (window as any).__pi.openRailPanel('rail-share'));
        await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.locator('#permalink-copy').click();
        await expect(announcer).toContainText(/Link copied to clipboard|Copy failed/);
        expect(errors).toEqual([]);
    });

    test('play toggles into stop and restores the layout', async ({ page }) => {
        const errors = await boot(page);
        await page.evaluate(() => (window as any).__pi.openRailPanel('rail-learn'));
        const play = page.locator('#play-start');
        await expect(play).toHaveText('Play');
        await play.click();
        await expect(play).toHaveText('Stop');
        await expect(play).toHaveAttribute('data-active', 'true');
        await expect(page.locator('#announcer')).toContainText('Playing zero-g');
        await play.click();
        await expect(play).toHaveText('Play');
        await expect(play).toHaveAttribute('data-active', 'false');
        await expect(page.locator('#announcer')).toContainText('Play stopped');
        expect(errors).toEqual([]);
    });

    test('reference maps render from the same table as command help', async ({ page }) => {
        const errors = await boot(page);
        const entries: readonly { hint?: string; label: string }[] = await page.evaluate(() =>
            (window as any).__pi.help(),
        );
        const keys = entries
            .map((entry) => entry.hint)
            .filter((hint): hint is string => Boolean(hint && !hint.includes('.')));
        await expect(page.locator('#keyboard-map .reference-row')).toHaveCount(keys.length);
        const text = await page.locator('#keyboard-map').textContent();
        for (const key of keys) expect(text).toContain(key);
        expect(await page.locator('#mouse-map .reference-row').count()).toBeGreaterThan(4);
        expect(errors).toEqual([]);
    });
});
