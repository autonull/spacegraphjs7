// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createTestApp, Input, Listbox, ScrollArea, split, type Frame } from 'tui';
import { mountTerminalTui, terminalTuiSnapshot, type TerminalSink } from '../src/terminal';
import type { GraphSpec } from '../src/types';

/**
 * Conformance guard: the bridge is structural over the headless-app surface,
 * so these tests drive the real upstream `tui` implementation through it.
 * If upstream changes `createTestApp`'s screen/cell/input contract, they fail.
 */
const fakeSink = () => {
    const renders: GraphSpec[] = [];
    const sink: TerminalSink<GraphSpec> = {
        render: (model) => renders.push(model),
        show: () => undefined,
        select: () => undefined,
        onNodeClick: () => () => undefined,
        onZoomBand: () => () => undefined,
    };
    return { sink, renders };
};

describe('bridge over real tui createTestApp', () => {
    it('projects the quick-start chat and appends through typed input', () => {
        const messages: string[] = ['hello spacegraph'];
        let draft = '';
        const app = createTestApp({
            columns: 40,
            rows: 8,
            view: (frame: Frame) => {
                const [log, entry] = split(frame.rect, 'rows', [-1, 1]);
                Input.Root(
                    frame,
                    {
                        id: 'message',
                        label: 'Message',
                        value: draft,
                        placeholder: 'Type a message',
                        onValueChange: (value) => {
                            draft = value;
                        },
                        onSubmit: (value) => {
                            if (value.trim()) messages.push(value.trim());
                            draft = '';
                            frame.redraw();
                        },
                    },
                    (root) => Input.Field(root, entry),
                );
                ScrollArea.Root(
                    frame,
                    { id: 'log', label: 'Log', lines: messages, stickToEnd: true },
                    (area) => ScrollArea.Viewport(area, log),
                );
            },
        });
        const { sink, renders } = fakeSink();
        const controller = mountTerminalTui(app, sink);
        expect(
            controller
                .lines()
                .map((line) => line.text)
                .join('\n'),
        ).toContain('hello spacegraph');
        controller.type('second line');
        controller.press('enter');
        expect(
            terminalTuiSnapshot(app)
                .lines.map((line) => line.text)
                .join('\n'),
        ).toContain('second line');
        expect(renders.at(-1)!.nodes?.length).toBeGreaterThan(0);
        const firstRow = renders.at(-1)!.nodes?.find((node) => node.id === 'tui:0');
        expect(String(firstRow?.data?.['html'])).toContain('hello');
        controller.destroy();
    });

    it('picks through a real Listbox with tab and enter', () => {
        const state = { query: '', picked: '' };
        const app = createTestApp({
            columns: 30,
            rows: 5,
            view: (frame: Frame) => {
                const [search, results] = split(frame.rect, 'rows', [1, -1]);
                Input.Root(
                    frame,
                    {
                        id: 'search',
                        label: 'Filter',
                        value: state.query,
                        placeholder: 'Filter',
                        onValueChange: (value) => {
                            state.query = value;
                        },
                    },
                    (root) => Input.Field(root, search),
                );
                const items = ['Apple', 'Banana', 'Cherry']
                    .filter((fruit) => fruit.toLowerCase().includes(state.query.toLowerCase()))
                    .map((fruit) => ({ value: fruit, label: fruit }));
                Listbox.Root(
                    frame,
                    {
                        id: 'fruits',
                        label: 'Fruit',
                        items,
                        onValueChange: (value) => {
                            state.picked = value;
                        },
                    },
                    (root) => Listbox.Content(root, results),
                );
            },
        });
        const { sink } = fakeSink();
        const controller = mountTerminalTui(app, sink);
        controller.type('ban');
        controller.press('tab');
        controller.press('enter');
        expect(state.picked).toBe('Banana');
        controller.destroy();
    });
});
