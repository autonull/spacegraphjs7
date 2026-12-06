import { expect, test, type APIRequestContext } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { SessionInfo } from '../src/api';
import { SESSION_SHOTS, type SessionShot } from '../src/session-shots';
import { boot, call, openPanel } from './boot';

const OUT =
    process.env.SG_DURABLE_SHOTS ?? resolve(import.meta.dirname, '../../../docs/screenshots');
const API = `http://127.0.0.1:${process.env.PI_DURABLE_SERVER_PORT ?? 8788}`;
mkdirSync(OUT, { recursive: true });
const requested = process.env.SG_DURABLE_SESSION_SHOT?.split(',')
    .map((id) => id.trim())
    .filter(Boolean);
const shots: readonly SessionShot[] = requested?.length
    ? SESSION_SHOTS.filter((shot) => requested.includes(shot.id))
    : SESSION_SHOTS;

const sessions = async (request: APIRequestContext): Promise<readonly SessionInfo[]> =>
    (await (await request.get(`${API}/api/conversations`)).json()) as readonly SessionInfo[];

const seed = async (request: APIRequestContext, prompt: string, name?: string): Promise<string> => {
    const created = (await (
        await request.post(`${API}/api/conversations`, { data: { agent: 'faux-1' } })
    ).json()) as { id: string };
    await request.post(`${API}/api/conversations/${created.id}/prompt`, {
        data: { text: prompt, requestId: `shot-${created.id}` },
    });
    await expect
        .poll(
            async () =>
                (await sessions(request)).find((row) => row.id === created.id)?.content.length,
        )
        .toBeGreaterThan(prompt.length);
    if (name) await request.post(`${API}/api/conversations/${created.id}/name`, { data: { name } });
    return created.id;
};

test.beforeAll(async ({ request }) => {
    if (!process.env.SG_DURABLE_SHOTS) return;
    await seed(request, 'Capital of France?');
    await seed(request, 'Summarise the report', 'Auth review');
});

for (const shot of shots) {
    test(`session shot: ${shot.id} — ${shot.title}`, async ({ page }) => {
        test.skip(
            !process.env.SG_DURABLE_SHOTS,
            'capture-only: use pnpm --filter pi-durable shots:sessions',
        );
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.setViewportSize({ width: 1600, height: 1000 });
        const errorsFromBoot = await boot(page);
        errors.push(...errorsFromBoot);
        await openPanel(page, 'Sessions');
        if (shot.rtl) await call(page, 'setDirection', 'rtl');
        if (shot.search) await page.fill('#session-search', shot.search);
        const row = page.locator('#session-list .session-row').first();
        await expect(row).toBeVisible();
        if (shot.action === 'recap') {
            await row.getByRole('button', { name: /Recap/ }).click();
            await expect(page.locator('#status-outcomes')).toContainText('Recap for session');
        }
        if (shot.action === 'rename') {
            await row.getByRole('button', { name: /Rename/ }).click();
            await expect(page.locator('#session-name-input')).toBeVisible();
        }
        if (shot.action === 'focus') {
            await page.keyboard.press('Escape');
            await call(page, 'setView', 'graph');
            const representation = await call<{ readonly nodeIDs: readonly string[] }>(
                page,
                'representation',
            );
            const target =
                representation.nodeIDs.find((id) => id.includes('entry')) ??
                representation.nodeIDs[0];
            if (target) await call(page, 'focus', target);
            await expect(page.locator('.durable-card[data-current="true"]')).toHaveCount(1);
        }
        const file = resolve(OUT, shot.file);
        mkdirSync(dirname(file), { recursive: true });
        await page.screenshot({ path: file, animations: 'disabled' });
        expect(errors).toEqual([]);
    });
}
