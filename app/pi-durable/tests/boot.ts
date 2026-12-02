import { expect, type Page } from '@playwright/test';

export const boot = async (page: Page, query = ''): Promise<string[]> => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/${query}`);
    await page.waitForFunction(() => (window as { __durable?: { ready?: () => boolean } }).__durable?.ready?.() === true);
    await expect
        .poll(() => call<number>(page, 'ops'), { timeout: 10_000 })
        .toBeGreaterThan(0);
    await expectSurface(page);
    return errors;
};

/** Boots directly into the transcript console used by the console specs. */
export const bootConsole = async (page: Page, query = '?shot=basic-turn'): Promise<string[]> => {
    const errors = await boot(page, query);
    await call(page, 'setView', 'transcript');
    return errors;
};

/** The canvas and the reader are alternate projections of the same fold. */
export const expectSurface = async (page: Page): Promise<void> => {
    const surface = await page.locator('#reader').isVisible()
        ? page.locator('#reader')
        : page.locator('#canvas canvas').first();
    await expect(surface).toBeVisible({ timeout: 10_000 });
};

/** Opens the control panel through its accessible toolbar dropdown. */
export const openPanel = async (page: Page, section = 'views'): Promise<void> => {
    const sectionMap: Record<string, { dropdownId: string; action: string }> = {
        views: { dropdownId: 'toolbar-controls', action: 'Views' },
        rung: { dropdownId: 'toolbar-controls', action: 'Density Kit' },
        inspector: { dropdownId: 'toolbar-controls', action: 'Inspector' },
        controls: { dropdownId: 'toolbar-controls', action: 'Controls' },
        legend: { dropdownId: 'toolbar-controls', action: 'Legend' },
        glossary: { dropdownId: 'toolbar-controls', action: 'Glossary' },
        insights: { dropdownId: 'toolbar-controls', action: 'Insights' },
    };
    const { dropdownId, action } = sectionMap[section] ?? { dropdownId: 'toolbar-controls', action: section };
    
    // On mobile (<600px), use bottom toolbar
    const isMobile = await page.evaluate(() => window.innerWidth < 600);
    const mobileDropdownId = dropdownId.replace('toolbar-', 'bottom-toolbar-');
    const actualDropdownId = isMobile ? mobileDropdownId : dropdownId;
    
    // Open the dropdown - click the summary element
    const dropdown = page.locator(`#${actualDropdownId}`);
    await dropdown.locator('summary').click();
    
    // Wait for the dropdown to be open (details[open] attribute)
    await dropdown.waitFor({ state: 'attached' });
    await page.waitForFunction(
        (id) => document.getElementById(id)?.hasAttribute('open') === true,
        actualDropdownId,
        { timeout: 5000 }
    );
    
    // On mobile, manually sync the portal menu visibility
    if (isMobile) {
        await page.evaluate(() => {
            const labsDetails = document.getElementById('bottom-toolbar-labs') as HTMLDetailsElement | null;
            const controlsDetails = document.getElementById('bottom-toolbar-controls') as HTMLDetailsElement | null;
            const portal = document.getElementById('bottom-toolbar-portal');
            const labsMenu = document.getElementById('bottom-toolbar-labs-menu');
            const controlsMenu = document.getElementById('bottom-toolbar-controls-menu');
            if (portal && labsMenu && controlsMenu) {
                const anyOpen = (labsDetails?.open ?? false) || (controlsDetails?.open ?? false);
                portal.hidden = !anyOpen;
                labsMenu.hidden = !(labsDetails?.open ?? false);
                controlsMenu.hidden = !(controlsDetails?.open ?? false);
            }
        });
    }
    
    // Click the menu item
    await page.getByRole('menuitem', { name: action }).click();
    await expect(page.locator('#drawer')).toBeVisible();
};

export const settle = async (page: Page): Promise<void> => {
    await page.waitForFunction(() => {
        const api = (window as unknown as { __durable?: { viewport: () => { zoom: number } } }).__durable;
        if (!api?.viewport) return false;
        const state = window as unknown as { sgKey?: string; sgStable?: number };
        const key = String(api.viewport().zoom.toFixed(3));
        if (state.sgKey === key) state.sgStable = (state.sgStable ?? 0) + 1;
        else {
            state.sgKey = key;
            state.sgStable = 1;
        }
        return state.sgStable >= 3;
    }, undefined, { timeout: 8_000, polling: 120 });
};

export const call = async <T>(page: Page, name: string, ...args: unknown[]): Promise<T> =>
    page.evaluate(
        ({ name, args }) => {
            const api = (window as unknown as Record<string, Record<string, (...values: unknown[]) => unknown>>).__durable!;
            return api[name]!(...args) as T;
        },
        { name, args },
    );
