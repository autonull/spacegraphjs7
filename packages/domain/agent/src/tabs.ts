import { terminalDiff, type TerminalLine, type TerminalLineDiff } from 'spacegraphjs/terminal';

/** A committed entry; the same id survives a fork so a diff can compare branches. */
export interface TabEntry {
    readonly id: string;
    readonly text: string;
}

/** A conversation branch over committed entries, with its own replay prefix. */
export interface ConversationTab {
    readonly id: string;
    readonly label: string;
    readonly entries: readonly TabEntry[];
    readonly prefix: number;
    readonly parentID?: string;
    readonly forkAt?: number;
}

export interface TabModel {
    readonly tabs: readonly ConversationTab[];
    readonly active: string;
}

export type TabAction =
    | { readonly type: 'open'; readonly tab: ConversationTab }
    | { readonly type: 'select'; readonly id: string }
    | {
          readonly type: 'fork';
          readonly id: string;
          readonly from: string;
          readonly at: number;
          readonly label?: string;
      }
    | { readonly type: 'write'; readonly id: string; readonly entry: string }
    | { readonly type: 'replay'; readonly id: string; readonly prefix: number }
    | { readonly type: 'close'; readonly id: string };

const clampPrefix = (value: number, total: number): number =>
    total < 1 ? 0 : Math.max(1, Math.min(total, Math.trunc(value)));

/** Pure tab transitions. Hosts commit the corresponding fork fact; this model never writes it. */
export const reduceTabs = (state: TabModel, action: TabAction): TabModel => {
    const find = (id: string) => state.tabs.find((tab) => tab.id === id);
    switch (action.type) {
        case 'open':
            return find(action.tab.id)
                ? state
                : {
                      tabs: [...state.tabs, action.tab],
                      active: state.active || action.tab.id,
                  };
        case 'select':
            return !find(action.id) || state.active === action.id
                ? state
                : { ...state, active: action.id };
        case 'fork': {
            const parent = find(action.from);
            if (!parent || find(action.id)) return state;
            const at = clampPrefix(action.at, parent.entries.length);
            const child: ConversationTab = {
                id: action.id,
                label: action.label ?? `${parent.label} · fork`,
                entries: parent.entries.slice(0, at),
                prefix: at,
                ...(parent.id ? { parentID: parent.id, forkAt: at } : {}),
            };
            return { tabs: [...state.tabs, child], active: child.id };
        }
        case 'write': {
            const tab = find(action.id);
            if (!tab || !action.entry) return state;
            const entries = [
                ...tab.entries,
                { id: `${tab.id}:${tab.entries.length + 1}`, text: action.entry },
            ];
            return {
                ...state,
                tabs: state.tabs.map((entry) =>
                    entry.id === tab.id
                        ? { ...entry, entries, prefix: clampPrefix(entry.prefix, entries.length) }
                        : entry,
                ),
            };
        }
        case 'replay': {
            const tab = find(action.id);
            if (!tab) return state;
            const prefix = clampPrefix(action.prefix, tab.entries.length);
            return prefix === tab.prefix
                ? state
                : {
                      ...state,
                      tabs: state.tabs.map((entry) =>
                          entry.id === tab.id ? { ...entry, prefix } : entry,
                      ),
                  };
        }
        case 'close': {
            const tab = find(action.id);
            if (!tab || state.tabs.some((entry) => entry.parentID === tab.id)) return state;
            const tabs = state.tabs.filter((entry) => entry.id !== tab.id);
            const parent = tab.parentID ? find(tab.parentID) : undefined;
            return {
                tabs,
                active: state.active === tab.id ? (parent?.id ?? tabs[0]?.id ?? '') : state.active,
            };
        }
    }
};

export interface TabForkEdge {
    readonly id: string;
    readonly source: string;
    readonly target: string;
    readonly kind: 'fork';
    readonly at: number;
}

/** Fork edges are derived from a child's parent id; they never add graph data. */
export const tabForkEdges = (state: TabModel): readonly TabForkEdge[] =>
    state.tabs.flatMap((tab) =>
        tab.parentID
            ? [
                  {
                      id: `fork:${tab.id}`,
                      source: tab.parentID,
                      target: tab.id,
                      kind: 'fork' as const,
                      at: tab.forkAt ?? tab.entries.length,
                  },
              ]
            : [],
    );

export const tabLines = (tab: ConversationTab): readonly TerminalLine[] =>
    tab.entries.map((entry) => ({
        id: entry.id,
        kind: 'message',
        status: 'complete',
        label: entry.text,
        text: entry.text,
    }));

/** Parent/child comparison over one projection; ids survive the fork boundary. */
export const tabDiff = (
    state: TabModel,
    id: string = state.active,
    peerID?: string,
): TerminalLineDiff => {
    const tab = state.tabs.find((entry) => entry.id === id);
    const peer = state.tabs.find((entry) => entry.id === (peerID ?? tab?.parentID));
    return tab && peer
        ? terminalDiff(tabLines(peer), tabLines(tab))
        : { added: [], removed: [], changed: [] };
};

export interface TabPanelProps {
    readonly model: TabModel;
    readonly diff?: TerminalLineDiff;
    readonly showDiff?: boolean;
}

const esc = (value: string): string =>
    value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');

/** Native controls only; one `data-tab-action` id carries tab, fork, diff and replay. */
export const tabPanelHTML = ({ model, diff, showDiff = false }: TabPanelProps): string => {
    const active = model.tabs.find((tab) => tab.id === model.active);
    const total = active?.entries.length ?? 0;
    const prefix = active?.prefix ?? 0;
    const changed = diff?.changed ?? [];
    const diffHTML =
        !showDiff || !diff
            ? ''
            : `<div class="tab-diff" data-tab-diff>
        <div>added · ${diff.added.map(esc).join(', ') || 'none'}</div>
        <div>removed · ${diff.removed.map(esc).join(', ') || 'none'}</div>
        <div>changed · ${changed.map(esc).join(', ') || 'none'}</div>
    </div>`;
    const forks = tabForkEdges(model)
        .map(
            (edge) =>
                `<div data-tab-fork="${esc(edge.id)}">${esc(edge.source)} → ${esc(edge.target)} @ ${edge.at}</div>`,
        )
        .join('');
    return `<div class="tab-panel" role="group" aria-label="Conversation tabs">
        <div class="tab-list" role="tablist" aria-label="Conversation tabs">${model.tabs
            .map(
                (tab) =>
                    `<button type="button" role="tab" aria-selected="${tab.id === model.active}" tabindex="${tab.id === model.active ? 0 : -1}" data-tab-action="tab:${esc(tab.id)}" data-on="${tab.id === model.active}">${esc(tab.label)}</button>`,
            )
            .join('')}</div>
        <div class="tab-tools">
            <button type="button" data-tab-action="fork" aria-label="Fork this tab">FORK</button>
            <button type="button" data-tab-action="diff" aria-pressed="${showDiff}">DIFF</button>
            <label>REPLAY <input type="range" min="1" max="${Math.max(1, total)}" value="${prefix}" data-tab-action="replay" aria-label="Replay prefix" /></label>
            <output data-tab-step aria-live="polite">${prefix}/${total}</output>
        </div>${diffHTML}
        <div class="tab-forks">${forks}</div>
    </div>`;
};
