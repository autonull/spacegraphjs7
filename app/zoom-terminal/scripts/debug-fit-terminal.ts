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
    
    // Check surface
    const surface = await page.evaluate(() => {
        const surfaces = (window as any).__zt.surfaces;
        if (!surfaces) return 'NO SURFACES';
        const s = surfaces.get('build:screen');
        return s ? { x: s.world.x, y: s.world.y, width: s.world.width, height: s.world.height } : 'NOT FOUND';
    });
    console.log('Surface build:screen:', JSON.stringify(surface));
    
    await page.evaluate(() => (window as unknown as { __zt: { fitAll(): void } }).__zt.fitAll());
    await page.waitForTimeout(900);
    console.log('After fitAll:', JSON.stringify(await vp()));
    
    // Call fitTerminalByRect directly
    await page.evaluate(() => {
        const zoom = (window as any).__zt.zoom;
        const surfaces = (window as any).__zt.surfaces;
        const surface = surfaces.get('build:screen');
        if (!surface) return;
        const { x, y, width, height } = surface.world;
        const fitRect = zoom.fitRect;
        if (fitRect) fitRect({ x, y, width, height }, 0.45);
    });
    await page.waitForTimeout(900);
    console.log('After fitTerminalByRect:', JSON.stringify(await vp()));
    
    await browser.close();
} finally { proc.kill('SIGTERM'); }
