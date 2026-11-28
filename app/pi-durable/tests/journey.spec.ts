import { expect, test } from '@playwright/test';
import { rmSync } from 'node:fs';
import { startServer } from './server-process';

type Task = {
    readonly id: string;
    readonly kind: string;
    readonly owner?: string | number;
    readonly delegates?: readonly (string | number)[];
    readonly retryOf?: string | number;
    readonly state: {
        readonly status: string;
        readonly phase?: string;
        readonly on?: readonly (string | number)[];
        readonly signals?: readonly { readonly signal: string; readonly key: string }[];
    };
};

const PORT = 8896;
const CLOSED_PORT = 8897;

const get = async <T>(base: string, path: string): Promise<T> =>
    (await fetch(`${base}${path}`)).json() as Promise<T>;
const post = async <T>(base: string, path: string, body: object): Promise<T> =>
    (await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    })).json() as Promise<T>;
const tasks = (base: string): Promise<readonly Task[]> => get<readonly Task[]>(base, '/api/tasks');

test('delegate, steer, gate and retry are committed task facts', async () => {
    const server = await startServer(PORT, { PI_DURABLE_ORCH: '1' });
    try {
        expect(await get<{ orchestration: boolean }>(server.base, '/api/health')).toMatchObject({
            orchestration: true,
        });
        expect(await post(server.base, '/api/agents', { question: 'Plan the release' })).toMatchObject({
            kind: 'durable.orchestrator',
        });
        await expect
            .poll(async () => (await tasks(server.base)).some((task) => task.kind === 'durable.worker'), {
                timeout: 10_000,
            })
            .toBe(true);

        const facts = await tasks(server.base);
        const orchestrator = facts.find((task) => task.kind === 'durable.orchestrator')!;
        const gate = facts.find((task) => task.kind === 'durable.gate')!;
        const worker = facts.find((task) => task.kind === 'durable.worker')!;
        expect(orchestrator.delegates?.map(String)).toEqual([String(gate.id), String(worker.id)]);
        expect(orchestrator.state.on?.map(String)).toEqual([String(gate.id), String(worker.id)]);
        expect([gate.owner, worker.owner].map(String)).toEqual([
            String(orchestrator.id),
            String(orchestrator.id),
        ]);
        expect(gate.state.signals).toEqual([{ signal: 'durable.approval', key: 'approve' }]);
        expect(worker.state.signals).toEqual([{ signal: 'durable.steer', key: 'steer' }]);

        expect(await post(server.base, `/api/tasks/${worker.id}/signal`, {
            key: 'steer',
            value: { text: 'focus on tests' },
        })).toMatchObject({ status: 'delivered' });
        await expect
            .poll(async () => (await tasks(server.base)).every((task) => task.kind !== 'durable.worker'), {
                timeout: 10_000,
            })
            .toBe(true);

        expect(await post(server.base, `/api/tasks/${gate.id}/signal`, {
            key: 'approve',
            value: false,
        })).toMatchObject({ status: 'delivered' });
        await expect
            .poll(async () => (await tasks(server.base)).find((task) => task.retryOf === String(gate.id)), {
                timeout: 10_000,
            })
            .toBeTruthy();

        const retry = (await tasks(server.base)).find((task) => task.retryOf === String(gate.id))!;
        expect(retry.kind).toBe('durable.gate');
        expect(String(retry.owner)).toBe(String(orchestrator.id));
        const exported = await get<{ ops: readonly { op: string; edge?: { kind: string } }[] }>(
            server.base,
            '/api/export?format=json',
        );
        expect(exported.ops.some((op) => op.edge?.kind === 'retry')).toBe(true);
        expect(await post(server.base, `/api/tasks/${retry.id}/signal`, {
            key: 'approve',
            value: true,
        })).toMatchObject({ status: 'delivered' });
        await expect
            .poll(async () => (await tasks(server.base)).every((task) => task.kind !== 'durable.orchestrator'), {
                timeout: 10_000,
            })
            .toBe(true);
        expect(await get<{ wake: { active: boolean } }>(server.base, '/api/inspect')).toMatchObject({
            wake: { active: false },
        });
    } finally {
        await server.stop();
        rmSync(server.dir, { recursive: true, force: true });
    }
});

test('control routes stay closed on the default boot', async () => {
    const server = await startServer(CLOSED_PORT);
    try {
        expect(await get<{ orchestration: boolean }>(server.base, '/api/health')).toMatchObject({
            orchestration: false,
        });
        const response = await fetch(`${server.base}/api/agents`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ question: 'Plan the release' }),
        });
        expect(response.status).toBe(404);
        expect(await response.json()).toMatchObject({ error: 'orchestration-disabled' });
    } finally {
        await server.stop();
        rmSync(server.dir, { recursive: true, force: true });
    }
});
