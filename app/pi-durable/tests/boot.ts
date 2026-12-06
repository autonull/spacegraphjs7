import { expect, type Page } from '@playwright/test';

export const boot = async (page: Page, query = ''): Promise<string[]> => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/${query}`);
    await page.waitForFunction(
        () => (window as { __durable?: { ready?: () => boolean } }).__durable?.ready?.() === true,
    );
    await expect.poll(() => call<number>(page, 'ops'), { timeout: 10_000 }).toBeGreaterThan(0);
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
    const surface = (await page.locator('#reader').isVisible())
        ? page.locator('#reader')
        : page.locator('#canvas canvas').first();
    await expect(surface).toBeVisible({ timeout: 10_000 });
};

/** Opens the control panel through its accessible toolbar dropdown. */
export const openPanel = async (page: Page, section = 'views'): Promise<void> => {
    const sectionMap: Record<string, { dropdownId: string; action: string }> = {
        views: { dropdownId: 'toolbar-panels', action: 'Views' },
        rung: { dropdownId: 'toolbar-labs', action: 'Density' },
        inspector: { dropdownId: 'toolbar-panels', action: 'Inspector' },
        controls: { dropdownId: 'toolbar-panels', action: 'Controls' },
        legend: { dropdownId: 'toolbar-panels', action: 'Legend' },
        glossary: { dropdownId: 'toolbar-panels', action: 'Glossary' },
        insights: { dropdownId: 'toolbar-panels', action: 'Insights' },
        sessions: { dropdownId: 'toolbar-panels', action: 'Sessions' },
        preferences: { dropdownId: 'toolbar-panels', action: 'Preferences' },
        scenarios: { dropdownId: 'toolbar-tools', action: 'Scenarios' },
        modes: { dropdownId: 'toolbar-tools', action: 'Modes' },
        atlas: { dropdownId: 'toolbar-labs', action: 'Atlas' },
        tabs: { dropdownId: 'toolbar-labs', action: 'Branches' },
        team: { dropdownId: 'toolbar-labs', action: 'Team' },
        weave: { dropdownId: 'toolbar-labs', action: 'Weave' },
        density: { dropdownId: 'toolbar-labs', action: 'Density' },
        inner: { dropdownId: 'toolbar-labs', action: 'Inner' },
        fractal: { dropdownId: 'toolbar-labs', action: 'Fractal' },
        help: { dropdownId: 'toolbar-help', action: 'Keyboard shortcuts' },
        tutorial: { dropdownId: 'toolbar-help', action: 'Tutorial' },
        doctor: { dropdownId: 'toolbar-help', action: 'Doctor' },
        about: { dropdownId: 'toolbar-help', action: 'About' },
    };
    const { dropdownId, action } = sectionMap[section] ?? {
        dropdownId: 'toolbar-panels',
        action: section,
    };

    // Try bottom toolbar first (mobile), then top toolbar (desktop)
    const bottomDropdown = page.locator(`#bottom-toolbar #${dropdownId}`);
    const topDropdown = page.locator(`#toolbar #${dropdownId}`);

    // Check which toolbar is visible
    const bottomVisible = await bottomDropdown.isVisible().catch(() => false);
    const dropdown = bottomVisible ? bottomDropdown : topDropdown;

    await dropdown.locator('summary').click();
    await page.waitForFunction(
        (id) => document.getElementById(id)?.hasAttribute('open') === true,
        dropdownId,
        { timeout: 5000 },
    );
    await page.getByRole('menuitem', { name: action }).click();
    await expect(page.locator('#drawer')).toBeVisible();
};

export const settle = async (page: Page): Promise<void> => {
    await page.waitForFunction(
        () => {
            const api = (window as unknown as { __durable?: { viewport: () => { zoom: number } } })
                .__durable;
            if (!api?.viewport) return false;
            const state = window as unknown as { sgKey?: string; sgStable?: number };
            const key = String(api.viewport().zoom.toFixed(3));
            if (state.sgKey === key) state.sgStable = (state.sgStable ?? 0) + 1;
            else {
                state.sgKey = key;
                state.sgStable = 1;
            }
            return state.sgStable >= 3;
        },
        undefined,
        { timeout: 8_000, polling: 120 },
    );
};

export const call = async <T>(page: Page, name: string, ...args: unknown[]): Promise<T> =>
    page.evaluate(
        ({ name, args }) => {
            const api = (
                window as unknown as Record<
                    string,
                    Record<string, (...values: unknown[]) => unknown>
                >
            ).__durable!;
            return api[name]!(...args) as T;
        },
        { name, args },
    );
