import type { Page } from '@playwright/test';

export const boot = async (page: Page, query = ''): Promise<string[]> => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/${query}`);
    await page.waitForFunction(
        () =>
            (window as { __piRepl?: { ready?: () => boolean }; __piHybrid?: { ready?: () => boolean } })
                .__piRepl?.ready?.() === true ||
            (window as { __piHybrid?: { ready?: () => boolean } }).__piHybrid?.ready?.() === true,
    );
    await page.waitForTimeout(150);
    return errors;
};
