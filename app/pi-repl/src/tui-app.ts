import {
    createMarkdown,
    createTestApp,
    drawLines,
    drawSparkline,
    Input,
    Listbox,
    ScrollArea,
    split,
    Table,
    Tabs,
    text,
    type Frame,
    type Theme,
    type Line,
} from 'tui';

/**
 * A `tui` app drawn for the SpaceGraph bridge at `src/tui.ts`: a pi console with a
 * command Listbox, Transcript/Turns/Notes Tabs, a turns Table, Markdown transcript,
 * a context sparkline, and an Input that appends turns. It runs headless through
 * `createTestApp`; the same view would run in a real terminal via `runApp`.
 */

type Message = { readonly role: string; readonly status: string; readonly text: string };

const COMMANDS = [
    { value: '/model', label: '/model' },
    { value: '/compact', label: '/compact' },
    { value: '/fork', label: '/fork' },
    { value: '/theme', label: '/theme' },
    { value: '/export', label: '/export' },
] as const;

const NOTES = `# Space notes

- Every **row** of this screen is a node in the space behind it.
- Pan and zoom freely; the grid keeps its shape.
- Press \`Tab\` to move between parts, then arrows and \`Enter\`.

See the [tui docs](https://tui-sdk.dev/docs/quick-start) for the component model.`;

export const createPiTuiApp = (columns: number, rows: number, theme?: Theme) => {
    const state = {
        tab: 'transcript',
        command: '',
        pickedTurn: '',
        draft: '',
        messages: [
            {
                role: 'user',
                status: 'complete',
                text: 'Show me the hybrid spine, then zoom into one turn.',
            },
            {
                role: 'assistant',
                status: 'complete',
                text: '## Hybrid spine\n\nEvery line is a node you can pan past.\n\n- click a row to focus the part under it\n- `Tab` cycles parts, arrows move, `Enter` picks\n- type below and press Enter to append a turn',
            },
            {
                role: 'tool',
                status: 'complete',
                text: 'frame(fit) · 28 rows projected as line nodes',
            },
        ] as Message[],
        context: [12, 18, 15, 24, 31, 27, 36],
    };
    let markdown: ReturnType<typeof createMarkdown> | null = null;

    const append = (role: string, textValue: string): void => {
        state.messages.push({ role, status: 'complete', text: textValue });
        state.context.push(Math.min(96, (state.context.at(-1) ?? 0) + 4 + (textValue.length % 9)));
    };

    const view = (frame: Frame): void => {
        markdown ??= createMarkdown(frame.styles, frame.theme);
        const md = markdown;
        const muted = frame.styles.style(frame.theme.muted);
        const [body, entry] = split(frame.rect, 'rows', [-1, 1]);
        const [commands, main] = split(body, 'columns', [15, -1]);
        if (!commands || !main) return;

        Input.Root(
            frame,
            {
                id: 'prompt',
                label: 'Prompt',
                value: state.draft,
                placeholder: 'Type a turn, or /command',
                onValueChange: (value) => {
                    state.draft = value;
                },
                onSubmit: (value) => {
                    if (value.trim())
                        append(value.trim().startsWith('/') ? 'tool' : 'user', value.trim());
                    state.draft = '';
                    frame.redraw();
                },
            },
            (root) => {
                text(frame, 0, entry.y, '❯ ', frame.theme.primary);
                Input.Field(root, { ...entry, x: entry.x + 2, columns: entry.columns - 2 });

                text(frame, commands.x, commands.y, 'Commands', frame.theme.primary);
                text(frame, commands.x, commands.y + 1, '─'.repeat(commands.columns), muted);
                Listbox.Root(
                    frame,
                    {
                        id: 'commands',
                        label: 'Commands',
                        items: [...COMMANDS],
                        onValueChange: (value) => {
                            state.command = value;
                            append('tool', `${value} — picked from the command list`);
                        },
                    },
                    (list) =>
                        Listbox.Content(list, {
                            ...commands,
                            y: commands.y + 2,
                            rows: commands.rows - 2,
                        }),
                );
                if (state.command)
                    text(
                        frame,
                        commands.x,
                        commands.y + commands.rows - 1,
                        `picked ${state.command}`,
                        frame.theme.success,
                    );

                const [header, tabs, content] = split(main, 'rows', [1, 1, -1]);
                if (!header || !tabs || !content) return;
                const inner = { ...main, x: main.x + 1, columns: main.columns - 1 };
                const head = { ...header, x: inner.x, columns: inner.columns };
                const titleEnd = text(
                    frame,
                    head.x,
                    head.y,
                    'pi-repl · tui in a space',
                    frame.theme.primary,
                );
                if (state.pickedTurn)
                    text(frame, titleEnd + 2, head.y, `turn ${state.pickedTurn}`, muted);
                drawSparkline(
                    frame,
                    { x: head.x + head.columns - 16, y: head.y, columns: 16, rows: 1 },
                    state.context,
                );

                Tabs.Root(
                    frame,
                    {
                        id: 'view',
                        label: 'View',
                        items: [
                            { value: 'transcript', label: 'Transcript' },
                            { value: 'turns', label: 'Turns' },
                            { value: 'notes', label: 'Notes' },
                        ],
                        value: state.tab,
                        onValueChange: (value) => {
                            state.tab = value;
                        },
                    },
                    (tabsRoot) =>
                        Tabs.List(tabsRoot, { ...tabs, x: inner.x, columns: inner.columns }),
                );
                text(frame, inner.x, tabs.y + 1, '─'.repeat(inner.columns), muted);
                const pane = {
                    ...content,
                    x: inner.x,
                    columns: inner.columns,
                    y: content.y + 1,
                    rows: content.rows - 1,
                };

                if (state.tab === 'turns') {
                    Table.Root(
                        frame,
                        {
                            id: 'turns',
                            label: 'Turns',
                            columns: [
                                { label: '#', width: 4 },
                                { label: 'Role', width: 10 },
                                { label: 'Status', width: 10 },
                                { label: 'Chars' },
                            ],
                            rows: state.messages.map((message, index) => ({
                                value: String(index + 1),
                                cells: [message.role, message.status, String(message.text.length)],
                            })),
                            onValueChange: (value) => {
                                state.pickedTurn = value;
                            },
                        },
                        (table) => Table.Content(table, pane),
                    );
                    return;
                }

                const lines: Line[] = [];
                if (state.tab === 'notes') {
                    lines.push(...md.lines(NOTES, pane.columns - 1));
                } else {
                    for (const message of state.messages) {
                        const glyph =
                            message.role === 'user' ? '❯' : message.role === 'tool' ? '⚙' : '✦';
                        lines.push(
                            [
                                {
                                    text: `${glyph} ${message.role}`,
                                    style: frame.styles.style(frame.theme.primary),
                                },
                            ],
                            ...md.lines(message.text, pane.columns - 1),
                            [],
                        );
                    }
                }
                ScrollArea.Root(
                    frame,
                    { id: 'log', label: 'Log', total: lines.length, stickToEnd: true },
                    (area) =>
                        ScrollArea.Viewport(area, pane, (viewport) =>
                            drawLines(frame, viewport.rect, lines, viewport.api.offset()),
                        ),
                );
            },
        );
    };

    return createTestApp({ columns, rows, view, mouse: true, ...(theme ? { theme } : {}) });
};
