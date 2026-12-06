import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserSuite } from '../../script/playwright-config';

const PORT = Number(process.env.PI_REPL_PORT ?? 5177);
const SERVER = Number(process.env.PI_DURABLE_SERVER_PORT ?? 8788);
const STORAGE = process.env.PI_DURABLE_DIR ?? mkdtempSync(join(tmpdir(), 'pi-repl-e2e-'));

export default browserSuite({
    testDir: './tests',
    port: PORT,
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`,
    retries: 0,
    timeout: 30_000,
    webServer: [
        {
            command: 'pnpm --dir ../pi-durable exec tsx src/server.ts',
            port: SERVER,
            env: {
                PI_DURABLE_LOCAL_FEED: '1',
                PI_DURABLE_DIR: STORAGE,
            },
            timeout: 30_000,
            reuseExistingServer: false,
        },
        {
            command: `pnpm exec vite --config vite.config.ts --port ${PORT} --strictPort`,
            port: PORT,
            env: { SG_DURABLE_E2E: '1' },
            timeout: 30_000,
            reuseExistingServer: false,
        },
    ],
});
