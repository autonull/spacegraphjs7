import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { bootAt, expect, test, typeIn, zt } from './support';

const PORT = Number(process.env.ZOOM_TERMINAL_PORT ?? 5188);
const SIDECAR_PORT = Number(process.env.ZOOM_TERMINAL_SIDECAR_PORT ?? 5191);
const TOKEN = 'zt-sidecar-token';

const health = (authorization?: string) =>
    fetch(`http://127.0.0.1:${SIDECAR_PORT}/pty-health`, {
        headers: authorization ? { authorization } : undefined,
    }).catch(() => undefined);

const waitHealth = async (authorization: string): Promise<boolean> => {
    for (let attempt = 0; attempt < 80; attempt += 1) {
        if ((await health(authorization))?.ok) return true;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
};

test('a token sidecar serves the page and refuses without it', async ({ browser }) => {
    const sidecar = spawn('pnpm', ['exec', 'tsx', 'server/pty-host.ts'], {
        cwd: resolve(import.meta.dirname, '..'),
        env: {
            ...process.env,
            ZOOM_TERMINAL_PTY_PORT: String(SIDECAR_PORT),
            ZOOM_TERMINAL_PTY_TOKEN: TOKEN,
        },
        stdio: 'ignore',
    });
    // A fresh context keeps the default host's session ids out of this wall:
    // the sidecar knows none of them.
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
        expect(await waitHealth(`Bearer ${TOKEN}`)).toBe(true);
        expect((await health())?.status).toBe(401);

        // The handshake only accepts the token over its subprotocol.
        const refused = await page.evaluate(
            (url) =>
                new Promise<string>((resolve) => {
                    const socket = new WebSocket(url);
                    socket.onopen = () => {
                        socket.close();
                        resolve('open');
                    };
                    socket.onerror = () => resolve('refused');
                    socket.onclose = () => resolve('refused');
                }),
            `ws://127.0.0.1:${SIDECAR_PORT}/pty`,
        );
        expect(refused).toBe('refused');

        await bootAt(
            page,
            `http://localhost:${PORT}/?mode=pty&host=127.0.0.1:${SIDECAR_PORT}&token=${TOKEN}`,
        );
        expect(await zt(page, 'mode')).toBe('pty');
        await expect(page.locator('#status')).toContainText('real shells via pty host');
        await typeIn(page, 'build', 'echo SIDECAR_MARKER');
        await expect
            .poll(() => zt(page, 'text', 'build'), { timeout: 5000 })
            .toContain('SIDECAR_MARKER');
    } finally {
        await context.close().catch(() => undefined);
        sidecar.kill('SIGTERM');
    }
});
