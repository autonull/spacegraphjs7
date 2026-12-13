import { expect, reload, test, typeIn, zt } from './support';

test('a reload reattaches the same PTY session', async ({ page }) => {
    await typeIn(page, 'shell', 'echo ZT_ATTACH_MARKER');
    await page.waitForTimeout(600);
    expect(await zt(page, 'text', 'shell')).toContain('ZT_ATTACH_MARKER');
    const sessionId = await zt(page, 'sessionId', 'shell');
    expect(sessionId).toBeTruthy();

    await reload(page);
    await page.waitForTimeout(900);
    // Same host session: the id and the mirrored line survived the reload,
    // so the page did not spawn a second shell for the window.
    expect(await zt(page, 'sessionId', 'shell')).toBe(sessionId);
    expect(await zt(page, 'text', 'shell')).toContain('ZT_ATTACH_MARKER');
});

test('a detached PTY session keeps its shell and reattaches', async ({ page }) => {
    await typeIn(page, 'shell', 'echo ZT_DETACH_MARKER');
    await page.waitForTimeout(600);
    await zt(page, 'detachPty', 'shell');
    await page.waitForTimeout(400);
    // Detached: the window keeps its screen and says so; the shell runs on.
    expect(await zt(page, 'text', 'shell')).toContain('[pty detached');
    await expect(page.locator('#status')).toContainText('detached');
    expect(await zt(page, 'closedCount')).toBe(0);

    await zt(page, 'attachPty', 'shell');
    await page.waitForTimeout(900);
    // The retained mirror replays: the pre-detach line is back.
    expect(await zt(page, 'text', 'shell')).toContain('ZT_DETACH_MARKER');
});

test('a session past its TTL relaunches with a notice', async ({ page }) => {
    await typeIn(page, 'shell', 'echo ZT_TTL_MARKER');
    await page.waitForTimeout(600);
    const before = await zt(page, 'sessionId', 'shell');
    expect(before).toBeTruthy();
    await zt(page, 'detachPty', 'shell');
    // The suite's reattach window is 2.5 s: wait for the sweep to retire
    // the shell, then ask for it back.
    await page.waitForTimeout(4000);
    await zt(page, 'attachPty', 'shell');
    await page.waitForTimeout(1500);
    // The host no longer knew the session: the saved program relaunched,
    // and the new shell does not carry the old scrollback.
    expect(await zt(page, 'sessionId', 'shell')).not.toBe(before);
    expect(await zt(page, 'text', 'shell')).not.toContain('ZT_TTL_MARKER');
    await expect(page.locator('#status')).toContainText('session lost');
    await expect(page.locator('#a11y-live')).toContainText('session lost');
});

test('a second client takes the session and the first detaches', async ({ page }) => {
    await typeIn(page, 'shell', 'echo ZT_TAKEOVER_MARKER');
    await page.waitForTimeout(600);
    const sessionId = await zt(page, 'sessionId', 'shell');
    expect(sessionId).toBeTruthy();

    // A second client attaches the same session, as another tab would.
    const replayed = await page.evaluate(async (id) => {
        const socket = new WebSocket(`ws://${location.host}/pty`);
        await new Promise<void>((resolve) => {
            socket.onopen = () => resolve();
        });
        socket.send(JSON.stringify({ type: 'attach', sessionId: id, cols: 80, rows: 24 }));
        const lines = await new Promise<string>((resolve) => {
            socket.onmessage = (event) => {
                const msg = JSON.parse(String(event.data)) as {
                    type?: string;
                    lines?: { text: string }[];
                };
                if (msg.type === 'screen' && msg.lines)
                    resolve(msg.lines.map((line) => line.text).join('\n'));
            };
        });
        socket.close();
        return lines;
    }, sessionId);

    // The retained mirror replayed to the new client, and the first tab was
    // told and cut while its window keeps the last screen.
    expect(replayed).toContain('ZT_TAKEOVER_MARKER');
    expect(await zt(page, 'text', 'shell')).toContain('[pty detached — opened in another tab]');
});
