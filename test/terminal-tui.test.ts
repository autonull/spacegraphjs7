// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
    mountTerminalTui,
    mountTerminalTuiSpace,
    terminalTuiApplicationCursorSequence,
    terminalTuiCellAt,
    terminalTuiSessionStub,
    terminalTuiColor,
    terminalTuiGraphics,
    terminalTuiKeyEscape,
    terminalTuiKeyReleaseEscape,
    terminalTuiLineHTML,
    terminalTuiLinkAt,
    terminalTuiMatrixHTML,
    terminalTuiMatrixRuns,
    terminalTuiLines,
    terminalTuiMouseEscape,
    terminalTuiPaste,
    terminalTuiReplay,
    terminalTuiRowHTML,
    terminalTuiSnapshot,
    urlRuns,
    type TerminalSink,
    type TerminalTuiApp,
    type TerminalTuiCell,
} from '../src/terminal';
import type { GraphSpec } from '../src/types';

const blankCell = (text = ' '): TerminalTuiCell => ({
    text,
    fg: 'default',
    bg: 'default',
    bold: false,
    dim: false,
    italic: false,
    underline: false,
    inverse: false,
    strikethrough: false,
    link: '',
});

/** A structural stand-in for a headless TUI app: a fixed grid the test drives directly. */
const fakeApp = (rows: readonly (readonly TerminalTuiCell[])[]) => {
    const grid = rows.map((row) => [...row]);
    const calls = { pressed: [] as string[], typed: [] as string[], inputs: [] as string[] };
    const state = { copied: [] as string[], focused: '', drain: '' };
    const app: TerminalTuiApp & { cursor: { x: number; y: number } | null } = {
        cursor: null,
        screen: () =>
            grid.map((row) =>
                row
                    .map((cell) => cell.text)
                    .join('')
                    .trimEnd(),
            ),
        cell: (x, y) => grid[y]?.[x] ?? blankCell(),
        press: (shortcut) => calls.pressed.push(shortcut),
        type: (text) => calls.typed.push(text),
        input: (data) => calls.inputs.push(data),
        click: () => undefined,
        wheel: () => undefined,
        copied: () => state.copied.splice(0),
        focus: (id) => {
            state.focused = id;
            return true;
        },
        focused: () => state.focused,
        graphics: () => {
            const drain = state.drain;
            state.drain = '';
            return drain;
        },
        resize: (columns, _rows) => {
            grid.forEach((row) => {
                while (row.length < columns) row.push(blankCell());
                row.length = columns;
            });
        },
        frame: { cursor: null, rect: { columns: rows[0]?.length ?? 0, rows: rows.length } },
    };
    Object.defineProperty(app, 'frame', {
        get: () => ({ cursor: app.cursor, rect: { columns: grid[0]?.length ?? 0 } }),
    });
    return { app, calls, grid, state };
};

const styled = (text: string, style: Partial<TerminalTuiCell> = {}): TerminalTuiCell => ({
    ...blankCell(text),
    ...style,
});

describe('terminal tui snapshot', () => {
    it('projects one line per row and merges equal-styled runs', () => {
        const { app } = fakeApp([
            [styled('a', { bold: true }), styled('b', { bold: true }), styled('c')],
            [styled('x'), styled('y'), styled('z')],
        ]);
        const snapshot = terminalTuiSnapshot(app);
        expect(snapshot.lines.map((line) => line.id)).toEqual(['tui:0', 'tui:1']);
        expect(snapshot.lines.map((line) => line.text)).toEqual(['abc', 'xyz']);
        expect(snapshot.rows[0]!.runs.map((run) => run.text)).toEqual(['ab', 'c']);
        expect(terminalTuiLines(app).map((line) => line.kind)).toEqual(['tui', 'tui']);
    });

    it('splits the cursor cell out of its run and marks it', () => {
        const { app } = fakeApp([[styled('a'), styled('b'), styled('c')]]);
        app.cursor = { x: 1, y: 0 };
        const snapshot = terminalTuiSnapshot(app);
        expect(snapshot.cursor).toEqual({ x: 1, y: 0 });
        expect(snapshot.rows[0]!.runs.map((run) => [run.text, run.cursor === true])).toEqual([
            ['a', false],
            ['b', true],
            ['c', false],
        ]);
        expect(terminalTuiRowHTML(snapshot.rows[0]!)).toContain('tg-tui-cursor');
    });

    it('keeps trailing styled blanks but drops default ones', () => {
        const { app } = fakeApp([
            [styled('a'), styled(' '), styled(' ', { bg: '#123456' }), styled(' ')],
        ]);
        const html = terminalTuiRowHTML(terminalTuiSnapshot(app).rows[0]!);
        expect(html).toContain('#123456');
        expect(html).not.toContain('&nbsp;');
    });

    it('trims trailing blank rows only on request', () => {
        const { app } = fakeApp([[styled('a')], [styled(' ')], [styled(' ')]]);
        expect(terminalTuiSnapshot(app).lines).toHaveLength(3);
        expect(terminalTuiSnapshot(app, { trimTrailingBlank: true }).lines).toHaveLength(1);
    });
});

describe('terminal tui row html', () => {
    it('escapes text and emits styles, inverse through host variables', () => {
        const { app } = fakeApp([
            [
                styled('<b>', { fg: '#ff0000', bold: true, underline: true }),
                styled('!', { inverse: true }),
            ],
        ]);
        const html = terminalTuiRowHTML(terminalTuiSnapshot(app).rows[0]!);
        expect(html).toContain('&lt;b&gt;');
        expect(html).toContain('color:#ff0000');
        expect(html).toContain('font-weight:700');
        expect(html).toContain('text-decoration:underline');
        expect(html).toContain('color:var(--tg-bg,transparent)');
        expect(html).toContain('background:var(--tg-fg,inherit)');
    });

    it('links only safe hrefs', () => {
        const { app } = fakeApp([
            [
                styled('ok', { link: 'https://example.com/?a="b"' }),
                styled('no', { link: 'javascript:alert(1)' }),
            ],
        ]);
        const html = terminalTuiRowHTML(terminalTuiSnapshot(app).rows[0]!);
        expect(html).toContain('<a href="https://example.com/?a=&quot;b&quot;">ok</a>');
        expect(html).not.toContain('javascript:');
    });

    it('resolves palette colours for css', () => {
        expect(terminalTuiColor('default')).toBeUndefined();
        expect(terminalTuiColor('#3291ff')).toBe('#3291ff');
        expect(terminalTuiColor(1)).toBe('#800000');
        expect(terminalTuiColor(196)).toBe('rgb(255,0,0)');
        expect(terminalTuiColor(240)).toBe('rgb(88,88,88)');
    });
});

describe('terminal tui input', () => {
    it('maps key events to terminal input', () => {
        expect(terminalTuiKeyEscape({ key: 'a' })).toBe('a');
        expect(terminalTuiKeyEscape({ key: 'A', shiftKey: true })).toBe('A');
        expect(terminalTuiKeyEscape({ key: 'Enter' })).toBe('\r');
        expect(terminalTuiKeyEscape({ key: 'ArrowDown' })).toBe('\x1b[B');
        expect(terminalTuiKeyEscape({ key: 'Tab', shiftKey: true })).toBe('\x1b[Z');
        expect(terminalTuiKeyEscape({ key: 'Backspace' })).toBe('\x7f');
        expect(terminalTuiKeyEscape({ key: 'k', ctrlKey: true })).toBe('\x0b');
        expect(terminalTuiKeyEscape({ key: '[', ctrlKey: true })).toBe('\x1b');
        expect(terminalTuiKeyEscape({ key: 'x', altKey: true })).toBe('\x1bx');
        expect(terminalTuiKeyEscape({ key: 'F5' })).toBe('\x1b[15~');
    });

    it('leaves host keys alone', () => {
        expect(terminalTuiKeyEscape({ key: 'Shift' })).toBeUndefined();
        expect(terminalTuiKeyEscape({ key: 'a', metaKey: true })).toBeUndefined();
        expect(terminalTuiKeyEscape({ key: 'Dead' })).toBeUndefined();
        expect(terminalTuiKeyEscape({ key: 'MediaPlayPause' })).toBeUndefined();
    });

    it('frames paste as one bracketed paste', () => {
        expect(terminalTuiPaste('a\nb')).toBe('\x1b[200~a\nb\x1b[201~');
    });

    it('locates cells under pixel offsets', () => {
        expect(terminalTuiCellAt(17, 9, 8, 16, 80, 24)).toEqual({ x: 2, y: 0 });
        expect(terminalTuiCellAt(-1, 0, 8, 16, 80, 24)).toBeUndefined();
        expect(terminalTuiCellAt(0, 400, 8, 16, 80, 24)).toBeUndefined();
        expect(terminalTuiCellAt(0, 0, 0, 16, 80, 24)).toBeUndefined();
    });
});

const fakeSink = () => {
    const renders: GraphSpec[] = [];
    let clickHandler: ((id: string) => void) | undefined;
    let bandHandler: ((band: string) => void) | undefined;
    const sink: TerminalSink<GraphSpec> = {
        render: (model) => renders.push(model),
        show: () => undefined,
        select: () => undefined,
        onNodeClick: (callback) => {
            clickHandler = callback;
            return () => {
                clickHandler = undefined;
            };
        },
        onZoomBand: (callback) => {
            bandHandler = callback;
            return () => {
                bandHandler = undefined;
            };
        },
    };
    return {
        sink,
        renders,
        click: (id: string) => clickHandler?.(id),
        band: (band: string) => bandHandler?.(band),
    };
};

describe('mountTerminalTui', () => {
    it('projects rows as nodes and re-projects after input', () => {
        const { app, calls, grid } = fakeApp([
            [styled('h'), styled('i')],
            [styled('>'), styled(' ')],
        ]);
        const { sink, renders } = fakeSink();
        const controller = mountTerminalTui(app, sink);
        const first = renders.at(-1)!;
        expect(first.nodes?.map((node) => node.id)).toContain('tui:0');
        expect(first.nodes?.find((node) => node.id === 'tui:0')?.data?.['html']).toContain('hi');

        controller.type('x');
        expect(calls.typed).toEqual(['x']);
        grid[1]![1] = styled('x');
        controller.refreshFromApp();
        expect(
            renders.at(-1)!.nodes?.find((node) => node.id === 'tui:1')?.data?.['html'],
        ).toContain('&gt;x');
    });

    it('fits every row node to the app width by default', () => {
        const { app } = fakeApp([
            [styled('a'), styled('b'), styled('c'), styled('d')],
            [styled('x')],
        ]);
        const { sink, renders } = fakeSink();
        mountTerminalTui(app, sink);
        const widths = (renders.at(-1)!.nodes ?? []).map((node) => node.data?.['width']);
        expect(widths).toHaveLength(2);
        expect(new Set(widths).size).toBe(1);
        // Rows are one flush surface: raw markup, square corners, no card chrome.
        for (const node of renders.at(-1)!.nodes ?? []) {
            expect(node.data?.['useRawHtml']).toBe(true);
            expect(node.data?.['style']).toEqual({ borderRadius: '0' });
        }
    });

    it('forwards keys, shortcuts, clicks and resizes to the app', () => {
        const { app, calls } = fakeApp([[styled('a'), styled('b')]]);
        const { sink } = fakeSink();
        const controller = mountTerminalTui(app, sink);
        expect(controller.key({ key: 'ArrowUp' })).toBe(true);
        expect(controller.key({ key: 'a', metaKey: true })).toBe(false);
        controller.press('enter');
        controller.clickCell(1, 0);
        controller.resize(4, 2);
        expect(calls.inputs).toEqual(['\x1b[A']);
        expect(calls.pressed).toEqual(['enter']);
        expect(controller.snapshot().columns).toBe(4);
        expect(controller.lines()).toHaveLength(1);
    });
});

describe('terminal tui held keys and mouse', () => {
    it('encodes key releases in kitty form', () => {
        expect(terminalTuiKeyReleaseEscape({ key: 'w' })).toBe('\x1b[119;1:3u');
        expect(terminalTuiKeyReleaseEscape({ key: 'W', shiftKey: true })).toBe('\x1b[119;2:3u');
        expect(terminalTuiKeyReleaseEscape({ key: 'k', ctrlKey: true })).toBe('\x1b[107;5:3u');
        expect(terminalTuiKeyReleaseEscape({ key: 'ArrowLeft' })).toBe('\x1b[1;1:3D');
        expect(terminalTuiKeyReleaseEscape({ key: 'Enter' })).toBe('\x1b[13;1:3u');
        expect(terminalTuiKeyReleaseEscape({ key: 'a', metaKey: true })).toBeUndefined();
        expect(terminalTuiKeyReleaseEscape({ key: 'Shift' })).toBeUndefined();
    });

    it('encodes SGR mouse reports', () => {
        expect(terminalTuiMouseEscape(2, 3)).toBe('\x1b[<0;3;4M');
        expect(terminalTuiMouseEscape(2, 3, 'right', 'release')).toBe('\x1b[<2;3;4m');
        expect(terminalTuiMouseEscape(2, 3, 'none', 'move')).toBe('\x1b[<35;3;4M');
        expect(terminalTuiMouseEscape(2, 3, 'left', 'drag')).toBe('\x1b[<32;3;4M');
        expect(terminalTuiMouseEscape(2, 3, 'left', 'wheel-down')).toBe('\x1b[<65;3;4M');
    });

    it('forwards releases and mouse reports through the controller', () => {
        const { app, calls } = fakeApp([[styled('a'), styled('b')]]);
        const { sink } = fakeSink();
        const controller = mountTerminalTui(app, sink);
        expect(controller.keyup({ key: 'd' })).toBe(true);
        controller.mouseDown(1, 0, 'right');
        controller.mouseUp(1, 0, 'right');
        controller.mouseMove(0, 0);
        expect(calls.inputs).toEqual([
            '\x1b[100;1:3u',
            '\x1b[<2;2;1M',
            '\x1b[<2;2;1m',
            '\x1b[<35;1;1M',
        ]);
    });
});

describe('terminal tui clipboard, focus and unchanged ticks', () => {
    it('drains copied text and moves focus by part id', () => {
        const { app, state } = fakeApp([[styled('a')]]);
        const { sink } = fakeSink();
        const controller = mountTerminalTui(app, sink);
        state.copied.push('one', 'two');
        expect(controller.copied()).toEqual(['one', 'two']);
        expect(controller.copied()).toEqual([]);
        expect(controller.focusPart('prompt')).toBe(true);
        expect(controller.focusedPart()).toBe('prompt');
    });

    it('skips re-projection while the screen is unchanged', () => {
        const { app } = fakeApp([[styled('a'), styled('b')]]);
        const { sink, renders } = fakeSink();
        const controller = mountTerminalTui(app, sink);
        const count = renders.length;
        controller.refreshFromApp();
        controller.advance(16);
        expect(renders).toHaveLength(count);
        controller.refreshFromApp(true);
        expect(renders).toHaveLength(count + 1);
    });
});

describe('terminal tui graphics', () => {
    it('marks placeholder runs and blanks them in markup', () => {
        const graphic = '\u{10eeee}\u0305\u0305';
        const { app } = fakeApp([
            [styled(graphic, { fg: 7 }), styled(graphic, { fg: 7 }), styled('x')],
        ]);
        const snapshot = terminalTuiSnapshot(app);
        expect(snapshot.rows[0]!.runs.map((run) => run.graphic === true)).toEqual([true, false]);
        const html = terminalTuiRowHTML(snapshot.rows[0]!);
        expect(html).toContain('tg-tui-graphic');
        expect(html).not.toContain('\u{10eeee}');
    });

    it('decodes chunked RGBA transmissions and ignores placements', () => {
        const { app, state } = fakeApp([[styled('a')]]);
        const rgba = Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 128]);
        const encoded = Buffer.from(rgba).toString('base64');
        const [head, tail] = [encoded.slice(0, 8), encoded.slice(8)];
        state.drain =
            `\x1b_Ga=t,f=32,s=2,v=1,i=7,q=2,m=1;${head}` +
            `\x1b_Gm=0;${tail}\x1b\\` +
            '\x1b_Ga=p,U=1,i=7,p=1,c=2,r=1,q=2\x1b\\';
        const images = terminalTuiGraphics(app);
        expect(images).toHaveLength(1);
        expect(images[0]).toMatchObject({ id: 7, width: 2, height: 1 });
        expect([...images[0]!.rgba]).toEqual([...rgba]);
        expect(terminalTuiGraphics(app)).toEqual([]);
    });
});

describe('terminal tui session stub', () => {
    it('records interactions at the app-call level', () => {
        const { app } = fakeApp([[styled('a'), styled('b')]]);
        const { sink } = fakeSink();
        const session = terminalTuiSessionStub();
        const controller = mountTerminalTui(app, sink, { session });
        controller.press('enter');
        controller.type('hi');
        controller.key({ key: 'ArrowDown' });
        controller.keyup({ key: 'd' });
        controller.clickCell(1, 0);
        controller.wheelCell(0, 0, 'up');
        controller.resize(6, 3);
        expect(session.events).toEqual([
            { type: 'press', shortcut: 'enter' },
            { type: 'type', text: 'hi' },
            { type: 'input', data: '\x1b[B' },
            { type: 'input', data: '\x1b[100;1:3u' },
            { type: 'click', x: 1, y: 0 },
            { type: 'wheel', x: 0, y: 0, direction: 'up' },
            { type: 'resize', columns: 6, rows: 3 },
        ]);
    });
});

describe('terminal tui image overlays', () => {
    it('overlays decoded images on placeholder rows when imageUrl resolves them', () => {
        const graphic = '\u{10eeee}\u0305\u0305';
        const { app, state } = fakeApp([
            [styled(graphic, { fg: 7 }), styled(graphic, { fg: 7 })],
            [styled(graphic, { fg: 7 }), styled(graphic, { fg: 7 })],
        ]);
        const encoded = Buffer.from(Uint8Array.from([255, 0, 0, 255])).toString('base64');
        state.drain = `\x1b_Ga=t,f=32,s=1,v=1,i=3,q=2,m=0;${encoded}\x1b\\`;
        const { sink, renders } = fakeSink();
        mountTerminalTui(app, sink, { imageUrl: (image) => `data:img-${image.id}` });
        const overlay = renders.at(-1)!.nodes?.find((node) => node.id === 'tui-image:0');
        expect(overlay?.data?.['html']).toContain('data:img-3');
        expect(overlay?.data?.['useRawHtml']).toBe(true);
        expect(overlay?.data?.['style']).toEqual({ borderRadius: '0' });
    });

    it('leaves placeholders blank without an imageUrl hook', () => {
        const graphic = '\u{10eeee}\u0305\u0305';
        const { app } = fakeApp([[styled(graphic, { fg: 7 })]]);
        const { sink, renders } = fakeSink();
        mountTerminalTui(app, sink);
        expect(renders.at(-1)!.nodes?.some((node) => node.id.includes('image'))).toBe(false);
    });
});

describe('mountTerminalTuiSpace', () => {
    it('combines terminal fragments with the static graph and routes clicks by prefix', () => {
        const a = fakeApp([[styled('a'), styled('a')]]);
        const b = fakeApp([[styled('b'), styled('b')]]);
        const { sink, renders, click } = fakeSink();
        const focused: string[] = [];
        const sessionA = terminalTuiSessionStub();
        const space = mountTerminalTuiSpace(
            [
                { key: 'a', app: a.app, offset: [-100, 0], session: sessionA },
                { key: 'b', app: b.app, offset: [100, 50] },
            ],
            sink,
            {
                graph: { nodes: [{ id: 'hub', type: 'ShapeNode', label: 'hub' }], edges: [] },
                onFocus: (key) => focused.push(key),
            },
        );
        const ids = (renders.at(-1)!.nodes ?? []).map((node) => node.id);
        expect(ids).toContain('a:0');
        expect(ids).toContain('b:0');
        expect(ids).toContain('hub');
        const aNode = renders.at(-1)!.nodes?.find((node) => node.id === 'a:0');
        expect(aNode?.position?.[0]).toBeLessThan(0);
        const bNode = renders.at(-1)!.nodes?.find((node) => node.id === 'b:0');
        expect(bNode?.position?.[1]).toBeGreaterThan(0);

        click('b:0');
        expect(space.active()).toBe('b');
        expect(focused).toEqual(['b']);
        expect(space.focusTerminal('a')).toBe(true);
        expect(space.active()).toBe('a');
        expect(space.focusTerminal('nope')).toBe(false);

        space.controller('a')?.press('enter');
        expect(sessionA.events).toEqual([{ type: 'press', shortcut: 'enter' }]);
        space.resize('b', 4, 2);
        expect(space.snapshot('b')?.columns).toBe(4);
        space.destroy();
        click('a:0');
        expect(focused).toEqual(['b']);
    });
});

describe('terminal tui match highlighting', () => {
    it('marks matched character ranges inside merged runs', () => {
        const { app } = fakeApp([[styled('abc'), styled('def'), styled('ghi')]]);
        const row = terminalTuiSnapshot(app).rows[0]!;
        const html = terminalTuiRowHTML(row, [[1, 4]]);
        expect(html).toContain('<mark class="tg-tui-match">bcd</mark>');
        expect(html).toContain('a');
        expect(html).toContain('efghi');
    });

    it('projects marked rows through the matches hook', () => {
        const { app } = fakeApp([[styled('hello world')]]);
        const { sink, renders, band } = fakeSink();
        const controller = mountTerminalTui(app, sink, {
            lod: true,
            matches: () => new Map([['tui:0', [[6, 11]]]]),
        });
        band('card');
        controller.refreshFromApp(true);
        const html = String(renders.at(-1)!.nodes?.[0]?.data?.['html']);
        expect(html).toContain('<mark class="tg-tui-match">world</mark>');
    });
});

describe('terminal tui replay', () => {
    it('replays recorded events onto another app', () => {
        const first = fakeApp([[styled('a')]]);
        const { sink } = fakeSink();
        const session = terminalTuiSessionStub();
        const controller = mountTerminalTui(first.app, sink, { session });
        controller.type('hi');
        controller.press('enter');
        controller.clickCell(2, 3);

        const second = fakeApp([[styled('a')]]);
        terminalTuiReplay(second.app, session.events);
        expect(second.calls.typed).toEqual(['hi']);
        expect(second.calls.pressed).toEqual(['enter']);
    });
});

describe('mountTerminalTuiSpace add/remove', () => {
    it('mounts and unmounts terminals dynamically', () => {
        const a = fakeApp([[styled('a')]]);
        const b = fakeApp([[styled('b')]]);
        const c = fakeApp([[styled('c')]]);
        const { sink, renders } = fakeSink();
        const space = mountTerminalTuiSpace([{ key: 'a', app: a.app }], sink);
        expect(space.addTerminal({ key: 'a', app: a.app })).toBe(false);
        expect(space.addTerminal({ key: 'b', app: b.app, offset: [200, 0] })).toBe(true);
        expect(space.addTerminal({ key: 'c', app: c.app, offset: [400, 0] })).toBe(true);
        let ids = (renders.at(-1)!.nodes ?? []).map((node) => node.id);
        expect(ids).toContain('b:0');
        expect(ids).toContain('c:0');
        expect(space.removeTerminal('b')).toBe(true);
        ids = (renders.at(-1)!.nodes ?? []).map((node) => node.id);
        expect(ids).not.toContain('b:0');
        expect(ids).toContain('c:0');
        expect(space.removeTerminal('b')).toBe(false);
        expect(space.active()).toBe('a');
        space.destroy();
    });
});

describe('terminal tui semantic zoom', () => {
    it('collapses rows to a glyph at the dot rung', () => {
        const { app } = fakeApp([[styled('hello world')], [styled('  indented')]]);
        const snapshot = terminalTuiSnapshot(app);
        const render = terminalTuiLineHTML(snapshot, undefined, 'dot');
        expect(render(snapshot.lines[0]!)).toContain('tg-glyph-only');
        expect(render(snapshot.lines[0]!)).toContain('>h<');
        expect(render(snapshot.lines[1]!)).toContain('>i<');
    });

    it('caps rows at a short excerpt at the glyph rung', () => {
        const { app } = fakeApp([[styled('abcdefghijklmnopqrstuvwxyz0123456789')]]);
        const snapshot = terminalTuiSnapshot(app);
        const html = terminalTuiLineHTML(snapshot, undefined, 'glyph')(snapshot.lines[0]!);
        expect(html).toContain('tg-tui-short');
        expect(html).toContain('…');
        expect(html).not.toContain('0123456789');
    });

    it('renders full rows at card rung and marks changed rows', () => {
        const { app } = fakeApp([[styled('abcdefghijklmnopqrstuvwxyz0123456789')]]);
        const snapshot = terminalTuiSnapshot(app);
        const render = terminalTuiLineHTML(snapshot, undefined, 'card', new Set([0]));
        const html = render(snapshot.lines[0]!);
        expect(html).toContain('0123456789');
        expect(html).toContain('tg-tui-changed');
    });
});

describe('terminalTuiApplicationCursorSequence', () => {
    it('rewrites bare CSI cursor and seek keys to SS3', () => {
        expect(terminalTuiApplicationCursorSequence('\x1b[A')).toBe('\x1bOA');
        expect(terminalTuiApplicationCursorSequence('\x1b[F')).toBe('\x1bOF');
    });

    it('leaves every other sequence untouched', () => {
        expect(terminalTuiApplicationCursorSequence('\x1b[5~')).toBe('\x1b[5~');
        expect(terminalTuiApplicationCursorSequence('hello')).toBe('hello');
    });
});

describe('urlRuns', () => {
    it('links an http run and trims sentence punctuation', () => {
        expect(urlRuns('see https://example.com/a?b=1, then go')).toEqual([
            { start: 4, end: 29, text: 'https://example.com/a?b=1' },
        ]);
    });

    it('an unbalanced closer is not part of the URL', () => {
        expect(urlRuns('(see http://x.test/p)')).toEqual([
            { start: 5, end: 20, text: 'http://x.test/p' },
        ]);
        expect(urlRuns('http://x.test/a_(b) end')[0]?.text).toBe('http://x.test/a_(b)');
    });

    it('plain text yields no runs', () => {
        expect(urlRuns('no links here, just words.')).toEqual([]);
    });
});

describe('terminalTuiMatrixHTML', () => {
    it('paints cell backgrounds as rects under one text flow', () => {
        const { app } = fakeApp([[styled('hi', { bg: '#ff0000' }), styled('!')]]);
        const html = terminalTuiMatrixHTML(terminalTuiSnapshot(app), {
            cellWidth: 10,
            cellHeight: 20,
        });
        expect(html).toContain('class="tg-tui-cells"');
        expect(html).toContain('background:#ff0000');
        expect(html).toContain('width:10px;height:20px');
        expect(html).toContain('<pre class="tg-tui-text">');
        expect(html).toContain('>hi</span>');
    });

    it('links bare URLs only when asked', () => {
        const { app } = fakeApp([[styled('see https://example.com/a.')]]);
        const snapshot = terminalTuiSnapshot(app);
        const linked = terminalTuiMatrixHTML(snapshot, {
            cellWidth: 10,
            cellHeight: 20,
            linkBareUrls: true,
        });
        expect(linked).toContain('href="https://example.com/a"');
        expect(linked).not.toContain('href="https://example.com/a."');
        const plain = terminalTuiMatrixHTML(snapshot, { cellWidth: 10, cellHeight: 20 });
        expect(plain).not.toContain('<a ');
    });
});

describe('terminalTuiMatrixRuns', () => {
    const cellsOf = (text: string, style: Partial<TerminalTuiCell> = {}): TerminalTuiCell[] =>
        [...text].map((ch) => styled(ch, style));

    it('carries resolved colours and attributes per run', () => {
        const { app } = fakeApp([
            [
                ...cellsOf('hi', { bg: '#ff0000', bold: true, underline: true }),
                ...cellsOf('!', { inverse: true }),
            ],
        ]);
        const runs = terminalTuiMatrixRuns(terminalTuiSnapshot(app));
        expect(runs).toEqual([
            {
                y: 0,
                runs: [
                    { start: 0, end: 2, text: 'hi', bg: '#ff0000', bold: true, underline: true },
                    {
                        start: 2,
                        end: 3,
                        text: '!',
                        fg: 'var(--tg-bg,transparent)',
                        bg: 'var(--tg-fg,inherit)',
                    },
                ],
            },
        ]);
    });

    it('splits bare URLs into link segments at cell offsets only when asked', () => {
        const { app } = fakeApp([cellsOf('go https://example.com/a. end')]);
        const snapshot = terminalTuiSnapshot(app);
        const plain = terminalTuiMatrixRuns(snapshot);
        expect(plain[0]!.runs.every((run) => run.link === undefined)).toBe(true);
        const linked = terminalTuiMatrixRuns(snapshot, { linkBareUrls: true });
        expect(linked[0]!.runs).toEqual([
            { start: 0, end: 3, text: 'go ' },
            { start: 3, end: 24, text: 'https://example.com/a', link: 'https://example.com/a' },
            { start: 24, end: 29, text: '. end' },
        ]);
    });

    it('marks cursor and graphic runs without glyph text', () => {
        const { app } = fakeApp([[styled('\u{10eeee}'), styled('\u{10eeee}'), styled('c')]]);
        app.cursor = { x: 2, y: 0 };
        const runs = terminalTuiMatrixRuns(terminalTuiSnapshot(app));
        expect(runs[0]!.runs).toEqual([
            { start: 0, end: 2, text: '', graphic: true },
            { start: 2, end: 3, text: 'c', cursor: true },
        ]);
    });

    it('terminalTuiLinkAt resolves the painted bare-URL segments', () => {
        const { app } = fakeApp([cellsOf('go https://example.com/a. end')]);
        const snapshot = terminalTuiSnapshot(app);
        expect(terminalTuiLinkAt(snapshot, 5, 0)).toEqual({
            y: 0,
            start: 3,
            end: 24,
            url: 'https://example.com/a',
        });
        expect(terminalTuiLinkAt(snapshot, 0, 0)).toBeUndefined();
        expect(terminalTuiLinkAt(snapshot, 24, 0)).toBeUndefined();
        expect(terminalTuiLinkAt(snapshot, 5, 1)).toBeUndefined();
    });
});
