import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { boot } from './helpers';

const OUT = resolve(import.meta.dirname, '../proof');
mkdirSync(OUT, { recursive: true });

test.skip(!process.env.SG_REPL_PROOF, 'capture-only: SG_REPL_PROOF=1');
test.use({ viewport: { width: 1280, height: 800 } });
test.setTimeout(120_000);

test('proof screenshots', async ({ page }) => {
    const errors = await boot(page, '?shot=basic-turn');
    await expect(page.locator('.line[data-node-id="d:1:entry:1-answer"]')).toBeVisible();
    await page.screenshot({ path: `${OUT}/01-boot.png` });

    const answer = page.locator('.line[data-node-id="d:1:entry:1-answer"]');
    await answer.locator('.fold-btn').click();
    await expect(answer.locator('.expansion .chip').first()).toBeVisible();
    await answer.click();
    await page.keyboard.press('e');
    await expect(page.locator('#lens canvas')).toBeVisible();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/02-lens.png` });
    await page.keyboard.press('Escape');

    await page.fill('#prompt-input', 'Reply with exactly: ready.');
    await page.click('#send');
    await expect(page.locator('.line[data-node-id="d:1:entry:local-1-assistant"]')).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/03-prompt.png` });
    expect(errors).toEqual([]);
});

test('proof screenshots: hybrid webgl spine at card and dot bands', async ({ page }) => {
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await expect(page.locator('#graph canvas')).toBeVisible();
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { select: (id: string) => void; toggleExpand: (id: string) => void };
            }
        ).__piHybrid;
        api.select('d:1:entry:1-answer');
        api.toggleExpand('d:1:entry:1-answer');
    });
    await page.keyboard.press('f');
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/06-hybrid.png` });

    for (const [style, file] of [
        ['column', '09-hybrid-column.png'],
        ['sheet', '10-hybrid-sheet.png'],
    ] as const) {
        await page.evaluate(
            (value) =>
                (
                    window as never as { __piHybrid: { setStyle: (s: string) => void } }
                ).__piHybrid.setStyle(value),
            style,
        );
        await page.waitForTimeout(1400);
        await page.screenshot({ path: `${OUT}/${file}` });
    }
    await page.evaluate(() => {
        (window as never as { __piHybrid: { setStyle: (s: string) => void } }).__piHybrid.setStyle(
            'below',
        );
        (window as never as { __piHybrid: { setZoom: (z: number) => void } }).__piHybrid.setZoom(
            0.18,
        );
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/07-hybrid-dot.png` });

    // Satellites: tiny fact chips clustered at the line (zoom in to read them).
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setStyle: (s: string) => void } })
            .__piHybrid;
        api.setStyle('satellites');
    });
    await page.evaluate(() => {
        (window as never as { __piHybrid: { setZoom: (z: number) => void } }).__piHybrid.setZoom(
            0.4,
        );
    });
    await page.waitForTimeout(2200);
    await page.screenshot({ path: `${OUT}/11-hybrid-satellites.png` });

    // Segments: transcript clustered into horizontal turn columns.
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setLayout: (m: string) => void } })
            .__piHybrid;
        api.setLayout('segments');
    });
    await page.waitForTimeout(1800);
    await page.mouse.move(330, 340);
    await page.mouse.wheel(0, -900);
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/12-hybrid-segments.png` });

    // Organic: force-directed settle from the spine positions.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setStyle: (s: string) => void; setLayout: (m: string) => void };
            }
        ).__piHybrid;
        api.setStyle('inline');
        api.setLayout('organic');
    });
    await page.waitForTimeout(2400);
    await page.keyboard.press('0');
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `${OUT}/13-hybrid-organic.png` });

    // Salience by role + kind shapes (chamfered tools, hexagonal boundary).
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setLayout: (m: string) => void; setSalience: (s: string) => void };
            }
        ).__piHybrid;
        api.setLayout('spine');
        api.setSalience('role');
    });
    await page.keyboard.press('0');
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/18-hybrid-salience.png` });

    // Turn groups at dot band: chapters become backdrop groups.
    await page.evaluate(() => {
        (
            window as never as { __piHybrid: { setZoomBand: (b: string) => void } }
        ).__piHybrid.setZoomBand('dot');
    });
    await page.waitForTimeout(1400);
    await page.screenshot({ path: `${OUT}/19-hybrid-groups.png` });
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setZoomBand: (b: string) => void; setSalience: (s: string) => void };
            }
        ).__piHybrid;
        api.setZoomBand('card');
        api.setSalience('uniform');
    });

    // Timeline ruler scrubbed into history (constellation visible at right).
    await page.evaluate(() => {
        (window as never as { __piHybrid: { setSeq: (n: number) => void } }).__piHybrid.setSeq(9);
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/16-hybrid-timeline.png` });

    // Fork lineage strip after forking at the user line.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    setSeq: (n: number) => void;
                    select: (id: string) => void;
                    fork: () => void;
                };
            }
        ).__piHybrid;
        api.setSeq(9999);
        api.select('d:1:entry:1-user');
        api.fork();
    });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/17-hybrid-lineage.png` });

    // Age fade on the parent conversation + all-tabs ghost graph.
    await page.locator('#tabs button', { hasText: 'Conversation 1' }).click();
    await page.evaluate(() => {
        (window as never as { __piHybrid: { setFade: (f: string) => void } }).__piHybrid.setFade(
            'age',
        );
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/20-hybrid-agefade.png` });
    await page.evaluate(() => {
        (
            window as never as { __piHybrid: { setAllTabs: (v: boolean) => void } }
        ).__piHybrid.setAllTabs(true);
    });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/21-hybrid-alltabs.png` });

    // Lanes + radial layouts, wrapped salience, paper theme.
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setLayout: (m: string) => void } })
            .__piHybrid;
        api.setLayout('lanes');
    });
    await page.keyboard.press('0');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/22-hybrid-lanes.png` });

    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    setLayout: (m: string) => void;
                    setStyle: (s: string) => void;
                    setAllTabs: (v: boolean) => void;
                };
            }
        ).__piHybrid;
        api.setStyle('inline');
        api.setAllTabs(false);
        api.setLayout('radial');
    });
    await page.keyboard.press('0');
    await page.evaluate(() => {
        (window as never as { __piHybrid: { setZoom: (z: number) => void } }).__piHybrid.setZoom(
            0.34,
        );
    });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/23-hybrid-radial.png` });

    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setLayout: (m: string) => void; setSalience: (s: string) => void };
            }
        ).__piHybrid;
        api.setLayout('spine');
        api.setSalience('wrapped');
    });
    await page.fill('#prompt-input', 'word '.repeat(30).trim());
    await page.click('#send');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/24-hybrid-wrapped.png` });

    await page.evaluate(() => {
        (window as never as { __piHybrid: { setTheme: (t: string) => void } }).__piHybrid.setTheme(
            'paper',
        );
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/25-hybrid-paper.png` });

    // Focus layout: lines near the selection breathe, distant lines compress.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    setTheme: (t: string) => void;
                    setLayout: (m: string) => void;
                    select: (id: string) => void;
                };
            }
        ).__piHybrid;
        api.setTheme('midnight');
        api.setLayout('focus');
        api.select('d:1:entry:1-answer');
    });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/26-hybrid-focus.png` });

    // Ghost future: rewound spine keeps later lines faintly visible.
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
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `${OUT}/27-hybrid-ghost.png` });

    // Context menu + hover peek on graph nodes.
    const screenOf = async (id: string) => {
        const box = await page.locator('#graph canvas').boundingBox();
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
    await page.evaluate(() => {
        (window as never as { __piHybrid: { setSeq: (n: number) => void } }).__piHybrid.setSeq(
            9999,
        );
    });
    await page.evaluate(() => {
        (
            window as never as { __piHybrid: { setSalience: (s: string) => void } }
        ).__piHybrid.setSalience('uniform');
    });
    await page.fill('#prompt-input', '');
    await page.mouse.click(180, 320);
    await page.keyboard.press('0');
    await page.waitForTimeout(1800);
    await page.evaluate((id) => {
        const el = document.querySelector(`.sg-terminal-line[data-node-id="${id}"]`);
        if (!el) throw new Error(`no line element for ${id}`);
        const r = el.getBoundingClientRect();
        el.dispatchEvent(
            new MouseEvent('contextmenu', {
                bubbles: true,
                cancelable: true,
                clientX: r.left + r.width / 2,
                clientY: r.top + r.height / 2,
            }),
        );
    }, 'd:1:entry:1-answer');
    await expect(page.locator('#ctx-menu')).toBeVisible();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/28-hybrid-context.png` });
    await page.keyboard.press('Escape');
    const guidePos = await screenOf('d:1:entry:1-guide');
    await page.mouse.move(guidePos.x, guidePos.y);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/29-hybrid-peek.png` });

    // Transcript frame: dragged, then font grown independently of zoom.
    const frameHead = await page.locator('#frame-head').boundingBox();
    if (frameHead) {
        await page.mouse.move(frameHead.x + 60, frameHead.y + 10);
        await page.mouse.down();
        await page.mouse.move(frameHead.x + 150, frameHead.y + 60, { steps: 10 });
        await page.mouse.up();
    }
    await page.locator('#frame-font-up').click();
    await page.locator('#frame-font-up').click();
    const headAgain = await page.locator('#frame-head').boundingBox();
    if (headAgain) await page.mouse.move(headAgain.x + 30, headAgain.y + 10);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/30-hybrid-frame.png` });

    // Composite layout: turn subgraphs settle as organic clusters on plates.
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { setLayout: (m: string) => void } })
            .__piHybrid;
        api.setLayout('composite');
    });
    await page.evaluate(() => {
        const api = (window as never as { __piHybrid: { zoomGroup: (i: number) => void } })
            .__piHybrid;
        api.zoomGroup(1);
    });
    await page.waitForTimeout(1800);
    await page.mouse.move(12, 12);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/31-hybrid-composite.png` });

    // Features panel: every subsystem is an individually switchable part.
    await page.locator('#features-toggle').click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/32-hybrid-features.png` });
    await page.locator('#features-toggle').click();

    // Split the transcript into two panes and compose the second one freely
    // over the graph (drag its head to the right, among the constellation).
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setLayout: (m: string) => void; select: (id: string) => void };
            }
        ).__piHybrid;
        api.setLayout('spine');
        api.select('d:1:entry:1-guide');
    });
    await page.keyboard.press('0');
    await page.waitForTimeout(1500);
    await page.locator('#frame-head [data-act="split"]').click();
    await page.waitForTimeout(1200);
    const pane2Head = await page.locator('.pane-frame').nth(1).locator('.pane-head').boundingBox();
    if (pane2Head) {
        await page.mouse.move(pane2Head.x + 40, pane2Head.y + 10);
        await page.mouse.down();
        await page.mouse.move(pane2Head.x + 130, pane2Head.y + 24, { steps: 10 });
        await page.mouse.up();
    }
    await page.mouse.move(12, 12);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/33-hybrid-panes.png` });

    // User group across both panes: select guide (pane 1) + answer (pane 2),
    // group them, then focus — everything else dims.
    const guidePos2 = await screenOf('d:1:entry:1-guide');
    await page.keyboard.down('Shift');
    await page.mouse.click(guidePos2.x, guidePos2.y);
    const answerPos2 = await screenOf('d:1:entry:1-answer');
    await page.mouse.click(answerPos2.x, answerPos2.y);
    await page.keyboard.up('Shift');
    await page.locator('#multi-group').click();
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    userGroups: () => Array<{ id: string }>;
                    focusGroup: (id: string) => void;
                };
            }
        ).__piHybrid;
        const grp = api.userGroups()[0];
        if (grp) api.focusGroup(grp.id);
    });
    await page.mouse.move(12, 12);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/34-hybrid-group.png` });
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    userGroups: () => Array<{ id: string }>;
                    focusGroup: (id: string) => void;
                };
            }
        ).__piHybrid;
        const grp = api.userGroups()[0];
        if (grp) api.focusGroup(grp.id);
    });

    // Find: Ctrl+F highlights matches and jumps to them.
    await page.keyboard.press('Control+f');
    await page.keyboard.type('Paris');
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/35-hybrid-find.png` });
    await page.keyboard.press('Escape');

    // Orbit: neighbours arc around the selected line.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: {
                    setLayout: (m: string) => void;
                    setOrbit: (v: boolean) => void;
                    select: (id: string) => void;
                };
            }
        ).__piHybrid;
        api.setLayout('spine');
        api.setOrbit(true);
        api.select('d:1:entry:1-answer');
    });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/14-hybrid-orbit.png` });

    // Cards + roomy density: alternative line surfacing at larger scale.
    await page.evaluate(() => {
        const api = (
            window as never as {
                __piHybrid: { setNodeStyle: (s: string) => void; setDensity: (d: string) => void };
            }
        ).__piHybrid;
        api.setNodeStyle('cards');
        api.setDensity('roomy');
    });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/15-hybrid-cards.png` });
    expect(errors).toEqual([]);
});

test('proof screenshots: color tour — vivid themes, paint, grid/cascade/wave', async ({ page }) => {
    const errors = await boot(page, 'hybrid.html?shot=basic-turn');
    await expect(page.locator('#graph canvas')).toBeVisible();
    await page.waitForTimeout(1500);
    type Api = {
        setTheme: (s: string) => void;
        setPaint: (s: string) => void;
        setLayout: (m: string) => void;
        setNodeStyle: (s: string) => void;
        setEdges: (s: string) => void;
        setSalience: (s: string) => void;
        setZoomBand: (b: string) => void;
        select: (id: string) => void;
        toggleExpand: (id: string) => void;
    };
    const apply = (calls: Array<[keyof Api, string | number]>) =>
        page.evaluate((list) => {
            const api = (window as never as { __piHybrid: Record<string, (v: never) => void> })
                .__piHybrid;
            for (const [key, value] of list) api[key]?.(value as never);
        }, calls);
    const shot = async (file: string, fit = true) => {
        if (fit) await page.keyboard.press('0');
        await page.waitForTimeout(1600);
        await page.screenshot({ path: `${OUT}/${file}` });
    };

    // 36 Aurora + vivid paint on the spine, cards expanded.
    await apply([
        ['setTheme', 'aurora'],
        ['setPaint', 'vivid'],
        ['setLayout', 'spine'],
        ['setNodeStyle', 'cards'],
        ['setEdges', 'relations'],
        ['select', 'd:1:entry:1-answer'],
        ['toggleExpand', 'd:1:entry:1-answer'],
    ]);
    await shot('36-hybrid-aurora-vivid.png');

    // 37 Ember grid: turn blocks in a 3-column masonry, flat paint.
    // (Fit after the settle animation finishes, not during it.)
    await apply([
        ['setTheme', 'ember'],
        ['setPaint', 'flat'],
        ['setNodeStyle', 'rows'],
        ['setLayout', 'grid'],
        ['setEdges', 'all'],
    ]);
    await page.waitForTimeout(2200);
    await page.keyboard.press('0');
    await page.waitForTimeout(1200);
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, -900);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/37-hybrid-ember-grid.png` });

    // 38 Lagoon wash over the wave spine.
    await apply([
        ['setTheme', 'lagoon'],
        ['setPaint', 'wash'],
        ['setLayout', 'wave'],
        ['setEdges', 'relations'],
    ]);
    await shot('38-hybrid-lagoon-wave.png');

    // 39 Aurora vivid cascade: turns step right like stairs, role salience.
    await apply([
        ['setTheme', 'aurora'],
        ['setPaint', 'vivid'],
        ['setLayout', 'cascade'],
        ['setSalience', 'role'],
        ['setEdges', 'all'],
    ]);
    await shot('39-hybrid-cascade.png');

    // 40 Ember vivid wave at card zoom: the S-curve up close.
    await apply([
        ['setTheme', 'ember'],
        ['setPaint', 'vivid'],
        ['setLayout', 'wave'],
        ['setSalience', 'uniform'],
    ]);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/40-hybrid-ember-wave.png` });

    // 41 Lagoon vivid grid at the chip band: macro labels in turn blocks.
    await apply([
        ['setTheme', 'lagoon'],
        ['setLayout', 'grid'],
        ['setEdges', 'relations'],
    ]);
    await page.waitForTimeout(2200);
    await shot('41-hybrid-grid-chip.png');

    // 42 Paper under wash: the light-theme pastel read.
    await apply([
        ['setTheme', 'paper'],
        ['setPaint', 'wash'],
        ['setLayout', 'spine'],
        ['setZoomBand', 'card'],
    ]);
    await shot('42-hybrid-paper-wash.png');

    // 43 Midnight vivid: the original theme with role-filled rows.
    await apply([
        ['setTheme', 'midnight'],
        ['setPaint', 'vivid'],
    ]);
    await shot('43-hybrid-midnight-vivid.png');
    expect(errors).toEqual([]);
});

test('proof screenshot: sleeping approval', async ({ page }) => {
    const errors = await boot(page, '?shot=sleeping-approval');
    await expect(page.locator('#tasks')).toBeVisible();
    await page.screenshot({ path: `${OUT}/04-approval.png` });
    expect(errors).toEqual([]);
});

test('proof screenshot: server mode answer', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?server=1');
    await expect(page.locator('#status')).toContainText('Connected', { timeout: 15_000 });
    await page.fill('#prompt-input', 'Capital of France?');
    await page.click('#send');
    await expect(page.locator('#spine')).toContainText('Paris.', { timeout: 15_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/05-server.png` });
    expect(errors).toEqual([]);
});
