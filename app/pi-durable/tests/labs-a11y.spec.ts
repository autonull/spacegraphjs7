import { expect, test } from '@playwright/test';
import { boot, call, settle } from './boot';

const activate = async (page: import('@playwright/test').Page, selector: string): Promise<void> => {
    const control = page.locator(selector).first();
    await control.focus();
    await expect(control).toBeFocused();
    await page.keyboard.press('Enter');
};

test('promoted labs components operate from the keyboard and announce outcomes', async ({
    page,
}) => {
    const errors = await boot(page, '?shot=basic-turn&labs=1');
    const announcer = page.locator('#announcer');

    await page.keyboard.press('t');
    await page.locator('#team-steer-input').fill('review the branch');
    await activate(page, '#lab-team [data-team-action="steer"]');
    await expect(announcer).toContainText('Steered');

    await page.keyboard.press('a');
    await activate(page, '#lab-atlas [data-atlas-action="play"]');
    await expect
        .poll(async () => (await call<{ readonly prefix: number }>(page, 'atlasState')).prefix)
        .toBeGreaterThan(0);

    await page.keyboard.press('b');
    await activate(page, '#lab-tabs [data-tab-action="fork"]');
    await expect.poll(async () => (await call<string[]>(page, 'sessions')).length).toBe(2);

    await call(page, 'zoomBy', 5);
    // Set LOD to detail so inner widgets panel is rendered
    await call(page, 'consoleLOD', 'detail');
    await settle(page);
    await page.keyboard.press('i');
    const foldable = page.locator('#canvas .foldable-node');
    await activate(page, '#canvas [data-inner-action^="fold"]');
    await expect(foldable).toHaveAttribute('data-folded', 'true');

    await page.keyboard.press('d');
    await activate(page, '#lab-team [data-density-tool="lens"]');
    expect((await call<{ readonly tool: string }>(page, 'densityState')).tool).toBe('lens');

    await page.keyboard.press('Escape');
    await expect(page.locator('#lab-tabs')).toBeHidden();
    expect(errors).toEqual([]);
});
