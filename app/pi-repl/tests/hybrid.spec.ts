import { expect, test } from '@playwright/test';
import { boot } from './helpers';

// WebGL mount + camera settling is slow under parallel workers.
expect.configure({ timeout: 15_000 });

const hybrid = (page: import('@playwright/test').Page) =>
    page.evaluate(
        () => (window as { __piHybrid?: Record<string, (...args: never[]) => unknown> }).__piHybrid,
    );

type ActiveFrame = { pointerId: number; affordance: string; key: string };

const activeFrames = (page: import('@playwright/test').Page): Promise<ActiveFrame[]> =>
    page.evaluate(
        () =>
            (
                window as never as {
                    __piHybrid: { metaframes: () => ActiveFrame[] };
                }
            ).__piHybrid.metaframes(),
    );

/** Any pixels painted on the backend affordance overlay canvas. */
const overlayHasPixels = (page: import('@playwright/test').Page): Promise<boolean> =>
    page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(
            'canvas[data-sg-affordance-overlay]',
        );
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx || !canvas.width) return false;
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let index = 3; index < data.length; index += 4) if (data[index]! > 0) return true;
        return false;
    });

/** Client point over a pane frame node's hit area, projected from its core-generated areas. */
const paneAreaPoint = (
    page: import('@playwright/test').Page,
    paneId: string,
    act: string,
    fx = 0.5,
    fy = 0.5,
): Promise<{ x: number; y: number }> =>
    page.evaluate(
        ([paneID, areaAct, fracX, fracY]) => {
            const api = (
                window as never as { __piHybrid: { renderer: () => any } }
            ).__piHybrid;
            const renderer = api.renderer();
            const sg = renderer.getSpaceGraph();
            const node = sg.graph.queryEngine.getNode(`paneframe:${paneID}`);
            const area = (
                node.data.hitAreas as Array<Record<string, number | string>>
            ).find((entry) => entry['id'] === areaAct)!;
            const rect = (
                sg.renderer.renderer.domElement as HTMLElement
            ).getBoundingClientRect();
            const point = renderer.projectWorld([
                node.position.x + (area['x'] as number) + (area['width'] as number) * fracX,
                node.position.y + (area['y'] as number) + (area['height'] as number) * fracY,
                node.position.z,
            ]);
            return { x: rect.left + point.x, y: rect.top + point.y };
        },
        [paneId, act, fx, fy] as const,
    );

/** Area point sampled until the frame node stops gliding (post-drag animations move spec targets). */
const paneAreaPointSettled = async (
    page: import('@playwright/test').Page,
    paneId: string,
    act: string,
    fx = 0.5,
    fy = 0.5,
): Promise<{ x: number; y: number }> => {
    let prev = await paneAreaPoint(page, paneId, act, fx, fy);
    for (let i = 0; i < 25; i++) {
        await page.waitForTimeout(400);
        const next = await paneAreaPoint(page, paneId, act, fx, fy);
        const stable = Math.abs(next.x - prev.x) < 1 && Math.abs(next.y - prev.y) < 1;
        prev = next;
        if (stable) break;
    }
    return prev;
};

const paneFrameExists = (
    page: import('@playwright/test').Page,
    paneId: string,
): Promise<boolean> =>
    page.evaluate((id) => {
        const api = (window as never as { __piHybrid: { renderer: () => any } }).__piHybrid;
        return (
            api
                .renderer()
                .getSpaceGraph()
                ?.graph.queryEngine.getNode(`paneframe:${id}`) != null
        );
    }, paneId);

test('hybrid spine: lines are graph nodes, expand attaches subgraph, zoom bands retemplate', async ({
    page,
}) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await expect(page.locator('#graph canvas:not([data-sg-affordance-overlay])')).toBeVisible();
    const api = await hybrid(page);
    expect(api).toBeTruthy();

    const before = (
        await page.evaluate(() =>
            (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid.nodes(),
        )
    ).length;
    expect(before).toBeGreaterThan(10);
    // No decorative spine edges: sequence is layout, edges mean relation.
    // The only boot edges are constellation relations (task sleeps-on signal).
    expect(
        await page.evaluate(() =>
            (window as never as { __piHybrid: { edges: () => string[] } }).__piHybrid.edges(),
        ),
    ).toEqual(['constellation:sleeps-on:d:1:task:2:d:1:signal:approve']);

    await page.evaluate(() =>
        (
            window as never as { __piHybrid: { toggleExpand: (id: string) => void } }
        ).__piHybrid.toggleExpand('d:1:entry:1-answer'),
    );
    // Default Inline style: facts grow inside the line node — no new graph nodes.
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (
                        window as never as { __piHybrid: { nodes: () => string[] } }
                    ).__piHybrid.nodes().length,
            ),
        )
        .toBe(before);

    // Below style: a separate detail node attaches with exactly one edge.
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setStyle: (s: string) => void } })
            .__piHybrid;
        api.setStyle('below');
    });
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (
                        window as never as { __piHybrid: { nodes: () => string[] } }
                    ).__piHybrid.nodes().length,
            ),
        )
        .toBeGreaterThan(before);
    const edgeCount = await page.evaluate(
        () =>
            (window as never as { __piHybrid: { edges: () => string[] } }).__piHybrid.edges()
                .length,
    );
    expect(edgeCount).toBeGreaterThanOrEqual(1);
    expect(edgeCount).toBeLessThan(5);

    await page.evaluate(() =>
        (
            window as never as { __piHybrid: { setZoomBand: (b: string) => void } }
        ).__piHybrid.setZoomBand('dot'),
    );
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { band: () => string } }).__piHybrid.band(),
            ),
        )
        .toBe('dot');

    // Inline style: facts live inside the line node, no detached detail node.
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setStyle: (s: string) => void } })
            .__piHybrid;
        api.setStyle('inline');
    });
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    !(window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid
                        .nodes()
                        .some((id: string) => id.includes('#detail')),
            ),
        )
        .toBe(true);

    // Sheet style: facts move to the bottom sheet overlay for the selected line.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setStyle: (s: string) => void; select: (id: string) => void };
            }
        ).__piHybrid;
        api.setStyle('sheet');
        api.select('d:1:entry:1-answer');
    });
    await page.waitForTimeout(400);
    await expect(page.locator('#sheet')).toBeVisible();
    // Sheet MetaWidget font is instance-independent from the terminal's.
    await page.locator('#sheet [data-meta-font-up]').click();
    await expect(page.locator('#sheet [data-meta-font-readout]')).toHaveText('14px');
    // The pane's own font is untouched by the sheet widget (instance-independent).
    expect(
        (
            await page.evaluate(
                () =>
                    (
                        window as never as {
                            __piHybrid: { panes: () => Array<{ font: number }> };
                        }
                    ).__piHybrid.panes(),
            )
        )[0]!.font,
    ).toBe(13);
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setStyle: (s: string) => void } })
            .__piHybrid;
        api.setStyle('below');
    });

    // Satellites: facts become small chips clustered at the line.
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setStyle: (s: string) => void } })
            .__piHybrid;
        api.setStyle('satellites');
    });
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid
                    .nodes()
                    .some((id: string) => id.includes('#fact')),
            ),
        )
        .toBe(true);

    const spineAnswer = await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { positions: () => Array<[string, number, number]> };
            }
        ).__piHybrid;
        return api.positions().find(([id]) => id === 'd:1:entry:1-answer') ?? null;
    });

    // Segments layout: chapters become horizontal columns with header nodes.
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setLayout: (m: string) => void } })
            .__piHybrid;
        api.setLayout('segments');
    });
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid
                    .nodes()
                    .some((id: string) => id.startsWith('chapter:')),
            ),
        )
        .toBe(true);

    // Organic layout: force-directed settle moves nodes off the spine grid.
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setLayout: (m: string) => void } })
            .__piHybrid;
        api.setLayout('organic');
    });
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { layout: () => string } }).__piHybrid.layout(),
            ),
        )
        .toBe('organic');
    await expect
        .poll(() =>
            page.evaluate((before) => {
                const now = (
                    window as never as {
                        __piHybrid: { positions: () => Array<[string, number, number]> };
                    }
                ).__piHybrid
                    .positions()
                    .find(([id]) => id === 'd:1:entry:1-answer');
                if (!before || !now) return false;
                return Math.hypot(now[1] - before[1], now[2] - before[2]) > 2;
            }, spineAnswer),
        )
        .toBe(true);
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setLayout: (m: string) => void } })
            .__piHybrid;
        api.setLayout('spine');
    });

    // Mixers: orbit neighbours around the selection, density, node style.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    setOrbit: (v: boolean) => void;
                    select: (id: string) => void;
                };
            }
        ).__piHybrid;
        api.setOrbit(true);
        api.select('d:1:entry:1-answer');
    });
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (
                        window as never as { __piHybrid: { edges: () => string[] } }
                    ).__piHybrid.edges().length,
            ),
        )
        .toBeGreaterThan(0);

    const spacing = async (): Promise<number> =>
        page.evaluate(() => {
            const positions = (
                window as never as {
                    __piHybrid: { positions: () => Array<[string, number, number]> };
                }
            ).__piHybrid.positions();
            const y = (id: string) => positions.find(([n]) => n === id)?.[2] ?? 0;
            return Math.abs(y('d:1:tool:1-lookup') - y('d:1:tool:1-format'));
        });
    const comfortable = await spacing();
    await page.evaluate(() => {
        (
            window as never as { __piHybrid: { setDensity: (d: string) => void } }
        ).__piHybrid.setDensity('roomy');
    });
    await expect.poll(spacing).toBeGreaterThan(comfortable);
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setNodeStyle: (s: string) => void; setOrbit: (v: boolean) => void };
            }
        ).__piHybrid;
        api.setNodeStyle('cards');
        api.setOrbit(false);
    });
    expect(await page.evaluate(() => document.body.dataset['nodes'])).toBe('cards');

    // Constellation: non-line facts (task, usage, config) are graph nodes too.
    expect(
        await page.evaluate(() =>
            (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid.nodes(),
        ),
    ).toContain('d:1:task:2');

    // Timeline ruler scrubs the op log; a checkpoint marks the spine.
    await page.locator('#checkpoint-button').click();
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid
                    .nodes()
                    .some((id: string) => id.startsWith('checkpoint:')),
            ),
        )
        .toBe(true);
    await page.locator('#timeline').click({ position: { x: 120, y: 15 } });
    await expect(page.locator('#asof-badge')).toContainText('read-only');
    await page.evaluate(() => {
        (window as never as { __piHybrid: { setSeq: (n: number) => void } }).__piHybrid.setSeq(
            9999,
        );
    });

    // Salience by role: boundary slots shrink, user slots grow.
    const uniformGap = await page.evaluate(() => {
        const positions = (
            window as never as {
                __piHybrid: { positions: () => Array<[string, number, number]> };
            }
        ).__piHybrid.positions();
        const y = (id: string) => positions.find(([n]) => n === id)?.[2] ?? 0;
        return Math.abs(y('d:1:tool:1-lookup') - y('d:1:tool:1-format'));
    });
    await page.evaluate(() => {
        (
            window as never as { __piHybrid: { setSalience: (s: string) => void } }
        ).__piHybrid.setSalience('role');
    });
    await expect
        .poll(() =>
            page.evaluate(() => {
                const positions = (
                    window as never as {
                        __piHybrid: { positions: () => Array<[string, number, number]> };
                    }
                ).__piHybrid.positions();
                const y = (id: string) => positions.find(([n]) => n === id)?.[2] ?? 0;
                return Math.abs(y('d:1:tool:1-lookup') - y('d:1:tool:1-format'));
            }),
        )
        .toBeLessThan(uniformGap);
    await page.evaluate(() => {
        (
            window as never as { __piHybrid: { setSalience: (s: string) => void } }
        ).__piHybrid.setSalience('uniform');
    });

    await page.fill('#prompt-input', 'Reply with exactly: ready.');
    await page.click('#send');
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid
                    .nodes()
                    .includes('d:1:entry:local-1-assistant'),
            ),
        )
        .toBe(true);

    // @mentions in text become ref edges to the named config node.
    await page.fill('#prompt-input', 'see @pi.usage for tokens');
    await page.click('#send');
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { edges: () => string[] } }).__piHybrid
                    .edges()
                    .some((id: string) => id.startsWith('ref:') && id.endsWith(':d:1:usage')),
            ),
        )
        .toBe(true);

    // Forking records lineage between the tabs.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { select: (id: string) => void; fork: () => void };
            }
        ).__piHybrid;
        api.select('d:1:entry:1-user');
        api.fork();
    });
    await expect(page.locator('#lineage')).toContainText('fork@1-user');

    // Age fade dims older lines; chapter bar navigates; all-tabs ghosts render.
    await page.locator('#tabs button', { hasText: 'Conversation 1' }).click();
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setFade: (f: string) => void; setAllTabs: (v: boolean) => void };
            }
        ).__piHybrid;
        api.setFade('age');
    });
    await page.waitForTimeout(300);
    const opacities = await page.evaluate(() => {
        const read = (id: string): number => {
            const el = document.querySelector<HTMLElement>(
                `.sg-terminal-line[data-node-id="${id}"]`,
            );
            return el ? Number.parseFloat(el.style.opacity || '1') : 1;
        };
        return {
            first: read('d:1:entry:1-guide'),
            last: read('d:1:entry:1-resume'),
        };
    });
    expect(opacities.first).toBeLessThan(opacities.last);

    await page.locator('#chapter-bar button').last().click();
    await expect
        .poll(() =>
            page.evaluate(() =>
                (
                    window as never as { __piHybrid: { selected: () => string | undefined } }
                ).__piHybrid.selected(),
            ),
        )
        .toContain(':entry:');

    await page.evaluate(() => {
        (
            window as never as { __piHybrid: { setAllTabs: (v: boolean) => void } }
        ).__piHybrid.setAllTabs(true);
    });
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid
                    .nodes()
                    .some((id: string) => id.startsWith('2:d:2:')),
            ),
        )
        .toBe(true);
    expect(errors).toEqual([]);
});

test('hybrid experiments: lanes, radial, wrapped, edges modes, themes', async ({ page }) => {
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const api = (expr: string) => page.evaluate(expr);
    const positionOf = (id: string) =>
        page.evaluate(
            (target) =>
                (
                    window as never as {
                        __piHybrid: { positions: () => Array<[string, number, number]> };
                    }
                ).__piHybrid
                    .positions()
                    .find(([n]) => n === target) ?? null,
            id,
        );

    // Lanes indent tools right of users.
    await api(`(window).__piHybrid.setLayout('lanes')`);
    await expect
        .poll(async () => {
            const [user, tool] = await Promise.all([
                positionOf('d:1:entry:1-user'),
                positionOf('d:1:tool:1-lookup'),
            ]);
            return (tool?.[1] ?? 0) - (user?.[1] ?? 0);
        })
        .toBeGreaterThan(50);

    // Radial spreads turns around a centre.
    await api(`(window).__piHybrid.setLayout('radial')`);
    await expect
        .poll(async () => {
            const [a, b] = await Promise.all([
                positionOf('d:1:entry:1-user'),
                positionOf('d:1:entry:1-follow'),
            ]);
            if (!a || !b) return 0;
            return Math.hypot(b[1] - a[1], b[2] - a[2]);
        })
        .toBeGreaterThan(100);

    // Wrapped salience grows slots with text length.
    await api(`(window).__piHybrid.setLayout('spine')`);
    await api(`(window).__piHybrid.setSalience('wrapped')`);
    await page.fill('#prompt-input', 'word '.repeat(30).trim());
    await page.click('#send');
    const localDistance = async (): Promise<number> => {
        const [a, b] = await Promise.all([
            positionOf('d:1:entry:local-1-user'),
            positionOf('d:1:entry:local-1-assistant'),
        ]);
        if (!a || !b) return 0;
        return Math.abs(b[2] - a[2]);
    };
    await expect.poll(localDistance).toBeGreaterThan(40);
    const wrappedDistance = await localDistance();
    await api(`(window).__piHybrid.setSalience('uniform')`);
    // Same zoom, same lines: wrapped must exceed uniform by the extra row.
    await expect.poll(localDistance).toBeLessThan(wrappedDistance - 8);

    // Edges modes: none hides everything, all restores the spine chain.
    await api(`(window).__piHybrid.setEdges('none')`);
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (
                        window as never as { __piHybrid: { edges: () => string[] } }
                    ).__piHybrid.edges().length,
            ),
        )
        .toBe(0);
    await api(`(window).__piHybrid.setEdges('all')`);
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    (
                        window as never as { __piHybrid: { edges: () => string[] } }
                    ).__piHybrid.edges().length,
            ),
        )
        .toBeGreaterThan(3);

    // Paper theme switches the dataset and renderer theme.
    await api(`(window).__piHybrid.setTheme('paper')`);
    expect(await page.evaluate(() => document.body.dataset['theme'])).toBe('paper');
    expect(errors).toEqual([]);
});

test('hybrid experiments 2: focus spacing, ghost future, expandable constellation', async ({
    page,
}) => {
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');

    // Focus layout compresses distant lines toward the selection.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setLayout: (m: string) => void; select: (id: string) => void };
            }
        ).__piHybrid;
        api.setLayout('focus');
        api.select('d:1:entry:1-answer');
    });
    await page.waitForTimeout(900);
    const focusSpacing = await page.evaluate(() => {
        const positions = (
            window as never as {
                __piHybrid: { positions: () => Array<[string, number, number]> };
            }
        ).__piHybrid.positions();
        const y = (id: string) => positions.find(([n]) => n === id)?.[2] ?? 0;
        return {
            near: Math.abs(y('d:1:entry:1-answer') - y('d:1:tool:1-format')),
            far: Math.abs(y('d:1:entry:1-guide') - y('d:1:entry:1-user')),
        };
    });
    expect(focusSpacing.near).toBeGreaterThan(focusSpacing.far);

    // Ghost future: rewound view keeps later lines faintly present.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    setLayout: (m: string) => void;
                    setGhost: (v: boolean) => void;
                    setSeq: (n: number) => void;
                };
            }
        ).__piHybrid;
        api.setLayout('spine');
        api.setGhost(true);
        api.setSeq(6);
    });
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid
                    .nodes()
                    .includes('d:1:entry:1-resume'),
            ),
        )
        .toBe(true);
    await expect
        .poll(() =>
            page.evaluate(() => {
                const el = document.querySelector<HTMLElement>(
                    '.sg-terminal-line[data-node-id="d:1:entry:1-resume"]',
                );
                return el ? Number.parseFloat(el.style.opacity || '1') : 1;
            }),
        )
        .toBeLessThan(0.5);
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setGhost: (v: boolean) => void; setSeq: (n: number) => void };
            }
        ).__piHybrid;
        api.setSeq(9999);
        api.setGhost(false);
    });

    // Constellation nodes expand too: the task gains a detail card.
    await page.evaluate(() => {
        (
            window as never as { __piHybrid: { toggleExpand: (id: string) => void } }
        ).__piHybrid.toggleExpand('d:1:task:2');
    });
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window as never as { __piHybrid: { nodes: () => string[] } }).__piHybrid
                    .nodes()
                    .includes('d:1:task:2#detail'),
            ),
        )
        .toBe(true);
    expect(errors).toEqual([]);
});

test('hybrid interactions: context menu, peek, pin, multi-select', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const screenOf = async (id: string) => {
        const box = await page
            .locator('#graph canvas:not([data-sg-affordance-overlay])')
            .boundingBox();
        const pos = await page.evaluate(
            (target) =>
                (
                    window as never as {
                        __piHybrid: {
                            screenOf: (t: string) => { x: number; y: number } | undefined;
                        };
                    }
                ).__piHybrid.screenOf(target),
            id,
        );
        if (!box || !pos) throw new Error(`no screen position for ${id}`);
        return { x: box.x + pos.x, y: box.y + pos.y };
    };

    // Right-click context menu acts on the node under the cursor.
    const answer = await screenOf('d:1:entry:1-answer');
    await page.mouse.click(answer.x, answer.y, { button: 'right' });
    await expect(page.locator('#ctx-menu')).toBeVisible();
    await expect(page.locator('#ctx-menu')).toContainText('Fork here');
    await page.locator('#ctx-menu button', { hasText: 'Fork here' }).click();
    await expect(page.locator('#tabs button')).toHaveCount(2);
    await page.locator('#tabs button', { hasText: 'Conversation 1' }).click();

    // Hover peek previews the line without expanding it.
    const answerAgain = await screenOf('d:1:entry:1-answer');
    await page.mouse.move(answerAgain.x, answerAgain.y);
    await expect(page.locator('#peek')).toBeVisible();
    await expect(page.locator('#peek')).toContainText('Paris');

    // Pin the selected line to the tray.
    await page.evaluate(() => {
        (window as never as { __piHybrid: { select: (id: string) => void } }).__piHybrid.select(
            'd:1:entry:1-answer',
        );
    });
    await page.keyboard.press('p');
    await expect(page.locator('#pin-tray')).toContainText('Paris');

    // Shift-click builds a multi-selection with batch actions.
    const user = await screenOf('d:1:entry:1-user');
    await page.keyboard.down('Shift');
    await page.mouse.click(user.x, user.y);
    await page.keyboard.up('Shift');
    const answerFinal = await screenOf('d:1:entry:1-answer');
    await page.keyboard.down('Shift');
    await page.mouse.click(answerFinal.x, answerFinal.y);
    await page.keyboard.up('Shift');
    await expect(page.locator('#multi-bar')).toContainText('2 selected');
    await page.locator('#multi-clear').click();
    await expect(page.locator('#multi-bar')).toBeHidden();
    expect(errors).toEqual([]);
});

test('transcript frame moves, resizes, and keeps its own font size', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await expect.poll(() => paneFrameExists(page, 'main')).toBe(true);
    // Frame chrome is invisible until a pointer hovers its handles:
    // no backend outline pixels and no live hover frames at rest.
    await expect.poll(() => overlayHasPixels(page)).toBe(false);
    await expect.poll(() => activeFrames(page)).toEqual([]);
    const screenOf = async (id: string) => {
        const box = await page
            .locator('#graph canvas:not([data-sg-affordance-overlay])')
            .boundingBox();
        const pos = await page.evaluate(
            (t) =>
                (
                    window as never as {
                        __piHybrid: { screenOf: (t: string) => { x: number; y: number } };
                    }
                ).__piHybrid.screenOf(t),
            id,
        );
        return { x: box!.x + pos.x, y: box!.y + pos.y };
    };
    const lineWidth = async () =>
        page.evaluate(() => {
            const el = document.querySelector<HTMLElement>(
                '.sg-terminal-line[data-node-id="d:1:entry:1-guide"]',
            );
            return el?.getBoundingClientRect().width ?? 0;
        });

    let beforePos = await screenOf('d:1:entry:1-answer');
    // Let the boot camera fit fully settle (samples 400ms apart) so the
    // drag delta measures only the drag, not the tail of the fit glide.
    for (let i = 0; i < 25; i++) {
        await page.waitForTimeout(400);
        const next = await screenOf('d:1:entry:1-answer');
        const stable = Math.abs(next.x - beforePos.x) < 1 && Math.abs(next.y - beforePos.y) < 1;
        beforePos = next;
        if (stable) break;
    }
    const head = await paneAreaPoint(page, 'main', 'move', 0.06);
    await page.mouse.move(head.x, head.y);
    await expect
        .poll(() => activeFrames(page))
        .toEqual(
            expect.arrayContaining([
                expect.objectContaining({ affordance: 'move', key: 'paneframe:main' }),
            ]),
        );
    await expect.poll(() => overlayHasPixels(page)).toBe(true);
    await page.mouse.down();
    await page.mouse.move(head.x + 90, head.y + 15, { steps: 8 });
    await page.mouse.up();
    const movedPos = await screenOf('d:1:entry:1-answer');
    expect(movedPos.x).toBeGreaterThan(beforePos.x + 40);

    const widthBefore = await lineWidth();
    // The grip sits under the composer HUD here, so no backend hover can
    // fire; the drag itself is resolved capture-side (zoom frames seam).
    const grip = await paneAreaPointSettled(page, 'main', 'resize');
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x + 110, grip.y + 30, { steps: 8 });
    await page.mouse.up();
    await expect.poll(lineWidth).toBeGreaterThan(widthBefore + 40);

    const fontUp = await paneAreaPointSettled(page, 'main', 'font-up');
    await page.mouse.click(fontUp.x, fontUp.y);
    const fontSizeOf = () =>
        page
            .locator('.sg-terminal-line[data-node-id="d:1:entry:1-answer"]')
            .evaluate((el) => window.getComputedStyle(el).fontSize);
    await expect.poll(fontSizeOf).toBe('14px');

    await page.reload();
    await page.waitForFunction(
        () => (window as { __piHybrid?: { ready?: () => boolean } }).__piHybrid?.ready?.() === true,
    );
    await expect.poll(fontSizeOf).toBe('14px');
    expect(errors).toEqual([]);
});

test('metaframes: hover-only, color-coded, pooled per pointer', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await expect.poll(() => overlayHasPixels(page)).toBe(false);

    // Real mouse hover over a line lights a select frame around that line.
    const box = await page.locator('#graph canvas:not([data-sg-affordance-overlay])').boundingBox();
    const answer = await page.evaluate(() => {
        const api = (
            window as never as { __piHybrid: { screenOf: (t: string) => { x: number; y: number } } }
        ).__piHybrid;
        return api.screenOf('d:1:entry:1-answer');
    });
    await page.mouse.move(box!.x + answer.x, box!.y + answer.y);
    await expect
        .poll(() => activeFrames(page))
        .toEqual(
            expect.arrayContaining([
                expect.objectContaining({ affordance: 'select', key: 'd:1:entry:1-answer' }),
            ]),
        );
    await expect.poll(() => overlayHasPixels(page)).toBe(true);

    // Leaving the nodes releases the mouse pointer's frame (move to an
    // empty canvas corner — HUD DOM outside the canvas gets no hover).
    await page.mouse.move(box!.x + box!.width - 5, box!.y + box!.height - 5);
    await expect.poll(() => activeFrames(page)).toEqual([]);
    await expect.poll(() => overlayHasPixels(page)).toBe(false);

    // Simultaneous pointers (one per finger) each own a frame on their own
    // target: select on two different lines (card events relay to the
    // canvas, so synthetic touch moves reach core hover).
    await page.evaluate(() => {
        const fire = (el: Element, pointerId: number, fy = 0.5, type = 'pointermove') => {
            const r = el.getBoundingClientRect();
            el.dispatchEvent(
                new PointerEvent(type, {
                    pointerId,
                    pointerType: 'touch',
                    clientX: r.left + r.width / 2,
                    clientY: r.top + r.height * fy,
                    bubbles: true,
                    cancelable: true,
                }),
            );
        };
        fire(document.querySelector('.sg-terminal-line[data-node-id="d:1:entry:1-guide"]')!, 302);
        // Answer's centre is overlapped by the tool line's bounds; aim low.
        fire(
            document.querySelector('.sg-terminal-line[data-node-id="d:1:entry:1-answer"]')!,
            303,
            0.92,
        );
    });
    await expect
        .poll(() => activeFrames(page))
        .toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    pointerId: 302,
                    affordance: 'select',
                    key: 'd:1:entry:1-guide',
                }),
                expect.objectContaining({
                    pointerId: 303,
                    affordance: 'select',
                    key: 'd:1:entry:1-answer',
                }),
            ]),
        );
    // Both outlines paint, each around its own line.
    const regionsOf = () =>
        page.evaluate(() => {
            const canvas = document.querySelector<HTMLCanvasElement>(
                'canvas[data-sg-affordance-overlay]',
            )!;
            const ctx = canvas.getContext('2d')!;
            const crect = canvas.getBoundingClientRect();
            const scaleX = canvas.width / crect.width;
            const scaleY = canvas.height / crect.height;
            const hasPixels = (sel: string): boolean => {
                const el = document.querySelector(sel)!.getBoundingClientRect();
                const x0 = Math.max(0, Math.round((el.left - crect.left) * scaleX) - 4);
                const y0 = Math.max(0, Math.round((el.top - crect.top) * scaleY) - 4);
                const data = ctx.getImageData(
                    x0,
                    y0,
                    Math.round(el.width * scaleX) + 8,
                    Math.round(el.height * scaleY) + 8,
                ).data;
                for (let index = 3; index < data.length; index += 4)
                    if (data[index]! > 0) return true;
                return false;
            };
            return {
                guide: hasPixels('.sg-terminal-line[data-node-id="d:1:entry:1-guide"]'),
                answer: hasPixels('.sg-terminal-line[data-node-id="d:1:entry:1-answer"]'),
            };
        });
    await expect.poll(regionsOf).toEqual({ guide: true, answer: true });

    // Releasing one finger hides only its frame; the other persists.
    await page.evaluate(() => {
        document
            .querySelector('.sg-terminal-line[data-node-id="d:1:entry:1-guide"]')!
            .dispatchEvent(
                new PointerEvent('pointerup', {
                    pointerId: 302,
                    pointerType: 'touch',
                    bubbles: true,
                }),
            );
    });
    await expect
        .poll(async () => (await activeFrames(page)).map((frame) => frame.pointerId))
        .toEqual([303]);
    expect(errors).toEqual([]);
});

test('composite layout: turn plates, iterative settle, zoom-to-group', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setLayout: (m: string) => void } })
            .__piHybrid;
        api.setLayout('composite');
    });
    await expect(page.locator('.group-plate').first()).toBeVisible();
    const plateCount = await page.locator('.group-plate').count();
    expect(plateCount).toBeGreaterThanOrEqual(2);

    // The iterative solver displaced nodes from their spine slots…
    const stats1 = await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    compositeStats: () => {
                        residual: number;
                        displaced: number;
                        iterations: number;
                    };
                    groups: () => string[];
                };
            }
        ).__piHybrid;
        return { stats: api.compositeStats(), groups: api.groups() };
    });
    expect(stats1.stats.displaced).toBeGreaterThan(0);
    expect(stats1.groups.length).toBeGreaterThanOrEqual(2);

    // …and warm-starts: further renders continue settling (residual decays
    // back to/below the first solve's, once the boot fit stops moving bands).
    await expect
        .poll(
            () =>
                page.evaluate(() => {
                    const api = (
                        window as never as {
                            __piHybrid: {
                                select: (id: string) => void;
                                compositeStats: () => { residual: number };
                            };
                        }
                    ).__piHybrid;
                    api.select('d:1:entry:1-user');
                    return api.compositeStats().residual;
                }),
            { timeout: 15_000 },
        )
        .toBeLessThanOrEqual(stats1.stats.residual);

    // Hovering a plate's empty corner lights the zoom outline.
    const plateBox = await page.locator('.group-plate').first().boundingBox();
    expect(plateBox).toBeTruthy();
    await page.mouse.move(plateBox!.x + 8, plateBox!.y + plateBox!.height - 8);
    await expect
        .poll(async () => (await activeFrames(page)).some((frame) => frame.affordance === 'zoom'))
        .toBe(true);
    await expect.poll(() => overlayHasPixels(page)).toBe(true);

    // Zoom-to-group fits the group: camera zoom increases.
    const zoomBefore = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { zoom: () => number } }).__piHybrid;
        return api.zoom();
    });
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { zoomGroup: (i: number) => void } })
            .__piHybrid;
        api.zoomGroup(0);
    });
    await expect
        .poll(
            () =>
                page.evaluate(() => {
                    const api = (window as never as { __piHybrid: { zoom: () => number } })
                        .__piHybrid;
                    return api.zoom();
                }),
            { timeout: 10_000 },
        )
        .toBeGreaterThan(zoomBefore);
    expect(errors).toEqual([]);
});

test('pinch-to-frame: two touch pointers on one plate zoom toward it', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setLayout: (m: string) => void } })
            .__piHybrid;
        api.setLayout('composite');
    });
    await expect(page.locator('.group-plate').first()).toBeVisible();
    const zoomBefore = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { zoom: () => number } }).__piHybrid;
        return api.zoom();
    });
    await page.evaluate(() => {
        const plate = document.querySelector<HTMLElement>('.group-plate')!;
        const r = plate.getBoundingClientRect();
        const fire = (type: string, pointerId: number, dx: number, dy: number) => {
            plate.dispatchEvent(
                new PointerEvent(type, {
                    pointerId,
                    pointerType: 'touch',
                    clientX: r.left + r.width / 2 + dx,
                    clientY: r.top + r.height / 2 + dy,
                    bubbles: true,
                    cancelable: true,
                }),
            );
        };
        fire('pointerdown', 401, -30, 0);
        fire('pointerdown', 402, 30, 0);
        fire('pointermove', 402, 95, 25);
        fire('pointermove', 401, -95, -25);
    });
    await expect
        .poll(
            () =>
                page.evaluate(() => {
                    const api = (
                        window as never as {
                            __piHybrid: { compositeStats: () => { pinchApplications: number } };
                        }
                    ).__piHybrid;
                    return api.compositeStats().pinchApplications;
                }),
            { timeout: 10_000 },
        )
        .toBeGreaterThan(0);
    const zoomAfter = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { zoom: () => number } }).__piHybrid;
        return api.zoom();
    });
    expect(zoomAfter).toBeGreaterThan(zoomBefore);
    // Synthetic touch ids are not real active pointers, so core handlers
    // that call setPointerCapture throw; real fingers never hit this.
    expect(errors.filter((e) => !e.includes('setPointerCapture'))).toEqual([]);
});

test('metaframe tracks its target through layout transitions', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const box = await page.locator('#graph canvas:not([data-sg-affordance-overlay])').boundingBox();
    const answer = await page.evaluate(() => {
        const api = (
            window as never as { __piHybrid: { screenOf: (t: string) => { x: number; y: number } } }
        ).__piHybrid;
        return api.screenOf('d:1:entry:1-answer');
    });
    await page.mouse.move(box!.x + answer.x, box!.y + answer.y);
    await expect
        .poll(() => activeFrames(page))
        .toEqual(
            expect.arrayContaining([
                expect.objectContaining({ affordance: 'select', key: 'd:1:entry:1-answer' }),
            ]),
        );

    // Nodes glide to new positions; no pointermove fires. The outline must
    // follow its target on its own (camera/node redraws), not lag behind.
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setLayout: (m: string) => void } })
            .__piHybrid;
        api.setLayout('organic');
    });
    await expect
        .poll(
            async () =>
                page.evaluate(() => {
                    const canvas = document.querySelector<HTMLCanvasElement>(
                        'canvas[data-sg-affordance-overlay]',
                    )!;
                    const ctx = canvas.getContext('2d')!;
                    const { width, height } = canvas;
                    const data = ctx.getImageData(0, 0, width, height).data;
                    let left = Infinity;
                    let right = -Infinity;
                    let bottom = -Infinity;
                    for (let y = 0; y < height; y++) {
                        for (let x = 0; x < width; x++) {
                            if (data[(y * width + x) * 4 + 3]! > 0) {
                                left = Math.min(left, x);
                                right = Math.max(right, x);
                                bottom = Math.max(bottom, y);
                            }
                        }
                    }
                    if (!Number.isFinite(left)) return Infinity;
                    const crect = canvas.getBoundingClientRect();
                    const line = document
                        .querySelector('.sg-terminal-line[data-node-id="d:1:entry:1-answer"]')!
                        .getBoundingClientRect();
                    // Backend outlines use node bounds, which hover-scale
                    // inflates 1.1x about the centre (+5% per side); the chip
                    // paints above. Compare centre-x and the scaled bottom.
                    const centreX = crect.left + (((left + right) / 2) * crect.width) / width;
                    const bottomCss = crect.top + (bottom * crect.height) / height;
                    return Math.max(
                        Math.abs(centreX - (line.left + line.width / 2)),
                        Math.abs(bottomCss - (line.bottom + 2 + line.height * 0.05)),
                    );
                }),
            { timeout: 10_000 },
        )
        .toBeLessThan(14);
    expect(errors).toEqual([]);
});

test('features: parts toggle independently, gate selects, and persist', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const setFeature = (id: string, on: boolean) =>
        page.evaluate(
            ([featureId, enabled]) => {
                const api = (
                    window as never as {
                        __piHybrid: { setFeature: (id: string, on: boolean) => void };
                    }
                ).__piHybrid;
                api.setFeature(featureId, enabled);
            },
            [id, on] as const,
        );

    // Panel lists every part, grouped.
    await page.locator('#features-toggle').click();
    await expect(page.locator('#features-panel')).toBeVisible();
    const boxCount = await page.locator('#features-panel input[type="checkbox"]').count();
    expect(boxCount).toBeGreaterThan(40);
    await page.locator('#features-toggle').click();

    // Disabling affordance-select kills 👆 frames but ✋ move still works.
    const box = await page.locator('#graph canvas:not([data-sg-affordance-overlay])').boundingBox();
    const answer = await page.evaluate(() => {
        const api = (
            window as never as { __piHybrid: { screenOf: (t: string) => { x: number; y: number } } }
        ).__piHybrid;
        return api.screenOf('d:1:entry:1-answer');
    });
    await setFeature('affordance-select', false);
    await page.mouse.move(box!.x + answer.x, box!.y + answer.y);
    await expect.poll(() => activeFrames(page)).toEqual([]);
    await expect.poll(() => overlayHasPixels(page)).toBe(false);
    const head = await paneAreaPoint(page, 'main', 'move', 0.06);
    await page.mouse.move(head.x, head.y);
    await expect
        .poll(() => activeFrames(page))
        .toEqual(
            expect.arrayContaining([
                expect.objectContaining({ affordance: 'move', key: 'paneframe:main' }),
            ]),
        );

    // Master switch off: no frames at all.
    await setFeature('metaframes', false);
    await page.mouse.move(box!.x + answer.x, box!.y + answer.y);
    await page.mouse.move(head.x, head.y);
    await expect.poll(() => activeFrames(page)).toEqual([]);
    await expect.poll(() => overlayHasPixels(page)).toBe(false);
    await setFeature('metaframes', true);
    await setFeature('affordance-select', true);

    // Disabling a layout removes the option and blocks setLayout.
    await setFeature('layout-composite', false);
    await expect(page.locator('#layout-mode option[value="composite"]')).toBeDisabled();
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setLayout: (m: string) => void; layout: () => string };
            }
        ).__piHybrid;
        api.setLayout('composite');
    });
    const layoutNow = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { layout: () => string } }).__piHybrid;
        return api.layout();
    });
    expect(layoutNow).not.toBe('composite');

    // Toggles persist across reload.
    await setFeature('affordance-zoom', false);
    await page.reload();
    await page.waitForFunction(
        () => (window as { __piHybrid?: { ready?: () => boolean } }).__piHybrid?.ready?.() === true,
    );
    const persisted = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { features: () => Record<string, boolean> } })
            .__piHybrid;
        return api.features();
    });
    expect(persisted['affordance-zoom']).toBe(false);
    expect(persisted['metaframes']).toBe(true);
    expect(errors).toEqual([]);
});

test('panes: split at selection, drag independently, merge, persist', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const paneCount = () =>
        page.evaluate(
            () =>
                (
                    window as never as { __piHybrid: { panes: () => unknown[] } }
                ).__piHybrid.panes().length,
        );
    await expect.poll(paneCount).toBe(1);
    await expect.poll(() => paneFrameExists(page, 'main')).toBe(true);

    // Select an early line, then split its pane: the new pane starts right
    // after it (the answer line lands in pane 2).
    await page.evaluate(() => {
        const hybrid = (window as never as { __piHybrid: { select: (id: string) => void } })
            .__piHybrid;
        hybrid.select('d:1:entry:1-guide');
    });
    const splitPoint = await paneAreaPoint(page, 'main', 'split');
    await page.mouse.click(splitPoint.x, splitPoint.y);
    await expect.poll(paneCount).toBe(2);
    const afterSplit = await page.evaluate(() => {
        const hybrid = (
            window as never as {
                __piHybrid: { panes: () => Array<{ from: number; to: number | null }> };
            }
        ).__piHybrid;
        return hybrid.panes();
    });
    expect(afterSplit).toHaveLength(2);
    expect(afterSplit[0]!.to).toBe(afterSplit[1]!.from);
    expect(afterSplit[1]!.from).toBeGreaterThan(0);

    // Dragging pane 2's head moves only pane 2's lines.
    let earlyBefore = await page.evaluate(() => {
        const hybrid = (
            window as never as { __piHybrid: { screenOf: (t: string) => { x: number; y: number } } }
        ).__piHybrid;
        return hybrid.screenOf('d:1:entry:1-guide');
    });
    const lateBefore = await page.evaluate(() => {
        const hybrid = (
            window as never as { __piHybrid: { screenOf: (t: string) => { x: number; y: number } } }
        ).__piHybrid;
        return hybrid.screenOf('d:1:entry:1-answer');
    });
    // Split triggers a refit; wait for the camera to fully settle first.
    let settled = lateBefore;
    for (let i = 0; i < 25; i++) {
        await page.waitForTimeout(400);
        const next = await page.evaluate(() => {
            const hybrid = (
                window as never as {
                    __piHybrid: { screenOf: (t: string) => { x: number; y: number } };
                }
            ).__piHybrid;
            return hybrid.screenOf('d:1:entry:1-answer');
        });
        const stable = Math.abs(next.x - settled.x) < 1 && Math.abs(next.y - settled.y) < 1;
        settled = next;
        if (stable) break;
    }
    earlyBefore = await page.evaluate(() => {
        const hybrid = (
            window as never as { __piHybrid: { screenOf: (t: string) => { x: number; y: number } } }
        ).__piHybrid;
        return hybrid.screenOf('d:1:entry:1-guide');
    });
    const pane2Id = (
        await page.evaluate(
            () =>
                (
                    window as never as {
                        __piHybrid: { panes: () => Array<{ id: string }> };
                    }
                ).__piHybrid.panes(),
        )
    )[1]!.id;
    const head2 = await paneAreaPointSettled(page, pane2Id, 'move', 0.06);
    await page.mouse.move(head2.x, head2.y);
    await page.mouse.down();
    await page.mouse.move(head2.x - 140, head2.y + 30, { steps: 8 });
    await page.mouse.up();
    const lateAfter = await page.evaluate(() => {
        const hybrid = (
            window as never as { __piHybrid: { screenOf: (t: string) => { x: number; y: number } } }
        ).__piHybrid;
        return hybrid.screenOf('d:1:entry:1-answer');
    });
    const earlyAfter = await page.evaluate(() => {
        const hybrid = (
            window as never as { __piHybrid: { screenOf: (t: string) => { x: number; y: number } } }
        ).__piHybrid;
        return hybrid.screenOf('d:1:entry:1-guide');
    });
    expect(lateAfter.x).toBeLessThan(settled.x - 60);
    expect(Math.abs(earlyAfter.x - earlyBefore.x)).toBeLessThan(8);

    // Merge pane 1 with pane 2 (its next) collapses back to one pane…
    // Zoom out first: at fit, pane 1's head sits under the top HUD bars,
    // which own the pointer there; the merge button is reachable once
    // the frame is clear of them.
    await page.evaluate(
        () =>
            (
                window as never as { __piHybrid: { setZoom: (z: number) => void } }
            ).__piHybrid.setZoom(0.45),
    );
    const mergePoint = await paneAreaPointSettled(page, 'main', 'merge');
    await page.mouse.click(mergePoint.x, mergePoint.y);
    await expect.poll(paneCount).toBe(1);

    // …and a re-split survives reload (persisted composition).
    const resplitPoint = await paneAreaPointSettled(page, 'main', 'split');
    await page.mouse.click(resplitPoint.x, resplitPoint.y);
    await expect.poll(paneCount).toBe(2);
    await page.reload();
    await page.waitForFunction(
        () => (window as { __piHybrid?: { ready?: () => boolean } }).__piHybrid?.ready?.() === true,
    );
    await expect.poll(paneCount).toBe(2);
    expect(errors).toEqual([]);
});

test('hover-zoom: wheel over a line zooms toward it; off means untouched', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const probe = () =>
        page.evaluate(() => {
            const api = (
                window as never as {
                    __piHybrid: {
                        zoom: () => number;
                        debug: () => { center?: readonly [number, number, number] };
                        positions: () => Array<[string, number, number]>;
                    };
                }
            ).__piHybrid;
            const answer = api.positions().find(([id]) => id === 'd:1:entry:1-answer');
            const center = api.debug().center;
            const dist =
                answer && center
                    ? Math.hypot(answer[1] - center[0], answer[2] - center[1])
                    : Infinity;
            return { zoom: api.zoom(), dist };
        });
    const before = await probe();
    await page.evaluate(() => {
        const line = document.querySelector(
            '.sg-terminal-line[data-node-id="d:1:entry:1-answer"]',
        )!;
        line.dispatchEvent(
            new WheelEvent('wheel', { deltaY: -420, bubbles: true, cancelable: true }),
        );
    });
    await expect
        .poll(async () => (await probe()).zoom, { timeout: 10_000 })
        .toBeGreaterThan(before.zoom);
    const after = await probe();
    expect(after.dist).toBeLessThan(before.dist);

    await page.evaluate(() => {
        const api = (
            window as never as { __piHybrid: { setFeature: (id: string, on: boolean) => void } }
        ).__piHybrid;
        api.setFeature('hover-zoom', false);
    });
    const offDist = (await probe()).dist;
    await page.evaluate(() => {
        const line = document.querySelector(
            '.sg-terminal-line[data-node-id="d:1:entry:1-answer"]',
        )!;
        line.dispatchEvent(
            new WheelEvent('wheel', { deltaY: -420, bubbles: true, cancelable: true }),
        );
    });
    await page.waitForTimeout(400);
    // Off: the core's own cursor-zoom may pull in slightly, but our 35%
    // centre-lerp toward the target must not happen.
    expect((await probe()).dist).toBeGreaterThan(offDist * 0.75);
    expect(errors).toEqual([]);
});

test('dive: double-click zooms in and expands in one gesture', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const box = await page.locator('#graph canvas:not([data-sg-affordance-overlay])').boundingBox();
    const pos = await page.evaluate(() => {
        const api = (
            window as never as { __piHybrid: { screenOf: (t: string) => { x: number; y: number } } }
        ).__piHybrid;
        return api.screenOf('d:1:entry:1-answer');
    });
    const zoomBefore = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { zoom: () => number } }).__piHybrid;
        return api.zoom();
    });
    await page.mouse.dblclick(box!.x + pos.x, box!.y + pos.y);
    await expect
        .poll(
            () =>
                page.evaluate(() => {
                    const api = (window as never as { __piHybrid: { zoom: () => number } })
                        .__piHybrid;
                    return api.zoom();
                }),
            { timeout: 10_000 },
        )
        .toBeGreaterThan(zoomBefore);
    await expect(
        page.locator('.sg-terminal-line[data-node-id="d:1:entry:1-answer"]'),
    ).toContainText('Detach');
    expect(errors).toEqual([]);
});

test('batch orchestration: multi-select Fork and Approve', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=sleeping-approval');
    const screenOf = async (id: string) => {
        const box = await page
            .locator('#graph canvas:not([data-sg-affordance-overlay])')
            .boundingBox();
        const pos = await page.evaluate(
            (t) =>
                (
                    window as never as {
                        __piHybrid: { screenOf: (t: string) => { x: number; y: number } };
                    }
                ).__piHybrid.screenOf(t),
            id,
        );
        return { x: box!.x + pos.x, y: box!.y + pos.y };
    };
    const taskID = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('[data-node-id*="task"]');
        return el?.dataset['nodeId'] ?? '';
    });
    expect(taskID).toBeTruthy();
    const taskPos = await screenOf(taskID);
    await page.keyboard.down('Shift');
    await page.mouse.click(taskPos.x, taskPos.y);
    const answerPos = await screenOf('d:1:entry:1-user');
    await page.mouse.click(answerPos.x, answerPos.y);
    await page.keyboard.up('Shift');
    await expect(page.locator('#multi-bar')).toContainText('2 selected');

    await page.locator('#multi-approve').click();
    await expect(page.locator('#status')).toContainText('Approved 1 task');

    await page.locator('#multi-fork').click();
    await expect(page.locator('#tabs button[aria-selected="true"]')).not.toHaveText(
        'Conversation 1',
    );
    expect(errors).toEqual([]);
});

test('user groups: group a selection, focus dims the rest, ungroup', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const screenOf = async (id: string) => {
        const box = await page
            .locator('#graph canvas:not([data-sg-affordance-overlay])')
            .boundingBox();
        const pos = await page.evaluate(
            (t) =>
                (
                    window as never as {
                        __piHybrid: { screenOf: (t: string) => { x: number; y: number } };
                    }
                ).__piHybrid.screenOf(t),
            id,
        );
        return { x: box!.x + pos.x, y: box!.y + pos.y };
    };
    const guide = await screenOf('d:1:entry:1-guide');
    await page.keyboard.down('Shift');
    await page.mouse.click(guide.x, guide.y);
    const answer = await screenOf('d:1:entry:1-answer');
    await page.mouse.click(answer.x, answer.y);
    await page.keyboard.up('Shift');
    await expect(page.locator('#multi-bar')).toContainText('2 selected');
    await page.locator('#multi-group').click();

    const groups = await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    userGroups: () => Array<{ id: string; label: string; lineIds: string[] }>;
                    nodes: () => string[];
                };
            }
        ).__piHybrid;
        return { groups: api.userGroups(), nodes: api.nodes() };
    });
    expect(groups.groups).toHaveLength(1);
    expect(groups.groups[0]!.lineIds).toContain('d:1:entry:1-guide');
    expect(groups.nodes.some((id) => id.startsWith('usergroup:'))).toBe(true);
    const plateID = groups.nodes.find((id) => id.startsWith('usergroup:'))!;

    // Focusing the group dims every non-member line.
    await page.evaluate((id) => {
        const api = (window as never as { __piHybrid: { focusGroup: (g: string) => void } })
            .__piHybrid;
        api.focusGroup(id);
    }, plateID);
    const readOpacity = (id: string) =>
        page
            .locator(`.sg-terminal-line[data-node-id="${id}"]`)
            .evaluate((el) => (el as HTMLElement).style.opacity)
            .catch(() => '');
    await expect
        .poll(async () => readOpacity('d:1:entry:1-follow'), { timeout: 10_000 })
        .toBe('0.15');
    expect(await readOpacity('d:1:entry:1-answer')).not.toBe('0.15');

    // Right-click the plate's exposed corner strip: Ungroup removes it.
    const plateBox = await page.locator('.user-plate').boundingBox();
    expect(plateBox).toBeTruthy();
    await page.mouse.click(plateBox!.x + 5, plateBox!.y + 5, { button: 'right' });
    await page.locator('#ctx-menu button', { hasText: 'Ungroup' }).click();
    const after = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { userGroups: () => unknown[] } }).__piHybrid;
        return api.userGroups();
    });
    expect(after).toHaveLength(0);
    expect(errors).toEqual([]);
});

test('view permalink: layout, panes, features, and selection survive the link', async ({
    page,
}) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    setLayout: (m: string) => void;
                    setFeature: (id: string, on: boolean) => void;
                    splitPane: (i: number) => void;
                    select: (id: string) => void;
                };
            }
        ).__piHybrid;
        api.setLayout('composite');
        api.setFeature('dive', false);
        api.splitPane(0);
        api.select('d:1:entry:1-answer');
    });
    await page.waitForTimeout(600);
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { viewString: () => string } }).__piHybrid;
        location.hash = `view=${api.viewString()}`;
    });
    await page.reload();
    await page.waitForFunction(
        () => (window as { __piHybrid?: { ready?: () => boolean } }).__piHybrid?.ready?.() === true,
    );
    await page.waitForTimeout(800);
    const restored = await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    layout: () => string;
                    panes: () => unknown[];
                    features: () => Record<string, boolean>;
                    selected: () => string | undefined;
                };
            }
        ).__piHybrid;
        return {
            layout: api.layout(),
            panes: api.panes().length,
            dive: api.features()['dive'],
            selected: api.selected(),
        };
    });
    expect(restored.layout).toBe('composite');
    expect(restored.panes).toBe(2);
    expect(restored.dive).toBe(false);
    expect(restored.selected).toBe('d:1:entry:1-answer');
    expect(errors).toEqual([]);
});

test('keyboard: g/G jump, d dives, / focuses the composer', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await page.keyboard.press('G');
    const last = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { selected: () => string | undefined } })
            .__piHybrid;
        return api.selected();
    });
    expect(last).toContain(':entry:');
    expect(last).not.toContain('guide');
    await page.keyboard.press('g');
    const first = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { selected: () => string | undefined } })
            .__piHybrid;
        return api.selected();
    });
    expect(first).toContain('guide');
    await page.keyboard.press('/');
    const focused = await page.evaluate(() => document.activeElement?.id);
    expect(focused).toBe('prompt-input');
    expect(errors).toEqual([]);
});

test('user groups: dragging the plate moves its members as a unit', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const screenOf = async (id: string) => {
        const box = await page
            .locator('#graph canvas:not([data-sg-affordance-overlay])')
            .boundingBox();
        const pos = await page.evaluate(
            (t) =>
                (
                    window as never as {
                        __piHybrid: { screenOf: (t: string) => { x: number; y: number } };
                    }
                ).__piHybrid.screenOf(t),
            id,
        );
        return { x: box!.x + pos.x, y: box!.y + pos.y };
    };
    const guide = await screenOf('d:1:entry:1-guide');
    await page.keyboard.down('Shift');
    await page.mouse.click(guide.x, guide.y);
    const answer = await screenOf('d:1:entry:1-answer');
    await page.mouse.click(answer.x, answer.y);
    await page.keyboard.up('Shift');
    await page.locator('#multi-group').click();
    await expect(page.locator('.user-plate')).toBeVisible();

    const before = await screenOf('d:1:entry:1-answer');
    const plateBox = await page.locator('.user-plate').boundingBox();
    expect(plateBox).toBeTruthy();
    await page.mouse.move(plateBox!.x + 5, plateBox!.y + 5);
    await page.mouse.down();
    await page.mouse.move(plateBox!.x + 150, plateBox!.y + 45, { steps: 10 });
    await page.mouse.up();
    await expect
        .poll(async () => (await screenOf('d:1:entry:1-answer')).x, { timeout: 10_000 })
        .toBeGreaterThan(before.x + 50);
    const grp = await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { userGroups: () => Array<{ x: number; y: number }> };
            }
        ).__piHybrid;
        return api.userGroups()[0];
    });
    expect(Math.abs(grp!.x)).toBeGreaterThan(20);
    expect(errors).toEqual([]);
});

test('zoom trail: wheel dives record history, back/forward revisit', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const zoom = () =>
        page.evaluate(() =>
            (window as never as { __piHybrid: { zoom: () => number } }).__piHybrid.zoom(),
        );
    const wheelOnAnswer = () =>
        page.evaluate(() => {
            const line = document.querySelector(
                '.sg-terminal-line[data-node-id="d:1:entry:1-answer"]',
            )!;
            line.dispatchEvent(
                new WheelEvent('wheel', { deltaY: -420, bubbles: true, cancelable: true }),
            );
        });
    const zoomStart = await zoom();
    await wheelOnAnswer();
    await expect.poll(zoom, { timeout: 10_000 }).toBeGreaterThan(zoomStart + 0.05);
    const zoomDive1 = await zoom();

    await page.waitForTimeout(900);
    await wheelOnAnswer();
    await expect.poll(zoom, { timeout: 10_000 }).toBeGreaterThan(zoomDive1 + 0.05);
    const trailSize = await page.evaluate(() => {
        const api = (
            window as never as { __piHybrid: { trail: () => { size: number; index: number } } }
        ).__piHybrid;
        return api.trail();
    });
    expect(trailSize.size).toBeGreaterThanOrEqual(2);

    await page.locator('#stage-back').click();
    await expect
        .poll(async () => Math.abs((await zoom()) - zoomDive1), { timeout: 10_000 })
        .toBeLessThan(0.05);
    await page.locator('#stage-fwd').click();
    await expect.poll(zoom, { timeout: 10_000 }).toBeGreaterThan(zoomDive1 + 0.05);
    expect(errors).toEqual([]);
});

test('find: Ctrl+F highlights, jumps, and closes', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await page.keyboard.press('Control+f');
    await expect(page.locator('#find-bar')).toBeVisible();
    await page.keyboard.type('Paris');
    await expect(page.locator('#find-count')).toContainText('1/1');
    await expect(page.locator('.sg-terminal-line.find-cur')).toHaveCount(1);
    const selected = await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { selected: () => string | undefined } })
            .__piHybrid;
        return api.selected();
    });
    expect(selected).toBe('d:1:entry:1-answer');
    await page.keyboard.press('Escape');
    await expect(page.locator('#find-bar')).toBeHidden();
    await expect(page.locator('.sg-terminal-line.find-cur')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('fluid zoom: sizes interpolate within a band instead of snapping', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const lineHeight = () =>
        page
            .locator('.sg-terminal-line[data-node-id="d:1:entry:1-answer"]')
            .evaluate((el) => el.getBoundingClientRect().height);
    const band = () =>
        page.evaluate(() =>
            (window as never as { __piHybrid: { band: () => string } }).__piHybrid.band(),
        );
    await page.waitForTimeout(900);
    const before = await lineHeight();
    expect(await band()).toBe('card');
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setZoom: (z: number) => void } })
            .__piHybrid;
        api.setZoom(0.9);
    });
    await page.waitForTimeout(1200);
    // Still card band, but the line has grown toward panel sizing.
    expect(await band()).toBe('card');
    await expect.poll(lineHeight, { timeout: 10_000 }).toBeGreaterThan(before * 1.15);
    expect(errors).toEqual([]);
});

test('auto density adapts spacing to transcript length', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const spacing = () =>
        page.evaluate(() => {
            const api = (
                window as never as {
                    __piHybrid: { positions: () => Array<[string, number, number]> };
                }
            ).__piHybrid;
            const y = (id: string) => api.positions().find(([n]) => n === id)?.[2] ?? 0;
            return Math.abs(y('d:1:tool:1-lookup') - y('d:1:tool:1-format'));
        });
    const setDensity = (d: string) =>
        page.evaluate(
            (value) =>
                (
                    window as never as { __piHybrid: { setDensity: (d: string) => void } }
                ).__piHybrid.setDensity(value),
            d,
        );
    await setDensity('compact');
    await page.waitForTimeout(600);
    const compact = await spacing();
    await setDensity('auto');
    await page.waitForTimeout(600);
    // basic-turn is short, so auto resolves roomier than compact.
    await expect.poll(spacing, { timeout: 10_000 }).toBeGreaterThan(compact + 4);
    expect(errors).toEqual([]);
});

test('color tour: grid/cascade/wave layouts, aurora theme, paint dimension', async ({ page }) => {
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    const spread = () =>
        page.evaluate(() => {
            const api = (
                window as never as {
                    __piHybrid: {
                        positions: () => Array<[string, number, number]>;
                        layout: () => string;
                    };
                }
            ).__piHybrid;
            const xs = api
                .positions()
                .filter(([id]) => id.includes(':entry:') || id.includes(':tool:'))
                .map(([, x]) => x);
            return { layout: api.layout(), spread: Math.max(...xs) - Math.min(...xs) };
        });
    const setLayout = (m: string) =>
        page.evaluate(
            (value) =>
                (
                    window as never as { __piHybrid: { setLayout: (m: string) => void } }
                ).__piHybrid.setLayout(value),
            m,
        );

    await setLayout('spine');
    await page.waitForTimeout(700);
    const spine = await spread();
    expect(spine.layout).toBe('spine');
    expect(spine.spread).toBeLessThan(2);

    await setLayout('grid');
    await page.waitForTimeout(700);
    const grid = await spread();
    expect(grid.layout).toBe('grid');
    expect(grid.spread).toBeGreaterThan(900);

    await setLayout('cascade');
    await page.waitForTimeout(700);
    const cascade = await spread();
    expect(cascade.layout).toBe('cascade');
    expect(cascade.spread).toBeGreaterThan(250);

    await setLayout('wave');
    await page.waitForTimeout(700);
    const wave = await spread();
    expect(wave.layout).toBe('wave');
    expect(wave.spread).toBeGreaterThan(300);

    // Vivid themes + paint land on body datasets and the generated selects.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setTheme: (t: string) => void; setPaint: (p: string) => void };
            }
        ).__piHybrid;
        api.setTheme('aurora');
        api.setPaint('vivid');
    });
    expect(await page.evaluate(() => document.body.dataset['theme'])).toBe('aurora');
    expect(await page.evaluate(() => document.body.dataset['paint'])).toBe('vivid');
    await expect(page.locator('#paint-mode option[value="vivid"]')).toBeAttached();
    await expect(page.locator('#theme-mode option[value="ember"]')).toBeAttached();
    await expect(page.locator('#layout-mode option[value="grid"]')).toBeAttached();
    expect(errors).toEqual([]);
});
