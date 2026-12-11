import { describe, expect, test } from 'vitest';
import { RENDER_THEME, node, edge } from '../../renderer/test/fixtures';
import { a11yItems, edgeSpec, nodeSpec, parseColor, spaceGraphTheme, statusColor } from './mapping';

describe('parseColor', () => {
    test('reads 3, 6, and 8 digit hex', () => {
        expect(parseColor('#f00')).toBe(0xff0000);
        expect(parseColor('#ef4444')).toBe(0xef4444);
        expect(parseColor('#22c55eaa')).toBe(0x22c55e);
    });

    test('reads rgb() and falls back for unknown shapes', () => {
        expect(parseColor('rgb(59, 130, 246)')).toBe(0x3b82f6);
        expect(parseColor('rgba(0, 0, 0, 0.5)')).toBe(0);
        expect(parseColor('not-a-color')).toBe(0x888888);
        expect(parseColor(undefined)).toBe(0x888888);
    });
});

describe('statusColor', () => {
    test('maps statuses to themed colors', () => {
        expect(statusColor('success', RENDER_THEME)).toBe(0x22c55e);
        expect(statusColor('error', RENDER_THEME)).toBe(0xef4444);
        expect(statusColor('warning', RENDER_THEME)).toBe(0xf59e0b);
        expect(statusColor('running', RENDER_THEME)).toBe(0x3b82f6);
        expect(statusColor(undefined, RENDER_THEME)).toBe(0x2a2a33);
    });
});

describe('nodeSpec', () => {
    test('renders html cards as HtmlNode with the host markup and no evaluation', () => {
        const spec = nodeSpec(
            node({ html: '<b>hi</b>', shape: 'card', size: [200, 80] }),
            RENDER_THEME,
        );
        expect(spec.type).toBe('HtmlNode');
        expect(spec.position).toEqual([10, 20, 30]);
        expect(spec.data).toMatchObject({
            html: '<b>hi</b>',
            width: 200,
            height: 80,
            pointerEvents: 'auto',
        });
    });

    test('wraps host markup in a directional container for RTL (P8.9)', () => {
        const spec = nodeSpec(node({ html: '<b>مرحبا</b>', shape: 'card' }), {
            ...RENDER_THEME,
            direction: 'rtl',
        });
        expect(spec.data.html).toContain('dir="rtl"');
        expect(spec.data.html).toContain('<b>مرحبا</b>');
    });

    test('renders other shapes as ShapeNode with a status color', () => {
        const spec = nodeSpec(
            node({ status: 'error', shape: 'dot', size: [2, 2, 2] }),
            RENDER_THEME,
        );
        expect(spec.type).toBe('ShapeNode');
        expect(spec.data).toMatchObject({ shape: 'circle', size: 2, color: 0xef4444 });
    });

    test('lets the core choose a shape size when the host omits one', () => {
        const spec = nodeSpec(node({ shape: 'panel' }), RENDER_THEME);
        expect(spec.data).not.toHaveProperty('size');
    });

    test('renders a group as an interactive DOM node with its members in the scene', () => {
        const spec = nodeSpec(
            node({
                shape: 'group',
                html: '<section>turn</section>',
                size: [320, 220],
                interactive: true,
            }),
            RENDER_THEME,
        );
        expect(spec.type).toBe('HtmlNode');
        expect(spec.data).toMatchObject({
            html: '<section>turn</section>',
            width: 320,
            height: 220,
            pointerEvents: 'auto',
            group: true,
            useRawHtml: true,
            interactive: true,
        });
    });

    test('passes a node parent through to the core for group dragging', () => {
        const spec = nodeSpec(node({ html: '<b>child</b>', parent: 'group:turn' }), RENDER_THEME);
        expect(spec.data.parent).toBe('group:turn');
    });

    test('passes hit areas through to spec data on every branch, absent when undeclared', () => {
        const areas = [
            { id: 'grip', x: 80, y: -40, width: 20, height: 20, act: 'resize' },
            { id: 'head', x: -100, y: 20, width: 200, height: 20, role: 'button' },
        ];
        const htmlSpec = nodeSpec(node({ html: '<b>hi</b>', hitAreas: areas }), RENDER_THEME);
        expect(htmlSpec.data).toMatchObject({ hitAreas: areas });
        const shapeSpec = nodeSpec(node({ hitAreas: areas }), RENDER_THEME);
        expect(shapeSpec.data).toMatchObject({ hitAreas: areas });
        const bare = nodeSpec(node({}), RENDER_THEME);
        expect(bare.data).not.toHaveProperty('hitAreas');
    });

    test('maps declared widget kinds to native core widget nodes', () => {
        const button = nodeSpec(
            node({ kind: 'button', label: 'Run', size: [120, 40] }),
            RENDER_THEME,
        );
        expect(button.type).toBe('ButtonNode');
        expect(button.data).toMatchObject({
            label: 'Run',
            width: 120,
            height: 40,
            role: 'button',
            ariaLabel: 'Run',
        });
        const slider = nodeSpec(
            node({ kind: 'slider', label: 'Volume', data: { min: 0, max: 10, value: 4 } }),
            RENDER_THEME,
        );
        expect(slider.type).toBe('SliderNode');
        expect(slider.data).toMatchObject({ min: 0, max: 10, value: 4, role: 'slider' });
        const toggle = nodeSpec(node({ kind: 'toggle', label: 'On' }), RENDER_THEME);
        expect(toggle.type).toBe('ToggleNode');
        expect(toggle.data).toMatchObject({ role: 'checkbox' });
        // A host-supplied role wins over the kind default.
        const custom = nodeSpec(
            node({ kind: 'button', label: 'X', data: { role: 'checkbox', ariaLabel: 'Close' } }),
            RENDER_THEME,
        );
        expect(custom.data).toMatchObject({ role: 'checkbox', ariaLabel: 'Close' });
    });

    test('unknown kinds keep the shape path', () => {
        const spec = nodeSpec(node({ kind: 'panel', label: 'Panel' }), RENDER_THEME);
        expect(spec.type).toBe('ShapeNode');
    });

    test('passes node affordances through to spec data', () => {
        const htmlSpec = nodeSpec(
            node({ html: '<b>hi</b>', shape: 'card', affordances: ['move', 'resize'] }),
            RENDER_THEME,
        );
        expect(htmlSpec.data).toMatchObject({ affordances: ['move', 'resize'] });
        const shapeSpec = nodeSpec(node({ affordances: ['select'] }), RENDER_THEME);
        expect(shapeSpec.data).toMatchObject({ affordances: ['select'] });
        const bare = nodeSpec(node({}), RENDER_THEME);
        expect(bare.data).not.toHaveProperty('affordances');
    });
});

describe('edgeSpec', () => {
    test('uses LabeledEdge when a label is present and curves otherwise', () => {
        expect(edgeSpec(edge({ label: 'reads' }), RENDER_THEME).type).toBe('LabeledEdge');
        expect(edgeSpec(edge(), RENDER_THEME).type).toBe('CurvedEdge');
    });

    test('mutes and dashes inferred edges with correct opacity', () => {
        const spec = edgeSpec(edge({ confidence: 'inferred', directed: true }), RENDER_THEME);
        expect(spec.data).toMatchObject({
            dashed: true,
            thickness: 1,
            arrowhead: false,
            opacity: 0.7,
            color: 0x4b5563,
        });
    });

    test('widens emphasized edges into causal ribbons', () => {
        const plain = edgeSpec(edge({ confidence: 'explicit' }), RENDER_THEME);
        const loud = edgeSpec(
            edge({
                confidence: 'explicit',
                emphasis: 0.8,
                data: { ribbon: { weight: 0.8, minRadius: 1, maxRadius: 8, segments: 3 } },
            }),
            RENDER_THEME,
        );
        expect(loud.type).toBe('TaperedEdge');
        expect(loud.data.thickness).toBeCloseTo(plain.data.thickness * 1.8);
        expect(loud.data.color).toBe(plain.data.color);
    });
    test('a fluid ribbon selects the flux edge with curve and halo data', () => {
        const spec = edgeSpec(
            edge({ data: { ribbon: { fluid: true, curve: 0.2, inset: 0.12, halo: 0.6 } } }),
            RENDER_THEME,
        );
        expect(spec.type).toBe('FluxEdge');
        expect(spec.data).toMatchObject({ curve: 0.2, inset: 0.12, halo: 0.6 });
    });

    test('a flux ribbon carries collar and sheath as opaque geometry data', () => {
        const spec = edgeSpec(
            edge({ data: { ribbon: { fluid: true, collar: 0.9, sheath: 0.6 } } }),
            RENDER_THEME,
        );
        expect(spec.type).toBe('FluxEdge');
        expect(spec.data).toMatchObject({ collar: 0.9, sheath: 0.6 });
    });

    test('a ribbon color overrides the edge style color', () => {
        const spec = edgeSpec(edge({ data: { ribbon: { color: '#8ff0d0' } } }), RENDER_THEME);
        expect(spec.data.color).toBe(parseColor('#8ff0d0'));
    });

    test('adds arrowhead only on evidence/delegates edges', () => {
        const evidenceSpec = edgeSpec(
            edge({ kind: 'evidence', confidence: 'explicit' }),
            RENDER_THEME,
        );
        expect(evidenceSpec.data.arrowhead).toBe('target');
        const delegateSpec = edgeSpec(
            edge({ kind: 'delegates', confidence: 'explicit' }),
            RENDER_THEME,
        );
        expect(delegateSpec.data.arrowhead).toBe('target');
        const explicitSpec = edgeSpec(
            edge({ kind: 'sequence', confidence: 'explicit' }),
            RENDER_THEME,
        );
        expect(explicitSpec.data.arrowhead).toBe(false);
    });
});

describe('nodeSpec frame kind', () => {
    test('maps kind frame to the native FrameNode with plate size from size', () => {
        const spec = nodeSpec(
            node({
                id: 'win:frame',
                kind: 'frame',
                label: 'Win',
                size: [220, 110],
                affordances: ['move'],
                data: { headH: 24, focused: true },
            }),
            RENDER_THEME,
        );
        expect(spec.type).toBe('FrameNode');
        expect(spec.data).toMatchObject({
            width: 220,
            height: 110,
            headH: 24,
            focused: true,
            affordances: ['move'],
        });
    });

    test('an explicitly empty affordances declaration still maps (clears merged stale data)', () => {
        const spec = nodeSpec(
            node({ id: 'win:frame', kind: 'frame', label: 'Win', affordances: [] }),
            RENDER_THEME,
        );
        expect(spec.data).toMatchObject({ affordances: [] });
    });
});

describe('nodeSpec plate kind', () => {
    test('maps kind plate to the native PlateNode with plate size from size', () => {
        const rows = [{ items: [{ type: 'button', act: 'up', label: '+' }] }];
        const spec = nodeSpec(
            node({
                id: 'win:panel',
                kind: 'plate',
                label: 'Win controls',
                size: [220, 150],
                affordances: ['activate'],
                data: { title: 'Win controls', rows },
            }),
            RENDER_THEME,
        );
        expect(spec.type).toBe('PlateNode');
        expect(spec.data).toMatchObject({
            width: 220,
            height: 150,
            title: 'Win controls',
            rows,
            affordances: ['activate'],
        });
    });
});

describe('nodeSpec tui-screen kind', () => {
    test('maps kind tui-screen to the native TerminalScreenNode with glyph data, no markup', () => {
        const rows = [{ y: 0, runs: [{ start: 0, end: 2, text: 'hi' }] }];
        const spec = nodeSpec(
            node({
                id: 'shell:screen',
                kind: 'tui-screen',
                label: 'shell',
                size: [208, 104],
                affordances: ['select'],
                data: { rows, cellWidth: 26, cellHeight: 26, fingerprint: 'abc' },
            }),
            RENDER_THEME,
        );
        expect(spec.type).toBe('TerminalScreenNode');
        expect(spec.data).toMatchObject({
            width: 208,
            height: 104,
            rows,
            cellWidth: 26,
            fingerprint: 'abc',
            affordances: ['select'],
        });
        expect((spec.data as { html?: string }).html).toBeUndefined();
    });

    test('a11y mirror lists the screen non-interactively', () => {
        const { items } = a11yItems({
            nodes: [node({ id: 'shell:screen', kind: 'tui-screen', label: 'shell' })],
            edges: [],
        });
        expect(items).toEqual([
            { id: 'shell:screen', label: 'shell', kind: 'tui-screen', interactive: false },
        ]);
    });
});

describe('a11yItems', () => {
    const model = {
        nodes: [
            node({ id: 'run', kind: 'button', label: 'Run' }),
            node({
                id: 'vol',
                kind: 'slider',
                label: 'Volume',
                data: { ariaLabel: 'Volume level', value: 7 },
            }),
            node({ id: 'dark', kind: 'toggle', label: 'Dark mode', data: { checked: true } }),
            node({ id: 'off', kind: 'button', label: 'Disabled', data: { disabled: true } }),
            node({ id: 'card', kind: 'session', label: 'Plain card' }),
            node({ id: 'gone', kind: 'button', label: 'Hidden', visible: false }),
            node({
                id: 'frame',
                kind: 'session',
                label: 'Frame',
                hitAreas: [
                    {
                        id: 'close',
                        x: 80,
                        y: 30,
                        width: 20,
                        height: 20,
                        role: 'button',
                        ariaLabel: 'Close frame',
                    },
                    { id: 'head', x: -100, y: 30, width: 200, height: 20 },
                    { id: 'prog', x: 0, y: 0, width: 10, height: 10, role: 'button', tabIndex: -1 },
                ],
            }),
        ],
        edges: [],
    };

    test('mirrors widgets and button areas, rounds-tripping activation targets', () => {
        const { items, targets } = a11yItems(model);
        expect(items.map((item) => item.label)).toEqual([
            'Run',
            'Volume level',
            'Dark mode',
            'Disabled',
            'Close frame',
            'Frame prog',
        ]);
        expect(items.map((item) => item.kind)).toEqual([
            'button',
            'slider',
            'toggle',
            'button',
            'button',
            'button',
        ]);
        expect(items[1]).toMatchObject({ status: 'value 7' });
        expect(items[2]).toMatchObject({ status: 'on' });
        expect(targets.get('run')).toEqual({ id: 'run' });
        expect(targets.get('frame#close')).toEqual({ id: 'frame', areaId: 'close' });
        expect(targets.get('frame#prog')).toEqual({ id: 'frame', areaId: 'prog' });
    });

    test('frame head buttons and pip derive mirror items with area targets', () => {
        const frameModel = {
            nodes: [
                node({
                    id: 'win:frame',
                    kind: 'frame',
                    label: 'Win',
                    data: {
                        left: [{ type: 'button', act: 'font-down', label: '−' }],
                        right: [{ type: 'button', act: 'close', label: '×', ariaLabel: 'Close' }],
                        pip: { tone: 'unread' },
                    },
                }),
            ],
            edges: [],
        };
        const { items, targets } = a11yItems(frameModel);
        expect(items.map((item) => [item.id, item.label])).toEqual([
            ['win:frame#font-down', '−'],
            ['win:frame#close', 'Close'],
            ['win:frame#pip', 'Unread output'],
        ]);
        expect(targets.get('win:frame#close')).toEqual({ id: 'win:frame', areaId: 'close' });
        expect(targets.get('win:frame#pip')).toEqual({ id: 'win:frame', areaId: 'pip' });
    });

    test('plate title/head/row/foot buttons derive mirror items, pressed as toggle state', () => {
        const plateModel = {
            nodes: [
                node({
                    id: 'win:panel',
                    kind: 'plate',
                    label: 'Win controls',
                    data: {
                        title: 'Win controls',
                        titleAct: 'rename',
                        headItems: [{ act: 'hide', label: '×', ariaLabel: 'Hide panel' }],
                        rows: [
                            {
                                items: [
                                    { type: 'label', text: 'Font' },
                                    { type: 'button', act: 'font-up', label: '+' },
                                    { type: 'output', text: '1.00×' },
                                ],
                            },
                            {
                                items: [
                                    {
                                        type: 'button',
                                        act: 'shift',
                                        label: '⇧',
                                        ariaLabel: 'Shift',
                                        pressed: true,
                                    },
                                ],
                            },
                        ],
                        foot: [{ type: 'button', act: 'fit', label: 'Fit', flex: 1 }],
                    },
                }),
            ],
            edges: [],
        };
        const { items, targets } = a11yItems(plateModel);
        expect(items.map((item) => [item.id, item.label, item.kind, item.status])).toEqual([
            ['win:panel#title', 'Win controls', 'button', undefined],
            ['win:panel#hide', 'Hide panel', 'button', undefined],
            ['win:panel#font-up', '+', 'button', undefined],
            ['win:panel#shift', 'Shift', 'toggle', 'on'],
            ['win:panel#fit', 'Fit', 'button', undefined],
        ]);
        expect(targets.get('win:panel#title')).toEqual({ id: 'win:panel', areaId: 'title' });
        expect(targets.get('win:panel#shift')).toEqual({ id: 'win:panel', areaId: 'shift' });
    });

    test('disabled and negative-tabIndex items are listed but not traversable', () => {
        const { items } = a11yItems(model);
        expect(items.find((item) => item.id === 'off')?.interactive).toBe(false);
        expect(items.find((item) => item.id === 'frame#prog')?.interactive).toBe(false);
        expect(items.find((item) => item.id === 'run')?.interactive).toBe(true);
    });
});

describe('spaceGraphTheme (RF.6)', () => {
    test('maps the host RENDER_THEME onto the core RENDER_THEME surface', () => {
        expect(spaceGraphTheme(RENDER_THEME)).toEqual({
            background: '#101014',
            node: { stroke: 0x3a3a44 },
            edge: { color: 0x6b7280, labelColor: '#a0a0aa', labelBackground: '#1b1b22' },
            label: { color: '#f5f5f7', fontFamily: 'ui-sans-serif', fontSize: 13 },
            selection: 0x60a5fa,
            hover: 0x93c5fd,
            focus: 0x93c5fd,
        });
    });
});
