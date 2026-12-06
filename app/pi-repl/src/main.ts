import {
    addEdge,
    addNode,
    foldKernelOps,
    Kernel,
    type JsonValue,
    type KernelOp,
} from '@spacegraphjs/kernel';
import { demuxOp } from 'pi-kit';
import { terminalLineHTML, terminalPalette, type TerminalLine } from 'spacegraphjs/terminal';
import { localFeed } from './data/local-feed';
import { SCENARIOS, scenarioByID } from './data/scenarios';
import { forkOps } from './data/translator';

const TRANSCRIPT_KINDS = new Set(['message', 'state', 'action', 'boundary']);
const EXPANDED_KEY = 'pi-repl:expanded-lines';
const STATE_KEY = 'pi-repl:state-v1';
const HISTORY_KEY = 'pi-repl:prompt-history';

type Tab = { readonly id: string; ops: KernelOp[]; kernel: Kernel };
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

const refold = (tab: Tab): void => {
    tab.kernel = foldKernelOps(tab.ops);
};
const ensureTab = (id: string): Tab => {
    const existing = tabs.get(id);
    if (existing) return existing;
    const tab: Tab = { id, ops: [], kernel: new Kernel() };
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
            button.textContent = `Conversation ${tab.id}`;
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

const renderLens = (kernel: Kernel): void => {
    const lens = el('lens');
    lens.hidden = !lensOpen || !selectedID;
    if (!lensOpen || !selectedID) return;
    const target = kernel.nodes.find((node) => node.id === selectedID);
    if (!target) return;
    const neighbours = attachedOf(kernel, target.id);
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
    const node = kernel.nodes.find((candidate) => candidate.id === selectedID);
    const fork = el<HTMLButtonElement>('fork-button');
    if (!node) {
        el('detail').innerHTML = '<p class="hint">Select a line to inspect its committed facts.</p>';
        fork.hidden = true;
        return;
    }
    el('detail').innerHTML = factsHTML(kernel, node);
    fork.hidden = !node.id.includes(':entry:');
};

const render = (): void => {
    const kernel = viewKernel(active());
    renderTabs();
    renderTasks(kernel);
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

el('new-tab').addEventListener('click', () => void newConversation());
const newConversation = async (): Promise<void> => {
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
const forkSelected = async (): Promise<void> => {
    if (!selectedID) return;
    const parent = active();
    const entryID = selectedID.split(':entry:')[1];
    if (!entryID) return;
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
    const upto = parent.ops.findIndex((op) => op.op === 'add-node' && op.node.id === selectedID);
    const inherited = upto >= 0 ? parent.ops.slice(0, upto + 1) : parent.ops;
    const ops = [...inherited, ...forkOps(parent.id, childID, entryID)];
    const child: Tab = { id: childID, ops, kernel: foldKernelOps(ops) };
    tabs.set(childID, child);
    activeID = childID;
    seq = undefined;
    selectedID = transcriptLines(child.kernel).at(-1)?.id;
    render();
};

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
promptInput.addEventListener('keydown', (event) => {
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
    if (promptHistory.at(-1) !== text) {
        promptHistory.push(text);
        saveJSON(HISTORY_KEY, promptHistory.slice(-50));
    }
    histPtr = promptHistory.length;
    promptInput.value = '';
    if (serverMode) {
        void postJSON(`/api/conversations/${activeID}/prompt`, { text, mode: 'steer' }).then(() =>
            setStatus('Prompt accepted'),
        ).catch((error: unknown) =>
            setStatus(`Prompt failed: ${error instanceof Error ? error.message : String(error)}`),
        );
        return;
    }
    submitOffline(active(), text);
    promptInput.focus();
});

document.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement;
    const editable = Boolean(target.closest('input, textarea, select'));
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        openFind();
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
    if (event.key === '/') {
        event.preventDefault();
        promptInput.focus();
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
            (response) => response.json() as Promise<Array<{ id: string }>>,
        );
        for (const session of sessions) ensureTab(session.id);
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
    },
});
