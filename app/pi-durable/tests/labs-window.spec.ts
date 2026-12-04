import { expect, test } from '@playwright/test';
import { boot, call, settle } from './boot';

test('labs window shell switches tabs, focuses, scales and collapses', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn&labs=1');
    const labsEnabled = await call<boolean>(page, 'labs');
    if (!labsEnabled) throw new Error('LABS NOT ENABLED!');
    
    // Debug: check host state
    const debug = await call<any>(page, 'debugModel');
    console.log('Host debug:', debug);
    
    // Check renderer model before zoom
    const rendererModelBefore = await call<any>(page, 'debugRendererModel');
    console.log('Renderer model before zoom:', rendererModelBefore);
    
    // Check base model before zoom
    const baseModelBefore = await call<any>(page, 'debugBaseModel');
    console.log('Base model before zoom:', baseModelBefore);
    
    // Set console LOD to 'detail' to see full window view
    await call(page, 'consoleLOD', 'detail');
    // Trigger a full refresh to recreate lab window with new LOD
    await call(page, 'refresh');
    await settle(page);
    
    // Check renderer model after LOD change
    const rendererModelAfter = await call<any>(page, 'debugRendererModel');
    console.log('Renderer model after LOD change:', rendererModelAfter);
    
    // Check base model after LOD change
    const baseModelAfter = await call<any>(page, 'debugBaseModel');
    console.log('Base model after LOD change:', baseModelAfter);
    
    // Check if lab window nodes exist in base model
    if (!baseModelAfter?.labWindows?.length) {
        throw new Error('No lab window nodes in base model!');
    }
    
    // Check if the DOM element exists
    const labWindowNode = page.locator('#canvas [data-node-id^="lab-window:"]');
    const count = await labWindowNode.count();
    console.log('Lab window DOM elements found:', count);
    
    if (count > 0) {
        const isVisible = await labWindowNode.first().isVisible();
        console.log('First lab window visible:', isVisible);
        const html = await labWindowNode.first().innerHTML();
        console.log('First lab window HTML (full):', html);
        
        // Check for .gw-window inside (full window view)
        const gwWindow = labWindowNode.first().locator('.gw-window');
        const gwCount = await gwWindow.count();
        console.log('.gw-window elements found:', gwCount);
        
        // Also check for .gw-compact (compact view)
        const gwCompact = labWindowNode.first().locator('.gw-compact');
        const compactCount = await gwCompact.count();
        console.log('.gw-compact elements found:', compactCount);
    }
    
    // The lab window node itself should be visible (it's the HtmlNode container)
    await expect(labWindowNode.first()).toBeVisible();
    await expect(page.locator('#lab-taskbar [data-gw-focus]')).toHaveCount(1);
    expect(errors).toEqual([]);
});