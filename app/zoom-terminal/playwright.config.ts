import { browserSuite } from '../../script/playwright-config';

const PORT = Number(process.env.ZOOM_TERMINAL_PORT ?? 5188);
const PTY_PORT = Number(process.env.ZOOM_TERMINAL_PTY_PORT ?? 5190);

export default browserSuite({
    testDir: './tests',
    port: PORT,
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}?mode=pty`,
    retries: 0,
    timeout: 30_000,
    // Two files in parallel: each keeps its own storage reset and boot, and
    // PTY load stays well under what a full parallel run would spawn.
    workers: 2,
    webServer: [
        {
            // The dev-only Vite plugin starts the PTY host and waits for
            // /pty-health before serving, so this exercises the real path.
            command: `pnpm exec vite --config vite.config.ts --port ${PORT} --strictPort`,
            port: PORT,
            env: { ZOOM_TERMINAL_PTY_PORT: String(PTY_PORT) },
            timeout: 30_000,
            reuseExistingServer: false,
        },
    ],
});
