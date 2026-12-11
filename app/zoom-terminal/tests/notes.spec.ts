import { allowClipboard, expect, framePointOf, test, zt } from './support';
import { readyOf } from '../scripts/harness';

test('a note is a node in the space: editable, movable, pinnable', async ({ page }) => {
    await page.locator('#add-note').click();
    await page.waitForTimeout(400);
    const [key] = await zt(page, 'notes');
    expect(key).toMatch(/^note:/);

    await page.keyboard.type('ship the retry loop');
    await page.waitForTimeout(400);
    expect(await page.locator(`[data-node-id="${key}"] .node-content`).textContent()).toBe(
        'ship the retry loop',
    );

    const before = await page.locator(`[data-node-id="${key}"]`).boundingBox();
    // Grab the title end of the head: at this width the head's exact centre
    // falls on the pin button, which (correctly) refuses to start a drag.
    const headCentre = await framePointOf(page, key, 'head');
    const head = { x: headCentre.x - 60, y: headCentre.y };
    await page.mouse.move(head.x, head.y);
    await page.mouse.down();
    await page.mouse.move(head.x + 120, head.y + 70, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await page.locator(`[data-node-id="${key}"]`).boundingBox();
    expect(after!.x - before!.x).toBeGreaterThan(80);
    const draggedPos = await page.evaluate(
        (k) => window.__zt.renderer.getModel()?.nodes.find((n) => n.id === k)?.position,
        key,
    );

    // Pinning swaps the node for a fixed widget, keeping the text; unpinning
    // brings the node back.
    const pinPoint = await framePointOf(page, key, 'pin');
    await page.mouse.click(pinPoint.x, pinPoint.y);
    await page.waitForTimeout(400);
    expect(await zt(page, 'notes')).toHaveLength(0);
    const sticky = page.locator(`.zt-sticky[data-zt-note="${key.split(':')[1]}"] .meta-body`);
    await expect(sticky).toHaveText('ship the retry loop');

    await page.locator(`.zt-sticky[data-zt-note="${key.split(':')[1]}"] [data-act="pin"]`).click();
    await page.waitForTimeout(500);
    expect(await zt(page, 'notes')).toEqual([key]);
    expect(await page.locator(`[data-node-id="${key}"] .node-content`).textContent()).toBe(
        'ship the retry loop',
    );

    // Notes persistence is on (TODO7 §1 step 2): text and the dragged
    // position survive a reload.
    await page.reload();
    await readyOf(page);
    await page.waitForTimeout(600);
    expect(await zt(page, 'notes')).toEqual([key]);
    expect(await page.locator(`[data-node-id="${key}"] .node-content`).textContent()).toBe(
        'ship the retry loop',
    );
    const restoredPos = await page.evaluate(
        (k) => window.__zt.renderer.getModel()?.nodes.find((n) => n.id === k)?.position,
        key,
    );
    expect(Math.abs(restoredPos![0] - draggedPos![0])).toBeLessThan(25);
    expect(Math.abs(restoredPos![1] - draggedPos![1])).toBeLessThan(25);
});

test('a note copies its text from the frame head and the pinned widget', async ({ page }) => {
    await allowClipboard(page);
    await page.locator('#add-note').click();
    await page.waitForTimeout(400);
    const [key] = await zt(page, 'notes');
    await page.keyboard.type('ship the retry loop');
    await page.waitForTimeout(400);

    const copyPoint = await framePointOf(page, key, 'copy');
    await page.mouse.click(copyPoint.x, copyPoint.y);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('ship the retry loop');
    expect(await page.locator('#status').textContent()).toContain('copied note');

    const pinPoint = await framePointOf(page, key, 'pin');
    await page.mouse.click(pinPoint.x, pinPoint.y);
    await page.waitForTimeout(400);
    // Scramble the clipboard, then copy again from the pinned widget.
    await page.evaluate(() => navigator.clipboard.writeText('stale'));
    await page.locator(`.zt-sticky[data-zt-note="${key.split(':')[1]}"] [data-act="copy"]`).click();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('ship the retry loop');
});

test('a note dragged over a window head owns the overlap cleanly', async ({ page }) => {
    await page.goto('/?mode=sim');
    await readyOf(page);
    await zt(page, 'addNote');
    await page.waitForTimeout(700);
    const [noteKey] = await zt(page, 'notes');
    await zt(page, 'setFocused', 'logs');
    await page.waitForTimeout(400);

    // Drag the note so its card covers the logs head (the 09-note shape).
    const noteHead = await framePointOf(page, noteKey, 'head');
    const logsHead = await framePointOf(page, 'logs', 'head');
    await page.mouse.move(noteHead.x, noteHead.y);
    await page.mouse.down();
    await page.mouse.move(logsHead.x, logsHead.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(700);

    // Inside the note∩logs overlap the note must be on top: no terminal
    // chrome slicing across the card, and the press must not land on logs.
    const probe = await page.evaluate((key) => {
        const note = document.querySelector(`[data-node-id="${key}"]`)?.getBoundingClientRect();
        const logs = window.__zt.screenBox('logs');
        if (!note || !logs) return null;
        const x = Math.max(note.left, logs.x) + 10;
        const y = Math.max(note.top, logs.y) + 10;
        return x < Math.min(note.right, logs.x + logs.width) &&
            y < Math.min(note.bottom, logs.y + logs.height)
            ? { x, y }
            : null;
    }, noteKey);
    if (!probe) throw new Error('note does not overlap logs after drag');
    const top = await page.evaluate((pt: { x: number; y: number }) => {
        const el = document.elementFromPoint(pt.x, pt.y);
        return (
            el?.closest?.('[data-node-id]')?.getAttribute('data-node-id') ??
            el?.closest?.('[data-zt-key]')?.getAttribute('data-zt-key') ??
            el?.tagName ??
            'none'
        );
    }, probe);
    expect(top).not.toBe('logs');
    expect(top).toContain(noteKey);

    await zt(page, 'setFocused', 'logs');
    await page.waitForTimeout(500);
    await page.mouse.click(probe.x, probe.y);
    await page.waitForTimeout(300);
    expect(await zt(page, 'focused')).not.toBe('logs');
});
