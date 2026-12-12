import { browserSuite } from '../../script/playwright-config';

const PORT = Number(process.env.ZOOM_TERMINAL_PORT ?? 5188);
const PTY_PORT = Number(process.env.ZOOM_TERMINAL_PTY_PORT ?? 5190);

export default browserSuite({
    testDir: './tests',
    port: PORT,
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}?mode=pty`,
    retries: 0,
    timeout: 30_000,
    // One file at a time: two parallel PTY pages crashed the renderer in
    // full runs (persistence, windows, satellites — a different test each
    // time) and never in isolation. One worker ran 75/75 green in 4.2 min
    // (3.0 min at two); a real fix is still owed (TODO11 Phase 0/7).
    workers: 1,
    webServer: [
        {
            // The dev-only Vite plugin starts the PTY host and waits for
            // /pty-health before serving, so this exercises the real path.
            command: `pnpm exec vite --config vite.config.ts --port ${PORT} --strictPort`,
            port: PORT,
            // A short reattach window keeps the suite leak-free: a spec's
            // page detaches on close, the shell retires within a sweep or
            // two, and the support fixture waits for zero live sessions.
            env: {
                ZOOM_TERMINAL_PTY_PORT: String(PTY_PORT),
                ZOOM_TERMINAL_SESSION_TTL: '2500',
            },
            timeout: 30_000,
            reuseExistingServer: false,
        },
    ],
});
