import { expect, test } from '@playwright/test';
import { boot, call } from './boot';

type TrailEntry = { readonly id: string; readonly label: string; readonly view: string };

test('trail back and forward restore consecutive landmark addresses', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await call(page, 'setView', 'tasks');
    await call(page, 'setView', 'timeline');
    await call(page, 'setView', 'transcript');

    expect(await call<readonly TrailEntry[]>(page, 'trailForwardState')).toEqual([]);

    const state = await call<readonly TrailEntry[]>(page, 'trailState');
    expect(state.length).toBeGreaterThanOrEqual(3);
    const newest = state[state.length - 1]!;
    const middle = state[state.length - 2]!;
    const oldest = state[state.length - 3]!;

    expect(await call<boolean>(page, 'trailBack')).toBe(true);
    expect(await call<string>(page, 'viewName')).toBe(middle.view);
    expect(await call<boolean>(page, 'trailBack')).toBe(true);
    expect(await call<string>(page, 'viewName')).toBe(oldest.view);
    expect(await call<readonly TrailEntry[]>(page, 'trailForwardState')).toHaveLength(2);

    expect(await call<boolean>(page, 'trailForward')).toBe(true);
    expect(await call<string>(page, 'viewName')).toBe(middle.view);
    expect(await call<boolean>(page, 'trailForward')).toBe(true);
    expect(await call<string>(page, 'viewName')).toBe(newest.view);
    expect(await call<readonly TrailEntry[]>(page, 'trailForwardState')).toEqual([]);

    expect(errors).toEqual([]);
});
