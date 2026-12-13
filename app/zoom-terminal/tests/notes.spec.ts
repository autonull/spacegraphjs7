import type { Page } from '@playwright/test';
import {
    allowClipboard,
    bootAt,
    drag,
    expect,
    framePointOf,
    menuClick,
    modelNodeOf,
    reload,
    test,
    zt,
} from './support';

const NOTE_TEXT = 'ship the retry loop';

/** Add a note, type its text, and answer the new note's key. */
const addNote = async (page: Page): Promise<string> => {
    await menuClick(page, 'add-note');
    await page.waitForTimeout(400);
    const [key] = await zt(page, 'notes');
    await page.keyboard.type(NOTE_TEXT);
    await page.waitForTimeout(400);
    return key!;
};

/** The world node's editable body text. */
const noteTextOf = (page: Page, key: string) =>
    page.locator(`[data-node-id="${key}"] .node-content`).textContent();

/** The pinned widget's body for a note key. */
const stickyBodyOf = (page: Page, key: string) =>
    page.locator(`.zt-sticky[data-zt-note="${key.split(':')[1]}"] .meta-body`);

test('notes are editable by default and can be made read-only', async ({ page }) => {
    const lock = page.locator('#notes-lock');
    const welcome = page.locator('.zt-sticky .meta-body');
    await expect(lock).toHaveAttribute('aria-pressed', 'false');
    await expect(welcome).toHaveAttribute('contenteditable', 'true');

    await menuClick(page, 'notes-lock');
    await expect(lock).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.zt-sticky .meta-body')).toHaveAttribute('contenteditable', 'false');

    // The mode survives a reload; toggling it off restores editing.
    await reload(page);
    await expect(page.locator('#notes-lock')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.zt-sticky .meta-body')).toHaveAttribute('contenteditable', 'false');
    await menuClick(page, 'notes-lock');
    await expect(page.locator('#notes-lock')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.zt-sticky .meta-body')).toHaveAttribute('contenteditable', 'true');
});

test('a note is a node in the space: editable, movable, pinnable', async ({ page }) => {
    const key = await addNote(page);
    expect(key).toMatch(/^note:/);
    expect(await noteTextOf(page, key)).toBe(NOTE_TEXT);

    const before = await page.locator(`[data-node-id="${key}"]`).boundingBox();
    // Grab the title end of the head: at this width the head's exact centre
    // falls on the pin button, which (correctly) refuses to start a drag.
    const headCentre = await framePointOf(page, key, 'head');
    const head = { x: headCentre.x - 60, y: headCentre.y };
    await drag(page, head, { x: head.x + 120, y: head.y + 70 }, 10);
    await page.waitForTimeout(300);
    const after = await page.locator(`[data-node-id="${key}"]`).boundingBox();
    expect(after!.x - before!.x).toBeGreaterThan(80);
    const draggedPos = (await modelNodeOf(page, key))?.position;

    // Pinning swaps the node for a fixed widget, keeping the text; unpinning
    // brings the node back.
    const pinPoint = await framePointOf(page, key, 'pin');
    await page.mouse.click(pinPoint.x, pinPoint.y);
    await page.waitForTimeout(400);
    expect(await zt(page, 'notes')).toHaveLength(0);
    await expect(stickyBodyOf(page, key)).toHaveText(NOTE_TEXT);

    await page.locator(`.zt-sticky[data-zt-note="${key.split(':')[1]}"] [data-act="pin"]`).click();
    await page.waitForTimeout(500);
    expect(await zt(page, 'notes')).toEqual([key]);
    expect(await noteTextOf(page, key)).toBe(NOTE_TEXT);

    // Notes persistence is on (TODO7 §1 step 2): text and the dragged
    // position survive a reload.
    await reload(page);
    await page.waitForTimeout(600);
    expect(await zt(page, 'notes')).toEqual([key]);
    expect(await noteTextOf(page, key)).toBe(NOTE_TEXT);
    const restoredPos = (await modelNodeOf(page, key))?.position;
    expect(Math.abs(restoredPos![0] - draggedPos![0])).toBeLessThan(25);
    expect(Math.abs(restoredPos![1] - draggedPos![1])).toBeLessThan(25);
});

test('a note copies its text from the frame head and the pinned widget', async ({ page }) => {
    await allowClipboard(page);
    const key = await addNote(page);

    const copyPoint = await framePointOf(page, key, 'copy');
    await page.mouse.click(copyPoint.x, copyPoint.y);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(NOTE_TEXT);
    expect(await page.locator('#status').textContent()).toContain('copied note');

    const pinPoint = await framePointOf(page, key, 'pin');
    await page.mouse.click(pinPoint.x, pinPoint.y);
    await page.waitForTimeout(400);
    // Scramble the clipboard, then copy again from the pinned widget.
    await page.evaluate(() => navigator.clipboard.writeText('stale'));
    await page.locator(`.zt-sticky[data-zt-note="${key.split(':')[1]}"] [data-act="copy"]`).click();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(NOTE_TEXT);
});

test('a note anchors to a window and sends its last line', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await zt(page, 'addNote');
    await page.waitForTimeout(700);
    const [key] = await zt(page, 'notes');
    await page.keyboard.type(NOTE_TEXT);
    await page.waitForTimeout(400);

    // Drag the note until its centre sits over the shell plate, then anchor.
    const noteHead = await framePointOf(page, key!, 'head');
    const shellHead = await framePointOf(page, 'shell', 'head');
    await drag(page, noteHead, { x: shellHead.x, y: shellHead.y + 60 }, 12);
    await page.waitForTimeout(600);
    const anchorPoint = await framePointOf(page, key!, 'anchor');
    await page.mouse.click(anchorPoint.x, anchorPoint.y);
    await page.waitForTimeout(400);
    expect(await page.locator('#status').textContent()).toContain('note anchored to shell');

    // Ctrl+Enter sends the note's last line to the anchored terminal.
    await page.locator(`[data-node-id="${key}"] .node-content`).click();
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(400);
    expect(await page.locator('#status').textContent()).toContain('sent to shell');
});

test('a note dragged over a window head owns the overlap cleanly', async ({ page }) => {
    await bootAt(page, '/?mode=sim');
    await zt(page, 'addNote');
    await page.waitForTimeout(700);
    const [noteKey] = await zt(page, 'notes');
    await zt(page, 'setFocused', 'logs');
    await page.waitForTimeout(400);

    // Drag the note so its card covers the logs head (the 09-note shape).
    const noteHead = await framePointOf(page, noteKey, 'head');
    const logsHead = await framePointOf(page, 'logs', 'head');
    await drag(page, noteHead, { x: logsHead.x, y: logsHead.y }, 12);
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
