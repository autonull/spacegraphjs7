import { defineConfig, devices } from '@playwright/test';
import { browserSuite } from '../../script/playwright-config';
const PORT = Number(process.env.SG_DEMO_PORT ?? 5173);

const base = browserSuite({
    globalSetup: '../../script/playwright-warmup.ts',
    testDir: './tests',
    port: PORT,
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`,
    webServer: {
        command: `pnpm exec vite --config vite.config.ts --port ${PORT} --strictPort`,
        port: PORT,
        timeout: 30000,
        reuseExistingServer: !process.env.CI,
    },
});

export default defineConfig({
    ...base,
    projects: [
        {
            name: 'smoke',
            use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } },
            grep: /smoke/,
        },
        {
            name: 'tour',
            use: { ...devices['Desktop Chrome'], video: 'on', trace: 'on' },
            grep: /tour/,
        },
        {
            name: 'matrix',
            use: { ...devices['Desktop Chrome'] },
            grep: /matrix/,
        },
        {
            name: 'visual',
            use: { ...devices['Desktop Chrome'] },
            grep: /screenshot:/,
            // Baselines mirror the demo tree (arg carries the demo path); the default
            // template would flatten it to dashes and append project/platform suffixes.
            snapshotPathTemplate: '{testDir}/{testFilePath}-snapshots/{arg}{ext}',
        },
        {
            name: 'webkit',
            use: { ...devices['Desktop Safari'] },
            grep: /tour|visual/,
        },
    ],
});
