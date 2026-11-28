import { Trail } from 'spacegraphjs/navigation';
import { terminalLineHTML, terminalTokens } from 'spacegraphjs/terminal';
import { toneOf } from '../../../pi-kit/src/theme.ts';

export type Step = {
    readonly id: string;
    readonly kind: string;
    readonly status: string;
    readonly label: string;
    readonly text: string;
    readonly owner: string;
    readonly at: number;
    readonly tokens: number;
    readonly branch: string;
    readonly parent?: string;
};
export type Edge = { readonly source: string; readonly target: string; readonly kind: string };
export type WeaveFacts = { readonly steps: readonly Step[]; readonly edges: readonly Edge[] };
export type Mode =
    | 'line-rails' | 'node-portals' | 'weave' | 'step-lanes'
    | 'step-ledger' | 'swimlane' | 'branch-tree' | 'notebook'
    | 'circuit' | 'crew' | 'query';

export const MODES: readonly Mode[] = [
    'line-rails', 'node-portals', 'weave', 'step-lanes',
    'step-ledger', 'swimlane', 'branch-tree', 'notebook',
    'circuit', 'crew', 'query',
];

const GLYPH: Readonly<Record<string, string>> = {
    user: '@', assistant: '✦', delegation: '↗', tool: '⚙',
    error: '×', approval: '!', retry: '↺', fork: '⑂',
};
const STATUS_GLYPH: Readonly<Record<string, string>> = {
    complete: '✓', running: '◷', sleeping: '◷', failed: '×', pending: '…',
};
const EDGE_GLYPH: Readonly<Record<string, string>> = {
    orders: '→', delegates: '↗', owns: '◇', 'sleeps-on': '◷', retry: '↺',
};
const glyphs = { status: STATUS_GLYPH, kind: GLYPH };

export const STEPS: readonly Step[] = [
    { id: 'u1', kind: 'user', status: 'complete', label: 'Operator', text: 'Why did auth/session.ts change?', owner: 'operator', at: 0, tokens: 12, branch: 'main' },
    { id: 'a1', kind: 'assistant', status: 'complete', label: 'Planner', text: 'I will delegate the edit.', owner: 'planner', at: 4, tokens: 34, branch: 'main', parent: 'u1' },
    { id: 'd1', kind: 'delegation', status: 'running', label: 'Worker', text: 'worker · edit auth/session.ts', owner: 'worker', at: 8, tokens: 20, branch: 'main', parent: 'a1' },
    { id: 't1', kind: 'tool', status: 'complete', label: 'Read', text: 'read src/auth/session.ts', owner: 'worker', at: 12, tokens: 48, branch: 'main', parent: 'd1' },
    { id: 'e1', kind: 'error', status: 'failed', label: 'Test', text: 'test: 2 failing', owner: 'worker', at: 18, tokens: 63, branch: 'main', parent: 't1' },
    { id: 'w1', kind: 'tool', status: 'complete', label: 'Write', text: 'write src/auth/session.ts', owner: 'worker', at: 24, tokens: 51, branch: 'main', parent: 'd1' },
    { id: 'g1', kind: 'approval', status: 'sleeping', label: 'Gate', text: 'gate · approve patch', owner: 'gate', at: 30, tokens: 7, branch: 'main', parent: 'd1' },
    { id: 'r1', kind: 'retry', status: 'complete', label: 'Retry', text: 'retry test step', owner: 'worker', at: 36, tokens: 28, branch: 'retry', parent: 'e1' },
    { id: 'a2', kind: 'assistant', status: 'complete', label: 'Answer', text: 'The delegated edit produced the file after the failing test.', owner: 'planner', at: 42, tokens: 76, branch: 'main', parent: 'w1' },
];

export const EDGES: readonly Edge[] = [
    { source: 'u1', target: 'a1', kind: 'orders' },
    { source: 'a1', target: 'd1', kind: 'delegates' },
    { source: 'd1', target: 't1', kind: 'orders' },
    { source: 'd1', target: 'w1', kind: 'owns' },
    { source: 't1', target: 'e1', kind: 'orders' },
    { source: 'g1', target: 'w1', kind: 'sleeps-on' },
    { source: 'e1', target: 'r1', kind: 'retry' },
    { source: 'r1', target: 'w1', kind: 'orders' },
    { source: 'w1', target: 'a2', kind: 'orders' },
];

export const DEFAULT_FACTS: WeaveFacts = { steps: STEPS, edges: EDGES };

/** Host facts become weave facts with stable ids; no new store or inferred relation. */
export const weaveFactsFrom = (
    nodes: readonly {
        readonly id: string;
        readonly label: string;
        readonly kind: string;
        readonly status?: string;
        readonly data?: Readonly<Record<string, unknown>>;
    }[],
    edges: readonly { readonly source: string; readonly target: string; readonly kind: string }[],
): WeaveFacts => {
    const known = new Set(nodes.map((node) => node.id));
    const text = (data: Readonly<Record<string, unknown>> | undefined, key: string): string =>
        typeof data?.[key] === 'string' ? String(data[key]) : '';
    const num = (data: Readonly<Record<string, unknown>> | undefined, key: string): number =>
        typeof data?.[key] === 'number' ? Number(data[key]) : 0;
    const steps: Step[] = nodes.map((node, index) => ({
        id: node.id,
        kind: node.kind,
        status: node.status ?? text(node.data, 'status') ?? 'neutral',
        label: node.label,
        text: text(node.data, 'detail') || node.label,
        owner: text(node.data, 'owner') || node.kind,
        at: num(node.data, 'at') || index,
        tokens: num(node.data, 'tokens') || num(node.data, 'usage'),
        branch: text(node.data, 'branch') || 'main',
        ...(text(node.data, 'parent') ? { parent: text(node.data, 'parent') } : {}),
    }));
    return {
        steps,
        edges: edges
            .filter((edge) => known.has(edge.source) && known.has(edge.target))
            .map((edge) => ({ source: edge.source, target: edge.target, kind: edge.kind })),
    };
};

const escape = (value: string): string => value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));
type Link = { readonly id: string; readonly kind: string; readonly direction: 'in' | 'out' };
type Ctx = {
    readonly steps: readonly Step[];
    readonly edges: readonly Edge[];
    readonly byID: ReadonlyMap<string, Step>;
    readonly neighbours: (id: string) => readonly Link[];
    readonly icon: (step: Step) => string;
    readonly line: (step: Step) => string;
    readonly edgeGlyph: (kind: string) => string;
    readonly queryMatch: (step: Step, query: string) => boolean;
};

const createContext = (facts: WeaveFacts): Ctx => {
    const byID = new Map(facts.steps.map((step) => [step.id, step]));
    const neighbours = (id: string): readonly Link[] => facts.edges
        .filter((edge) => edge.source === id || edge.target === id)
        .map((edge) => ({ id: edge.source === id ? edge.target : edge.source, kind: edge.kind, direction: edge.target === id ? 'in' : 'out' }));
    const icon = (step: Step): string => {
        const glyph = step.status !== 'complete' && STATUS_GLYPH[step.status]
            ? STATUS_GLYPH[step.status]!
            : GLYPH[step.kind] ?? '·';
        return `<span class="step-icon" data-tone="${escape(toneOf(step.kind, step.status))}" aria-hidden="true">${escape(glyph)}</span>`;
    };
    const line = (step: Step): string => terminalLineHTML(step, glyphs, {
        direction: document.body.dir === 'rtl' ? 'rtl' : 'ltr',
        tokens: terminalTokens(step.text),
        band: 'detail',
    }).replace('<span class="tg-gutter">', `<span class="tg-gutter" data-tone="${escape(toneOf(step.kind, step.status))}">`);
    const edgeGlyph = (kind: string): string => escape(EDGE_GLYPH[kind] ?? '·');
    const queryMatch = (step: Step, query: string): boolean => {
        const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
        if (!terms.length) return true;
        return terms.every((term) => {
            if (term === 'failed' || term === 'sleeping' || term === 'retry') return step.status === term || step.kind === term || neighbours(step.id).some((link) => link.kind === term);
            if (term.startsWith('owner:')) return step.owner === term.slice(6);
            if (term.startsWith('kind:')) return step.kind === term.slice(5);
            return `${step.label} ${step.text}`.toLowerCase().includes(term);
        });
    };
    return { steps: facts.steps, edges: facts.edges, byID, neighbours, icon, line, edgeGlyph, queryMatch };
};

type Pane = { readonly id: string; readonly title: string; readonly body: string; readonly hint?: string };
const pane = (id: string, title: string, body: string, hint?: string): Pane => ({ id, title, body, hint });
const panesHTML = (panes: readonly Pane[]): string => panes.map((item) =>
    `<section class="weave-pane" id="${item.id}"><div class="pane-head">${escape(item.title)}${item.hint ? ` <b>${escape(item.hint)}</b>` : ''}</div><div class="pane-body">${item.body}</div></section>`,
).join('');

type State = {
    mode: Mode;
    selection: string;
    query: string;
    sort: 'at' | 'status' | 'tokens';
};

const lineRails = (ctx: Ctx, state: State): readonly Pane[] => {
    const near = ctx.neighbours(state.selection);
    return [
        pane('weave-lines', 'Terminal', ctx.steps.map((step) =>
            `<button type="button" class="line" data-line="${step.id}" aria-selected="${step.id === state.selection}">${ctx.line(step)}</button>`,
        ).join(''), `${ctx.steps.length} lines`),
        pane('weave-rail', 'Local graph of the selected step', `<div class="rail"><div class="rail-head"><b>${escape(state.selection)}</b><span>${near.length} links</span></div>
            <svg viewBox="0 0 100 ${Math.max(1, near.length) * 18}" preserveAspectRatio="none" aria-hidden="true">
            ${near.map((link, index) => `<line x1="50" y1="4" x2="${index % 2 ? 18 : 82}" y2="${index * 18 + 14}" data-kind="${escape(link.kind)}" />`).join('')}</svg>
            ${near.map((link) => { const step = ctx.byID.get(link.id)!; return `<button type="button" class="chip" data-rail-id="${step.id}" data-selected="${step.id === state.selection}">
                <span class="edge-glyph">${ctx.edgeGlyph(link.kind)} ${escape(link.kind)}</span>${ctx.icon(step)} <b>${escape(step.label)}</b><br /><small>${escape(step.text)}</small></button>`; }).join('')}</div>`, `${near.length} links`),
    ];
};

const nodePortals = (ctx: Ctx, state: State): readonly Pane[] => [pane('weave-graph', 'Graph', ctx.steps.map((step) => {
    const strip = ctx.neighbours(step.id).slice(0, 3).map((link) => {
        const peer = ctx.byID.get(link.id)!;
        return `<button type="button" class="strip-line" data-strip-id="${peer.id}" data-selected="${peer.id === state.selection}">${ctx.edgeGlyph(link.kind)} ${terminalLineHTML(peer, glyphs, { band: 'card' })}</button>`;
    }).join('');
    return `<div class="node" data-node="${step.id}" aria-selected="${step.id === state.selection}" tabindex="0">
        <div class="node-title">${ctx.icon(step)}<b>${escape(step.label)}</b><small>${escape(step.kind)}</small></div>
        <div>${escape(step.text)}</div><div class="strip">${strip || '<small>no recorded neighbours</small>'}</div></div>`;
}).join(''), `${ctx.steps.length} nodes`)];

const weave = (ctx: Ctx, state: State): readonly Pane[] => [...lineRails(ctx, state), ...nodePortals(ctx, state)];

const stepLanes = (ctx: Ctx, state: State): readonly Pane[] => [pane('weave-steps', 'Committed steps as a lane', ctx.steps.map((step) => {
    const links = ctx.neighbours(step.id).map((link) => `${ctx.edgeGlyph(link.kind)}${escape(link.id)}`).join(' ');
    return `<div class="step-row" data-step="${step.id}" aria-selected="${step.id === state.selection}" tabindex="0">
        ${ctx.icon(step)}<span class="step-text">${ctx.line(step)}</span><span class="step-links">${links}</span></div>`;
}).join(''), `${ctx.steps.length} steps`)];

const stepLedger = (ctx: Ctx, state: State): readonly Pane[] => {
    const sorted = [...ctx.steps].sort((a, b) => state.sort === 'tokens'
        ? b.tokens - a.tokens
        : state.sort === 'status' ? a.status.localeCompare(b.status) : a.at - b.at);
    return [pane('weave-ledger', 'Step ledger — one row per committed step', `<table class="ledger"><thead><tr>
        ${(['at', 'status', 'tokens'] as const).map((key) => `<th><button type="button" data-sort="${key}" aria-pressed="${state.sort === key}">${key}${state.sort === key ? ' ↓' : ''}</button></th>`).join('')}
        <th>step</th><th>owner</th><th>links</th></tr></thead><tbody>
        ${sorted.map((step) => `<tr data-ledger-row="${step.id}" aria-selected="${step.id === state.selection}">
            <td data-col="at">${step.at}s</td><td data-col="status">${ctx.icon(step)} ${escape(step.status)}</td>
            <td data-col="tokens">${step.tokens}</td><td>${escape(step.label)} · ${escape(step.text)}</td>
            <td>${escape(step.owner)}</td><td>${ctx.neighbours(step.id).map((link) => ctx.edgeGlyph(link.kind)).join(' ')}</td></tr>`).join('')}
        </tbody></table>`, `${sorted.length} rows · ${ctx.steps.reduce((sum, step) => sum + step.tokens, 0)} tokens`)];
};

const swimlane = (ctx: Ctx, state: State): readonly Pane[] => {
    const owners = [...new Set(ctx.steps.map((step) => step.owner))];
    const maxAt = Math.max(...ctx.steps.map((step) => step.at)) + 6;
    return [pane('weave-swimlane', 'Swimlane timeline — owners as lanes, time as distance', owners.map((owner) =>
        `<div class="lane" data-owner="${escape(owner)}"><div class="lane-label">${escape(owner)}</div><div class="lane-track">
        ${ctx.steps.filter((step) => step.owner === owner).map((step) => `<button type="button" class="lane-step" data-lane-step="${step.id}" aria-selected="${step.id === state.selection}" style="inset-inline-start:${(step.at / maxAt) * 100}%">
            ${ctx.icon(step)} ${escape(step.label)}${step.status === 'sleeping' ? ' <small>◷ deadline</small>' : ''}</button>`).join('')}</div></div>`,
    ).join(''), `${owners.length} lanes`)];
};

const branchTree = (ctx: Ctx, state: State): readonly Pane[] => {
    const branches = [...new Set(ctx.steps.map((step) => step.branch))];
    const prefix = ctx.steps.filter((step) => step.at <= (ctx.byID.get(state.selection)?.at ?? 0)).length;
    return [
        pane('weave-tree', 'Branch tree — forks and retries are recorded, never rewritten', branches.map((branch) =>
            `<div class="tree-branch" data-branch="${escape(branch)}"><b>⑂ ${escape(branch)}</b>
            ${ctx.steps.filter((step) => step.branch === branch).map((step) => `<button type="button" class="tree-node" data-branch-step="${step.id}" aria-selected="${step.id === state.selection}">
                ${escape(step.parent ? '└─ ' : '● ')}${ctx.icon(step)} ${escape(step.label)} <small>${escape(step.text)}</small></button>`).join('')}</div>`,
        ).join(''), `${branches.length} branches`),
        pane('weave-prefix', 'Committed prefix', `<div class="tree-prefix" data-prefix="${prefix}"><b>${prefix}/${ctx.steps.length}</b> steps in prefix
            <p>Retries and branches add new ids; no earlier step is mutated.</p></div>`, `${prefix} steps`),
    ];
};

const notebook = (ctx: Ctx, state: State): readonly Pane[] => [pane('weave-notebook', 'Notebook cells — each step has recorded input and output', ctx.steps.map((step) => {
    const near = ctx.neighbours(step.id);
    return `<div class="cell" data-cell="${step.id}" aria-selected="${step.id === state.selection}" tabindex="0">
        <div class="cell-head">${ctx.icon(step)} <b>${escape(step.label)}</b> <small>${escape(step.owner)} · ${step.tokens} tokens</small></div>
        <div class="cell-io" data-cell-io="${step.id}">${ctx.line(step)}</div>
        <div class="cell-links">${near.map((link) => `<button type="button" class="cell-link" data-cell-link="${escape(link.id)}">${ctx.edgeGlyph(link.kind)} ${escape(ctx.byID.get(link.id)!.label)}</button>`).join('')}</div>
    </div>`;
}).join(''), `${ctx.steps.length} cells`)];

const circuit = (ctx: Ctx, state: State): readonly Pane[] => [pane('weave-circuit', 'Circuit — gates are switches, waits are wires, retries loop back', `<div class="circuit">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${ctx.edges.map((edge, index) => {
        const from = ctx.steps.findIndex((step) => step.id === edge.source);
        const to = ctx.steps.findIndex((step) => step.id === edge.target);
        return `<line x1="${(from + 0.5) * 10}" y1="${edge.kind === 'retry' ? 92 : 8}" x2="${(to + 0.5) * 10}" y2="${edge.kind === 'retry' ? 8 : 92}" data-wire="${escape(edge.kind)}" style="--i:${index}" />`;
    }).join('')}</svg>
    ${ctx.steps.map((step) => `<button type="button" class="circuit-node ${step.status === 'sleeping' ? 'switch' : ''}" data-circuit="${step.id}" aria-selected="${step.id === state.selection}" style="inset-inline-start:${(ctx.steps.indexOf(step) + 0.5) * 10}%">
        ${step.status === 'sleeping' ? '<span class="switch-label">GATE</span>' : ''}${ctx.icon(step)} ${escape(step.label)}</button>`).join('')}</div>`, `${ctx.edges.length} wires`)];

const crew = (ctx: Ctx, state: State): readonly Pane[] => {
    const owners = [...new Set(ctx.steps.map((step) => step.owner))];
    return [pane('weave-crew', 'Crew cockpit — role, status and one steer per agent', owners.map((owner) => {
        const owned = ctx.steps.filter((step) => step.owner === owner);
        const current = owned.find((step) => state.selection === step.id) ?? owned[owned.length - 1]!;
        return `<div class="crew-card" data-crew="${escape(owner)}">
            <div class="crew-head">${ctx.icon(current)} <b>${escape(owner)}</b> <small>${owned.length} steps</small></div>
            <div class="crew-status" data-crew-status="${current.id}">${escape(current.status)} · ${escape(current.text)}</div>
            <button type="button" class="crew-steer" data-steer="${current.id}">↗ steer ${escape(current.label)}</button></div>`;
    }).join(''), `${owners.length} roles`)];
};

const queryView = (ctx: Ctx, state: State): readonly Pane[] => {
    const hits = ctx.steps.filter((step) => ctx.queryMatch(step, state.query));
    const saved = ['failed', 'owner:worker', 'sleeping', 'retry'];
    return [
        pane('weave-query', 'Query as view — one selector drives text and graph', `<div class="query-bar">
            <input id="query-input" type="search" value="${escape(state.query)}" placeholder="failed, owner:worker, kind:tool…" aria-label="Step query" />
            ${saved.map((term) => `<button type="button" data-saved-query="${escape(term)}" aria-pressed="${state.query === term}">${escape(term)}</button>`).join('')}
            </div><div id="query-count">${hits.length}/${ctx.steps.length} steps</div>
            ${hits.map((step) => `<button type="button" class="query-hit" data-query-hit="${step.id}" aria-selected="${step.id === state.selection}">${ctx.icon(step)} ${ctx.line(step)}</button>`).join('')}`, `${hits.length} hits`),
        pane('weave-query-graph', 'Matching graph', hits.map((step) => `<button type="button" class="chip" data-query-node="${step.id}" data-selected="${step.id === state.selection}">${ctx.icon(step)} <b>${escape(step.label)}</b> <small>${escape(step.owner)}</small></button>`).join(''), `${hits.length} nodes`),
    ];
};

const RENDER: Readonly<Record<Mode, (ctx: Ctx, state: State) => readonly Pane[]>> = {
    'line-rails': lineRails,
    'node-portals': nodePortals,
    weave,
    'step-lanes': stepLanes,
    'step-ledger': stepLedger,
    swimlane,
    'branch-tree': branchTree,
    notebook,
    circuit,
    crew,
    query: queryView,
};

export type WeaveMountOptions = {
    readonly statusID?: string;
    readonly announcerID?: string;
    readonly directionID?: string;
    /** Demo owns the global digit shortcuts; a host panel keeps its own. */
    readonly keyboard?: boolean;
};

export type Weave = ReturnType<typeof mountWeave>;

export const mountWeave = (
    surface: HTMLElement,
    facts: WeaveFacts = DEFAULT_FACTS,
    options: WeaveMountOptions = {},
) => {
    let ctx = createContext(facts);
    const statusID = options.statusID ?? 'status';
    const announcerID = options.announcerID ?? 'announcer';
    const announce = (message: string): void => {
        const region = document.getElementById(announcerID);
        if (region) region.textContent = message;
    };
    const params = new URLSearchParams(location.search);
    const requested = params.get('mode') as Mode | null;
    const state: State = {
        mode: requested && (MODES as readonly string[]).includes(requested) ? requested : 'line-rails',
        selection: ctx.byID.has(params.get('sel') ?? '') ? params.get('sel')! : ctx.steps[0]?.id ?? '',
        query: params.get('q') ?? '',
        sort: 'at',
    };
    const trail = new Trail({ maxDepth: 20 });
    const renderStatus = (): void => {
        const status = document.getElementById(statusID);
        if (status) status.textContent = `${state.mode} · ${state.selection} · ${ctx.neighbours(state.selection).length} links · depth ${trail.depth}`;
        document.querySelectorAll<HTMLButtonElement>('[data-mode-button]').forEach((button) => {
            button.setAttribute('aria-pressed', String(button.dataset.modeButton === state.mode));
        });
    };
    const render = (): void => {
        surface.dataset.mode = state.mode;
        surface.innerHTML = panesHTML(RENDER[state.mode](ctx, state));
        renderStatus();
        surface.querySelectorAll<HTMLElement>('[data-line],[data-step],[data-node],[data-ledger-row],[data-lane-step],[data-branch-step],[data-cell],[data-circuit],[data-query-hit]').forEach((node) => {
            const id = node.dataset.line ?? node.dataset.step ?? node.dataset.node ?? node.dataset.ledgerRow
                ?? node.dataset.laneStep ?? node.dataset.branchStep ?? node.dataset.cell ?? node.dataset.circuit ?? node.dataset.queryHit;
            if (id) node.addEventListener('click', (event) => {
                if ((event.target as HTMLElement).closest('[data-strip-id],[data-rail-id],[data-cell-link],[data-query-node]')) return;
                select(id);
            });
        });
    };
    const select = (id: string, push = true): void => {
        if (!ctx.byID.has(id)) return;
        state.selection = id;
        if (push) { const step = ctx.byID.get(id)!; trail.push({ id, label: step.label, kind: step.kind }); }
        announce(`${ctx.byID.get(id)!.label} selected in ${state.mode}`);
        render();
    };
    const setMode = (next: Mode): void => {
        if (!MODES.includes(next) || next === state.mode) return;
        state.mode = next;
        announce(`${next} representation`);
        render();
    };
    const setQuery = (query: string): void => {
        state.query = query;
        const input = surface.querySelector<HTMLInputElement>('#query-input');
        if (input && input.value !== query) input.value = query;
        announce(`${ctx.steps.filter((step) => ctx.queryMatch(step, query)).length} steps match ${query || 'all queries'}`);
        render();
    };
    const cycle = (delta: number): void => {
        const at = MODES.indexOf(state.mode);
        setMode(MODES[(at + delta + MODES.length) % MODES.length]!);
    };

    surface.addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        const button = target.closest<HTMLElement>('button');
        if (!button) return;
        const { railId, stripId, sort, savedQuery, cellLink, steer, queryNode } = button.dataset;
        if (railId || stripId || cellLink || queryNode) { event.stopPropagation(); select((railId ?? stripId ?? cellLink ?? queryNode)!); }
        if (sort) { state.sort = sort as State['sort']; render(); }
        if (savedQuery) setQuery(savedQuery);
        if (steer) { select(steer); announce(`Steer queued for ${ctx.byID.get(steer)!.label}`); }
    });
    surface.addEventListener('input', (event) => {
        const target = event.target as HTMLInputElement;
        if (target.id === 'query-input') setQuery(target.value);
    });
    if (options.keyboard !== false) document.addEventListener('keydown', (event) => {
        const target = event.target as HTMLElement;
        if (target.tagName === 'INPUT') return;
        if (event.key >= '1' && event.key <= '9') setMode(MODES[Number(event.key) - 1]!);
        if (event.key === '0') setMode(MODES[9]!);
        if (event.key === '-') setMode(MODES[10]!);
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const visible = ctx.steps.filter((step) => ctx.queryMatch(step, state.query));
            if (!visible.length) return;
            const current = visible.findIndex((step) => step.id === state.selection);
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            select(visible[(current + delta + visible.length) % visible.length]!.id);
        }
        if (event.key === '[') cycle(-1);
        if (event.key === ']') cycle(1);
        if (event.key === 'Backspace') { const prior = trail.back(); if (prior) select(prior.id, false); }
        if (event.key === 'Escape') { state.selection = ctx.steps[0]?.id ?? ''; render(); announce('Selection reset'); }
    });
    document.querySelectorAll<HTMLButtonElement>('[data-mode-button]').forEach((button) => {
        button.addEventListener('click', () => setMode(button.dataset.modeButton as Mode));
    });
    document.getElementById(options.directionID ?? 'direction')?.addEventListener('click', () => {
        document.body.dir = document.body.dir === 'rtl' ? 'ltr' : 'rtl';
        render();
    });

    render();
    return {
        mode: () => state.mode,
        selection: () => state.selection,
        query: () => state.query,
        sort: () => state.sort,
        modes: () => MODES.slice(),
        lines: () => ctx.steps.map((step) => step.id),
        edges: () => ctx.edges.map((edge) => edge.kind),
        links: () => ctx.neighbours(state.selection),
        visible: () => ctx.steps.filter((step) => ctx.queryMatch(step, state.query)).map((step) => step.id),
        branches: () => [...new Set(ctx.steps.map((step) => step.branch))],
        facts: () => ({ steps: ctx.steps, edges: ctx.edges }),
        setFacts: (next: WeaveFacts) => {
            ctx = createContext(next);
            if (!ctx.byID.has(state.selection)) state.selection = ctx.steps[0]?.id ?? '';
            render();
        },
        setMode, select, setQuery,
    };
};
