import { createServer, type ServerResponse } from 'node:http';
import { describe, expect, test } from 'vitest';
import { waitForReady } from '../../../script/dev-runner';

const serve = async (handler: (res: ServerResponse) => void) => {
    const server = createServer((_request, response) => handler(response));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    return {
        url: `http://127.0.0.1:${address.port}/`,
        close: () =>
            new Promise<void>((resolve) => {
                server.closeAllConnections();
                server.close(() => resolve());
            }),
    };
};

const json = (response: ServerResponse, status: number, body: unknown): void => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
};

describe('waitForReady', () => {
    test('waits past a not-ready answer and succeeds on the next poll', async () => {
        let polls = 0;
        const server = await serve((response) => {
            polls += 1;
            json(response, polls === 1 ? 503 : 200, { ok: polls > 1 });
        });
        try {
            expect(await waitForReady(server.url, 2000)).toBe(true);
            expect(polls).toBeGreaterThan(1);
        } finally {
            await server.close();
        }
    });

    test('returns false on timeout, and when the child has stopped', async () => {
        const server = await serve((response) => json(response, 503, { ok: false }));
        try {
            expect(await waitForReady(server.url, 250)).toBe(false);
            let checks = 0;
            expect(await waitForReady(server.url, 5000, () => (checks += 1) > 1)).toBe(false);
        } finally {
            await server.close();
        }
    });

    test('accepts an HTTP answer whose body is not JSON', async () => {
        const server = await serve((response) => {
            response.writeHead(200);
            response.end('ready');
        });
        try {
            expect(await waitForReady(server.url, 1000)).toBe(true);
        } finally {
            await server.close();
        }
    });
});
