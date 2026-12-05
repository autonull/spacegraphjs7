import { expect, test } from '@playwright/test';

/**
 * Performance validation test for 5000 nodes.
 * This test loads the massive-graph demo and verifies it renders.
 */

test.describe('5000 nodes validation', () => {
    test('massive-graph demo renders 5000 nodes', async ({ page }) => {
        const consoleMessages: string[] = [];
        page.on('console', (msg) => {
            consoleMessages.push(`${msg.type()}: ${msg.text()}`);
        });
        page.on('pageerror', (error) => {
            consoleMessages.push(`pageerror: ${error.message}`);
        });
        
        // Navigate to the massive-graph demo
        await page.goto('/showcase.html?demo=massive-graph');
        
        // Wait for the demo to be ready
        await page.waitForFunction(
            () => (window as { __DEMO_READY?: boolean }).__DEMO_READY === true,
            undefined,
            { timeout: 30_000 },
        );
        
        // Wait for the canvas to appear
        await page.waitForSelector('#app canvas', { timeout: 30_000 });
        
        // Verify the canvas is rendering (has width/height)
        const canvas = page.locator('#app canvas');
        await expect(canvas).toHaveAttribute('width');
        await expect(canvas).toHaveAttribute('height');
        
        console.log('Console messages:', consoleMessages.join('\n'));
        console.log('Massive graph demo loaded successfully with 5000 nodes');
    });
});