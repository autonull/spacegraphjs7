import { DEFAULT_THEME, type RenderModel } from '@spacegraphjs/renderer';
import {
    defaultTokens,
    themeFromDesignTokens,
    type DesignTokens,
} from '@spacegraphjs/shared/tokens';
import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import type { GraphSpec } from 'spacegraphjs';
import {
    mountTerminalTui,
    mountTerminalTuiSpace,
    terminalSearch,
    terminalTuiPaste,
    type TerminalLine,
    type TerminalSink,
    type TerminalTuiController,
    type TerminalTuiSnapshot,
    type TerminalTuiSpaceController,
} from 'spacegraphjs/terminal';
import { defaultTheme, type Theme } from 'tui';
import { gridFor, rgbaDataUrl, toRenderModel } from './tui-render';
import { TUI_SCENES, type TuiSceneApp } from './tui-scenes';

/**
 * The `tui` gallery space: one headless `tui` app at a time (see `tui-scenes`),
 * or four at once in the multi-terminal space (`mountTerminalTuiSpace`).
 * Pan/zoom freely; focus a terminal to type, Tab between parts, and click or
 * drag on rows to drive the mouse. Kitty images ride as overlay nodes.
 */

const DARK_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
        background: '#0e1013',
        card: '#16191d',
        muted: '#14171b',
        foreground: '#c7cdd5',
        mutedForeground: '#8b949e',
        border: '#30353c',
        accent: '#9aa4b2',
        success: '#8fae93',
        warning: '#b6a276',
        destructive: '#c17d7d',
        edge: '#606a75',
        selection: '#7cc4ff',
        ring: '#7cc4ff',
        canvasText: '#c7cdd5',
    },
};
const LIGHT_TOKENS: DesignTokens = {
    ...defaultTokens,
    colors: {
        ...defaultTokens.colors,
        background: '#ffffff',
        card: '#f6f8fa',
        muted: '#eaeef2',
        foreground: '#1f2328',
        mutedForeground: '#59636e',
        border: '#d1d9e0',
        accent: '#0969da',
        success: '#1a7f37',
        warning: '#9a6700',
        destructive: '#cf222e',
        edge: '#d1d9e0',
        selection: '#0969da',
        ring: '#0969da',
        canvasText: '#1f2328',
    },
};
const themeFor = (tokens: DesignTokens) =>
    themeFromDesignTokens(tokens, { defaults: { ...DEFAULT_THEME, fontSize: 13 } });
const THEME = themeFor(DARK_TOKENS);
const LIGHT_THEME = themeFor(LIGHT_TOKENS);

/** Light counterpart of tui's default theme, synced with the space palette. */
const TUI_LIGHT_THEME: Theme = {
    ...defaultTheme,
    primary: { fg: '#0969da', bold: true },
    success: { fg: '#1a7f37', bold: true },
    destructive: { fg: '#cf222e' },
    muted: { fg: '#59636e' },
    highlight: { fg: '#ffffff', bg: '#0969da', bold: true },
    code: { fg: '#953800' },
    link: { fg: '#0969da', underline: true },
    border: { fg: '#d1d9e0' },
    match: { fg: '#1f2328', bg: '#fff8c5' },
};

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const shapeOf = (value: string): readonly [number, number] => {
    const [columns, rows] = value.split('x').map(Number);
    return [columns || 84, rows || 28];
};

const renderer = new SpaceGraphRenderer();
let app: TuiSceneApp | undefined;
let controller: TerminalTuiController | undefined;
let space: TerminalTuiSpaceController | undefined;
let mounted = false;
let multiMode = false;
let tuiFocused = false;
let currentScale = 1;
let themeMode: 'dark' | 'light' = 'dark';
let lastAnnounced: readonly { readonly text: string }[] | undefined;

const tuiTheme = (): Theme | undefined => (themeMode === 'light' ? TUI_LIGHT_THEME : undefined);

const status = (text: string): void => {
    el('status').textContent = text;
};
const setFocused = (focused: boolean): void => {
    tuiFocused = focused;
    el<HTMLButtonElement>('focus-toggle').setAttribute('aria-pressed', String(focused));
    status(
        focused
            ? 'TUI focused — Tab cycles parts, Esc releases'
            : 'camera free — click Focus TUI or a row to type',
    );
};

const applyThemeVars = (): void => {
    const colors = (themeMode === 'light' ? LIGHT_TOKENS : DARK_TOKENS).colors;
    const root = document.documentElement.style;
    root.setProperty('--bg', colors.background);
    root.setProperty('--panel', colors.card);
    root.setProperty('--line', colors.border);
    root.setProperty('--text', colors.foreground);
    root.setProperty('--muted', colors.mutedForeground);
    root.setProperty('--accent', colors.selection);
    root.setProperty('--tg-fg', colors.foreground);
    root.setProperty('--tg-bg', colors.card);
    document.body.style.colorScheme = themeMode;
};

const pageSink: TerminalSink<RenderModel> = {
    render: (model) => renderer.setModel(model),
    show: () => undefined,
    select: () => undefined,
    onNodeClick: (callback) => {
        const off = renderer.on('nodeClick', ({ id }) => callback(id));
        return () => off();
    },
    onZoomBand: (callback) => {
        // The renderer emits no band without the zoom-bands plugin; derive the
        // ladder rung from zoom here, as the hybrid surface does.
        let last = '';
        const off = renderer.on('viewportChange', ({ zoom }) => {
            const band = zoom < 0.3 ? 'dot' : zoom < 0.45 ? 'glyph' : 'card';
            if (band !== last) {
                last = band;
                callback(band);
            }
        });
        return () => off();
    },
};

const fit = (): void => {
    renderer.fit(undefined, { padding: 16, minScale: 0.05 });
};

type MultiTerminal = {
    readonly key: string;
    readonly scene: string;
    readonly columns: number;
    readonly rows: number;
    readonly scale: number;
    readonly offset: readonly [number, number];
};

/** Four terminals, four shapes, four scales, wired into the shared graph below. */
const MULTI_TERMINALS: readonly MultiTerminal[] = [
    { key: 'console', scene: 'console', columns: 76, rows: 24, scale: 1, offset: [-560, 210] },
    { key: 'markdown', scene: 'markdown', columns: 40, rows: 30, scale: 0.85, offset: [150, 330] },
    { key: 'logs', scene: 'logs', columns: 84, rows: 14, scale: 1.15, offset: [-500, -300] },
    { key: 'game', scene: 'game', columns: 52, rows: 18, scale: 1.4, offset: [330, -140] },
];

const GRAPH_NODES: RenderModel['nodes'] = [
    {
        id: 'hub',
        kind: 'hub',
        label: 'pi-core',
        position: [70, 60, 0],
        size: [34, 34, 1],
        shape: 'dot',
        status: 'running',
        interactive: true,
    },
    {
        id: 'agent',
        kind: 'agent',
        label: 'agent',
        position: [-660, 60, 0],
        size: [30, 30, 1],
        shape: 'dot',
        status: 'success',
        interactive: true,
    },
    {
        id: 'memory',
        kind: 'store',
        label: 'memory',
        position: [580, 380, 0],
        size: [28, 28, 1],
        shape: 'dot',
        status: 'neutral',
        interactive: true,
    },
    {
        id: 'tools',
        kind: 'tools',
        label: 'tools',
        position: [1150, -60, 0],
        size: [30, 30, 1],
        shape: 'dot',
        status: 'warning',
        interactive: true,
    },
    {
        id: 'session',
        kind: 'store',
        label: 'session',
        position: [-300, -620, 0],
        size: [28, 28, 1],
        shape: 'dot',
        status: 'pending',
        interactive: true,
    },
];
const GRAPH_EDGES: RenderModel['edges'] = [
    {
        id: 'g-agent-console',
        source: 'agent',
        target: 'console:12',
        kind: 'orders',
        label: 'drives',
        directed: true,
    },
    {
        id: 'g-console-hub',
        source: 'console:12',
        target: 'hub',
        kind: 'orders',
        label: 'attach',
        directed: true,
    },
    {
        id: 'g-hub-markdown',
        source: 'hub',
        target: 'markdown:15',
        kind: 'orders',
        label: 'publish',
        directed: true,
    },
    { id: 'g-hub-game', source: 'hub', target: 'game:9', kind: 'orders', directed: true },
    {
        id: 'g-logs-console',
        source: 'logs:7',
        target: 'console:20',
        kind: 'orders',
        label: 'feeds',
        directed: true,
    },
    {
        id: 'g-hub-logs',
        source: 'hub',
        target: 'logs:7',
        kind: 'orders',
        label: 'tails',
        directed: true,
    },
    {
        id: 'g-markdown-memory',
        source: 'markdown:15',
        target: 'memory',
        kind: 'orders',
        directed: true,
    },
    {
        id: 'g-game-tools',
        source: 'game:9',
        target: 'tools',
        kind: 'orders',
        label: 'plays',
        directed: true,
    },
    { id: 'g-session-logs', source: 'session', target: 'logs:7', kind: 'orders', directed: true },
];

/** Terminals added at runtime in multi mode, in mount order beyond the base four. */
const EXTRA_TERMINALS: readonly MultiTerminal[] = [
    { key: 'prompts', scene: 'prompts', columns: 56, rows: 22, scale: 1, offset: [-560, -760] },
    { key: 'data', scene: 'data', columns: 64, rows: 24, scale: 0.9, offset: [330, -700] },
    { key: 'graphics', scene: 'graphics', columns: 72, rows: 20, scale: 1.15, offset: [-560, 640] },
    { key: 'motion', scene: 'motion', columns: 56, rows: 20, scale: 0.9, offset: [700, 240] },
    { key: 'image', scene: 'image', columns: 64, rows: 24, scale: 1, offset: [-560, -1250] },
];
const multiDefs: MultiTerminal[] = [];
const extraEdges: Array<NonNullable<RenderModel['edges']>[number]> = [];

const toSpaceTerminal = (terminal: MultiTerminal) => ({
    key: terminal.key,
    app: TUI_SCENES.find((scene) => scene.id === terminal.scene)!.create(
        terminal.columns,
        terminal.rows,
        tuiTheme(),
    ),
    offset: terminal.offset,
    grid: gridFor(terminal.scale),
    snapshot: { idPrefix: terminal.key },
    imageUrl: (image: { width: number; height: number; rgba: Uint8Array }) =>
        rgbaDataUrl(image.width, image.height, image.rgba),
    matches: matchesFor,
});

/** Find state: query text plus the match ranges the bridge marks in rows. */
const findState = { query: '' };
let findIndex = -1;

const matchesFor = (
    snapshot: TerminalTuiSnapshot,
): ReadonlyMap<string, readonly (readonly [number, number])[]> => {
    if (!findState.query) return new Map();
    const starts = new Map<string, number>();
    let base = 0;
    for (const line of snapshot.lines) {
        starts.set(line.id, base);
        base += line.text.length + 1;
    }
    const grouped = new Map<string, [number, number][]>();
    for (const span of terminalSearch(snapshot.lines, findState.query)) {
        const start = starts.get(span.lineID);
        if (start === undefined) continue;
        const list = grouped.get(span.lineID) ?? [];
        list.push([span.start - start, span.end - start]);
        grouped.set(span.lineID, list);
    }
    return grouped;
};

/** Recently-changed rows per terminal, aged out after ~1.2s of quiet. */
const changeHistory = new Map<
    string,
    { readonly at: number; readonly lines: readonly { readonly text: string }[] }
>();
const changedRowsFor = (snapshot: TerminalTuiSnapshot): ReadonlySet<number> => {
    const key = snapshot.lines[0]?.id.split(':').at(0) ?? 'tui';
    const now = Date.now();
    const prev = changeHistory.get(key);
    const changed = new Set<number>();
    if (prev)
        for (const row of snapshot.rows)
            if (prev.lines[row.y]?.text !== row.text) changed.add(row.y);
    if (!prev || now - prev.at > 1200) changeHistory.set(key, { at: now, lines: snapshot.lines });
    return changed;
};

let lodEnabled = false;

const activeController = (): TerminalTuiController | undefined =>
    multiMode ? space?.controller(space.active()) : controller;

const refreshFind = (step = 0): void => {
    const target = activeController();
    if (!target) return;
    const spans = findState.query ? terminalSearch(target.snapshot().lines, findState.query) : [];
    findIndex = spans.length ? (findIndex + step + spans.length) % spans.length : -1;
    if (findIndex < 0) findIndex = spans.length ? 0 : -1;
    el('find-count').textContent = spans.length ? `${findIndex + 1}/${spans.length}` : '0 matches';
    const span = spans[findIndex];
    if (span) {
        target.focusLine(span.lineID);
        el('a11y-live').textContent = `match ${findIndex + 1} of ${spans.length}`;
    }
    target.refresh();
};

/** Edges implied by terminal content: rows naming a graph node link to it. */
const dynamicEdges = (): NonNullable<RenderModel['edges']> => {
    if (!space) return [];
    const edges: Array<NonNullable<RenderModel['edges']>[number]> = [];
    for (const def of multiDefs) {
        const snap = space.snapshot(def.key);
        if (!snap) continue;
        for (const term of ['hub', 'agent', 'memory', 'tools', 'session']) {
            const row = snap.rows.find((candidate) => candidate.text.toLowerCase().includes(term));
            if (row)
                edges.push({
                    id: `x-${def.key}-${term}`,
                    source: `${def.key}:${row.y}`,
                    target: term,
                    kind: 'orders',
                    label: term,
                    directed: true,
                });
        }
    }
    return edges;
};

const fitTerminal = (key: string): void => {
    const snap = space?.snapshot(key);
    const first = snap?.lines[0]?.id;
    const last = snap?.lines.at(-1)?.id;
    if (first && last) renderer.fit([first, last], { padding: 24, minScale: 0.05 });
};

const startMulti = (): void => {
    multiMode = true;
    multiDefs.length = 0;
    multiDefs.push(...MULTI_TERMINALS);
    extraEdges.length = 0;
    space = mountTerminalTuiSpace<RenderModel>(multiDefs.map(toSpaceTerminal), pageSink, {
        shared: {
            windowConfig: { size: 200 },
            matches: matchesFor,
            changedRows: changedRowsFor,
            lod: lodEnabled,
        },
        project: (specs) => {
            const models = specs.map((spec, index) =>
                toRenderModel(spec, {
                    offset: multiDefs[index]!.offset,
                    prefix: multiDefs[index]!.key,
                    scale: multiDefs[index]!.scale,
                }),
            );
            return {
                nodes: [...models.flatMap((model) => model.nodes), ...GRAPH_NODES],
                edges: [
                    ...models.flatMap((model) => model.edges),
                    ...GRAPH_EDGES,
                    ...extraEdges,
                    ...dynamicEdges(),
                ],
            };
        },
        onFocus: (key) => {
            controller = space?.controller(key);
            setFocused(true);
            status(`focused: ${key} — Tab cycles its parts, Esc releases`);
            if (el<HTMLInputElement>('follow').checked) fitTerminal(key);
        },
    });
    controller = space.controller('console');
    el('scene-hint').textContent =
        'Four terminals, four shapes, four scales, one space — click a terminal to focus it; the graph nodes wire them together.';
    syncMultiButtons();
    fit();
};

let pendingScene = TUI_SCENES[0]!.id;
const startScene = (id: string, keepApp = false): void => {
    pendingScene = id;
    if (!mounted) return;
    if (multiMode) {
        space?.destroy();
        space = undefined;
        multiMode = false;
    } else controller?.destroy();
    controller = undefined;
    lastAnnounced = undefined;
    if (id === 'multi') {
        startMulti();
        return;
    }
    const scene = TUI_SCENES.find((candidate) => candidate.id === id) ?? TUI_SCENES[0]!;
    const [columns, rows] = shapeOf(el<HTMLSelectElement>('shape').value);
    if (!keepApp || !app) app = scene.create(columns, rows, tuiTheme());
    else app.resize(columns, rows);
    el('scene-hint').textContent = scene.hint;
    controller = mountTerminalTui(
        app,
        {
            ...pageSink,
            render: (spec: GraphSpec) =>
                renderer.setModel(toRenderModel(spec, { scale: currentScale })),
        },
        {
            grid: gridFor(currentScale),
            windowConfig: { size: 200 },
            imageUrl: (image) => rgbaDataUrl(image.width, image.height, image.rgba),
            matches: matchesFor,
            changedRows: changedRowsFor,
            lod: lodEnabled,
            onReveal: () => setFocused(true),
        },
    );
    syncMultiButtons();
    fit();
};

for (const scene of TUI_SCENES) {
    const option = document.createElement('option');
    option.value = scene.id;
    option.textContent = scene.label;
    el<HTMLSelectElement>('scene').append(option);
}
{
    const option = document.createElement('option');
    option.value = 'multi';
    option.textContent = 'Multi-terminal space';
    el<HTMLSelectElement>('scene').append(option);
}
el<HTMLSelectElement>('scene').addEventListener('change', (event) =>
    startScene((event.target as HTMLSelectElement).value),
);
el('scene-hint').textContent = TUI_SCENES[0]!.hint;
applyThemeVars();

void renderer
    .mount(el('graph'), { theme: THEME, projection: '2d' })
    .then(() => {
        mounted = true;
        startScene(pendingScene);
    })
    .catch((error: unknown) => status(`mount failed: ${String(error)}`));

el<HTMLButtonElement>('focus-toggle').addEventListener('click', () => setFocused(!tuiFocused));
el<HTMLButtonElement>('fit').addEventListener('click', fit);
el<HTMLSelectElement>('shape').addEventListener('change', (event) => {
    const [columns, rows] = shapeOf((event.target as HTMLSelectElement).value);
    if (multiMode) space?.resize('console', columns, rows);
    else controller?.resize(columns, rows);
    fit();
});
el<HTMLSelectElement>('font').addEventListener('change', (event) => {
    currentScale = Number((event.target as HTMLSelectElement).value) || 1;
    if (multiMode) {
        status('multi space: each terminal keeps its own scale');
        return;
    }
    startScene(pendingScene, true);
});
el<HTMLInputElement>('lod').addEventListener('change', (event) => {
    lodEnabled = (event.target as HTMLInputElement).checked;
    startScene(pendingScene, true);
});
el<HTMLSelectElement>('theme').addEventListener('change', (event) => {
    themeMode = (event.target as HTMLSelectElement).value === 'light' ? 'light' : 'dark';
    renderer.setTheme(themeMode === 'light' ? LIGHT_THEME : THEME);
    applyThemeVars();
    startScene(pendingScene);
});

const syncMultiButtons = (): void => {
    el<HTMLButtonElement>('add-terminal').hidden = !multiMode;
    el<HTMLButtonElement>('remove-terminal').hidden = !multiMode;
};
el<HTMLButtonElement>('add-terminal').addEventListener('click', () => {
    if (!space) return;
    const next = EXTRA_TERMINALS.find((terminal) => !space!.controller(terminal.key));
    if (!next) {
        status('all gallery terminals are already in the space');
        return;
    }
    multiDefs.push(next);
    if (space.addTerminal(toSpaceTerminal(next))) {
        extraEdges.push({
            id: `g-hub-${next.key}`,
            source: 'hub',
            target: `${next.key}:${Math.floor(next.rows / 2)}`,
            kind: 'orders',
            label: 'attach',
            directed: true,
        });
        space.focusTerminal(next.key);
        controller = space.controller(next.key);
        status(`added ${next.key} — click it to focus`);
        fit();
    }
});
el<HTMLButtonElement>('remove-terminal').addEventListener('click', () => {
    if (!space) return;
    const key = multiDefs.at(-1)!.key;
    if (MULTI_TERMINALS.some((terminal) => terminal.key === key)) {
        status('base terminals stay; add one to remove one');
        return;
    }
    multiDefs.splice(
        multiDefs.findIndex((candidate) => candidate.key === key),
        1,
    );
    extraEdges.splice(
        extraEdges.findIndex((edge) => edge.id === `g-hub-${key}`),
        1,
    );
    if (space.removeTerminal(key)) {
        controller = space.controller(space.active());
        status(`removed ${key}`);
        fit();
    }
});

const findInput = el<HTMLInputElement>('find-input');
el<HTMLButtonElement>('find-toggle').addEventListener('click', () => {
    el('find-bar').hidden = false;
    findInput.focus();
    findInput.select();
});
findInput.addEventListener('input', () => {
    findState.query = findInput.value;
    findIndex = -1;
    refreshFind();
});
findInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        refreshFind(event.shiftKey ? -1 : 1);
        event.preventDefault();
    } else if (event.key === 'Escape') {
        el('find-bar').hidden = true;
        findInput.blur();
    }
});
document.addEventListener(
    'keydown',
    (event) => {
        if (event.ctrlKey && event.key.toLowerCase() === 'f' && event.target !== findInput) {
            el('find-bar').hidden = false;
            findInput.focus();
            findInput.select();
            event.preventDefault();
        }
    },
    true,
);

const inFindBar = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement && !!target.closest('#find-bar');

document.addEventListener(
    'keydown',
    (event) => {
        if (inFindBar(event.target)) return;
        if (!tuiFocused || !controller) return;
        if (event.key === 'Escape') {
            setFocused(false);
            event.preventDefault();
            return;
        }
        // Broadcast: nearby terminals (by world offset) receive the same keys.
        const activeSpace =
            multiMode && el<HTMLInputElement>('broadcast').checked ? space : undefined;
        const targets = activeSpace
            ? multiDefs
                  .filter((def) => {
                      const activeDef = multiDefs.find(
                          (candidate) => candidate.key === activeSpace.active(),
                      );
                      if (!activeDef) return def.key === activeSpace.active();
                      const dx = def.offset[0] - activeDef.offset[0];
                      const dy = def.offset[1] - activeDef.offset[1];
                      return Math.hypot(dx, dy) <= 700;
                  })
                  .map((def) => activeSpace.controller(def.key))
                  .filter((target): target is TerminalTuiController => target !== undefined)
            : [controller];
        let handled = false;
        for (const target of targets) handled = target.key(event) || handled;
        if (handled) event.preventDefault();
    },
    true,
);
document.addEventListener('keyup', (event) => {
    if (inFindBar(event.target) || !tuiFocused) return;
    if (multiMode && el<HTMLInputElement>('broadcast').checked && space) {
        for (const terminal of space.terminals.values()) terminal.keyup(event);
        return;
    }
    controller?.keyup(event);
});
document.addEventListener('paste', (event) => {
    if (inFindBar(event.target)) return;
    if (!tuiFocused || !controller) return;
    const text = event.clipboardData?.getData('text');
    if (text) {
        controller.input(terminalTuiPaste(text));
        event.preventDefault();
    }
});

/** The grid cell under a pointer event, resolved through the card's node id. */
const cellAtPointer = (event: PointerEvent | WheelEvent) => {
    const row = (event.target as HTMLElement | null)?.closest<HTMLElement>('.tg-tui-row');
    const holder = row?.closest<HTMLElement>('[data-node-id]');
    const nodeID = holder?.dataset.nodeId ?? '';
    const cut = nodeID.lastIndexOf(':');
    const prefix = cut > 0 ? nodeID.slice(0, cut) : '';
    const y = Number(nodeID.slice(cut + 1));
    const target = multiMode
        ? space?.controller(prefix)
        : prefix === 'tui'
          ? controller
          : undefined;
    if (!row || !target || !Number.isInteger(y)) return undefined;
    const rect = row.getBoundingClientRect();
    if (!rect.width) return undefined;
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * target.snapshot().columns);
    if (multiMode) {
        space?.focusTerminal(prefix);
        controller = target;
    }
    setFocused(true);
    return { x, y, target };
};

let dragging = false;
el('graph').addEventListener(
    'pointerdown',
    (event) => {
        const cell = cellAtPointer(event as PointerEvent);
        if (!cell) return;
        dragging = true;
        cell.target.mouseDown(cell.x, cell.y, 'left');
        event.preventDefault();
        event.stopPropagation();
    },
    true,
);
window.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const cell = cellAtPointer(event);
    if (cell) cell.target.mouseMove(cell.x, cell.y, 'left');
});
window.addEventListener('pointerup', (event) => {
    if (!dragging) return;
    dragging = false;
    const cell = cellAtPointer(event);
    if (cell) cell.target.mouseUp(cell.x, cell.y, 'left');
});
el('graph').addEventListener(
    'wheel',
    (event) => {
        if (!tuiFocused) return;
        const cell = cellAtPointer(event as WheelEvent);
        if (!cell) return;
        cell.target.wheelCell(cell.x, cell.y, (event as WheelEvent).deltaY > 0 ? 'down' : 'up');
        event.preventDefault();
        event.stopPropagation();
    },
    { capture: true, passive: false },
);

/** Animation/game clock; unchanged screens skip projection inside the bridge. */
let tickCount = 0;
setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    tickCount++;
    // Periodically re-project so aged-out change highlights clear.
    if (tickCount % 10 === 0) activeController()?.refreshFromApp(true);
    const terminals = multiMode
        ? [...(space?.terminals.values() ?? [])]
        : controller
          ? [controller]
          : [];
    for (const terminal of terminals) {
        terminal.advance(50);
        for (const text of terminal.copied()) {
            navigator.clipboard?.writeText(text).catch(() => undefined);
            status(`copied: ${text.slice(0, 48)}`);
        }
    }
    const active = multiMode ? space?.controller(space.active()) : controller;
    if (active) {
        const lines = active.snapshot().lines;
        if (lastAnnounced) {
            // Scrolling shifts every line; the newest change is the last differing one.
            let changed: string | undefined;
            lines.forEach((line, index) => {
                if (lastAnnounced?.[index]?.text !== line.text && line.text.trim())
                    changed = line.text.trim();
            });
            if (changed) el('a11y-live').textContent = changed.slice(0, 140);
        }
        lastAnnounced = lines;
    }
}, 50);

Object.defineProperty(window, '__piTui', { get: () => controller, configurable: true });
Object.defineProperty(window, '__piTuiRenderer', { value: renderer, configurable: true });
Object.defineProperty(window, '__piTuiScene', {
    get: () => el<HTMLSelectElement>('scene').value,
    configurable: true,
});
Object.defineProperty(window, '__piTuiMulti', {
    value: {
        ids: () => (space ? [...space.terminals.keys()] : []),
        graphIds: () => GRAPH_NODES.map((node) => node.id),
        edgeCount: () => GRAPH_EDGES.length,
        dynamicEdges: () => dynamicEdges().map((edge) => edge.id),
        active: () => space?.active() ?? '',
        text: (key: string) =>
            (space?.snapshot(key)?.lines ?? []).map((line) => line.text).join('\n'),
    },
    configurable: true,
});
renderer.on('nodeClick', ({ id }) => {
    if (!id.includes(':')) status(`selected: ${id}`);
});
