import { browserSuite } from '../../script/playwright-config';

const PORT = Number(process.env.PI_REPL_PORT ?? 5177);

export default browserSuite({
    testDir: './tests',
    port: PORT,
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`,
    retries: 0,
    timeout: 30_000,
    webServer: [
        {
            command: `pnpm exec vite --config vite.config.ts --port ${PORT} --strictPort`,
            port: PORT,
            env: { SG_DURABLE_E2E: '1' },
            timeout: 30_000,
            reuseExistingServer: false,
        },
    ],
});
