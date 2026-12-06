import {
    addEdge,
    addNode,
    foldKernelOps,
    Kernel,
    type JsonValue,
    type KernelOp,
} from '@spacegraphjs/kernel';
import {
    DEFAULT_THEME,
    type RenderEdge,
    type RenderModel,
    type RenderNode,
} from '@spacegraphjs/renderer';
import { defaultTokens, themeFromDesignTokens, type DesignTokens } from '@spacegraphjs/shared/tokens';
import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { demuxOp } from 'pi-kit';
import {
    terminalChapters,
    terminalLineHTML,
    terminalPalette,
    type TerminalLine,
} from 'spacegraphjs/terminal';
import { localFeed } from './data/local-feed';
import { SCENARIOS, scenarioByID } from './data/scenarios';
import { forkOps } from './data/translator';

const TRANSCRIPT_KINDS = new Set(['message', 'state', 'action', 'boundary']);
const EXPANDED_KEY = 'pi-repl:expanded-lines';
const STATE_KEY = 'pi-repl:state-v1';
const HISTORY_KEY = 'pi-repl:prompt-history';

type Tab = { readonly id: string; label?: string; ops: KernelOp[]; kernel: Kernel };
type SavedTab = { readonly id: string; readonly ops: KernelOp[] };

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): string =>
    typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
const dataOf = (node: Kernel['nodes'][number]): Readonly<Record<string, unknown>> =>
    (node.data ?? {}) as Readonly<Record<string, unknown>>;
const scalar = (value: unknown): string => str(value) || num(value);
const esc = (value: string): string =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const params = new URLSearchParams(location.search);
const serverMode = params.get('server') === '1';
const glyphs = terminalPalette('classic').glyphs;

const loadJSON = <T>(key: string, fallback: T): T => {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
        return parsed === null ? fallback : (parsed as T);
    } catch {
        return fallback;
    }
};
const saveJSON = (key: string, value: unknown): void => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Persistence is a convenience; the session still works without it.
    }
};

const expandedLines = new Set<string>(loadJSON<string[]>(EXPANDED_KEY, []));
const promptHistory: string[] = loadJSON<string[]>(HISTORY_KEY, []).filter(
    (entry) => typeof entry === 'string',
);
let histPtr = promptHistory.length;
let histDraft = '';

const tabs = new Map<string, Tab>();
let activeID = '';
let selectedID: string | undefined;
let lensOpen = params.get('lens') === '1';
let seq: number | undefined;
let findQuery = '';
let findCurrentID: string | undefined;
let pendingPrompt = false;

type PermMode = 'build' | 'plan' | 'readonly';
const permMode = (): PermMode =>
    (el<HTMLSelectElement>('perm-mode').value as PermMode) || 'build';
const guard = (action: string, planAllowed = false): boolean => {
    const mode = permMode();
    if (mode === 'readonly') {
        setStatus(`Read-only mode — ${action} is disabled`);
        return false;
    }
    if (mode === 'plan' && !planAllowed) {
        setStatus(`Plan mode — ${action} disabled until you switch to Build`);
        return false;
    }
    return true;
};
let healthWindow: number | undefined;
let redoStack: KernelOp[][] = [];

type Checkpoint = {
    readonly id: string;
    readonly label: string;
    readonly tabId: string;
    readonly seq: number;
    readonly at: number;
};
const checkpoints: Checkpoint[] = loadJSON<Checkpoint[]>('pi-repl:checkpoints-v1', []);
const saveCheckpoints = (): void => saveJSON('pi-repl:checkpoints-v1', checkpoints);

type ServerSession = {
    readonly id: string;
    readonly name?: string;
    readonly preview?: string;
    readonly recap?: string;
    readonly messages?: number;
    readonly updatedAt?: number;
};
let serverSessions: ServerSession[] = [];

const refold = (tab: Tab): void => {
    tab.kernel = foldKernelOps(tab.ops);
};
const ensureTab = (id: string, label?: string): Tab => {
    const existing = tabs.get(id);
    if (existing) {
        if (label && !existing.label) existing.label = label;
        return existing;
    }
    const tab: Tab = { id, label, ops: [], kernel: new Kernel() };
    tabs.set(id, tab);
    return tab;
};
const active = (): Tab => tabs.get(activeID) ?? ensureTab(activeID || '1');

/** The kernel at the time-travel point: fold only the first `seq` committed ops. */
const viewKernel = (tab: Tab): Kernel =>
    seq === undefined || seq >= tab.ops.length ? tab.kernel : foldKernelOps(tab.ops.slice(0, seq));

const persistState = (): void => {
    if (serverMode) return;
    saveJSON(STATE_KEY, {
        scenarioID: params.get('shot') ?? 'basic-turn',
        tabs: [...tabs.values()].map((tab) => ({ id: tab.id, ops: tab.ops })),
        activeID,
    });
};

const transcriptLines = (kernel: Kernel): Kernel['nodes'] => {
    const lines = kernel.nodes.filter((node) => TRANSCRIPT_KINDS.has(node.kind));
    const next = new Map<string, string>();
    for (const edge of kernel.edges)
        if (edge.kind === 'orders' && !next.has(edge.source)) next.set(edge.source, edge.target);
    const byID = new Map(lines.map((node) => [node.id, node] as const));
    const head = kernel.nodes.find((node) => node.kind === 'conversation');
    const ordered: Array<Kernel['nodes'][number]> = [];
    const seen = new Set<string>();
    let cursor = head ? next.get(head.id) : undefined;
    while (cursor && byID.has(cursor) && !seen.has(cursor)) {
        ordered.push(byID.get(cursor)!);
        seen.add(cursor);
        cursor = next.get(cursor);
    }
    for (const line of lines) if (!seen.has(line.id)) ordered.push(line);
    return ordered;
};

const toLine = (node: Kernel['nodes'][number]): TerminalLine => {
    const data = dataOf(node);
    return {
        id: node.id,
        kind: node.kind,
        status: str(data['status']) || 'complete',
        label: node.label ?? node.id,
        text: str(data['text']) || node.label || node.id,
        role: str(data['role']) || undefined,
    };
};

const attachedOf = (kernel: Kernel, id: string): Kernel['nodes'] => {
    const byID = new Map(kernel.nodes.map((node) => [node.id, node] as const));
    const out: Array<Kernel['nodes'][number]> = [];
    const seen = new Set<string>([id]);
    for (const edge of kernel.edges) {
        const otherID =
            edge.source === id ? edge.target : edge.target === id ? edge.source : undefined;
        if (!otherID || seen.has(otherID)) continue;
        const other = byID.get(otherID);
        if (!other || other.kind === 'conversation' || other.kind === 'run') continue;
        if (edge.kind === 'orders' && other.kind !== 'action') continue;
        seen.add(otherID);
        out.push(other);
    }
    return out;
};

const factsHTML = (kernel: Kernel, node: Kernel['nodes'][number]): string => {
    const data = dataOf(node);
    const rows: Array<readonly [string, string]> = [
        ['id', node.id],
        ['kind', node.kind],
        ...Object.entries(data)
            .filter(([key]) => key !== 'text')
            .map(([key, value]) => [key, scalar(value)] as const)
            .filter((row) => Boolean(row[1])),
    ];
    const links = kernel.edges
        .filter((edge) => edge.source === node.id || edge.target === node.id)
        .map((edge) => (edge.source === node.id ? `→ ${edge.target}` : `← ${edge.source}`));
    return `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}${
        links.length ? `<dt>links</dt><dd>${links.map(esc).join('<br>')}</dd>` : ''
    }</dl>`;
};

const setStatus = (message: string): void => {
    el('status').textContent = message;
};

const syncURL = (): void => {
    const next = new URLSearchParams(params);
    next.set('tab', activeID);
    if (selectedID) next.set('line', selectedID);
    else next.delete('line');
    if (lensOpen) next.set('lens', '1');
    else next.delete('lens');
    if (seq !== undefined) next.set('seq', String(seq));
    else next.delete('seq');
    try {
        history.replaceState(null, '', `?${next.toString()}`);
    } catch {
        // Non-fatal in restricted frames.
    }
};

const findMatches = (kernel: Kernel): string[] => {
    if (!findQuery) return [];
    const needle = findQuery.toLowerCase();
    return transcriptLines(kernel)
        .filter((node) => toLine(node).text.toLowerCase().includes(needle))
        .map((node) => node.id);
};

const highlightFind = (kernel: Kernel): void => {
    const count = el('find-count');
    if (!findQuery) {
        count.textContent = '';
        return;
    }
    const matches = findMatches(kernel);
    const index = matches.indexOf(findCurrentID ?? '');
    count.textContent = matches.length
        ? `${index + 1 || 1} of ${matches.length} matches`
        : 'no matches';
    const needle = findQuery.toLowerCase();
    for (const lineEl of document.querySelectorAll<HTMLElement>('#spine .line')) {
        const id = lineEl.dataset['nodeId'];
        if (!id || !matches.includes(id)) continue;
        const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
        const textNodes: Text[] = [];
        let current: Node | null;
        while ((current = walker.nextNode())) textNodes.push(current as Text);
        for (const textNode of textNodes) {
            const parent = textNode.parentElement;
            if (!parent || parent.closest('.fold-btn, .expansion')) continue;
            const whole = textNode.wholeText;
            const lower = whole.toLowerCase();
            if (!lower.includes(needle)) continue;
            const frag = document.createDocumentFragment();
            let cursor = 0;
            for (;;) {
                const at = lower.indexOf(needle, cursor);
                if (at < 0) {
                    frag.append(document.createTextNode(whole.slice(cursor)));
                    break;
                }
                if (at > cursor) frag.append(document.createTextNode(whole.slice(cursor, at)));
                const mark = document.createElement('mark');
                mark.className = `find-hit${id === findCurrentID ? ' current' : ''}`;
                mark.textContent = whole.slice(at, at + needle.length);
                frag.append(mark);
                cursor = at + needle.length;
            }
            textNode.replaceWith(frag);
        }
    }
};

const renderTabs = (): void => {
    el('tabs').replaceChildren(
        ...[...tabs.values()].map((tab) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = tab.label ?? `Conversation ${tab.id}`;
            button.setAttribute('aria-selected', String(tab.id === activeID));
            button.addEventListener('click', () => {
                activeID = tab.id;
                seq = undefined;
                selectedID = transcriptLines(tab.kernel).at(-1)?.id ?? selectedID;
                render();
            });
            return button;
        }),
    );
};

const renderTasks = (kernel: Kernel): void => {
    const sleeping = kernel.nodes.filter(
        (node) => node.kind === 'task' && str(dataOf(node)['status']) === 'sleeping',
    );
    const bar = el('tasks');
    bar.hidden = sleeping.length === 0;
    bar.replaceChildren(
        ...sleeping.map((task) => {
            const wrap = document.createElement('span');
            wrap.textContent = `${task.label ?? task.id} is sleeping`;
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'Approve';
            button.dataset['taskId'] = task.id;
            button.addEventListener('click', () => void approveTask(task));
            wrap.append(' ', button);
            return wrap;
        }),
    );
};

const renderSpine = (kernel: Kernel): void => {
    const tab = active();
    const slider = el<HTMLInputElement>('asof');
    slider.max = String(Math.max(1, tab.ops.length));
    slider.value = String(seq ?? tab.ops.length);
    el('asof-badge').textContent =
        seq === undefined ? 'present' : `op ${seq}/${tab.ops.length} (read-only)`;
    el('composer').dataset['readonly'] = String(seq !== undefined);

    const visible = transcriptLines(kernel);
    const spine = el('spine');
    if (!visible.length) {
        spine.replaceChildren();
        const p = document.createElement('p');
        p.className = 'empty';
        p.textContent = seq !== undefined ? 'Nothing committed yet at this point.' : 'New conversation — send a message below.';
        spine.append(p);
        highlightFind(kernel);
        return;
    }
    spine.replaceChildren(
        ...visible.map((node) => {
            const wrap = document.createElement('article');
            wrap.className = 'line';
            wrap.dataset['nodeId'] = node.id;
            wrap.dataset['kind'] = node.kind;
            const role = str(dataOf(node)['role']);
            if (role) wrap.dataset['role'] = role;
            wrap.setAttribute('aria-selected', String(node.id === selectedID));
            if (node.id === selectedID) wrap.dataset['selected'] = 'true';

            const attached = attachedOf(kernel, node.id);
            const head = document.createElement('div');
            if (attached.length > 0) {
                const fold = document.createElement('button');
                fold.type = 'button';
                fold.className = 'fold-btn';
                fold.dataset['foldTarget'] = node.id;
                fold.setAttribute('aria-label', 'Toggle attached facts');
                fold.textContent = expandedLines.has(node.id) ? '▾' : '▸';
                fold.addEventListener('click', (event) => {
                    event.stopPropagation();
                    toggleExpanded(node.id);
                });
                head.append(fold);
            }
            const span = document.createElement('span');
            span.innerHTML = terminalLineHTML(toLine(node), glyphs);
            head.append(span);
            wrap.append(head);

            if (expandedLines.has(node.id)) {
                const expansion = document.createElement('div');
                expansion.className = 'expansion';
                expansion.innerHTML = factsHTML(kernel, node);
                for (const other of attached) {
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = 'chip';
                    chip.dataset['nodeId'] = other.id;
                    chip.textContent = `${other.kind}: ${other.label ?? other.id}`;
                    chip.addEventListener('click', () => {
                        selectedID = other.id;
                        render();
                    });
                    expansion.append(chip);
                }
                wrap.append(expansion);
            }
            wrap.addEventListener('click', () => {
                selectedID = node.id;
                render();
            });
            return wrap;
        }),
    );
    highlightFind(kernel);
    const selectedEl = spine.querySelector<HTMLElement>('[data-selected="true"]');
    if (selectedEl) selectedEl.scrollIntoView({ block: 'nearest' });
    else spine.scrollTop = spine.scrollHeight;
};

const toggleExpanded = (id: string): void => {
    if (expandedLines.has(id)) expandedLines.delete(id);
    else expandedLines.add(id);
    saveJSON(EXPANDED_KEY, [...expandedLines]);
    render();
};

const LENS_TOKENS: DesignTokens = {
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
        edgeMuted: '#31363d',
        selection: '#7cc4ff',
        ring: '#7cc4ff',
        canvasText: '#c7cdd5',
    },
};
const LENS_THEME = themeFromDesignTokens(LENS_TOKENS, {
    defaults: { ...DEFAULT_THEME, fontSize: 13 },
});
let lensRenderer: SpaceGraphRenderer | undefined;
let lensMounting: Promise<void> | undefined;

const lensStatus = (node: Kernel['nodes'][number]): RenderNode['status'] => {
    const status = str(dataOf(node)['status']);
    return status === 'failed' || status === 'error'
        ? 'error'
        : ['pending', 'sleeping', 'waiting', 'running'].includes(status)
          ? 'warning'
          : status === 'complete' || status === 'terminal' || status === 'settled'
            ? 'success'
            : 'neutral';
};

let lensNodeIds: string[] = [];

const applyLensModel = (): void => {
    if (!lensRenderer || !lensOpen || !selectedID) return;
    const kernel = viewKernel(active());
    const target = kernel.nodes.find((node) => node.id === selectedID);
    if (!target) return;
    const directNeighbours = (id: string): Kernel['nodes'] => {
        const byID = new Map(kernel.nodes.map((node) => [node.id, node] as const));
        const out: Array<Kernel['nodes'][number]> = [];
        const seen = new Set<string>([id]);
        for (const edge of kernel.edges) {
            const otherID =
                edge.source === id ? edge.target : edge.target === id ? edge.source : undefined;
            if (!otherID || seen.has(otherID)) continue;
            const other = byID.get(otherID);
            if (!other || other.kind === 'conversation' || other.kind === 'run') continue;
            seen.add(otherID);
            out.push(other);
        }
        return out;
    };
    const hop1 = directNeighbours(target.id).slice(0, 12);
    const hop1IDs = new Set(hop1.map((node) => node.id));
    const hop2: Array<Kernel['nodes'][number]> = [];
    const seen2 = new Set<string>([target.id, ...hop1IDs]);
    for (const node of hop1) {
        for (const other of directNeighbours(node.id)) {
            if (seen2.has(other.id)) continue;
            seen2.add(other.id);
            hop2.push(other);
            if (hop2.length >= 12) break;
        }
        if (hop2.length >= 12) break;
    }
    const ring = (
        nodes: Kernel['nodes'],
        radius: number,
        size: [number, number, number],
        offset: number,
    ): RenderNode[] =>
        nodes.map((node, i) => {
            const angle = (i * 2 * Math.PI) / Math.max(1, nodes.length) - Math.PI / 2 + offset;
            return {
                id: node.id,
                kind: node.kind,
                label: node.label ?? node.id,
                position: [Math.cos(angle) * radius, Math.sin(angle) * radius, 0] as [
                    number,
                    number,
                    number,
                ],
                size,
                status: lensStatus(node),
                interactive: true,
            };
        });
    const nodes: RenderNode[] = [
        {
            id: target.id,
            kind: target.kind,
            label: target.label ?? target.id,
            position: [0, 0, 0],
            size: [148, 42, 1],
            status: lensStatus(target),
            interactive: true,
        },
        ...ring(hop1, 128, [128, 40, 1], 0),
        ...ring(hop2, 198, [102, 34, 1], Math.PI / Math.max(1, hop1.length)),
    ];
    lensNodeIds = nodes.map((node) => node.id);
    const member = new Set(lensNodeIds);
    const edges: RenderEdge[] = kernel.edges
        .filter((edge) => member.has(edge.source) && member.has(edge.target))
        .map((edge) => ({
            id: `lens:${edge.kind}:${edge.source}:${edge.target}`,
            source: edge.source,
            target: edge.target,
            kind: edge.kind,
            directed: true,
        }));
    lensRenderer.setModel({ nodes, edges } satisfies RenderModel);
    lensRenderer.fit(undefined, { padding: 10, minScale: 0.05 });
};

const ensureLensRenderer = (): Promise<void> => {
    if (!lensMounting) {
        lensRenderer = new SpaceGraphRenderer();
        const renderer = lensRenderer;
        lensMounting = renderer
            .mount(el('lens-canvas'), { theme: LENS_THEME, projection: '2d' })
            .then(() => {
                renderer.on('nodeClick', ({ id }) => {
                    selectedID = id;
                    render();
                });
            });
    }
    return lensMounting;
};

const renderLens = (kernel: Kernel): void => {
    const lens = el('lens');
    lens.hidden = !lensOpen || !selectedID;
    if (!lensOpen || !selectedID) return;
    if (!kernel.nodes.some((node) => node.id === selectedID)) return;
    lens.scrollIntoView({ block: 'nearest' });
    void ensureLensRenderer().then(applyLensModel).catch(() => undefined);
};

const renderChapters = (kernel: Kernel): void => {
    const bar = el('chapters');
    const chapters = terminalChapters(transcriptLines(kernel).map(toLine));
    bar.hidden = chapters.length < 2;
    if (bar.hidden) return;
    bar.replaceChildren(
        ...chapters.map((chapter) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = chapter.label;
            button.dataset['chapterFor'] = chapter.startID;
            button.addEventListener('click', () => {
                selectedID = chapter.startID;
                render();
            });
            return button;
        }),
    );
};

const renderDetail = (kernel: Kernel): void => {
    const node = kernel.nodes.find((candidate) => candidate.id === selectedID);
    const fork = el<HTMLButtonElement>('fork-button');
    if (!node) {
        el('detail').innerHTML = '<p class="hint">Select a line to inspect its committed facts.</p>';
        fork.hidden = true;
        el('copy-button').hidden = true;
        return;
    }
    el('detail').innerHTML = factsHTML(kernel, node);
    fork.hidden = !node.id.includes(':entry:');
    el('copy-button').hidden = false;
};

const renderStatusbar = (kernel: Kernel): void => {
    const byDoc = (doc: string) =>
        kernel.nodes.find((node) => str(dataOf(node)['doc']) === doc);
    const parse = (node: Kernel['nodes'][number] | undefined): Record<string, unknown> => {
        if (!node) return {};
        try {
            const parsed: unknown = JSON.parse(str(dataOf(node)['json']));
            return typeof parsed === 'object' && parsed !== null
                ? (parsed as Record<string, unknown>)
                : {};
        } catch {
            return {};
        }
    };
    const agent = parse(byDoc('pi.agent'));
    const model = (agent['model'] as Record<string, unknown> | undefined)?.['modelId'];
    const usageNode = byDoc('pi.usage');
    const tokens = usageNode
        ? scalar(dataOf(usageNode)['totalTokens']) || scalar(parse(usageNode)['totalTokens'])
        : '';
    const tasks = kernel.nodes.filter((node) => node.kind === 'task');
    const sleeping = tasks.filter((node) => str(dataOf(node)['status']) === 'sleeping').length;
    const mode = serverMode
        ? `server · ${el<HTMLSelectElement>('prompt-mode').value}`
        : 'offline fixture';
    el('statusbar').textContent =
        `model ${typeof model === 'string' ? model : '—'} · tokens ${tokens || '—'}` +
        `${healthWindow ? ` / ctx ${healthWindow}` : ''} · tasks ${sleeping}/${tasks.length} sleeping · ${mode}`;
};

const renderCheckpoints = (): void => {
    const wrap = el('checkpoints');
    if (!checkpoints.length) {
        wrap.innerHTML = '<p class="hint">None yet — Checkpoint or /checkpoint name.</p>';
        return;
    }
    wrap.replaceChildren(
        ...checkpoints.map((cp) => {
            const row = document.createElement('div');
            row.className = 'checkpoint-row';
            const label = document.createElement('button');
            label.type = 'button';
            label.className = 'chip label';
            label.textContent = cp.label;
            label.title = `Restore op ${cp.seq} in conversation ${cp.tabId}`;
            label.addEventListener('click', () => restoreCheckpoint(cp));
            const fork = document.createElement('button');
            fork.type = 'button';
            fork.className = 'chip';
            fork.textContent = 'Fork';
            fork.title = 'Fork a new conversation from this checkpoint';
            fork.addEventListener('click', () => void forkFromCheckpoint(cp));
            row.append(label, fork);
            return row;
        }),
    );
};

const renderContext = (kernel: Kernel): void => {
    const wrap = el('context-panel');
    const buckets = new Map<string, number>();
    const bucketOf = (node: Kernel['nodes'][number]): string =>
        node.kind === 'message'
            ? 'Messages'
            : node.kind === 'action'
              ? 'Tools'
              : node.kind === 'task'
                ? 'Tasks'
                : node.kind === 'config' || node.kind === 'state' || node.kind === 'boundary'
                  ? 'State & config'
                  : 'Other';
    for (const node of kernel.nodes) {
        const est = Math.ceil(toLine(node).text.length / 4);
        buckets.set(bucketOf(node), (buckets.get(bucketOf(node)) ?? 0) + est);
    }
    if (!buckets.size) {
        wrap.innerHTML = '<p class="hint">No committed facts yet.</p>';
        return;
    }
    const usageNode = kernel.nodes.find((node) => str(dataOf(node)['doc']) === 'pi.usage');
    const usageTokens = usageNode ? scalar(dataOf(usageNode)['totalTokens']) : '';
    const max = Math.max(1, ...buckets.values());
    const rows = [...buckets.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(
            ([name, n]) =>
                `<div class="ctx-row"><span>${esc(name)}</span><span class="bar"><span class="fill" style="width:${Math.round((n / max) * 100)}%"></span></span><span class="n">~${n} tok</span></div>`,
        )
        .join('');
    wrap.innerHTML = `${rows}<p class="hint">Estimated from committed text. ${
        usageTokens ? `Provider-reported usage: ${esc(usageTokens)} tokens.` : ''
    }${healthWindow ? ` Context budget: ${healthWindow}.` : ''}</p>`;
};

const renderTaskList = (kernel: Kernel): void => {
    const wrap = el('task-list');
    const tasks = kernel.nodes.filter((node) => node.kind === 'task');
    if (!tasks.length) {
        wrap.innerHTML = '<p class="hint">No tasks on this conversation.</p>';
        return;
    }
    wrap.replaceChildren(
        ...tasks.map((task) => {
            const status = str(dataOf(task)['status']) || 'unknown';
            const row = document.createElement('div');
            row.className = 'task-row';
            const label = document.createElement('button');
            label.type = 'button';
            label.className = 'chip label';
            label.textContent = task.label ?? task.id;
            label.addEventListener('click', () => {
                selectedID = task.id;
                render();
            });
            const st = document.createElement('span');
            st.className = 'st';
            st.textContent = status;
            row.append(label, st);
            if (status === 'sleeping') {
                const approve = document.createElement('button');
                approve.type = 'button';
                approve.className = 'chip';
                approve.textContent = 'Approve';
                approve.addEventListener('click', () => void approveTask(task));
                row.append(approve);
            }
            return row;
        }),
    );
};

const render = (): void => {
    const kernel = viewKernel(active());
    renderTabs();
    renderTasks(kernel);
    renderStatusbar(kernel);
    renderContext(kernel);
    renderTaskList(kernel);
    renderCheckpoints();
    renderChapters(kernel);
    renderSpine(kernel);
    renderDetail(kernel);
    renderLens(kernel);
    syncURL();
    persistState();
};

const postJSON = async <T>(path: string, body: object = {}): Promise<T> => {
    const response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${response.status} ${path}`);
    return (await response.json()) as T;
};

const approveTask = async (task: Kernel['nodes'][number]): Promise<void> => {
    if (!guard('Approve')) return;
    const tab = active();
    if (serverMode) {
        try {
            const result = await postJSON<{ status: string }>(
                `/api/conversations/${tab.id}/signal`,
                { key: 'approve', value: true },
            );
            setStatus(`Approval ${result.status}`);
        } catch (error) {
            setStatus(`Approve failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        return;
    }
    tab.ops.push(
        addNode(task.id, 'task', task.label ?? task.id, {
            ...(dataOf(task) as Record<string, JsonValue>),
            status: 'terminal',
            outcome: 'completed',
        }),
    );
    refold(tab);
    seq = undefined;
    render();
};

const moveSelection = (delta: number): void => {
    const lines = transcriptLines(viewKernel(active()));
    if (!lines.length) return;
    const index = lines.findIndex((node) => node.id === selectedID);
    const next = lines[Math.min(lines.length - 1, Math.max(0, (index < 0 ? 0 : index) + delta))];
    selectedID = next?.id;
    render();
};

const findStep = (delta: number): void => {
    const matches = findMatches(viewKernel(active()));
    if (!matches.length) return;
    const index = matches.indexOf(findCurrentID ?? '');
    findCurrentID = matches[(index + delta + matches.length) % matches.length];
    selectedID = findCurrentID;
    render();
};

const openFind = (): void => {
    el('find-bar').hidden = false;
    el<HTMLInputElement>('find-input').focus();
    el<HTMLInputElement>('find-input').select();
};

const submitOffline = (tab: Tab, text: string): void => {
    const n = (ordinals.get(tab.id) ?? 0) + 1;
    ordinals.set(tab.id, n);
    const userID = `d:${tab.id}:entry:local-${n}-user`;
    const answerID = `d:${tab.id}:entry:local-${n}-assistant`;
    const exact = /^Reply with exactly:\s*(.+)$/i.exec(text)?.[1];
    const answer = exact ?? `Local answer to: ${text.slice(0, 80)}`;
    const tail = transcriptLines(tab.kernel).at(-1)?.id;
    const ops: KernelOp[] = [
        addNode(userID, 'message', text, {
            runId: tab.id,
            role: 'user',
            text,
            status: 'complete',
            lane: 'message',
        }),
        addNode(answerID, 'message', answer, {
            runId: tab.id,
            role: 'assistant',
            text: answer,
            status: 'complete',
            lane: 'message',
        }),
    ];
    if (tail) ops.push(addEdge('orders', tail, userID));
    ops.push(addEdge('orders', userID, answerID));
    tab.ops.push(...ops);
    refold(tab);
    seq = undefined;
    selectedID = answerID;
    render();
};

const ordinals = new Map<string, number>();

el<HTMLSelectElement>('scenario').replaceChildren(
    ...SCENARIOS.filter((scenario) => scenario.tier === 'Core').map((scenario) => {
        const option = document.createElement('option');
        option.value = scenario.id;
        option.textContent = scenario.title;
        return option;
    }),
);
const initialScenario = params.get('shot') ?? 'basic-turn';
el<HTMLSelectElement>('scenario').value = scenarioByID(initialScenario)
    ? initialScenario
    : 'basic-turn';
el<HTMLSelectElement>('scenario').addEventListener('change', (event) => {
    location.search = `?shot=${(event.target as HTMLSelectElement).value}`;
});
el('scenario-wrap').hidden = serverMode;
el('reset-button').hidden = serverMode;
el('reset-button').addEventListener('click', () => {
    for (const key of [STATE_KEY, EXPANDED_KEY, HISTORY_KEY]) {
        try {
            localStorage.removeItem(key);
        } catch {
            // Ignore storage failures on reset.
        }
    }
    location.search = '?shot=basic-turn';
});
el('export-button').addEventListener('click', () => {
    const tab = active();
    const payload = JSON.stringify(
        { tab: tab.id, ops: tab.ops, nodes: tab.kernel.nodes, edges: tab.kernel.edges },
        null,
        2,
    );
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `pi-repl-conversation-${tab.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
});

el<HTMLSelectElement>('perm-mode').value = loadJSON<string>('pi-repl:perm-mode', 'build');
el<HTMLSelectElement>('perm-mode').addEventListener('change', (event) => {
    const mode = (event.target as HTMLSelectElement).value;
    saveJSON('pi-repl:perm-mode', mode);
    setStatus(`Permission mode: ${mode}`);
    renderStatusbar(viewKernel(active()));
});

el('new-tab').addEventListener('click', () => void newConversation());
const newConversation = async (): Promise<void> => {
    if (!guard('New conversation')) return;
    if (serverMode) {
        try {
            const created = await postJSON<{ id: string }>('/api/conversations');
            ensureTab(created.id);
            activeID = created.id;
            seq = undefined;
            selectedID = undefined;
            setStatus(`New conversation ${created.id}`);
            render();
        } catch (error) {
            setStatus(`New conversation failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        return;
    }
    const next = Math.max(0, ...[...tabs.keys()].map((id) => Number(id) || 0)) + 1;
    const tab = ensureTab(String(next));
    tab.ops.push(
        addNode(`d:${tab.id}:conversation`, 'conversation', `Conversation ${tab.id}`, {
            runId: tab.id,
            status: 'complete',
        }),
        addNode(`d:${tab.id}:run`, 'run', 'Conversation run', {
            runId: tab.id,
            status: 'active',
            lane: 'run',
        }),
    );
    refold(tab);
    activeID = tab.id;
    seq = undefined;
    selectedID = undefined;
    render();
    el<HTMLTextAreaElement>('prompt-input').focus();
};

el('fork-button').addEventListener('click', () => void forkSelected());
const forkAtEntry = async (
    parent: Tab,
    entryID: string,
    inheritedOps?: readonly KernelOp[],
): Promise<void> => {
    if (!guard('Fork')) return;
    if (serverMode) {
        try {
            const result = await postJSON<{ id: string; entryId: string }>(
                `/api/conversations/${parent.id}/fork`,
                { entryId: entryID },
            );
            ensureTab(result.id);
            activeID = result.id;
            seq = undefined;
            setStatus(`Forked conversation ${result.id} at ${entryID}`);
            render();
        } catch (error) {
            setStatus(`Fork failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        return;
    }
    const childID = String(Math.max(0, ...[...tabs.keys()].map((id) => Number(id) || 0)) + 1);
    const upto = parent.ops.findIndex(
        (op) => op.op === 'add-node' && op.node.id === `d:${parent.id}:entry:${entryID}`,
    );
    const inherited = inheritedOps ?? (upto >= 0 ? parent.ops.slice(0, upto + 1) : parent.ops);
    const ops = [...inherited, ...forkOps(parent.id, childID, entryID)];
    const child: Tab = { id: childID, ops, kernel: foldKernelOps(ops) };
    tabs.set(childID, child);
    activeID = childID;
    seq = undefined;
    selectedID = transcriptLines(child.kernel).at(-1)?.id;
    render();
};

const forkSelected = async (): Promise<void> => {
    if (!selectedID) return;
    const entryID = selectedID.split(':entry:')[1];
    if (!entryID) return;
    await forkAtEntry(active(), entryID);
};

const undoLastTurn = async (): Promise<void> => {
    if (!guard('Undo')) return;
    const tab = active();
    const lines = transcriptLines(tab.kernel);
    const lastUser = [...lines].reverse().find((node) => str(dataOf(node)['role']) === 'user');
    if (!lastUser) {
        setStatus('No user turn to undo');
        return;
    }
    if (serverMode) {
        const at = lines.findIndex((node) => node.id === lastUser.id);
        const prev = lines[at - 1];
        const prevEntry = prev?.id.split(':entry:')[1];
        if (!prevEntry) {
            setStatus('Nothing before the first turn to rewind to');
            return;
        }
        setStatus('Rewinding by fork — the original conversation is kept');
        await forkAtEntry(tab, prevEntry);
        return;
    }
    const idx = tab.ops.findIndex((op) => op.op === 'add-node' && op.node.id === lastUser.id);
    if (idx < 0) return;
    redoStack = [tab.ops.slice(idx)];
    const text = toLine(lastUser).text;
    tab.ops = tab.ops.slice(0, idx);
    refold(tab);
    seq = undefined;
    selectedID = transcriptLines(tab.kernel).at(-1)?.id;
    render();
    promptInput.value = text;
    promptInput.focus();
    setStatus('Undid last turn — prompt restored for editing');
};

const redoLastTurn = (): void => {
    if (!guard('Redo')) return;
    const segment = redoStack.pop();
    if (!segment) {
        setStatus('Nothing to redo');
        return;
    }
    const tab = active();
    tab.ops.push(...segment);
    refold(tab);
    seq = undefined;
    selectedID = transcriptLines(tab.kernel).at(-1)?.id;
    render();
};

const compact = (): void => {
    if (!guard('Compact')) return;
    if (serverMode) {
        setStatus('Compaction is not exposed by the server API yet');
        return;
    }
    const tab = active();
    const lines = transcriptLines(tab.kernel);
    const n = (ordinals.get(`${tab.id}:compact`) ?? 0) + 1;
    ordinals.set(`${tab.id}:compact`, n);
    const boundaryID = `d:${tab.id}:entry:compact-${n}`;
    const ops: KernelOp[] = [
        addNode(boundaryID, 'boundary', 'Compacted here', {
            runId: tab.id,
            role: 'system',
            text: `Compacted at ${new Date().toISOString()}`,
            status: 'complete',
            lane: 'boundary',
        }),
    ];
    const tail = lines.at(-1)?.id;
    if (tail) ops.push(addEdge('orders', tail, boundaryID));
    const head = lines[0]?.id;
    if (head) ops.push(addEdge('checkpoint', boundaryID, head));
    tab.ops.push(...ops);
    refold(tab);
    seq = undefined;
    selectedID = boundaryID;
    render();
    setStatus('Compacted — boundary committed to the spine');
};

const createCheckpoint = (label?: string): void => {
    if (!guard('Checkpoint', true)) return;
    const tab = active();
    const cp: Checkpoint = {
        id: `cp-${Date.now()}`,
        label: label?.trim() || `Checkpoint ${checkpoints.length + 1}`,
        tabId: tab.id,
        seq: tab.ops.length,
        at: Date.now(),
    };
    checkpoints.push(cp);
    saveCheckpoints();
    renderCheckpoints();
    setStatus(`Checkpoint saved: ${cp.label} (op ${cp.seq})`);
};

const restoreCheckpoint = (cp: Checkpoint): void => {
    if (!tabs.has(cp.tabId)) {
        setStatus(`Checkpoint's conversation ${cp.tabId} is not open`);
        return;
    }
    activeID = cp.tabId;
    const tab = active();
    seq = Math.min(cp.seq, tab.ops.length);
    selectedID = transcriptLines(viewKernel(tab)).at(-1)?.id;
    render();
};

const forkFromCheckpoint = async (cp: Checkpoint): Promise<void> => {
    const tab = tabs.get(cp.tabId);
    if (!tab) {
        setStatus(`Checkpoint's conversation ${cp.tabId} is not open`);
        return;
    }
    const atSeq = foldKernelOps(tab.ops.slice(0, cp.seq));
    const last = transcriptLines(atSeq).at(-1);
    const entryID = last?.id.split(':entry:')[1];
    if (!entryID) {
        setStatus('Checkpoint has no committed entry to fork from');
        return;
    }
    await forkAtEntry(tab, entryID, tab.ops.slice(0, cp.seq));
};

el('checkpoint-button').addEventListener('click', () => createCheckpoint());

el('lens-toggle').addEventListener('click', () => {
    lensOpen = !lensOpen;
    renderLens(viewKernel(active()));
});

el<HTMLInputElement>('asof').addEventListener('input', (event) => {
    const value = Number((event.target as HTMLInputElement).value);
    seq = value >= active().ops.length ? undefined : value;
    render();
});

el<HTMLInputElement>('find-input').addEventListener('input', (event) => {
    findQuery = (event.target as HTMLInputElement).value;
    findCurrentID = findMatches(viewKernel(active()))[0];
    if (findCurrentID) selectedID = findCurrentID;
    render();
});
el('find-next').addEventListener('click', () => findStep(1));
el('find-prev').addEventListener('click', () => findStep(-1));
el('find-close').addEventListener('click', () => {
    el('find-bar').hidden = true;
});

const promptInput = el<HTMLTextAreaElement>('prompt-input');

type MentionItem = { readonly token: string; readonly label: string };
let mentionIndex = 0;
const mentionItems = (): MentionItem[] => {
    const kernel = viewKernel(active());
    const items = new Map<string, MentionItem>();
    for (const node of kernel.nodes) {
        const doc = str(dataOf(node)['doc']);
        if (doc) items.set(`@${doc}`, { token: `@${doc}`, label: doc });
    }
    for (const line of transcriptLines(kernel)) {
        const tail = line.id.split(':entry:')[1] ?? line.id;
        items.set(`@line:${tail}`, {
            token: `@line:${tail}`,
            label: (line.label ?? line.id).slice(0, 44),
        });
    }
    return [...items.values()];
};
const mentionState = (): { start: number; query: string } | undefined => {
    const end = promptInput.selectionStart ?? promptInput.value.length;
    const match = /(?:^|\s)@(\S*)$/.exec(promptInput.value.slice(0, end));
    if (!match) return undefined;
    return {
        start: match.index + (match[0]!.startsWith(' ') ? 1 : 0),
        query: match[1]!,
    };
};
const mentionMatches = (): MentionItem[] => {
    const state = mentionState();
    if (!state) return [];
    const needle = state.query.toLowerCase();
    return mentionItems()
        .filter((item) => item.token.toLowerCase().includes(needle) || item.label.toLowerCase().includes(needle))
        .slice(0, 8);
};
const mentionOpen = (): boolean => !el('mention-menu').hidden;
const renderMentionMenu = (): void => {
    const menu = el('mention-menu');
    const matches = mentionMatches();
    if (!matches.length) {
        menu.hidden = true;
        return;
    }
    mentionIndex = Math.min(mentionIndex, matches.length - 1);
    menu.hidden = false;
    menu.replaceChildren(
        ...matches.map((item, i) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset['active'] = String(i === mentionIndex);
            button.innerHTML = `${esc(item.token)}<span class="cmd-desc">${esc(item.label)}</span>`;
            button.addEventListener('click', () => insertMention(item));
            return button;
        }),
    );
};
const insertMention = (item: MentionItem): void => {
    const state = mentionState();
    if (!state) return;
    const end = promptInput.selectionStart ?? promptInput.value.length;
    promptInput.value =
        promptInput.value.slice(0, state.start) + item.token + ' ' + promptInput.value.slice(end);
    const caret = state.start + item.token.length + 1;
    promptInput.focus();
    promptInput.setSelectionRange(caret, caret);
    el('mention-menu').hidden = true;
    mentionIndex = 0;
};

type SlashCommand = {
    readonly name: string;
    readonly desc: string;
    readonly run: (arg: string) => void | Promise<void>;
};
const computeRecap = (kernel: Kernel): string => {
    const lines = transcriptLines(kernel);
    const firstUser = lines.find((node) => str(dataOf(node)['role']) === 'user');
    const lastAnswer = [...lines]
        .reverse()
        .find((node) => str(dataOf(node)['role']) === 'assistant');
    const ask = firstUser ? toLine(firstUser).text : '';
    const answer = lastAnswer ? toLine(lastAnswer).text : '';
    if (!ask && !answer) return 'Nothing committed yet.';
    const trim = (value: string): string =>
        value.length > 72 ? `${value.slice(0, 72)}…` : value;
    return `Asked: ${trim(ask)} · Answered: ${trim(answer)}`;
};
const showRecap = (): void => {
    const server = serverSessions.find((session) => session.id === activeID);
    setStatus(server?.recap ?? computeRecap(viewKernel(active())));
};

const COMMANDS: readonly SlashCommand[] = [
    { name: 'new', desc: 'New conversation', run: () => void newConversation() },
    { name: 'fork', desc: 'Fork at the selected line', run: () => void forkSelected() },
    { name: 'undo', desc: 'Undo last turn (Shift+Z)', run: () => void undoLastTurn() },
    { name: 'redo', desc: 'Redo (Shift+Y)', run: () => redoLastTurn() },
    { name: 'checkpoint', desc: 'Save a named checkpoint', run: (arg) => createCheckpoint(arg) },
    { name: 'compact', desc: 'Commit a compaction boundary', run: () => compact() },
    { name: 'find', desc: 'Find in transcript (Ctrl+F)', run: () => openFind() },
    {
        name: 'lens',
        desc: 'Toggle graph lens (e)',
        run: () => {
            lensOpen = !lensOpen;
            renderLens(viewKernel(active()));
        },
    },
    { name: 'export', desc: 'Export conversation JSON', run: () => el('export-button').click() },
    { name: 'recap', desc: 'One-line recap of this conversation', run: () => showRecap() },
    { name: 'sessions', desc: 'Browse server sessions', run: () => void openSessions() },
    { name: 'help', desc: 'Shortcuts & commands', run: () => toggleHelp() },
    { name: 'reset', desc: 'Reset the offline demo', run: () => el('reset-button').click() },
];
let slashIndex = 0;
const slashMenuOpen = (): boolean => !el('slash-menu').hidden;
const slashMatches = (): SlashCommand[] => {
    const match = /^\/(\S*)$/.exec(promptInput.value);
    if (!match) return [];
    return COMMANDS.filter((command) => command.name.startsWith(match[1]!.toLowerCase()));
};
const renderSlashMenu = (): void => {
    const menu = el('slash-menu');
    const matches = slashMatches();
    if (!matches.length) {
        menu.hidden = true;
        return;
    }
    slashIndex = Math.min(slashIndex, matches.length - 1);
    menu.hidden = false;
    menu.replaceChildren(
        ...matches.map((command, i) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset['active'] = String(i === slashIndex);
            button.innerHTML = `/${esc(command.name)}<span class="cmd-desc">${esc(command.desc)}</span>`;
            button.addEventListener('click', () => runSlash(command, ''));
            return button;
        }),
    );
};
const hideSlashMenu = (): void => {
    el('slash-menu').hidden = true;
    slashIndex = 0;
};
const runSlash = (command: SlashCommand, arg: string): void => {
    hideSlashMenu();
    promptInput.value = '';
    void command.run(arg);
};
const toggleHelp = (): void => {
    const panel = el('help-panel');
    panel.hidden = !panel.hidden;
};

type PaletteAction = { readonly label: string; readonly run: () => void | Promise<void> };
let paletteIndex = 0;
const paletteActions = (): PaletteAction[] => [
    ...COMMANDS.map((c) => ({ label: `/${c.name} — ${c.desc}`, run: () => c.run('') })),
    { label: 'Focus prompt', run: () => promptInput.focus() },
    { label: 'Next line', run: () => moveSelection(1) },
    { label: 'Previous line', run: () => moveSelection(-1) },
    { label: 'New conversation', run: () => void newConversation() },
];
const paletteItems = (): PaletteAction[] => {
    const query = el<HTMLInputElement>('palette-input').value.toLowerCase();
    return paletteActions().filter((action) => action.label.toLowerCase().includes(query));
};
const closePalette = (): void => {
    el('palette').hidden = true;
};
const renderPalette = (): void => {
    const items = paletteItems();
    paletteIndex = Math.min(paletteIndex, Math.max(0, items.length - 1));
    el('palette-list').replaceChildren(
        ...items.map((action, i) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset['active'] = String(i === paletteIndex);
            button.textContent = action.label;
            button.addEventListener('click', () => {
                closePalette();
                void action.run();
            });
            return button;
        }),
    );
};
const openPalette = (): void => {
    el('palette').hidden = false;
    el<HTMLInputElement>('palette-input').value = '';
    paletteIndex = 0;
    renderPalette();
    el<HTMLInputElement>('palette-input').focus();
};
el<HTMLInputElement>('palette-input').addEventListener('input', () => {
    paletteIndex = 0;
    renderPalette();
});
el<HTMLInputElement>('palette-input').addEventListener('keydown', (event) => {
    const items = paletteItems();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        paletteIndex =
            (paletteIndex + (event.key === 'ArrowDown' ? 1 : -1) + items.length) %
            Math.max(1, items.length);
        renderPalette();
    } else if (event.key === 'Enter' && items[paletteIndex]) {
        event.preventDefault();
        closePalette();
        void items[paletteIndex]!.run();
    } else if (event.key === 'Escape') {
        event.preventDefault();
        closePalette();
    }
});

const renameSession = async (session: ServerSession): Promise<void> => {
    if (!guard('Rename session')) return;
    const name = prompt('Session name', session.name ?? '');
    if (!name?.trim()) return;
    try {
        await postJSON(`/api/conversations/${session.id}/name`, { name: name.trim() });
        const tab = tabs.get(session.id);
        if (tab) tab.label = name.trim();
        serverSessions = serverSessions.map((entry) =>
            entry.id === session.id ? { ...entry, name: name.trim() } : entry,
        );
        render();
        renderSessions();
    } catch (error) {
        setStatus(`Rename failed: ${error instanceof Error ? error.message : String(error)}`);
    }
};

const deleteSession = async (session: ServerSession): Promise<void> => {
    if (!guard('Delete session')) return;
    try {
        await fetch(`/api/conversations/${session.id}`, { method: 'DELETE' });
        tabs.delete(session.id);
        serverSessions = serverSessions.filter((entry) => entry.id !== session.id);
        if (activeID === session.id) {
            const next = tabs.keys().next().value as string | undefined;
            if (next) {
                activeID = next;
                seq = undefined;
                selectedID = transcriptLines(active().kernel).at(-1)?.id;
            } else {
                activeID = '';
                selectedID = undefined;
            }
        }
        setStatus(`Session ${session.id} deleted`);
        render();
        renderSessions();
    } catch (error) {
        setStatus(`Delete failed: ${error instanceof Error ? error.message : String(error)}`);
    }
};

const renderSessions = (): void => {
    const list = el('session-list');
    if (!serverSessions.length) {
        list.innerHTML = '<p class="hint">No server sessions yet.</p>';
        return;
    }
    list.replaceChildren(
        ...serverSessions.map((session) => {
            const row = document.createElement('div');
            row.className = 'session-row';
            const open = document.createElement('button');
            open.type = 'button';
            open.className = 'open chip';
            const title = document.createElement('strong');
            title.textContent = session.name || session.preview || `Conversation ${session.id}`;
            const preview = document.createElement('div');
            preview.className = 'preview';
            preview.textContent = `${session.preview ?? ''} · ${session.messages ?? 0} messages${
                session.updatedAt ? ` · ${new Date(session.updatedAt).toLocaleString()}` : ''
            }${session.recap ? `\n${session.recap}` : ''}`;
            open.append(title, preview);
            open.addEventListener('click', () => {
                ensureTab(session.id, session.name || session.preview?.slice(0, 28) || undefined);
                activeID = session.id;
                seq = undefined;
                selectedID = transcriptLines(active().kernel).at(-1)?.id;
                render();
            });
            const rename = document.createElement('button');
            rename.type = 'button';
            rename.className = 'chip';
            rename.textContent = 'Rename';
            rename.addEventListener('click', () => void renameSession(session));
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'chip';
            del.textContent = 'Delete';
            del.addEventListener('click', () => void deleteSession(session));
            row.append(open, rename, del);
            return row;
        }),
    );
};

const openSessions = async (): Promise<void> => {
    const panel = el('sessions');
    if (!serverMode) {
        panel.hidden = false;
        el('session-list').innerHTML =
            '<p class="hint">Session browser needs server mode (?server=1).</p>';
        return;
    }
    panel.hidden = !panel.hidden;
    if (panel.hidden) return;
    try {
        serverSessions = await fetch('/api/conversations').then(
            (response) => response.json() as Promise<ServerSession[]>,
        );
        renderSessions();
    } catch (error) {
        setStatus(`Sessions failed: ${error instanceof Error ? error.message : String(error)}`);
    }
};
el('sessions-button').addEventListener('click', () => void openSessions());
promptInput.addEventListener('input', () => {
    slashIndex = 0;
    mentionIndex = 0;
    renderSlashMenu();
    renderMentionMenu();
});
promptInput.addEventListener('keydown', (event) => {
    if (mentionOpen()) {
        const matches = mentionMatches();
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            mentionIndex =
                (mentionIndex + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) %
                Math.max(1, matches.length);
            renderMentionMenu();
            return;
        }
        if (event.key === 'Enter' && matches[mentionIndex]) {
            event.preventDefault();
            insertMention(matches[mentionIndex]!);
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            el('mention-menu').hidden = true;
            return;
        }
    }
    if (slashMenuOpen()) {
        const matches = slashMatches();
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            slashIndex =
                (slashIndex + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) %
                Math.max(1, matches.length);
            renderSlashMenu();
            return;
        }
        if (event.key === 'Enter' && matches[slashIndex]) {
            event.preventDefault();
            runSlash(matches[slashIndex]!, '');
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            hideSlashMenu();
            return;
        }
    }
    if (event.key === 'ArrowUp' && promptHistory.length) {
        event.preventDefault();
        if (histPtr >= promptHistory.length) histDraft = promptInput.value;
        histPtr = Math.max(0, histPtr - 1);
        promptInput.value = promptHistory[histPtr]!;
    } else if (event.key === 'ArrowDown' && promptHistory.length) {
        event.preventDefault();
        histPtr = Math.min(promptHistory.length, histPtr + 1);
        promptInput.value = histPtr >= promptHistory.length ? histDraft : promptHistory[histPtr]!;
    }
});

el('composer').addEventListener('submit', (event) => {
    event.preventDefault();
    if (seq !== undefined) return;
    const text = promptInput.value.trim();
    if (!text) return;
    const slash = /^\/(\S+)(?:\s+(.*))?$/s.exec(text);
    const command = slash ? COMMANDS.find((c) => c.name === slash[1]!.toLowerCase()) : undefined;
    if (command) {
        runSlash(command, slash?.[2] ?? '');
        return;
    }
    if (!guard('Prompt', true)) return;
    if (permMode() === 'plan') createCheckpoint('auto · before plan turn');
    if (promptHistory.at(-1) !== text) {
        promptHistory.push(text);
        saveJSON(HISTORY_KEY, promptHistory.slice(-50));
    }
    histPtr = promptHistory.length;
    promptInput.value = '';
    if (serverMode) {
        pendingPrompt = true;
        el('cancel').hidden = false;
        setStatus('Waiting for answer…');
        void postJSON(`/api/conversations/${activeID}/prompt`, { text, mode: el<HTMLSelectElement>('prompt-mode').value }).then(() =>
            setStatus('Prompt accepted — waiting for answer…'),
        ).catch((error: unknown) => {
            pendingPrompt = false;
            el('cancel').hidden = true;
            setStatus(`Prompt failed: ${error instanceof Error ? error.message : String(error)}`);
        });
        return;
    }
    submitOffline(active(), text);
    promptInput.focus();
});

el('cancel').addEventListener('click', () => {
    void postJSON(`/api/conversations/${activeID}/abort`)
        .then(() => setStatus('Cancelled'))
        .catch((error: unknown) =>
            setStatus(`Cancel failed: ${error instanceof Error ? error.message : String(error)}`),
        )
        .finally(() => {
            pendingPrompt = false;
            el('cancel').hidden = true;
        });
});

el('copy-button').addEventListener('click', () => {
    const node = viewKernel(active()).nodes.find((candidate) => candidate.id === selectedID);
    if (!node) return;
    const text = toLine(node).text;
    void navigator.clipboard
        ?.writeText(text)
        .then(() => setStatus('Copied line text'))
        .catch(() => setStatus('Copy failed — select the text manually'));
});

document.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement;
    const editable = Boolean(target.closest('input, textarea, select'));
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        openFind();
        return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        openPalette();
        return;
    }
    if (event.key === 'F3') {
        event.preventDefault();
        findStep(event.shiftKey ? -1 : 1);
        return;
    }
    if (event.key === 'Escape') {
        if (!el('find-bar').hidden) el('find-bar').hidden = true;
        else lensOpen = false;
        renderLens(viewKernel(active()));
        return;
    }
    if (editable) {
        if (event.key === '/' && target.id !== 'prompt-input') {
            event.preventDefault();
            promptInput.focus();
        }
        return;
    }
    if (event.key === '/' ) {
        event.preventDefault();
        promptInput.focus();
    } else if (event.key === '?') {
        toggleHelp();
    } else if (event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        void undoLastTurn();
    } else if (event.shiftKey && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redoLastTurn();
    } else if (event.key === 'e') {
        lensOpen = !lensOpen;
        renderLens(viewKernel(active()));
    } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        moveSelection(1);
    } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        moveSelection(-1);
    } else if (event.key === 'Enter' && selectedID) {
        toggleExpanded(selectedID);
    }
});

const initOffline = (): void => {
    const savedRaw = loadJSON<{ scenarioID?: string; tabs: SavedTab[]; activeID: string } | undefined>(
        STATE_KEY,
        undefined,
    );
    const saved =
        savedRaw?.scenarioID === (params.get('shot') ?? 'basic-turn') ? savedRaw : undefined;
    if (saved?.tabs?.length) {
        for (const tab of saved.tabs) tabs.set(tab.id, { id: tab.id, ops: tab.ops, kernel: foldKernelOps(tab.ops) });
        activeID = saved.activeID && tabs.has(saved.activeID) ? saved.activeID : saved.tabs[0]!.id;
    } else {
        const feedTabs = localFeed(initialScenario);
        for (const tab of feedTabs.tabs)
            tabs.set(tab.id, { id: tab.id, ops: [...tab.ops], kernel: foldKernelOps(tab.ops) });
        activeID = feedTabs.active;
    }
    const urlTab = params.get('tab');
    if (urlTab && tabs.has(urlTab)) activeID = urlTab;
    const urlLine = params.get('line');
    selectedID =
        urlLine && active().kernel.nodes.some((node) => node.id === urlLine)
            ? urlLine
            : transcriptLines(active().kernel).at(-1)?.id;
    const urlSeq = Number(params.get('seq'));
    if (Number.isFinite(urlSeq) && params.has('seq'))
        seq = Math.min(urlSeq, active().ops.length);
    render();
};

const initServer = async (): Promise<void> => {
    try {
        const sessions = await fetch('/api/conversations').then(
            (response) =>
                response.json() as Promise<
                    Array<{ id: string; name?: string; preview?: string }>
                >,
        );
        serverSessions = sessions;
        for (const session of sessions)
            ensureTab(session.id, session.name || session.preview?.slice(0, 28) || undefined);
        try {
            const health = await fetch('/api/health').then((r) => r.json()) as {
                contextWindow?: number;
            };
            healthWindow = health.contextWindow;
        } catch {
            // Status line simply omits the context budget.
        }
        const urlTab = params.get('tab');
        activeID = urlTab && tabs.has(urlTab) ? urlTab : (sessions[0]?.id ?? '');
        if (!activeID) {
            const created = await postJSON<{ id: string }>('/api/conversations');
            ensureTab(created.id);
            activeID = created.id;
        }
        const source = new EventSource('/events');
        source.onmessage = (event) => {
            demuxOp({ data: event.data, lastEventId: event.lastEventId }, (id, op) => {
                const tab = ensureTab(id);
                tab.ops.push(op);
                refold(tab);
                if (
                    pendingPrompt &&
                    id === activeID &&
                    op.op === 'add-node' &&
                    op.node.kind === 'message' &&
                    op.node.data?.['role'] === 'assistant'
                ) {
                    pendingPrompt = false;
                    el('cancel').hidden = true;
                    setStatus('');
                }
                if (id === activeID) {
                    if (!selectedID || !tab.kernel.nodes.some((n) => n.id === selectedID))
                        selectedID = transcriptLines(tab.kernel).at(-1)?.id;
                    render();
                } else {
                    renderTabs();
                }
            });
        };
        source.onerror = () => setStatus('Event stream disconnected — retrying');
        const urlLine = params.get('line');
        if (urlLine) selectedID = urlLine;
        el('sessions-button').hidden = false;
        setStatus('Connected to Pi server');
        render();
    } catch (error) {
        setStatus(`Server unavailable (${error instanceof Error ? error.message : String(error)}) — showing demo fixture`);
        initOffline();
    }
};

if (serverMode) void initServer();
else initOffline();

Object.assign(window, {
    __piRepl: {
        ready: () => tabs.size > 0,
        lines: () => transcriptLines(viewKernel(active())).map((node) => node.id),
        activeTab: () => activeID,
        selected: () => selectedID,
        opsCount: () => active().ops.length,
        serverMode,
        checkpoints: () => checkpoints.map((cp) => ({ ...cp })),
        lensNodes: () => [...lensNodeIds],
        undo: () => void undoLastTurn(),
    },
});
