import type { RenderModel } from '@spacegraphjs/renderer';
import { createTestApp, Input, ScrollArea, split } from 'tui';
import type { GraphSpec } from 'spacegraphjs';
import {
    mountTerminalTui,
    terminalTuiPaste,
    type TerminalSink,
    type TerminalTuiController,
} from 'spacegraphjs/terminal';
import { gridFor, rgbaDataUrl, toRenderModel } from './tui-render';

export type HybridTerminalHandle = {
    /** Merges the terminal block into a freshly built hybrid model. */
    augment(model: RenderModel): RenderModel;
    destroy(): void;
};

/**
 * A live session terminal as a node group in the hybrid space: a small command
 * console anchored beside the transcript tail, edge-linked to it. Slash
 * commands route to the host (`onCommand`); other lines echo locally. Click
 * its rows to focus it (keyboard then routes here until Esc or a click away).
 */
export const mountHybridTerminal = (options: {
    onChange: () => void;
    onCommand?: (command: string) => string;
}): HybridTerminalHandle => {
    const state = {
        draft: '',
        lines: ['session terminal — /help for commands'],
    };
    const app = createTestApp({
        columns: 56,
        rows: 16,
        mouse: true,
        view: (frame) => {
            const [body, entry] = split(frame.rect, 'rows', [-1, 1]);
            if (!body || !entry) return;
            Input.Root(
                frame,
                {
                    id: 'session-input',
                    label: 'Session',
                    value: state.draft,
                    placeholder: 'type a command — /help',
                    onValueChange: (value) => {
                        state.draft = value;
                    },
                    onSubmit: (value) => {
                        const command = value.trim();
                        state.draft = '';
                        if (!command) return;
                        if (command === '/clear') {
                            state.lines = [];
                            return;
                        }
                        state.lines.push(`❯ ${command}`);
                        if (command.startsWith('/')) {
                            const reply = options.onCommand?.(command);
                            if (reply) state.lines.push(`⚙ ${reply}`);
                        }
                    },
                },
                (root) => Input.Field(root, entry),
            );
            ScrollArea.Root(
                frame,
                { id: 'session-log', label: 'Session log', lines: state.lines, stickToEnd: true },
                (area) => ScrollArea.Viewport(area, body),
            );
        },
    });

    let spec: GraphSpec | undefined;
    let ready = false;
    let focused = false;
    const sink: TerminalSink<GraphSpec> = {
        render: (model) => {
            spec = model;
            if (ready) options.onChange();
        },
        show: () => undefined,
        select: () => undefined,
        onNodeClick: () => () => undefined,
        onZoomBand: () => () => undefined,
    };
    const controller: TerminalTuiController = mountTerminalTui(app, sink, {
        grid: gridFor(0.85),
        windowConfig: { size: 64 },
        snapshot: { idPrefix: 'session-term' },
        imageUrl: (image) => rgbaDataUrl(image.width, image.height, image.rgba),
    });
    ready = true;

    // Click (not pointerdown): hybrid node-drag re-dispatches pointerdowns.
    const onClick = (event: MouseEvent): void => {
        const holder = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-node-id]');
        focused = holder?.dataset.nodeId?.startsWith('session-term:') ?? false;
    };
    const onKeyDown = (event: KeyboardEvent): void => {
        if (!focused) return;
        if (event.key === 'Escape') {
            focused = false;
            event.preventDefault();
            return;
        }
        if (controller.key(event)) event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent): void => {
        if (focused) controller.keyup(event);
    };
    const onPaste = (event: ClipboardEvent): void => {
        if (!focused) return;
        const text = event.clipboardData?.getData('text');
        if (text) {
            controller.input(terminalTuiPaste(text));
            event.preventDefault();
        }
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('paste', onPaste);

    return {
        augment: (model) => {
            if (!spec) return model;
            const anchor =
                [...model.nodes].reverse().find((node) => node.id.startsWith('d:')) ??
                model.nodes.at(-1);
            if (!anchor) return model;
            const offset: readonly [number, number] = [
                anchor.position[0] + (anchor.size?.[0] ?? 300) / 2 + 340,
                anchor.position[1] + 90,
            ];
            const shifted = toRenderModel(spec, {
                offset,
                prefix: 'session-term',
                scale: 0.85,
            });
            return {
                ...model,
                nodes: [...model.nodes, ...shifted.nodes],
                edges: [
                    ...model.edges,
                    ...shifted.edges,
                    {
                        id: 'session-terminal-edge',
                        source: anchor.id,
                        target: 'session-term:2',
                        kind: 'orders',
                        label: 'session',
                        directed: true,
                    },
                ],
            };
        },
        destroy: () => {
            document.removeEventListener('click', onClick, true);
            document.removeEventListener('keydown', onKeyDown, true);
            document.removeEventListener('keyup', onKeyUp);
            document.removeEventListener('paste', onPaste);
            controller.destroy();
        },
    };
};
