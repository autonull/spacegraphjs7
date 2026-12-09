import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const PORT = 5197;
const BASE = `http://localhost:${PORT}/?mode=sim`;
const root = new URL('..', import.meta.url).pathname;
const proc = spawn('pnpm', ['exec', 'vite', '--config', 'vite.config.ts', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
try {
    const deadline = Date.now() + 30_000;
    for (;;) {
        try { const r = await fetch(`http://localhost:${PORT}/`); if (r.ok) break; } catch {
            if (Date.now() > deadline) throw new Error('vite did not come up');
            await new Promise((r) => setTimeout(r, 400));
        }
    }
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(BASE);
    await page.waitForFunction(() => (window as { __zt?: { ready?: boolean } }).__zt?.ready === true);
    
    const vp = () => page.evaluate(() => (window as unknown as { __zt: { renderer: { getViewport(): unknown } } }).__zt.renderer.getViewport());
    
    console.log('Initial:', JSON.stringify(await vp()));
    
    await page.evaluate(() => (window as unknown as { __zt: { fitAll(): void } }).__zt.fitAll());
    await page.waitForTimeout(900);
    console.log('After fitAll:', JSON.stringify(await vp()));
    
    await page.evaluate(() => (window as unknown as { __zt: { fitTerminal(k: string): void } }).__zt.fitTerminal('build'));
    await page.waitForTimeout(900);
    console.log('After fitTerminal build:', JSON.stringify(await vp()));
    
    await browser.close();
} finally { proc.kill('SIGTERM'); }
