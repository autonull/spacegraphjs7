import { resolve } from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import { demoEntry } from '../../app/demo/src/registry.js';
import { bootEntry } from './demo-harness.js';

type Probe = {
    readonly mode: () => string;
    readonly selection: () => string;
    readonly query: () => string;
    readonly modes: () => readonly string[];
    readonly lines: () => readonly string[];
    readonly edges: () => readonly string[];
    readonly links: () => readonly { readonly id: string; readonly kind: string }[];
    readonly visible: () => readonly string[];
    readonly branches: () => readonly string[];
    readonly setMode: (mode: string) => void;
    readonly select: (id: string) => void;
    readonly setQuery: (query: string) => void;
};

type Handle = Record<string, (...values: unknown[]) => unknown>;
type ProbeWindow = Window & {
    __sgDemo?: { api: { weave?: Handle } };
    __probe?: Handle;
    __selects?: string[];
};
type WeaveModule = {
    readonly mountWeave: (
        surface: HTMLElement,
        facts?: unknown,
        options?: {
            readonly statusID?: string;
            readonly announcerID?: string;
            readonly directionID?: string;
            readonly keyboard?: boolean;
            readonly initial?: {
                readonly mode?: string;
                readonly selection?: string;
                readonly query?: string;
            };
            readonly onSelect?: (id: string) => void;
        },
    ) => Handle;
};
type Initial = NonNullable<Parameters<WeaveModule['mountWeave']>[2]>['initial'];

const call = <T>(page: Page, name: keyof Probe, ...args: unknown[]): Promise<T> =>
    page.evaluate(
        ({ name, args }) => (window as ProbeWindow).__sgDemo!.api.weave![name]!(...args) as T,
        {
            name,
            args,
        },
    );
const callProbe = <T>(page: Page, name: string, ...args: unknown[]): Promise<T> =>
    page.evaluate(({ name, args }) => (window as ProbeWindow).__probe![name]!(...args) as T, {
        name,
        args,
    });
const selects = (page: Page): Promise<readonly string[]> =>
    page.evaluate(() => (window as ProbeWindow).__selects ?? []);
const mountProbe = (page: Page, initial: Initial): Promise<void> =>
    page.evaluate(
        async ({ initial, specifier }) => {
            const { mountWeave } = (await import(specifier)) as WeaveModule;
            const surface = document.createElement('main');
            surface.id = 'probe-surface';
            surface.className = 'surface';
            document.body.append(surface);
            const probeWindow = window as ProbeWindow;
            probeWindow.__selects = [];
            probeWindow.__probe = mountWeave(surface, undefined, {
                statusID: 'probe-status',
                announcerID: 'probe-announcer',
                directionID: 'probe-direction',
                ...(initial !== undefined ? { initial } : {}),
                onSelect: (id) => probeWindow.__selects!.push(id),
            });
        },
        {
            initial,
            specifier: `/@fs/${resolve(import.meta.dirname, '../../packages/weave/src/index.ts').replaceAll('\\', '/')}`,
        },
    );

const boot = async (page: Page): Promise<string[]> => {
    const errors = await bootEntry(page, demoEntry('terminal-weave')!);
    await expect(page.locator('#surface')).toHaveAttribute('data-mode', 'line-rails');
    return errors;
};

test('weave modes keep one selection and derive rails and portals from recorded edges', async ({
    page,
}) => {
    const errors = await boot(page);
    expect(await call<readonly string[]>(page, 'modes')).toEqual([
        'line-rails',
        'node-portals',
        'weave',
        'step-lanes',
        'step-ledger',
        'swimlane',
        'branch-tree',
        'notebook',
        'circuit',
        'crew',
        'query',
        'constellation',
        'fractal',
    ]);
    expect(await call<readonly string[]>(page, 'lines')).toHaveLength(9);
    expect(await call<readonly string[]>(page, 'edges')).toContain('retry');

    await page.locator('[data-line="e1"]').click();
    expect(await call<string>(page, 'selection')).toBe('e1');
    await expect(page.locator('.rail .chip')).toHaveCount(2);
    await expect(page.locator('.rail svg line[data-kind="retry"]')).toHaveCount(1);
    await page.locator('[data-rail-id="r1"]').click();
    expect(await call<string>(page, 'selection')).toBe('r1');
    await page.keyboard.press('Backspace');
    expect(await call<string>(page, 'selection')).toBe('e1');

    await page.keyboard.press('2');
    await expect(page.locator('#surface')).toHaveAttribute('data-mode', 'node-portals');
    await expect(page.locator('[data-node="r1"] .strip-line').first()).toBeVisible();
    await page.locator('[data-strip-id="e1"]').first().click();
    expect(await call<string>(page, 'selection')).toBe('e1');

    await page.keyboard.press('3');
    await page.locator('[data-node="g1"]').click();
    await expect(page.locator('[data-line="g1"]')).toHaveAttribute('aria-selected', 'true');
    expect((await call<readonly { id: string }[]>(page, 'links')).map((link) => link.id)).toContain(
        'w1',
    );

    await page.keyboard.press('4');
    await expect(page.locator('.step-row')).toHaveCount(9);
    await expect(page.locator('.step-row .step-icon[data-tone="error"]').first()).toBeVisible();
    expect(errors).toEqual([]);
});

test('ledger, swimlane, branch tree and notebook read the same committed steps', async ({
    page,
}) => {
    const errors = await boot(page);
    await page.keyboard.press('5');
    await expect(page.locator('[data-ledger-row]')).toHaveCount(9);
    await page.locator('[data-sort="tokens"]').click();
    await expect(page.locator('[data-ledger-row]').first()).toHaveAttribute(
        'data-ledger-row',
        'a2',
    );
    await page.locator('[data-ledger-row="e1"]').click();
    expect(await call<string>(page, 'selection')).toBe('e1');

    await page.keyboard.press('6');
    await expect(page.locator('.lane')).toHaveCount(4);
    await expect(page.locator('[data-lane-step="g1"]')).toContainText('deadline');

    await page.keyboard.press('7');
    expect(await call<readonly string[]>(page, 'branches')).toEqual(['main', 'retry']);
    await page.locator('[data-branch-step="r1"]').click();
    expect(await call<string>(page, 'selection')).toBe('r1');
    await expect(page.locator('.tree-prefix')).toHaveAttribute('data-prefix', '8');

    await page.keyboard.press('8');
    await expect(page.locator('.cell')).toHaveCount(9);
    await expect(page.locator('[data-cell-io="w1"]')).toContainText('write src/auth/session.ts');
    await page.locator('[data-cell-link="e1"]').first().click();
    expect(await call<string>(page, 'selection')).toBe('e1');
    expect(errors).toEqual([]);
});

test('circuit, crew and query share one vocabulary and one selection', async ({ page }) => {
    const errors = await boot(page);
    await page.keyboard.press('9');
    await expect(page.locator('.circuit svg line[data-wire="retry"]')).toHaveCount(1);
    await expect(page.locator('.circuit-node.switch')).toHaveCount(1);

    await call(page, 'select', 'd1');
    await page.keyboard.press('0');
    await expect(page.locator('.crew-card')).toHaveCount(4);
    await page.locator('[data-steer="d1"]').click();
    expect(await call<string>(page, 'selection')).toBe('d1');

    await page.keyboard.press('-');
    await page.locator('#query-input').fill('failed');
    expect(await call<readonly string[]>(page, 'visible')).toEqual(['e1']);
    await expect(page.locator('.query-hit')).toHaveCount(1);
    await page.locator('[data-saved-query="owner:worker"]').click();
    expect(await call<readonly string[]>(page, 'visible')).toHaveLength(5);
    await page.locator('[data-query-node="t1"]').click();
    expect(await call<string>(page, 'selection')).toBe('t1');

    await page.keyboard.press('[');
    expect(await call<string>(page, 'mode')).toBe('crew');
    await page.keyboard.press(']');
    expect(await call<string>(page, 'mode')).toBe('query');
    await page.locator('#direction').click();
    await expect(page.locator('body')).toHaveAttribute('dir', 'rtl');
    await page.keyboard.press('1');
    await page.keyboard.press('Escape');
    expect(await call<string>(page, 'selection')).toBe('u1');
    expect(errors).toEqual([]);
});

test('constellation and fractal render recorded relations and keep one selection across a mode switch', async ({
    page,
}) => {
    const errors = await boot(page);
    await page.locator('[data-line="d1"]').click();
    await page.locator('[data-mode-button="constellation"]').click();
    await expect(page.locator('#surface')).toHaveAttribute('data-mode', 'constellation');
    await expect(page.locator('.constellation-centre')).toContainText('Worker');
    await expect(page.locator('.constellation-node')).toHaveCount(3);
    await expect(page.locator('.constellation svg line[data-kind="delegates"]')).toHaveCount(1);
    await expect(page.locator('.constellation svg text[data-kind="orders"]')).toHaveCount(1);
    await page.locator('[data-constellation="t1"]').click();
    expect(await call<string>(page, 'selection')).toBe('t1');

    await page.locator('[data-mode-button="fractal"]').click();
    await expect(page.locator('#surface')).toHaveAttribute('data-mode', 'fractal');
    await expect(page.locator('.fractal-cluster')).toHaveCount(4);
    await expect(page.locator('.fractal-step[aria-selected="true"]')).toHaveAttribute(
        'data-fractal',
        't1',
    );
    await expect(
        page.locator('[data-fractal="e1"] .fractal-neighbour[data-kind="retry"]'),
    ).toHaveCount(1);
    await page.locator('[data-fractal="r1"]').click();
    expect(await call<string>(page, 'selection')).toBe('r1');

    await page.locator('[data-mode-button="constellation"]').click();
    await expect(page.locator('.constellation-centre')).toContainText('Retry');
    expect(await call<string>(page, 'selection')).toBe('r1');

    await bootEntry(page, demoEntry('terminal-weave')!, { query: '?mode=fractal&sel=g1' });
    await expect(page.locator('#surface')).toHaveAttribute('data-mode', 'fractal');
    await expect(page.locator('.fractal-step[aria-selected="true"]')).toHaveAttribute(
        'data-fractal',
        'g1',
    );
    expect(errors).toEqual([]);
});

test('initial wins over URL params and onSelect fires only for user selection', async ({
    page,
}) => {
    const errors = await boot(page);
    await bootEntry(page, demoEntry('terminal-weave')!, {
        query: '?mode=query&sel=e1&q=failed',
    });
    await mountProbe(page, { mode: 'constellation', selection: 'u1', query: '' });
    await expect(page.locator('#probe-surface')).toHaveAttribute('data-mode', 'constellation');
    expect(await callProbe<string>(page, 'mode')).toBe('constellation');
    expect(await callProbe<string>(page, 'selection')).toBe('u1');
    expect(await callProbe<string>(page, 'query')).toBe('');
    await expect(page.locator('#probe-surface .constellation-centre')).toContainText('Operator');
    expect(await selects(page)).toEqual([]);

    await page.locator('#probe-surface [data-constellation="a1"]').click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    expect(await selects(page)).toEqual(['a1', 'd1', 'u1']);

    await callProbe(page, 'setSelection', 'e1');
    expect(await callProbe<string>(page, 'selection')).toBe('e1');
    await expect(page.locator('#probe-surface .constellation-centre')).toContainText('Test');
    await callProbe(page, 'setFacts', await callProbe(page, 'facts'));
    expect(await selects(page)).toEqual(['a1', 'd1', 'u1']);
    expect(errors).toEqual([]);
});
