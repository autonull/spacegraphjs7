import {
    addEdge,
    addNode,
    foldKernelOps,
    Kernel,
    type JsonValue,
    type KernelOp,
} from '@spacegraphjs/kernel';
import { terminalLineHTML, terminalPalette, type TerminalLine } from 'spacegraphjs/terminal';
import { localFeed } from './data/local-feed';
import { SCENARIOS, scenarioByID } from './data/scenarios';
import { forkOps } from './data/translator';

const TRANSCRIPT_KINDS = new Set(['message', 'state', 'action', 'boundary']);
const EXPANDED_KEY = 'pi-repl:expanded-lines';

type Tab = { readonly id: string; ops: KernelOp[]; kernel: Kernel };

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const dataOf = (node: Kernel['nodes'][number]): Readonly<Record<string, unknown>> =>
    (node.data ?? {}) as Readonly<Record<string, unknown>>;

const params = new URLSearchParams(location.search);
const feed = localFeed(params.get('shot') ?? undefined);
const tabs = new Map<string, Tab>(
    feed.tabs.map((tab) => [
        tab.id,
        { id: tab.id, ops: [...tab.ops], kernel: foldKernelOps(tab.ops) },
    ]),
);
let activeID = feed.active;
let selectedID: string | undefined;
let lensOpen = false;
let asOf: number | undefined;
const ordinals = new Map<string, number>();

const expandedLines = new Set<string>();
try {
    const saved: unknown = JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? '[]');
    if (Array.isArray(saved))
        for (const id of saved) if (typeof id === 'string') expandedLines.add(id);
} catch {
    expandedLines.clear();
}
const persistExpanded = (): void => {
    try {
        localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expandedLines]));
    } catch {
        // Session-only then; the fold still applies.
    }
};

const active = (): Tab => tabs.get(activeID)!;

/** Transcript lines in `orders` chain order from the conversation head. */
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
    for (const line of lines)
        if (!seen.has(line.id)) ordered.push(line);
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

/** Neighbours that disclose from a line: fork/checkpoint targets, tool actions, other facts. */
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

const glyphs = terminalPalette('classic').glyphs;

const renderTabs = (): void => {
    const strip = el('tabs');
    strip.replaceChildren(
        ...[...tabs.values()].map((tab) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = `Conversation ${tab.id}`;
            button.setAttribute('aria-selected', String(tab.id === activeID));
            button.addEventListener('click', () => {
                activeID = tab.id;
                asOf = undefined;
                selectedID = transcriptLines(tab.kernel).at(-1)?.id;
                render();
            });
            return button;
        }),
    );
};

const renderTasks = (kernel: Kernel): void => {
    const tasks = kernel.nodes.filter((node) => node.kind === 'task');
    const sleeping = tasks.filter((node) => str(dataOf(node)['status']) === 'sleeping');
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
            button.addEventListener('click', () => {
                const tab = active();
                tab.ops.push(
                    addNode(task.id, 'task', task.label ?? task.id, {
                        ...(dataOf(task) as Record<string, JsonValue>),
                        status: 'terminal',
                        outcome: 'completed',
                    }),
                );
                tab.kernel = foldKernelOps(tab.ops);
                render();
            });
            wrap.append(' ', button);
            return wrap;
        }),
    );
};

const factsHTML = (kernel: Kernel, node: Kernel['nodes'][number]): string => {
    const data = dataOf(node);
    const rows = (
        [
            ['id', node.id],
            ['kind', node.kind],
            ['status', str(data['status'])],
            ['role', str(data['role'])],
            ['turn', str(data['turn'])],
        ] as const
    ).filter((row) => Boolean(row[1]));
    const links = kernel.edges
        .filter((edge) => edge.source === node.id || edge.target === node.id)
        .map((edge) =>
            edge.source === node.id ? `→ ${edge.target}` : `← ${edge.source}`,
        );
    const esc = (value: string): string =>
        value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}${
        links.length ? `<dt>links</dt><dd>${links.map(esc).join('<br>')}</dd>` : ''
    }</dl>`;
};

const renderSpine = (kernel: Kernel): void => {
    const all = transcriptLines(kernel);
    const slider = el<HTMLInputElement>('asof');
    slider.max = String(Math.max(1, all.length));
    slider.value = String(asOf ?? all.length);
    el('asof-badge').textContent =
        asOf === undefined || asOf >= all.length ? 'present' : `as of line ${asOf} (read-only)`;
    el('composer').dataset['readonly'] = String(asOf !== undefined && asOf < all.length);

    const visible = asOf === undefined ? all : all.slice(0, asOf);
    const spine = el('spine');
    if (!visible.length) {
        spine.replaceChildren();
        const p = document.createElement('p');
        p.className = 'empty';
        p.textContent = 'New conversation — send a message below.';
        spine.append(p);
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
                    if (expandedLines.has(node.id)) expandedLines.delete(node.id);
                    else expandedLines.add(node.id);
                    persistExpanded();
                    render();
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
    spine.scrollTop = spine.scrollHeight;
};

const renderLens = (kernel: Kernel): void => {
    const lens = el('lens');
    lens.hidden = !lensOpen || !selectedID;
    if (!lensOpen || !selectedID) return;
    const target = kernel.nodes.find((node) => node.id === selectedID);
    if (!target) return;
    const neighbours = attachedOf(kernel, target.id);
    const esc = (value: string): string =>
        value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const cx = 165;
    const cy = 105;
    const radius = 78;
    const points = neighbours.map((node, i) => {
        const angle = (i * 2 * Math.PI) / Math.max(1, neighbours.length) - Math.PI / 2;
        return { node, x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
    });
    const edges = points
        .map(
            (p) =>
                `<line x1="${cx}" y1="${cy}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="#606a75" />`,
        )
        .join('');
    const nodes = points
        .map(
            (p) =>
                `<g class="lens-node" data-node-id="${esc(p.node.id)}"><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="16" fill="#1b1f24" stroke="#7cc4ff" /><text x="${p.x.toFixed(1)}" y="${(p.y + 30).toFixed(1)}" fill="#c7cdd5" font-size="9" text-anchor="middle">${esc((p.node.label ?? p.node.id).slice(0, 18))}</text></g>`,
        )
        .join('');
    lens.innerHTML = `<h2>Graph lens</h2><svg viewBox="0 0 330 210" role="img" aria-label="Neighbours of selected line">${edges}<circle cx="${cx}" cy="${cy}" r="18" fill="#7cc4ff" /><text x="${cx}" y="${cy + 34}" fill="#7cc4ff" font-size="9" text-anchor="middle">${esc((target.label ?? target.id).slice(0, 22))}</text>${nodes}</svg>`;
    lens.querySelectorAll<SVGGElement>('.lens-node').forEach((g) =>
        g.addEventListener('click', () => {
            selectedID = g.dataset['nodeId'];
            render();
        }),
    );
};

const renderDetail = (kernel: Kernel): void => {
    const detail = el('detail');
    const node = kernel.nodes.find((candidate) => candidate.id === selectedID);
    const fork = el<HTMLButtonElement>('fork-button');
    if (!node) {
        detail.innerHTML = '<p class="hint">Select a line to inspect its committed facts.</p>';
        fork.hidden = true;
        return;
    }
    detail.innerHTML = factsHTML(kernel, node);
    fork.hidden = !node.id.includes(':entry:');
};

const render = (): void => {
    const kernel = active().kernel;
    renderTabs();
    renderTasks(kernel);
    renderSpine(kernel);
    renderDetail(kernel);
    renderLens(kernel);
};

el<HTMLSelectElement>('scenario').replaceChildren(
    ...SCENARIOS.filter((scenario) => scenario.tier === 'Core').map((scenario) => {
        const option = document.createElement('option');
        option.value = scenario.id;
        option.textContent = scenario.title;
        return option;
    }),
);
const initialScenario = params.get('shot') ?? 'basic-turn';
el<HTMLSelectElement>('scenario').value = scenarioByID(initialScenario) ? initialScenario : 'basic-turn';
el<HTMLSelectElement>('scenario').addEventListener('change', (event) => {
    location.search = `?shot=${(event.target as HTMLSelectElement).value}`;
});

el('new-tab').addEventListener('click', () => {
    const next =
        Math.max(0, ...[...tabs.keys()].map((id) => Number(id) || 0)) + 1;
    const id = String(next);
    tabs.set(id, {
        id,
        ops: [
            addNode(`d:${id}:conversation`, 'conversation', `Conversation ${id}`, {
                runId: id,
                status: 'complete',
            }),
            addNode(`d:${id}:run`, 'run', 'Conversation run', {
                runId: id,
                status: 'active',
                lane: 'run',
            }),
        ],
        kernel: new Kernel(),
    });
    const tab = tabs.get(id)!;
    tab.kernel = foldKernelOps(tab.ops);
    activeID = id;
    asOf = undefined;
    selectedID = undefined;
    render();
    el<HTMLTextAreaElement>('prompt-input').focus();
});

el('fork-button').addEventListener('click', () => {
    if (!selectedID) return;
    const parent = active();
    const entryID = selectedID.split(':entry:')[1];
    if (!entryID) return;
    const childID = String(Math.max(0, ...[...tabs.keys()].map((id) => Number(id) || 0)) + 1);
    const upto = parent.ops.findIndex(
        (op) => op.op === 'add-node' && op.node.id === selectedID,
    );
    const inherited = upto >= 0 ? parent.ops.slice(0, upto + 1) : parent.ops;
    const ops = [...inherited, ...forkOps(parent.id, childID, entryID)];
    tabs.set(childID, { id: childID, ops, kernel: foldKernelOps(ops) });
    activeID = childID;
    asOf = undefined;
    selectedID = transcriptLines(tabs.get(childID)!.kernel).at(-1)?.id;
    render();
});

el('lens-toggle').addEventListener('click', () => {
    lensOpen = !lensOpen;
    renderLens(active().kernel);
});

el<HTMLInputElement>('asof').addEventListener('input', (event) => {
    const value = Number((event.target as HTMLInputElement).value);
    const total = transcriptLines(active().kernel).length;
    asOf = value >= total ? undefined : value;
    renderSpine(active().kernel);
});

el('composer').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = el<HTMLTextAreaElement>('prompt-input');
    const text = input.value.trim();
    if (!text) return;
    const tab = active();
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
    tab.kernel = foldKernelOps(tab.ops);
    asOf = undefined;
    selectedID = answerID;
    input.value = '';
    render();
    input.focus();
});

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        lensOpen = false;
        renderLens(active().kernel);
        return;
    }
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select')) {
        if (event.key === '/' && target.id !== 'prompt-input') {
            event.preventDefault();
            el<HTMLTextAreaElement>('prompt-input').focus();
        }
        return;
    }
    if (event.key === '/') {
        event.preventDefault();
        el<HTMLTextAreaElement>('prompt-input').focus();
    } else if (event.key === 'e') {
        lensOpen = !lensOpen;
        renderLens(active().kernel);
    }
});

selectedID = transcriptLines(active().kernel).at(-1)?.id;
render();
Object.assign(window, {
    __piRepl: {
        ready: () => true,
        lines: () => transcriptLines(active().kernel).map((node) => node.id),
        activeTab: () => activeID,
        selected: () => selectedID,
    },
});
