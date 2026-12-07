import { expect, test } from '@playwright/test';
import { boot } from './helpers';

test.skip(!process.env.SG_REPL_PROOF, 'capture-only: SG_REPL_PROOF=1');
test.use({ video: { mode: 'on', size: { width: 1280, height: 800 } } });
test.setTimeout(300_000);

test('demo tour: spine, expand, lens, prompt, fork, approve, rewind, server', async ({
    page,
}) => {
    const errors = await boot(page, '?shot=basic-turn');
    await page.waitForTimeout(1800);

    // Expand the answer line's attached tool facts, then open the graph lens.
    const answer = page.locator('.line[data-node-id="d:1:entry:1-answer"]');
    await answer.scrollIntoViewIfNeeded();
    await answer.locator('.fold-btn').click();
    await page.waitForTimeout(1500);
    await answer.click();
    await page.keyboard.press('e');
    await expect(page.locator('#lens canvas')).toBeVisible();
    await page.waitForTimeout(3000);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);

    // Prompt -> committed answer inline.
    await page.fill('#prompt-input', 'Reply with exactly: ready.');
    await page.click('#send');
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-assistant"]')).toBeVisible();
    await page.waitForTimeout(2000);

    // Find highlights the committed answer.
    await page.keyboard.press('Control+f');
    await page.fill('#find-input', 'ready');
    await page.waitForTimeout(1500);
    await page.keyboard.press('Escape');
    await page.click('#spine .line[data-node-id="d:1:entry:local-1-user"]');

    // Fork at the selected entry.
    await page.locator('#fork-button').click();
    await expect(page.locator('#tabs button[aria-selected="true"]')).toHaveText('Conversation 2');
    await page.waitForTimeout(1800);

    // Sleeping approval settles.
    await boot(page, '?shot=sleeping-approval');
    await expect(page.locator('#tasks')).toBeVisible();
    await page.waitForTimeout(1200);
    await page.locator('#tasks button').click();
    await expect(page.locator('#tasks')).toBeHidden();
    await page.waitForTimeout(1500);

    // Rewind the op log.
    await page.locator('#asof').fill('2');
    await expect(page.locator('#asof-badge')).toContainText('read-only');
    await page.waitForTimeout(1800);

    // Hybrid WebGL spine: same lines as graph nodes, fractal zoom bands.
    await boot(page, 'hybrid.html?shot=basic-turn');
    await expect(page.locator('#graph canvas')).toBeVisible();
    await page.waitForTimeout(1500);
    // Hovering the (otherwise invisible) transcript chrome lights its frame.
    const frameHead = await page.locator('#frame-head').boundingBox();
    if (frameHead) {
        await page.mouse.move(frameHead.x + 40, frameHead.y + 10);
        await page.waitForTimeout(1500);
    }
    await page.mouse.move(480, 350);
    await page.mouse.wheel(0, -700);
    await page.waitForTimeout(1800);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1800);
    await page.keyboard.press('0');
    await page.waitForTimeout(1800);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(1800);

    // Segments layout + satellite chips at the expanded line.
    await page.selectOption('#layout-mode', 'segments');
    await page.waitForTimeout(1800);
    await page.selectOption('#expand-style', 'satellites');
    await page.waitForTimeout(1400);
    await page.mouse.wheel(0, -500);
    await page.waitForTimeout(1800);
    await page.selectOption('#layout-mode', 'organic');
    await page.waitForTimeout(2400);
    await page.selectOption('#layout-mode', 'spine');
    await page.waitForTimeout(1200);

    // Mixers live in the Features panel now; open it for this segment.
    await page.locator('#features-toggle').click();
    await page.waitForTimeout(800);

    // Salience by role: user lines grow, tools/boundaries shrink.
    await page.selectOption('#salience-mode', 'role');
    await page.waitForTimeout(2000);

    // Orbit: neighbours arc around the selected line.
    await page.check('#orbit-toggle');
    await page.waitForTimeout(2000);
    await page.uncheck('#orbit-toggle');
    await page.waitForTimeout(800);

    // Radial layout + paper theme: same graph, different arrangements.
    await page.selectOption('#layout-mode', 'radial');
    await page.waitForTimeout(2200);
    await page.selectOption('#layout-mode', 'spine');
    await page.selectOption('#theme-mode', 'paper');
    await page.waitForTimeout(1800);
    await page.selectOption('#theme-mode', 'midnight');
    await page.waitForTimeout(800);

    // Focus layout + ghost future.
    await page.selectOption('#layout-mode', 'focus');
    await page.waitForTimeout(2000);
    await page.selectOption('#layout-mode', 'spine');
    await page.check('#ghost-toggle');
    await page.waitForTimeout(1600);
    await page.uncheck('#ghost-toggle');
    await page.waitForTimeout(800);

    // Stream + swimlanes: river flow, then time-as-chart lanes.
    await page.selectOption('#layout-mode', 'stream');
    await page.waitForTimeout(1800);
    await page.selectOption('#layout-mode', 'swim');
    await page.waitForTimeout(1800);
    await page.selectOption('#layout-mode', 'spine');
    await page.waitForTimeout(1000);

    // Right-click context menu on a line node.
    {
        const box = await page.locator('#graph canvas').boundingBox();
        const pos = await page.evaluate(
            () =>
                (
                    window as never as {
                        __piHybrid: { screenOf: (t: string) => { x: number; y: number } | undefined };
                    }
                ).__piHybrid.screenOf('d:1:entry:1-answer'),
        );
        if (box && pos) {
            await page.evaluate((target) => {
                const el = document.querySelector(`.sg-terminal-line[data-node-id="${target}"]`);
                if (!el) throw new Error(`no line element for ${target}`);
                const r = el.getBoundingClientRect();
                el.dispatchEvent(
                    new MouseEvent('contextmenu', {
                        bubbles: true,
                        cancelable: true,
                        clientX: r.left + r.width / 2,
                        clientY: r.top + r.height / 2,
                    }),
                );
            }, 'd:1:entry:1-answer');
            await page.waitForTimeout(1400);
            await page.locator('#ctx-menu button', { hasText: 'Attach' }).first().click({ timeout: 4000 }).catch(() => undefined);
            await page.waitForTimeout(1000);
        }
        // Transcript frame font grows independently of graph zoom.
        await page.locator('#frame-font-up').click();
        await page.locator('#frame-font-up').click();
        await page.waitForTimeout(1200);
    }

    await page.locator('#features-toggle').click();

    // Timeline ruler: scrub the op log, then replay a few steps.
    await page.locator('#timeline').click({ position: { x: 320, y: 15 } });
    await page.waitForTimeout(1500);
    await page.locator('#replay-button').click();
    await page.waitForTimeout(2600);
    await page.locator('#replay-button').click();

    // Chapter bar jump + all-tabs ghost graph.
    await page.locator('#chapter-bar button').first().click();
    await page.waitForTimeout(1500);
    await page.locator('#features-toggle').click();
    await page.check('#all-tabs-toggle');
    await page.waitForTimeout(2000);
    await page.uncheck('#all-tabs-toggle');
    await page.waitForTimeout(800);

    // Real server round-trip over SSE.
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?server=1');
    await expect(page.locator('#status')).toContainText('Connected', { timeout: 15_000 });
    await page.fill('#prompt-input', 'Capital of France?');
    await page.click('#send');
    await expect(page.locator('#spine')).toContainText('Paris.', { timeout: 15_000 });
    await page.waitForTimeout(2200);

    expect(errors).toEqual([]);
});
