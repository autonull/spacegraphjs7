import {
    allowClipboard,
    clickDock,
    defOf,
    dockAreaOf,
    dockPointOf,
    drag,
    expect,
    framePointOf,
    mirrorTextOf,
    modelNodeOf,
    nodeSizeOf,
    reload,
    test,
    waitNode,
    zt,
} from './support';
import { matrixOf } from '../scripts/harness';

test('the control satellite is a graph node with font and grid steppers', async ({ page }) => {
    expect(await modelNodeOf(page, 'build:panel')).toBeUndefined();
    expect(await zt(page, 'panelOpen', 'build')).toBe(false);

    await zt(page, 'togglePanel', 'build');
    await page.waitForTimeout(400);
    await waitNode(page, 'build:panel');
    expect(await zt(page, 'panels')).toEqual(['build']);
    const model = await page.evaluate(() => window.__zt.renderer.getModel());
    expect(model?.nodes.map((node) => node.id)).toContain('build:panel');
    // The satellite attends its terminal; it never rivals it for space.
    const termSize = await nodeSizeOf(page, 'build:screen');
    const panelSize = await nodeSizeOf(page, 'build:panel');
    expect(panelSize[0]).toBeLessThan(termSize[0] * 0.6);
    expect(panelSize[1]).toBeLessThan(termSize[1] * 0.75);
    // The plate is a native node, not a DOM card.
    await expect(page.locator('[data-node-id="build:panel"]')).toHaveCount(0);

    const before = await defOf(page, 'build');
    await clickDock(page, 'build:panel', 'font-up');
    await page.waitForTimeout(300);
    const grown = await defOf(page, 'build');
    expect(grown.scale).toBeCloseTo(before.scale + 0.1, 2);
    expect(grown.columns).toBe(before.columns);
    expect(grown.rows).toBe(before.rows);

    await clickDock(page, 'build:panel', 'cols-up');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'build')).columns).toBe(before.columns + 4);

    // The shell is untouched: steppers act on their own terminal only.
    expect((await defOf(page, 'shell')).scale).toBeCloseTo(1, 2);

    await clickDock(page, 'build:panel', 'hide');
    await page.waitForTimeout(300);
    await expect.poll(() => modelNodeOf(page, 'build:panel')).toBeUndefined();
    expect(await zt(page, 'panels')).toEqual([]);

    // Diving on the title bar frames and focuses only — the satellite
    // opens from its own ⚙ button, never as a side effect of zooming.
    const buildHead = await framePointOf(page, 'build', 'head');
    await page.mouse.dblclick(buildHead.x, buildHead.y);
    await page.waitForTimeout(500);
    expect(await zt(page, 'focused')).toBe('build');
    expect(await zt(page, 'panelOpen', 'build')).toBe(false);
    await expect.poll(() => modelNodeOf(page, 'build:panel')).toBeUndefined();
});

test('raising a terminal restacks its open panel with the window', async ({ page }) => {
    await zt(page, 'togglePanel', 'build');
    await zt(page, 'togglePanel', 'shell');
    await waitNode(page, 'build:panel');
    await waitNode(page, 'shell:panel');
    const panelZ = () =>
        page.evaluate(() => {
            const nodes = window.__zt.renderer.getModel()?.nodes ?? [];
            const z = (id: string) => nodes.find((node) => node.id === id)?.position[2] ?? NaN;
            return { build: z('build:panel'), shell: z('shell:panel') };
        });
    // Seed order: build sits below shell in the stack.
    const initial = await panelZ();
    expect(initial.shell).toBeGreaterThan(initial.build);
    await zt(page, 'setFocused', 'build');
    await page.waitForTimeout(300);
    const raised = await panelZ();
    expect(raised.build).toBeGreaterThan(raised.shell);
});

test('the control satellite copies the terminal working directory', async ({ page }) => {
    await allowClipboard(page);
    await zt(page, 'togglePanel', 'shell');
    await page.waitForTimeout(400);
    const cwd = await zt(page, 'cwd', 'shell');
    expect(cwd).toBeTruthy();
    // The panel-open camera fit is still tweening on a cold PTY boot, so one
    // click at a computed point can land stale: re-click at the live point
    // until the copy lands rather than trusting a single shot.
    await expect
        .poll(
            async () => {
                await clickDock(page, 'shell:panel', 'cwd');
                return page.evaluate(() => navigator.clipboard.readText());
            },
            { timeout: 8000 },
        )
        .toBe(cwd);
    expect(await page.locator('#status').textContent()).toContain('copied cwd');
});

test('the on-screen keyboard types with sticky modifiers and survives reload', async ({ page }) => {
    // The notes terminal docks its keyboard below every seeded window, so
    // no neighbour frame plate can cover the keys at any viewport.
    await zt(page, 'setFocused', 'notes');
    await page.keyboard.press('Control+Shift+KeyK');
    await page.waitForTimeout(500);
    await waitNode(page, 'notes:keyboard');
    expect(await zt(page, 'keyboards')).toEqual(['notes']);
    await zt(page, 'fitPanel', 'notes');
    await page.waitForTimeout(800);
    // The keyboard attends its terminal; it never rivals it for space.
    const termSize = await nodeSizeOf(page, 'notes:screen');
    const kbSize = await nodeSizeOf(page, 'notes:keyboard');
    expect(kbSize[0]).toBeLessThan(termSize[0] * 0.75);
    expect(kbSize[1]).toBeLessThan(termSize[1] * 0.6);
    // The keyboard is a native plate, not a DOM card.
    await expect(page.locator('[data-node-id="notes:keyboard"]')).toHaveCount(0);

    // Shift is sticky for one keypress: ⇧ then q types a capital Q. The
    // pressed state rides the a11y mirror item (on/off), as aria-pressed did.
    await clickDock(page, 'notes:keyboard', 'shift');
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('toggle');
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('on');
    await clickDock(page, 'notes:keyboard', 'q');
    await clickDock(page, 'notes:keyboard', 'z');
    await clickDock(page, 'notes:keyboard', 'z');
    await clickDock(page, 'notes:keyboard', 'Enter');
    await page.waitForTimeout(600);
    expect(await zt(page, 'text', 'notes')).toContain('Qzz');
    // The modifier consumed itself.
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('off');

    // Mirror activation sends once, like a press: ⇧ in the list, then q on
    // the plate types a capital Q on the new line.
    await page.evaluate(() => {
        [...document.querySelectorAll<HTMLLIElement>('[data-sg-a11y-mirror] li')]
            .find((li) => li.textContent === '⇧ — toggle — off')
            ?.click();
    });
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('on');
    await clickDock(page, 'notes:keyboard', 'q');
    // The capital landed at the prompt (fish may autosuggest after it, so
    // no word boundary follows the Q); submitting it errors as a command.
    await expect
        .poll(async () => await zt(page, 'text', 'notes'), { timeout: 5000 })
        .toMatch(/❯ Q/);
    await clickDock(page, 'notes:keyboard', 'Enter');
    await expect
        .poll(async () => await zt(page, 'text', 'notes'), { timeout: 5000 })
        .toContain('Unknown command: Q');

    // Open state persists with the layout.
    await reload(page);
    await page.waitForTimeout(600);
    await waitNode(page, 'notes:keyboard');
    expect(await zt(page, 'keyboardOpen', 'notes')).toBe(true);

    // The head carries no title label — the × button alone hides it.
    await clickDock(page, 'notes:keyboard', 'close');
    await page.waitForTimeout(400);
    await expect.poll(() => modelNodeOf(page, 'notes:keyboard')).toBeUndefined();

    await zt(page, 'setFocused', 'notes');
    await page.keyboard.press('Control+Shift+KeyK');
    await page.waitForTimeout(400);
    await waitNode(page, 'notes:keyboard');
    await page.keyboard.press('Control+Shift+KeyK');
    await page.waitForTimeout(400);
    await expect.poll(() => modelNodeOf(page, 'notes:keyboard')).toBeUndefined();
    expect(await zt(page, 'keyboards')).toEqual([]);
});

test('the on-screen keyboard navigates the line and repeats held keys', async ({ page }) => {
    await zt(page, 'setFocused', 'notes');
    await page.keyboard.press('Control+Shift+KeyK');
    await page.waitForTimeout(500);
    await waitNode(page, 'notes:keyboard');
    await zt(page, 'fitPanel', 'notes');
    await page.waitForTimeout(800);

    // Home returns to the start of the draft: the z lands before 'echo hi'.
    await page.keyboard.type('echo hi');
    await page.waitForTimeout(300);
    await clickDock(page, 'notes:keyboard', 'Home');
    await page.keyboard.type('z');
    await page.waitForTimeout(200);
    await clickDock(page, 'notes:keyboard', 'Enter');
    await page.waitForTimeout(600);
    expect(await zt(page, 'text', 'notes')).toContain('zecho hi');

    // Holding a key repeats it after the initial press.
    const aBox = await dockAreaOf(page, 'notes:keyboard', 'a');
    await page.mouse.move(aBox.x + aBox.width / 2, aBox.y + aBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(950);
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await zt(page, 'text', 'notes')).toMatch(/a{4,}/);
});

test('a satellite parks where dragged, follows its terminal, side-toggle unparks', async ({
    page,
}) => {
    const panelPos = () =>
        page.evaluate(
            () =>
                window.__zt.renderer.getModel()?.nodes.find((node) => node.id === 'shell:panel')
                    ?.position,
        );
    await zt(page, 'togglePanel', 'shell');
    await page.waitForTimeout(900);
    const before = await panelPos();
    if (!before) throw new Error('no shell panel node');
    const head = await dockPointOf(page, 'shell:panel', 'head');
    await drag(page, head, { x: head.x + 70, y: head.y + 50 }, 10);
    await page.waitForTimeout(500);
    const parked = await panelPos();
    if (!parked) throw new Error('no shell panel node after park');
    expect(Math.hypot(parked[0] - before[0], parked[1] - before[1])).toBeGreaterThan(10);

    const termBefore = (await defOf(page, 'shell')).offset;
    const termHead = await framePointOf(page, 'shell', 'head');
    await drag(page, termHead, { x: termHead.x + 120, y: termHead.y + 60 }, 10);
    await page.waitForTimeout(500);
    const termAfter = (await defOf(page, 'shell')).offset;
    const moved = await panelPos();
    if (!moved) throw new Error('no shell panel node after move');
    const panelDelta = [moved[0] - parked[0], moved[1] - parked[1]];
    const termDelta = [termAfter[0] - termBefore[0], termAfter[1] - termBefore[1]];
    expect(Math.abs(panelDelta[0] - termDelta[0])).toBeLessThan(Math.abs(termDelta[0]) * 0.4 + 20);
    expect(Math.abs(panelDelta[1] - termDelta[1])).toBeLessThan(Math.abs(termDelta[1]) * 0.4 + 20);

    await clickDock(page, 'shell:panel', 'side');
    await page.waitForTimeout(500);
    const unparked = await panelPos();
    if (!unparked) throw new Error('no shell panel node after side toggle');
    // Side-toggle clears the parked offset and flips sides (shell seeds
    // left, so it now parks right): centre = terminal right edge + gap +
    // half the panel, recomputed from the model nodes themselves.
    const model = await page.evaluate(() => window.__zt.renderer.getModel());
    const screen = model?.nodes.find((node) => node.id === 'shell:screen');
    const panel = model?.nodes.find((node) => node.id === 'shell:panel');
    if (!screen || !panel) throw new Error('missing model nodes');
    const termRight = screen.position[0] + screen.size![0] / 2;
    const expectedCentre = termRight + 12 + panel.size![0] / 2;
    expect(Math.abs(unparked[0] - expectedCentre)).toBeLessThan(40);
});

test('a satellite parked over its terminal still answers its steppers', async ({ page }) => {
    await zt(page, 'togglePanel', 'shell');
    await page.waitForTimeout(900);
    // Park the panel over the shell matrix itself: presses resolve to the
    // plate areas host-side (the frame grip seam), never to the matrix.
    const head = await dockPointOf(page, 'shell:panel', 'head');
    const shellBox = (await matrixOf(page, 'shell')).box;
    const centre = { x: shellBox.x + shellBox.width / 2, y: shellBox.y + shellBox.height / 2 };
    await drag(page, head, { x: centre.x, y: centre.y }, 12);
    await page.waitForTimeout(600);
    await zt(page, 'setFocused', 'build');

    const before = await defOf(page, 'shell');
    await clickDock(page, 'shell:panel', 'font-up');
    await page.waitForTimeout(300);
    expect((await defOf(page, 'shell')).scale).toBeCloseTo(before.scale + 0.1, 2);
    // The press belonged to the plate, not the matrix under it.
    expect(await zt(page, 'focused')).toBe('build');
});

test('a reopened window starts its keyboard without stale modifiers', async ({ page }) => {
    await zt(page, 'addTerminal');
    await page.waitForTimeout(400);
    const key = (await zt(page, 'defs')).at(-1)!.key;
    await page.keyboard.press('Control+Shift+KeyK');
    await waitNode(page, `${key}:keyboard`);
    await zt(page, 'fitPanel', key);
    await page.waitForTimeout(800);
    await clickDock(page, `${key}:keyboard`, 'shift');
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('on');

    // The window closes with its keyboard open; the reopen restores that
    // state, but the sticky Shift died with the old session.
    await page.keyboard.press('Control+Shift+KeyW');
    await page.waitForTimeout(400);
    expect(await zt(page, 'keyboards')).toEqual([]);
    await page.keyboard.press('Control+Shift+KeyZ');
    await waitNode(page, `${key}:keyboard`);
    await expect.poll(() => mirrorTextOf(page, '⇧'), { timeout: 5000 }).toContain('off');
});
