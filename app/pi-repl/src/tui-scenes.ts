import {
    Button,
    center,
    CheckboxGroup,
    controllable,
    createCanvas,
    createChart,
    createFilter,
    createFixedStep,
    createImage,
    createKeymap,
    createMarkdown,
    createSpring,
    createTestApp,
    createTilemap,
    createTransition,
    definePrimitive,
    Dialog,
    drawHelp,
    drawImage,
    drawLines,
    drawMatches,
    drawMeter,
    drawShader,
    drawSparkline,
    drawSprite,
    drawTilemap,
    type Frame,
    findMatch,
    Input,
    Listbox,
    defaultTheme,
    drawCanvas,
    moveBody,
    paint,
    RadioGroup,
    rgb,
    ScrollArea,
    Select,
    Slider,
    split,
    Switch,
    Table,
    text,
    type Rect,
    Textarea,
    Tree,
    createCamera,
    createSprite,
    type StyleInput,
    type Theme,
    type ChangeDetails,
    type PrimitiveContext,
    type RootProps,
} from 'tui';
import { createPiTuiApp } from './tui-app';

/** Deterministic generator for scene fixtures. */
const rng = (seed: number) => {
    let value = seed >>> 0;
    return () => {
        value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
        return value / 4294967296;
    };
};

export type TuiSceneApp = ReturnType<typeof createTestApp>;

export type TuiScene = {
    readonly id: string;
    readonly label: string;
    readonly hint: string;
    create(columns: number, rows: number, theme?: Theme): TuiSceneApp;
};

/* ---------------------------------- console ---------------------------------- */

const consoleScene: TuiScene = {
    id: 'console',
    label: 'Console',
    hint: 'The pi console: commands, tabs, markdown transcript, sparkline, prompt input.',
    create: (columns, rows, theme) => createPiTuiApp(columns, rows, theme),
};

/* --------------------------------- controls ---------------------------------- */

interface StepperProps extends RootProps {
    value?: number;
    defaultValue?: number;
    onValueChange?: (value: number, details: ChangeDetails) => void;
}

const Stepper = definePrimitive({
    name: 'stepper',
    state: (context: PrimitiveContext<StepperProps>) => ({
        value: controllable(
            context,
            'value',
            (props) => props.value,
            context.props().defaultValue ?? 0,
            (props, value, details) => props.onValueChange?.(value, details),
        ),
    }),
    api: () => ({}),
    slots: (slot, Root) => {
        const View = slot('view', {
            focusable: true,
            keys: (key, view) => {
                if (key.name !== 'char') return false;
                const current = view.state.value.get();
                if (key.text === '+' || key.text === '=')
                    view.state.value.set(Math.min(9, current + 1), 'item-press', key);
                else if (key.text === '-')
                    view.state.value.set(Math.max(0, current - 1), 'item-press', key);
                else if (key.text === ' ') view.state.value.set(0, 'item-press', key);
                else return false;
                return true;
            },
            draw: (view) => {
                const value = view.state.value.get();
                text(
                    view.frame,
                    view.rect.x,
                    view.rect.y,
                    `stepper [-] ${value} [+]`,
                    view.frame.theme.primary,
                );
            },
        });
        return { Root, View };
    },
});

const controlsScene: TuiScene = {
    id: 'controls',
    label: 'Controls',
    hint: 'RadioGroup, Switch, Slider, Select, CheckboxGroup, Button, Dialog and a custom Stepper primitive.',
    create: (columns, rows, theme) =>
        createTestApp({
            columns,
            rows,
            mouse: true,
            theme: {
                ...(theme ?? defaultTheme),
                primary: { fg: '#7cc4ff', bold: true },
                success: { fg: '#3ecf8e', bold: true },
                highlight: { fg: '#ffffff', bg: '#1f1f1f', bold: true },
            },
            view: (frame) => {
                const state = controlsState;
                const muted = frame.styles.style(frame.theme.muted);
                const [header, body, footer] = split(frame.rect, 'rows', [1, -1, 1]);
                if (!header || !body || !footer) return;
                text(frame, header.x, header.y, 'Controls gallery', frame.theme.primary);
                const narrow = frame.rect.columns < 64;
                const [left, right] = narrow ? [body, undefined] : split(body, 'columns', [30, -1]);
                if (!left || (!narrow && !right)) return;
                const [radio, toggle, zoomRow, fruitRow, stepperRow, buttonRow] = split(
                    left,
                    'rows',
                    [3, 2, 2, 3, 2, 2],
                );
                if (!radio || !toggle || !zoomRow || !fruitRow || !stepperRow || !buttonRow) return;
                RadioGroup.Root(
                    frame,
                    {
                        id: 'mode',
                        label: 'Mode',
                        items: [
                            { value: 'light', label: 'Light' },
                            { value: 'dark', label: 'Dark' },
                        ],
                        onValueChange: (value) => void (state.mode = value),
                    },
                    (root) => RadioGroup.Content(root, radio),
                );
                Switch.Root(
                    frame,
                    {
                        id: 'large',
                        label: 'Large text',
                        onCheckedChange: (on) => void (state.large = on),
                    },
                    (root) => Switch.Content(root, toggle),
                );
                Slider.Root(
                    frame,
                    {
                        id: 'zoom',
                        label: 'Zoom',
                        defaultValue: 2,
                        min: 1,
                        max: 4,
                        onValueChange: (value) => void (state.zoom = value),
                    },
                    (root) => Slider.Content(root, zoomRow),
                );
                Select.Root(
                    frame,
                    {
                        id: 'fruit',
                        label: 'Fruit',
                        items: [
                            { value: 'apple', label: 'Apple' },
                            { value: 'banana', label: 'Banana' },
                            { value: 'cherry', label: 'Cherry' },
                        ],
                        placeholder: 'Pick one',
                        onValueChange: (value) => void (state.fruit = value),
                    },
                    (root) => Select.Content(root, fruitRow),
                );
                Stepper.Root(
                    frame,
                    {
                        id: 'stepper',
                        label: 'Stepper',
                        defaultValue: 3,
                        onValueChange: (value) => void (state.steps = value),
                    },
                    (root) => Stepper.View(root, stepperRow),
                );
                Button.Root(
                    frame,
                    {
                        id: 'ask',
                        label: 'Open dialog',
                        onPress: () => void (state.dialog = true),
                    },
                    (root) => Button.Content(root, buttonRow),
                );

                if (narrow) {
                    const sy = buttonRow.y + buttonRow.rows + 1;
                    text(
                        frame,
                        left.x,
                        sy,
                        `mode=${state.mode || '—'} large=${state.large} zoom=${state.zoom}`,
                        muted,
                    );
                    text(
                        frame,
                        left.x,
                        sy + 1,
                        `fruit=${state.fruit || '—'} stepper=${state.steps}`,
                        muted,
                    );
                }

                if (right) {
                    const inner = { ...right, x: right.x + 1, columns: right.columns - 1 };
                    const [checks, , summary] = split(inner, 'rows', [6, 1, -1]);
                    if (!checks || !summary) return;
                    text(frame, checks.x, checks.y, 'Add-ons', frame.theme.primary);
                    CheckboxGroup.Root(
                        frame,
                        {
                            id: 'addons',
                            label: 'Add-ons',
                            items: [
                                { value: 'vision', label: 'Vision model' },
                                { value: 'audio', label: 'Audio' },
                                { value: 'tools', label: 'Tools' },
                                { value: 'mcp', label: 'MCP servers' },
                            ],
                            onValueChange: (values) => void (state.addons = values),
                        },
                        (root) =>
                            CheckboxGroup.Content(root, {
                                ...checks,
                                y: checks.y + 1,
                                rows: checks.rows - 1,
                            }),
                    );
                    const lines = [
                        `mode=${state.mode || '—'} large=${state.large} zoom=${state.zoom}`,
                        `fruit=${state.fruit || '—'} stepper=${state.steps}`,
                        `addons=${state.addons.join(', ') || '—'}`,
                        state.done
                            ? `dialog: ${state.done}`
                            : 'Tab through the parts; Enter/Space act, arrows choose.',
                    ];
                    lines.forEach((line, index) =>
                        text(
                            frame,
                            summary.x,
                            summary.y + index,
                            line,
                            index === lines.length - 1 ? muted : undefined,
                        ),
                    );
                    const notes = {
                        ...summary,
                        y: summary.y + lines.length + 1,
                        rows: Math.max(3, summary.rows - lines.length - 1),
                    };
                    text(frame, notes.x, notes.y - 1, 'Notes (Textarea)', frame.theme.primary);
                    Textarea.Root(
                        frame,
                        {
                            id: 'notes',
                            label: 'Notes',
                            value: state.notes,
                            placeholder: 'shift+enter for a new line',
                            onValueChange: (value) => void (state.notes = value),
                        },
                        (root) => Textarea.Field(root, notes),
                    );
                }

                Dialog.Root(
                    frame,
                    {
                        id: 'confirm',
                        open: state.dialog,
                        title: ' Apply settings? ',
                        onOpenChange: (open) => void (state.dialog = open),
                    },
                    (root) =>
                        Dialog.Content(
                            root,
                            center(frame.rect, Math.min(44, frame.rect.columns - 2), 9),
                            (content) => {
                                if (!state.dialog) return;
                                const inside = {
                                    ...content.rect,
                                    x: content.rect.x + 1,
                                    columns: content.rect.columns - 2,
                                };
                                text(
                                    frame,
                                    inside.x,
                                    inside.y,
                                    'Save the current settings?',
                                    frame.theme.primary,
                                );
                                Listbox.Root(
                                    frame,
                                    {
                                        id: 'apply',
                                        label: 'Apply',
                                        items: [
                                            { value: 'yes', label: 'Save settings' },
                                            { value: 'no', label: 'Cancel' },
                                        ],
                                        onValueChange: (value) => {
                                            state.done = value === 'yes' ? 'saved' : 'canceled';
                                            state.dialog = false;
                                        },
                                    },
                                    (list) =>
                                        Listbox.Content(list, {
                                            ...inside,
                                            y: inside.y + 2,
                                            rows: inside.rows - 3,
                                        }),
                                );
                            },
                        ),
                );
                text(
                    frame,
                    footer.x,
                    footer.y,
                    'controls · dialog traps focus while open · Esc closes it',
                    muted,
                );
            },
        }),
};

type ControlsState = {
    mode: string;
    large: boolean;
    zoom: number;
    fruit: string;
    steps: number;
    addons: readonly string[];
    dialog: boolean;
    done: string;
    notes: string;
};
const controlsState: ControlsState = {
    mode: '',
    large: false,
    zoom: 2,
    fruit: '',
    steps: 3,
    addons: [],
    dialog: false,
    done: '',
    notes: '',
};

/* ---------------------------------- prompts ---------------------------------- */

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const PROMPT_STAGES = ['name', 'plan', 'addons', 'confirm', 'working', 'done'] as const;

const promptsScene: TuiScene = {
    id: 'prompts',
    label: 'Prompts',
    hint: 'A staged prompt flow from components: text, select, multiselect, confirm dialog, spinner, progress.',
    create: (columns, rows, theme) => {
        const state = {
            stage: 'name' as (typeof PROMPT_STAGES)[number],
            name: '',
            draft: '',
            plan: '',
            addons: [] as readonly string[],
            started: -1,
            log: [] as string[],
        };
        const finish = (line: string) => {
            state.log.push(line);
            state.stage = 'done';
        };
        return createTestApp({
            columns,
            rows,
            ...(theme ? { theme } : {}),
            fps: 12,
            mouse: true,
            view: (frame) => {
                const muted = frame.styles.style(frame.theme.muted);
                const [rail, main] = split(frame.rect, 'columns', [16, -1]);
                if (!rail || !main) return;
                text(frame, rail.x, rail.y, 'Prompt', frame.theme.primary);
                PROMPT_STAGES.forEach((stage, index) => {
                    const mark =
                        stage === state.stage
                            ? '❯'
                            : PROMPT_STAGES.indexOf(stage) < PROMPT_STAGES.indexOf(state.stage)
                              ? '✔'
                              : ' ';
                    text(
                        frame,
                        rail.x,
                        rail.y + 2 + index,
                        `${mark} ${stage}`,
                        stage === state.stage ? frame.theme.primary : muted,
                    );
                });
                const inner = { ...main, x: main.x + 1, columns: main.columns - 1 };
                const done = state.log.map((line) => `✔ ${line}`);
                const at = (rect: Rect) => ({
                    ...rect,
                    rows: Math.max(1, rect.rows - done.length - 1),
                });

                if (state.stage === 'name') {
                    const rect = at(inner);
                    text(
                        frame,
                        rect.x,
                        rect.y,
                        'What should this space be called?',
                        frame.theme.primary,
                    );
                    Input.Root(
                        frame,
                        {
                            id: 'name',
                            label: 'Name',
                            value: state.draft,
                            placeholder: 'name this space',
                            onValueChange: (value) => void (state.draft = value),
                            onSubmit: (value) => {
                                if (!value.trim()) return;
                                state.name = value.trim();
                                state.log.push(`name: ${state.name}`);
                                state.stage = 'plan';
                            },
                        },
                        (root) => Input.Field(root, { ...rect, y: rect.y + 2, rows: 1 }),
                    );
                } else if (state.stage === 'plan') {
                    const rect = at(inner);
                    text(frame, rect.x, rect.y, 'Pick a plan', frame.theme.primary);
                    Listbox.Root(
                        frame,
                        {
                            id: 'plan',
                            label: 'Plan',
                            items: [
                                { value: 'draft', label: 'Draft — sketch it' },
                                { value: 'build', label: 'Build — full space' },
                                { value: 'ship', label: 'Ship — build and publish' },
                            ],
                            onValueChange: (value) => {
                                state.plan = value;
                                state.log.push(`plan: ${value}`);
                                state.stage = 'addons';
                            },
                        },
                        (root) => Listbox.Content(root, { ...rect, y: rect.y + 2 }),
                    );
                } else if (state.stage === 'addons') {
                    const rect = at(inner);
                    text(
                        frame,
                        rect.x,
                        rect.y,
                        'Choose add-ons, Enter to continue',
                        frame.theme.primary,
                    );
                    CheckboxGroup.Root(
                        frame,
                        {
                            id: 'addons',
                            label: 'Add-ons',
                            items: [
                                { value: 'vision', label: 'Vision' },
                                { value: 'audio', label: 'Audio' },
                                { value: 'search', label: 'Search' },
                            ],
                            onSubmit: (values) => {
                                state.addons = values;
                                state.log.push(`addons: ${values.join(', ') || 'none'}`);
                                state.stage = 'confirm';
                            },
                        },
                        (root) => CheckboxGroup.Content(root, { ...rect, y: rect.y + 2 }),
                    );
                } else if (state.stage === 'confirm') {
                    Dialog.Root(
                        frame,
                        {
                            id: 'deploy',
                            open: true,
                            title: ' Deploy? ',
                            onOpenChange: (open) => {
                                if (!open) state.stage = 'addons';
                            },
                        },
                        (root) =>
                            Dialog.Content(
                                root,
                                center(frame.rect, Math.min(46, frame.rect.columns - 2), 10),
                                (content) => {
                                    const inside = {
                                        ...content.rect,
                                        x: content.rect.x + 1,
                                        columns: content.rect.columns - 2,
                                    };
                                    text(
                                        frame,
                                        inside.x,
                                        inside.y,
                                        `${state.name} · ${state.plan} · ${state.addons.join(', ') || 'no add-ons'}`,
                                        frame.theme.primary,
                                    );
                                    Listbox.Root(
                                        frame,
                                        {
                                            id: 'deploy-pick',
                                            label: 'Deploy',
                                            items: [
                                                { value: 'go', label: 'Deploy it' },
                                                { value: 'back', label: 'Go back' },
                                            ],
                                            onValueChange: (value) => {
                                                if (value === 'go') state.stage = 'working';
                                                else state.stage = 'addons';
                                            },
                                        },
                                        (list) =>
                                            Listbox.Content(list, {
                                                ...inside,
                                                y: inside.y + 2,
                                                rows: inside.rows - 3,
                                            }),
                                    );
                                },
                            ),
                    );
                } else if (state.stage === 'working') {
                    if (state.started < 0) state.started = frame.time;
                    const progress = Math.min(1, (frame.time - state.started) / 2400);
                    const rect = at(inner);
                    const spin = SPINNER[Math.floor(frame.time / 80) % SPINNER.length];
                    text(
                        frame,
                        rect.x,
                        rect.y,
                        `${spin} Deploying ${state.name}…`,
                        frame.theme.primary,
                    );
                    drawMeter(frame, { ...rect, y: rect.y + 2, rows: 1 }, progress);
                    text(frame, rect.x, rect.y + 3, `${Math.round(progress * 100)}%`, muted);
                    if (progress >= 1) finish(`deployed: ${state.name} (${state.plan})`);
                } else {
                    const rect = at(inner);
                    text(frame, rect.x, rect.y, 'All done', frame.theme.success);
                    state.log.forEach((line, index) =>
                        text(frame, rect.x, rect.y + 2 + index, line, muted),
                    );
                    Button.Root(
                        frame,
                        {
                            id: 'again',
                            label: 'Run again',
                            onPress: () => {
                                state.stage = 'name';
                                state.draft = '';
                                state.started = -1;
                                state.log = [];
                            },
                        },
                        (root) =>
                            Button.Content(root, {
                                ...rect,
                                y: rect.y + 2 + state.log.length + 1,
                                rows: 1,
                            }),
                    );
                }
                done.forEach((line, index) =>
                    text(
                        frame,
                        inner.x,
                        frame.rect.y + frame.rect.rows - done.length + index,
                        line,
                        muted,
                    ),
                );
            },
        });
    },
};

/* ----------------------------------- data ------------------------------------ */

const dataScene: TuiScene = {
    id: 'data',
    label: 'Data',
    hint: 'Tree of files, a deployments Table with status colours, and a multi-series chart.',
    create: (columns, rows, theme) => {
        const random = rng(41);
        const statuses = ['Ready', 'Building', 'Error', 'Ready', 'Ready'];
        const deployments = Array.from({ length: 42 }, (_, index) => ({
            id: `dpl_${1000 + index}`,
            branch:
                ['main', 'feat/search', 'fix/cart-total', 'feat/wishlist', 'chore/deps'][
                    index % 5
                ] ?? 'main',
            status: statuses[Math.floor(random() * statuses.length)] ?? 'Ready',
            age: `${1 + Math.floor(random() * 59)}m`,
            region: ['iad1', 'sfo1', 'fra1'][index % 3] ?? 'iad1',
        }));
        const colors: Record<string, `#${string}`> = {
            Ready: '#3ecf8e',
            Building: '#f5a623',
            Error: '#ff6166',
        };
        const chart = createChart();
        const series = [0, 1, 2].map((s) =>
            Array.from(
                { length: 48 },
                (_, i) => 10 + s * 7 + Math.sin(i / 5 + s * 2) * 4 + random() * 3,
            ),
        );
        const state = { picked: '', open: '' };
        return createTestApp({
            columns,
            rows,
            ...(theme ? { theme } : {}),
            mouse: true,
            view: (frame) => {
                const muted = frame.styles.style(frame.theme.muted);
                const [body, footer] = split(frame.rect, 'rows', [-1, 1]);
                if (!body || !footer) return;
                const [treePane, mainPane] =
                    frame.rect.columns < 64 ? [undefined, body] : split(body, 'columns', [26, -1]);
                if (!mainPane) return;
                if (treePane) {
                    text(frame, treePane.x, treePane.y, 'Files', frame.theme.primary);
                    Tree.Root(
                        frame,
                        {
                            id: 'files',
                            label: 'Files',
                            items: [
                                {
                                    value: 'src',
                                    label: 'src',
                                    children: [
                                        { value: 'src/tui.ts', label: 'tui.ts' },
                                        { value: 'src/tui-app.ts', label: 'tui-app.ts' },
                                        {
                                            value: 'src/terminal',
                                            label: 'terminal',
                                            children: [
                                                {
                                                    value: 'src/terminal/mount.ts',
                                                    label: 'mount.ts',
                                                },
                                                { value: 'src/terminal/tui.ts', label: 'tui.ts' },
                                            ],
                                        },
                                    ],
                                },
                                { value: 'README.md', label: 'README.md' },
                                { value: 'tui.html', label: 'tui.html' },
                            ],
                            defaultExpanded: ['src', 'src/terminal'],
                            onValueChange: (value) => void (state.picked = value),
                        },
                        (root) =>
                            Tree.Content(root, {
                                ...treePane,
                                y: treePane.y + 1,
                                rows: treePane.rows - 1,
                            }),
                    );
                }

                const inner = { ...mainPane, x: mainPane.x + 1, columns: mainPane.columns - 1 };
                const [tablePane, chartPane] = split(inner, 'rows', [-1, 9]);
                if (!tablePane || !chartPane) return;
                let tableFocused = false;
                Table.Root(
                    frame,
                    {
                        id: 'deployments',
                        label: 'Deployments',
                        columns: [
                            { label: 'Build', width: 9 },
                            { label: 'Branch' },
                            { label: 'Status', width: 12 },
                            { label: 'Age', width: 5, align: 'right' },
                            { label: 'Region', width: 7 },
                        ],
                        rows: deployments.map((one) => ({
                            value: one.id,
                            cells: [one.id, one.branch, `● ${one.status}`, one.age, one.region],
                        })),
                        onValueChange: (value) => void (state.open = value),
                    },
                    (root) => {
                        Table.Content(root, tablePane);
                        tableFocused = root.focusWithin;
                    },
                );
                const focused = deployments.find((one) => one.id === state.open) ?? deployments[0];
                if (focused && tablePane.rows > 1) {
                    const index = deployments.indexOf(focused);
                    const shown = Math.min(tablePane.rows - 1, deployments.length);
                    const start = Math.max(0, Math.min(index, deployments.length - shown));
                    if (index >= start && index < start + shown)
                        text(
                            frame,
                            tablePane.x + tablePane.columns - 13,
                            tablePane.y + 1 + (index - start),
                            '●',
                            {
                                fg: colors[focused.status],
                                bg: tableFocused ? '#1f1f1f' : undefined,
                            },
                        );
                }
                const seriesStyles: readonly StyleInput[] = [
                    { fg: '#3291ff' },
                    { fg: '#3ecf8e' },
                    { fg: '#f5a623' },
                ];
                chart.draw(
                    frame,
                    { ...chartPane, y: chartPane.y + 1, rows: chartPane.rows - 1 },
                    {
                        series: series.map((values, index) => ({
                            values,
                            style: seriesStyles[index % seriesStyles.length],
                        })),
                    },
                );
                text(
                    frame,
                    footer.x,
                    footer.y,
                    state.picked ? `opened ${state.picked}` : '←/→ expand · Enter opens',
                    muted,
                );
            },
        });
    },
};

/* --------------------------------- markdown ---------------------------------- */

const MARKDOWN_DOC = `# A space, in markdown

Every **row** of this document is a node in the space. Pan out and the
document becomes a *spine*; zoom in and the code is readable character
by character.

## Features

- Headings, lists, and \`inline code\`
- A [link to the tui docs](https://tui-sdk.dev/docs)
- Blockquotes and rules

> Quote: the terminal is just a grid of styled cells.

## Turns

| Turn | Role | Status |
| ---- | ---- | ------ |
| 1 | user | complete |
| 2 | assistant | streaming |
| 3 | tool | failed |

\`\`\`ts
const app = createTestApp({ columns: 84, rows: 28, view })
app.type('hello space')
\`\`\`

---

1. First, snapshot the cells.
2. Project rows as line nodes.
3. Forward input back along the same cells.

## Done

That's the whole list. \`Tab\` cycles the parts of every scene in this
gallery; the footer below is a live \`createKeymap\` help line — try
\`ctrl+k\`, \`ctrl+s\`, and \`f1\`.
`;

const markdownScene: TuiScene = {
    id: 'markdown',
    label: 'Markdown',
    hint: 'createMarkdown over a long document in a ScrollArea, with a createKeymap help footer.',
    create: (columns, rows, theme) => {
        let markdown: ReturnType<typeof createMarkdown> | null = null;
        const state = { action: '' };
        const keymap = createKeymap([
            { keys: ['ctrl+k', 'f1'], action: 'palette', description: 'commands' },
            {
                keys: 'ctrl+s',
                action: 'save',
                description: 'save snapshot',
                scope: 'reader',
                when: () => true,
            },
            { keys: 'ctrl+s', action: 'save-all', description: 'save all', when: () => false },
        ]);
        return createTestApp({
            columns,
            rows,
            ...(theme ? { theme } : {}),
            mouse: true,
            keys: (key) => {
                const action = keymap.handle(key, 'reader');
                if (action === null) return false;
                state.action = action;
                return true;
            },
            view: (frame) => {
                markdown ??= createMarkdown(frame.styles, frame.theme);
                const [body, footer] = split(frame.rect, 'rows', [-1, 1]);
                if (!body || !footer) return;
                const lines = markdown.lines(MARKDOWN_DOC, body.columns - 1);
                ScrollArea.Root(
                    frame,
                    { id: 'doc', label: 'Document', total: lines.length },
                    (area) =>
                        ScrollArea.Viewport(area, body, (viewport) =>
                            drawLines(frame, viewport.rect, lines, viewport.api.offset()),
                        ),
                );
                drawHelp(frame, footer, [
                    ...keymap.help('reader'),
                    ...(state.action
                        ? [{ action: 'last', keys: ['last'], description: state.action }]
                        : []),
                ]);
            },
        });
    },
};

/* ----------------------------------- logs ------------------------------------ */

const logsScene: TuiScene = {
    id: 'logs',
    label: 'Logs ×20k',
    hint: 'createFilter over 20,000 log lines: type to filter, matches highlight as you type.',
    create: (columns, rows, theme) => {
        const random = rng(7);
        const routes = [
            '/api/search',
            '/dashboard',
            '/api/cart',
            '/pricing',
            '/api/auth/session',
            '/checkout',
        ];
        const levels = ['INFO', 'INFO', 'INFO', 'WARN', 'ERROR'];
        const lines = Array.from({ length: 20_000 }, (_, index) => {
            const level = levels[Math.floor(random() * levels.length)] ?? 'INFO';
            const route = routes[Math.floor(random() * routes.length)] ?? '/';
            return `#${index} ${level} ${route} ${10 + Math.floor(random() * 900)}ms region=${['iad1', 'sfo1', 'fra1'][index % 3]}`;
        });
        const filter = createFilter();
        const state = { query: '' };
        return createTestApp({
            columns,
            rows,
            ...(theme ? { theme } : {}),
            mouse: true,
            view: (frame) => {
                const muted = frame.styles.style(frame.theme.muted);
                const [entry, body, footer] = split(frame.rect, 'rows', [1, -1, 1]);
                if (!entry || !body || !footer) return;
                const started = performance.now();
                filter.update(lines, state.query);
                const took = Math.max(0, Math.round(performance.now() - started));
                Input.Root(
                    frame,
                    {
                        id: 'filter',
                        label: 'Filter',
                        value: state.query,
                        placeholder: 'filter 20,000 lines',
                        onValueChange: (value) => void (state.query = value),
                    },
                    (root) => Input.Field(root, entry),
                );
                for (let row = 0; row < Math.min(body.rows, filter.count); row++) {
                    const line = lines[filter.at(row)] ?? '';
                    if (state.query && findMatch(line, state.query) >= 0)
                        drawMatches(frame, body.x, body.y + row, line, state.query);
                    else
                        text(frame, body.x, body.y + row, line.slice(0, body.columns), muted, body);
                }
                text(
                    frame,
                    footer.x,
                    footer.y,
                    `${filter.count.toLocaleString()} matches · filtered in ${took}ms · ${lines.length.toLocaleString()} lines`,
                    muted,
                );
            },
        });
    },
};

/* --------------------------------- graphics ---------------------------------- */

const graphicsScene: TuiScene = {
    id: 'graphics',
    label: 'Graphics',
    hint: 'Animated canvas waves, block pixels, a shader, chart, sparkline and meter — all from frame.time.',
    create: (columns, rows, theme) => {
        const waves = createCanvas('braille');
        const blocks = createCanvas('blocks');
        const chart = createChart();
        const history = Array.from({ length: 40 }, (_, i) => 20 + Math.sin(i / 4) * 12);
        return createTestApp({
            columns,
            rows,
            ...(theme ? { theme } : {}),
            fps: 20,
            view: (frame) => {
                const muted = frame.styles.style(frame.theme.muted);
                const [wavePane, midPane, bottomPane] = split(frame.rect, 'rows', [7, -1, 6]);
                if (!wavePane || !midPane || !bottomPane) return;
                const time = frame.time / 1000;
                waves.resize(wavePane.columns, wavePane.rows);
                for (let x = 0; x < waves.width; x++) {
                    const y =
                        waves.height / 2 +
                        Math.sin(x * 0.11 + time * 3) * (waves.height / 3) +
                        Math.sin(x * 0.031 - time) * 2;
                    for (let row = Math.floor(y); row < waves.height; row++)
                        waves.set(x, row, 0x3291ff);
                    waves.set(x, Math.floor(y), 0xffffff);
                }
                drawCanvas(frame, wavePane, waves);
                text(frame, wavePane.x, wavePane.y, 'braille wave', muted);

                const [blockPane, shaderPane] = split(midPane, 'columns', [-1, 26]);
                if (!blockPane || !shaderPane) return;
                blocks.resize(blockPane.columns, blockPane.rows);
                blocks.rect(0, 0, blocks.width, blocks.height, 0x0a0a0a);
                blocks.rect(2, 2, blocks.width - 4, Math.min(6, blocks.height - 4), 0x1f1f1f);
                blocks.circle(
                    blocks.width / 2,
                    blocks.height / 2,
                    Math.min(blocks.width, blocks.height) / 4,
                    0x3ecf8e,
                );
                const ballX = (Math.sin(time * 1.7) * 0.5 + 0.5) * (blocks.width - 6) + 3;
                blocks.circle(ballX, blocks.height / 2, 3, 0xf5a623);
                drawCanvas(frame, blockPane, blocks);
                text(frame, blockPane.x, blockPane.y, 'blocks', muted);

                drawShader(frame, shaderPane, (x, y, z) => {
                    const u = x / Math.max(1, shaderPane.rows);
                    const v = y / Math.max(1, shaderPane.rows);
                    const value =
                        Math.sin(u * 6 + z) +
                        Math.sin(v * 5 - z * 1.3) +
                        Math.sin((u + v) * 4 + z * 0.7);
                    return rgb(
                        0.5 + 0.5 * Math.sin(value * Math.PI),
                        0.5 + 0.5 * Math.sin(value * Math.PI + 2.1),
                        0.5 + 0.5 * Math.sin(value * Math.PI + 4.2),
                    );
                });
                text(frame, shaderPane.x, shaderPane.y, 'shader', muted);

                const [chartPane, sparkPane] = split(bottomPane, 'columns', [-1, 30]);
                if (!chartPane || !sparkPane) return;
                chart.draw(frame, chartPane, {
                    series: [
                        {
                            values: Array.from(
                                { length: 48 },
                                (_, i) => 30 + Math.sin(i / 5 + time * 2) * 10,
                            ),
                            style: { fg: '#3291ff' as const },
                        },
                        {
                            values: Array.from(
                                { length: 48 },
                                (_, i) => 18 + Math.cos(i / 7 + time) * 6,
                            ),
                            style: { fg: '#3ecf8e' as const },
                        },
                    ],
                });
                const [spark, meter] = split(sparkPane, 'rows', [3, 1]);
                if (!spark || !meter) return;
                drawSparkline(frame, spark, [...history.slice(1), 20 + Math.sin(time * 3) * 12]);
                drawMeter(frame, meter, (Math.sin(time) + 1) / 2);
                text(frame, bottomPane.x, bottomPane.y, 'chart · sparkline · meter', muted);
            },
        });
    },
};

/* ----------------------------------- game ------------------------------------ */

const gameScene: TuiScene = {
    id: 'game',
    label: 'Game',
    hint: 'Tilemap cave with camera, sprite, fixed-step physics and held keys. Focus, then hold WASD/arrows.',
    create: (columns, rows, theme) => {
        const random = rng(99);
        const WIDTH = 56;
        const HEIGHT = 24;
        const cells: string[][] = Array.from({ length: HEIGHT }, () =>
            Array.from({ length: WIDTH }, () => ' '),
        );
        for (let y = 0; y < HEIGHT; y++)
            for (let x = 0; x < WIDTH; x++)
                if (x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1 || random() < 0.14)
                    cells[y]![x] = '#';
        const embers = new Set<string>();
        for (let placed = 0; placed < 14;) {
            const x = 2 + Math.floor(random() * (WIDTH - 4));
            const y = 2 + Math.floor(random() * (HEIGHT - 4));
            if (cells[y]![x] !== '#') {
                cells[y]![x] = '*';
                embers.add(`${x},${y}`);
                placed++;
            }
        }
        const rowsOf = () => cells.map((row) => row.join(''));
        let map = createTilemap(rowsOf(), {
            '#': { char: '█', fg: '#454b54', solid: true },
            '*': { char: '✦', fg: '#f5a623' },
            ' ': { char: ' ' },
        });
        const player = createSprite(['.█.', '███', '.█.'], { '█': { fg: '#52a8ff', bold: true } });
        const camera = createCamera();
        const body = { x: 2, y: 2, columns: 1, rows: 1 };
        const state = { collected: 0, frame: null as Frame | null };
        const fixed = createFixedStep((seconds) => {
            const frame = state.frame;
            if (!frame) return;
            const held = (key: string) => frame.held(key);
            const dx = (held('d') || held('right') ? 1 : 0) - (held('a') || held('left') ? 1 : 0);
            const dy = (held('s') || held('down') ? 1 : 0) - (held('w') || held('up') ? 1 : 0);
            if (dx || dy) moveBody(map, body, dx * seconds * 7, dy * seconds * 7);
            const key = `${Math.floor(body.x)},${Math.floor(body.y)}`;
            if (embers.has(key)) {
                embers.delete(key);
                cells[Math.floor(body.y)]![Math.floor(body.x)] = ' ';
                map = createTilemap(rowsOf(), {
                    '#': { char: '█', fg: '#454b54', solid: true },
                    '*': { char: '✦', fg: '#f5a623' },
                    ' ': { char: ' ' },
                });
                state.collected++;
            }
        });
        return createTestApp({
            columns,
            rows,
            ...(theme ? { theme } : {}),
            fps: 30,
            heldKeys: true,
            mouse: true,
            view: (frame) => {
                state.frame = frame;
                const muted = frame.styles.style(frame.theme.muted);
                const [hud, pane, footer] = split(frame.rect, 'rows', [1, -1, 1]);
                if (!hud || !pane || !footer) return;
                fixed.update(frame);
                camera.follow(body.x, body.y, pane.columns, pane.rows, map);
                text(frame, hud.x, hud.y, `✦ ${state.collected}/${14} embers`, frame.theme.primary);
                drawTilemap(frame, map, pane, camera);
                drawSprite(
                    frame,
                    player,
                    pane.x + Math.round(body.x - camera.x),
                    pane.y + Math.round(body.y - camera.y),
                    pane,
                );
                text(
                    frame,
                    footer.x,
                    footer.y,
                    'hold WASD or arrow keys to fly · the camera follows',
                    muted,
                );
            },
        });
    },
};

/* ----------------------------------- image ----------------------------------- */

const imageScene: TuiScene = {
    id: 'image',
    label: 'Image',
    hint: 'drawImage transmits RGBA over kitty graphics; the bridge decodes it onto an overlay node.',
    create: (columns, rows, theme) => {
        const SIZE = 128;
        const pixels = new Uint8Array(SIZE * SIZE * 4);
        for (let y = 0; y < SIZE; y++) {
            const imaginary = -(y / SIZE - 0.5) * 2.4;
            for (let x = 0; x < SIZE; x++) {
                const real = (x / SIZE - 0.5) * 3 - 0.6;
                let a = 0;
                let b = 0;
                let step = 0;
                while (step < 48 && a * a + b * b < 4) {
                    const next = a * a - b * b + real;
                    b = 2 * a * b + imaginary;
                    a = next;
                    step++;
                }
                const at = (y * SIZE + x) * 4;
                const share = step / 48;
                pixels[at] = step === 48 ? 12 : Math.round(255 * Math.sqrt(share));
                pixels[at + 1] = step === 48 ? 12 : Math.round(140 * share);
                pixels[at + 2] = step === 48 ? 32 : Math.round(220 * (1 - share) + 40);
                pixels[at + 3] = 255;
            }
        }
        const image = createImage(pixels, SIZE, SIZE);
        return createTestApp({
            columns,
            rows,
            ...(theme ? { theme } : {}),
            graphics: true,
            cellSize: { width: 8, height: 16 },
            view: (frame) => {
                const muted = frame.styles.style(frame.theme.muted);
                const [title, pane, caption] = split(frame.rect, 'rows', [1, -1, 1]);
                if (!title || !pane || !caption) return;
                text(
                    frame,
                    title.x,
                    title.y,
                    'Mandelbrot · 128×128 RGBA via kitty graphics',
                    frame.theme.primary,
                );
                drawImage(frame, pane, image);
                text(
                    frame,
                    caption.x,
                    caption.y,
                    'placeholder cells in the grid; pixels arrive as an overlay node',
                    muted,
                );
            },
        });
    },
};

/* ---------------------------------- motion ----------------------------------- */

const motionScene: TuiScene = {
    id: 'motion',
    label: 'Motion',
    hint: 'Springs and transitions chase the sliders: stiffness, damping and target.',
    create: (columns, rows, theme) => {
        let spring = createSpring(0, { stiffness: 90, damping: 12 });
        const transition = createTransition(0, {
            duration: 900,
            easing: (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2),
        });
        const state = { stiffness: 90, damping: 12, target: 60 };
        spring.to(state.target);
        transition.to(state.target);
        const retune = () => {
            const value = spring.value;
            const target = spring.target;
            spring = createSpring(value, { stiffness: state.stiffness, damping: state.damping });
            spring.to(target);
        };
        return createTestApp({
            columns,
            rows,
            ...(theme ? { theme } : {}),
            fps: 30,
            mouse: true,
            view: (frame) => {
                const muted = frame.styles.style(frame.theme.muted);
                const [bars, controls, footer] = split(frame.rect, 'rows', [-5, 6, 1]);
                if (!bars || !controls || !footer) return;
                const springValue = spring.update(frame);
                const transitionValue = transition.update(frame);
                const springWidth = Math.max(0, Math.round((springValue / 100) * bars.columns));
                const transitionWidth = Math.max(
                    0,
                    Math.round((transitionValue / 100) * bars.columns),
                );
                text(
                    frame,
                    bars.x,
                    bars.y,
                    `spring      ${springValue.toFixed(1)} → ${state.target}`,
                    frame.theme.primary,
                );
                paint(
                    frame,
                    { x: bars.x, y: bars.y + 1, columns: springWidth, rows: 1 },
                    { bg: '#3291ff' },
                );
                text(
                    frame,
                    bars.x,
                    bars.y + 2,
                    `transition  ${transitionValue.toFixed(1)} → ${state.target}`,
                    frame.theme.success,
                );
                paint(
                    frame,
                    { x: bars.x, y: bars.y + 3, columns: transitionWidth, rows: 1 },
                    { bg: '#3ecf8e' },
                );
                drawSparkline(frame, { ...bars, y: bars.y + 5, rows: 2 }, [
                    springValue,
                    transitionValue,
                    state.target,
                ]);

                const [stiff, damp, target] = split(controls, 'rows', [2, 2, 2]);
                if (!stiff || !damp || !target) return;
                Slider.Root(
                    frame,
                    {
                        id: 'stiffness',
                        label: 'Stiffness',
                        value: state.stiffness,
                        min: 20,
                        max: 320,
                        onValueChange: (value) => {
                            state.stiffness = value;
                            retune();
                        },
                    },
                    (root) => Slider.Content(root, stiff),
                );
                Slider.Root(
                    frame,
                    {
                        id: 'damping',
                        label: 'Damping',
                        value: state.damping,
                        min: 2,
                        max: 40,
                        onValueChange: (value) => {
                            state.damping = value;
                            retune();
                        },
                    },
                    (root) => Slider.Content(root, damp),
                );
                Slider.Root(
                    frame,
                    {
                        id: 'target',
                        label: 'Target',
                        value: state.target,
                        min: 0,
                        max: 100,
                        onValueChange: (value) => {
                            state.target = value;
                            spring.to(value);
                            transition.to(value);
                        },
                    },
                    (root) => Slider.Content(root, target),
                );
                text(
                    frame,
                    footer.x,
                    footer.y,
                    'low damping overshoots · the spring asks for frames until it rests',
                    muted,
                );
            },
        });
    },
};

/* ---------------------------------- stress ----------------------------------- */

const stressScene: TuiScene = {
    id: 'stress',
    label: 'Stress 200k',
    hint: 'A 180×54 terminal filtering 200,000 lines — filter time and frame time are measured in-scene.',
    create: (columns, rows, theme) => {
        const random = rng(2024);
        const routes = [
            '/api/search',
            '/dashboard',
            '/api/cart',
            '/pricing',
            '/api/auth/session',
            '/checkout',
        ];
        const levels = ['INFO', 'INFO', 'INFO', 'WARN', 'ERROR'];
        const lines = Array.from({ length: 200_000 }, (_, index) => {
            const level = levels[Math.floor(random() * levels.length)] ?? 'INFO';
            const route = routes[Math.floor(random() * routes.length)] ?? '/';
            return `#${index} ${level} ${route} ${10 + Math.floor(random() * 900)}ms region=${['iad1', 'sfo1', 'fra1'][index % 3]}`;
        });
        const filter = createFilter();
        const state = { query: '', frames: 0, frameMs: 0 };
        return createTestApp({
            columns: Math.max(columns, 180),
            rows: Math.max(rows, 54),
            mouse: true,
            ...(theme ? { theme } : {}),
            view: (frame) => {
                const started = performance.now();
                const muted = frame.styles.style(frame.theme.muted);
                const [entry, body, footer] = split(frame.rect, 'rows', [1, -1, 1]);
                if (!entry || !body || !footer) return;
                const filterStarted = performance.now();
                filter.update(lines, state.query);
                const filterMs = performance.now() - filterStarted;
                Input.Root(
                    frame,
                    {
                        id: 'filter',
                        label: 'Filter',
                        value: state.query,
                        placeholder: 'filter 200,000 lines',
                        onValueChange: (value) => void (state.query = value),
                    },
                    (root) => Input.Field(root, entry),
                );
                for (let row = 0; row < Math.min(body.rows, filter.count); row++) {
                    const line = lines[filter.at(row)] ?? '';
                    if (state.query && findMatch(line, state.query) >= 0)
                        drawMatches(frame, body.x, body.y + row, line, state.query);
                    else
                        text(frame, body.x, body.y + row, line.slice(0, body.columns), muted, body);
                }
                state.frames++;
                state.frameMs = performance.now() - started;
                text(
                    frame,
                    footer.x,
                    footer.y,
                    `${filter.count.toLocaleString()} matches · filter ${filterMs.toFixed(1)}ms · frame ${state.frameMs.toFixed(1)}ms · ${state.frames} frames · ${frame.rect.columns}×${frame.rect.rows}`,
                    muted,
                );
            },
        });
    },
};

/** Every gallery scene, in display order. */
export const TUI_SCENES: readonly TuiScene[] = [
    consoleScene,
    controlsScene,
    promptsScene,
    dataScene,
    markdownScene,
    logsScene,
    graphicsScene,
    gameScene,
    imageScene,
    motionScene,
    stressScene,
];
