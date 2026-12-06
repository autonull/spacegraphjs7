import { expect, test } from '@playwright/test';
import { rmSync } from 'node:fs';
import { exportURL } from '../src/api';
import { startServer } from './server-process';

const PORT = 8799;
const ORCH_PORT = 8898;

type Task = {
    readonly id: string;
    readonly kind: string;
    readonly retryOf?: string | number;
    readonly state: { readonly status: string };
};

const taskList = async (base: string): Promise<readonly Task[]> =>
    (await fetch(`${base}/api/tasks`)).json() as Promise<readonly Task[]>;

const answerCount = async (base: string): Promise<number> => {
    const body = await (await fetch(`${base}${exportURL('md', '1')}`)).text();
    return body.match(/Paris\./g)?.length ?? 0;
};

test('a server restart resumes the conversation without a duplicate answer', async () => {
    let server = await startServer(PORT);
    try {
        const accepted = await (
            await fetch(`${server.base}/api/conversations/1/prompt`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    text: 'Capital of France?',
                    requestId: 'restart-check-1',
                    mode: 'steer',
                }),
            })
        ).json();
        expect(accepted).toMatchObject({ status: 'accepted' });
        await expect.poll(() => answerCount(server.base)).toBe(1);

        await server.stop();
        server = await startServer(PORT, { PI_DURABLE_DIR: server.dir });
        const health = await server.health();
        expect(health).toMatchObject({ ok: true, storage: 'jsonl', provider: 'faux' });
        expect(health.conversations).toBeGreaterThanOrEqual(1);

        const retry = await (
            await fetch(`${server.base}/api/conversations/1/prompt`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    text: 'Capital of France?',
                    requestId: 'restart-check-1',
                    mode: 'steer',
                }),
            })
        ).json();
        expect(retry).toMatchObject({ status: 'duplicate' });
        expect(await answerCount(server.base)).toBe(1);
    } finally {
        await server.stop();
        rmSync(server.dir, { recursive: true, force: true });
    }
});

test('a restart keeps delegation, gate and retry facts', async () => {
    let server = await startServer(ORCH_PORT, { PI_DURABLE_ORCH: '1' });
    try {
        await fetch(`${server.base}/api/agents`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ question: 'Plan the release' }),
        });
        await expect
            .poll(
                async () =>
                    (await taskList(server.base)).some((task) => task.kind === 'durable.worker'),
                {
                    timeout: 10_000,
                },
            )
            .toBe(true);
        let facts = await taskList(server.base);
        const gate = facts.find((task) => task.kind === 'durable.gate')!;
        const worker = facts.find((task) => task.kind === 'durable.worker')!;
        for (const [task, key, value] of [
            [worker, 'steer', { text: 'focus on tests' }],
            [gate, 'approve', false],
        ] as const) {
            await fetch(`${server.base}/api/tasks/${task.id}/signal`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ key, value }),
            });
        }
        await expect
            .poll(
                async () =>
                    (await taskList(server.base)).some((task) => task.retryOf === String(gate.id)),
                { timeout: 10_000 },
            )
            .toBe(true);

        await server.stop();
        server = await startServer(ORCH_PORT, {
            PI_DURABLE_DIR: server.dir,
            PI_DURABLE_ORCH: '1',
        });
        expect(await server.health()).toMatchObject({ ok: true, orchestration: true });
        facts = await taskList(server.base);
        expect(facts.some((task) => task.kind === 'durable.orchestrator')).toBe(true);
        expect(facts.some((task) => task.retryOf === String(gate.id))).toBe(true);
    } finally {
        await server.stop();
        rmSync(server.dir, { recursive: true, force: true });
    }
});
