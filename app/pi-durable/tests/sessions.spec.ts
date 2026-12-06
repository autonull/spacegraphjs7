import { expect, test } from '@playwright/test';
import { rmSync } from 'node:fs';
import type { SessionInfo } from '../src/api';
import { boot, call, openPanel } from './boot';
import { startServer } from './server-process';

const PORT = 8801;
const API = `http://127.0.0.1:${process.env.PI_DURABLE_SERVER_PORT ?? 8788}`;
const sessions = async (base: string): Promise<readonly SessionInfo[]> =>
    (await (await fetch(`${base}/api/conversations`)).json()) as readonly SessionInfo[];

test('the browser lists, searches and sorts committed sessions', async ({ page, request }) => {
    const created = (await (
        await request.post(`${API}/api/conversations`, { data: {} })
    ).json()) as { id: string };
    const errors = await boot(page);
    await openPanel(page, 'Sessions');
    await expect(page.locator('#session-list .session-row')).toHaveCount(
        (await call<readonly SessionInfo[]>(page, 'sessionRows')).length,
    );
    await page.fill('#session-search', created.id);
    await expect(page.locator('#session-list .session-row')).toHaveCount(1);
    await expect(page.locator('#session-list .session-row')).toContainText(created.id);
    await page.fill('#session-search', '');
    await page.selectOption('#session-sort', 'size');
    expect(errors).toEqual([]);
});

test('search finds a phrase present only in a committed answer', async ({ page, request }) => {
    const created = (await (
        await request.post(`${API}/api/conversations`, { data: { agent: 'faux-1' } })
    ).json()) as { id: string };
    await request.post(`${API}/api/conversations/${created.id}/prompt`, {
        data: { text: 'Capital of France?', requestId: `search-${created.id}` },
    });
    await expect
        .poll(async () =>
            (await sessions(API)).find((row) => row.id === created.id)?.content.includes('Paris.'),
        )
        .toBe(true);
    const errors = await boot(page);
    await openPanel(page, 'Sessions');
    await page.fill('#session-search', 'Paris.');
    const row = page.locator(`#session-list .session-row[data-session="${created.id}"]`);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('message match');
    expect(errors).toEqual([]);
});

test('recap reports the first prompt and last answer from committed entries', async ({
    page,
    request,
}) => {
    const created = (await (
        await request.post(`${API}/api/conversations`, { data: { agent: 'faux-1' } })
    ).json()) as { id: string };
    await request.post(`${API}/api/conversations/${created.id}/prompt`, {
        data: { text: 'Capital of France?', requestId: `recap-${created.id}` },
    });
    await expect
        .poll(async () =>
            (await sessions(API)).find((row) => row.id === created.id)?.content.includes('Paris.'),
        )
        .toBe(true);
    const errors = await boot(page);
    await openPanel(page, 'Sessions');
    await page.fill('#session-search', created.id);
    await page
        .locator(`#session-list .session-row[data-session="${created.id}"]`)
        .getByRole('button', { name: /Recap/ })
        .click();
    await expect(page.locator('#announcer')).toContainText(`Recap for session ${created.id}`);
    await expect(page.locator('#announcer')).toContainText('Asked: Capital of France?');
    await expect(page.locator('#announcer')).toContainText('Answered: Paris.');
    expect(errors).toEqual([]);
});

test('recap reports an empty session honestly', async ({ page, request }) => {
    const created = (await (
        await request.post(`${API}/api/conversations`, { data: {} })
    ).json()) as { id: string };
    const errors = await boot(page);
    await openPanel(page, 'Sessions');
    await page.fill('#session-search', created.id);
    await page
        .locator(`#session-list .session-row[data-session="${created.id}"]`)
        .getByRole('button', { name: /Recap/ })
        .click();
    await expect(page.locator('#announcer')).toContainText('No committed messages');
    expect(errors).toEqual([]);
});

test('a name is committed, announced and still present after reload', async ({ page, request }) => {
    const created = (await (
        await request.post(`${API}/api/conversations`, { data: {} })
    ).json()) as { id: string };
    const errors = await boot(page);
    await openPanel(page, 'Sessions');
    await page.fill('#session-search', created.id);
    await page
        .locator('#session-list .session-row')
        .getByRole('button', { name: /Rename/ })
        .click();
    await page.fill('#session-name-input', 'Auth review');
    await page.getByRole('button', { name: /Save/ }).click();
    await expect(page.locator('#announcer')).toContainText('Renamed session');
    await expect(page.locator('#session-list .session-row')).toContainText('Auth review');
    await boot(page);
    await openPanel(page, 'Sessions');
    await page.fill('#session-search', 'Auth review');
    await expect(page.locator('#session-list .session-row')).toContainText(created.id);
    expect(errors).toEqual([]);
});

test('Open watches a listed session and makes it the active writable tab', async ({
    page,
    request,
}) => {
    const created = (await (
        await request.post(`${API}/api/conversations`, { data: {} })
    ).json()) as { id: string };
    const errors = await boot(page);
    await openPanel(page, 'Sessions');
    await page.fill('#session-search', created.id);
    await page.locator('#session-list .session-row').getByRole('button', { name: /Open/ }).click();
    await expect(page.locator('#announcer')).toContainText('Opened session');
    expect(await call<string>(page, 'activeTab')).toBe(created.id);
    expect(await call<string[]>(page, 'sessions')).toContain(created.id);
    expect(errors).toEqual([]);
});

test('observer can browse but cannot open or rename', async ({ page }) => {
    const errors = await boot(page, '?observer=1');
    await openPanel(page, 'Sessions');
    const row = page.locator('#session-list .session-row').first();
    await expect(row).toBeVisible();
    await expect(row.getByRole('button', { name: /Open/ })).toBeDisabled();
    await expect(row.getByRole('button', { name: /Rename/ })).toBeDisabled();
    expect(errors).toEqual([]);
});

test('a recovered conversation is browsable and opens writable after restart', async () => {
    let server = await startServer(PORT);
    try {
        const created = (await (
            await fetch(`${server.base}/api/conversations`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: '{}',
            })
        ).json()) as { id: string };
        await server.stop();
        server = await startServer(PORT, { PI_DURABLE_DIR: server.dir });
        const recovered = (await sessions(server.base)).find((row) => row.id === created.id);
        expect(recovered).toMatchObject({ id: created.id, watched: false });
        const opened = await fetch(`${server.base}/api/conversations/${created.id}/open`, {
            method: 'POST',
        });
        expect(opened.ok).toBe(true);
        expect((await sessions(server.base)).find((row) => row.id === created.id)?.watched).toBe(
            true,
        );
    } finally {
        await server.stop();
        rmSync(server.dir, { recursive: true, force: true });
    }
});
