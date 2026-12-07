import '../../../packages/window-manager/src/graph-window.css';
import '../../../packages/domain/agent/src/team.css';
import '../../../packages/domain/agent/src/atlas.css';
import '../../../packages/domain/agent/src/inner-widget.css';
import '../../../packages/domain/agent/src/density.css';
import '../../../packages/domain/agent/src/tabs.css';
import '@spacegraphjs/weave/weave.css';
import { addEdge, addNode } from '@spacegraphjs/kernel';
import { mountComposer, type ComposerController } from 'spacegraphjs/composer';
import {
    demuxOp,
    dispatchKeys,
    el,
    errorMessage,
    plainKey,
    renderShortcuts as renderShortcutList,
    shiftedKey,
    TabRegistry,
    tabKernel,
    type KeyBinding,
    type KernelOp,
} from 'pi-kit';
import { entryIDFromNode } from './actions';
import { getJSON, postJSON, parse, type Health, type Scenario, type SessionInfo } from './api';
import { decodeAddress } from './address';
import { DurableHost } from './host';
import { lensCompletions } from './lens';
import { localFeed } from 'pi-kit/durable';
import { modeCompletions } from './modes';
import { replayFeed } from './replay';
import { provenanceFor } from './provenance';
import { isRung } from 'pi-kit/durable';
import { SCENARIOS, type ViewName } from 'pi-kit/durable';
import { STORIES } from './stories';
import { asOfFeed } from './time-travel';
import { forkOps } from 'pi-kit/durable';
import { version } from '../../../package.json';

const params = new URLSearchParams(location.search);
const theme = params.get('theme') ?? localStorage.getItem('theme');
if (theme === 'light' || theme === 'dark') document.documentElement.dataset['theme'] = theme;
const compact = decodeAddress(params.get('at'));
const shot = params.get('shot') ?? compact?.shot;
const scenario = params.get('scenario') ?? undefined;
const story =
    params.get('story') ??
    STORIES.find((entry) => entry.frames.some((frame) => 'shot' in frame && frame.shot === shot))
        ?.id;
const seed = params.get('seed') ?? 'fixed';
const replayID = params.get('replay') ?? undefined;
const asOf = params.get('asOf') === null ? compact?.asOf : Number(params.get('asOf'));
const observer = params.get('observer') === '1';
const rung = params.get('rung') ?? compact?.rung;
const initialRung = isRung(rung) ? rung : undefined;
const offline =
    Boolean(shot) ||
    Boolean(scenario) ||
    Boolean(replayID) ||
    asOf !== undefined ||
    params.get('offline') === '1';
const registry = new TabRegistry();
const labs = params.get('labs') === '1';
const host = new DurableHost(registry, offline, shot, seed, initialRung, labs);
const lang = params.get('lang');
if (lang) host.setLocale(lang);
el('help-version').textContent = version;
const syncLabsButton = (): void => {
    const pressed = String(host.weaveEnabled());
    for (const btn of document.querySelectorAll<HTMLElement>(
        '#toolbar-labs [data-action="weave"], #bottom-toolbar [data-bt-action="weave"]',
    )) {
        btn.setAttribute('aria-pressed', pressed);
    }
};
type FractalHandle = {
    readonly toggle: () => Promise<boolean>;
    readonly isActive: () => boolean;
    readonly camera: () =>
        { readonly zoom: number; readonly center: readonly [number, number, number] } | undefined;
};
const fractal = (): FractalHandle | undefined =>
    (window as unknown as { __fractal?: FractalHandle }).__fractal;
const toggleFractal = (): void => {
    const api = fractal();
    if (api) void api.toggle();
    else void import('./fractal').then((module) => void module.toggle());
};
host.onFractalExit = () => {
    const api = fractal();
    if (api?.isActive()) void api.toggle();
};
const readOnly = (action: string): boolean => {
    if (!observer && asOf === undefined) return false;
    host.announce(`read-only — ${action} through the owner server`, { tone: 'warn' });
    return true;
};
const announceError = (error: unknown): void =>
    host.announce(errorMessage(error), { tone: 'error' });
const announceStreamFailure = (message: string): void =>
    host.announce(message, {
        tone: 'error',
        actions: [{ label: 'Retry', run: () => location.reload() }],
    });

/** Exponential backoff configuration for EventSource reconnection. */
const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS = 30000;
const BACKOFF_FACTOR = 2;
const BACKOFF_JITTER = 0.1;

/**
 * Creates an EventSource with exponential backoff reconnection.
 * @param url - The EventSource URL
 * @param onMessage - Handler for incoming messages
 * @param label - Label for logging/announcements
 * @returns The EventSource instance
 */
function createEventSourceWithBackoff(
    url: string,
    onMessage: (event: MessageEvent) => void,
    label: string,
): EventSource {
    let attempt = 0;
    let events: EventSource | undefined;

    const connect = (): void => {
        events = new EventSource(url);
        events.onmessage = onMessage;
        events.onerror = () => {
            const delay = Math.min(
                BACKOFF_BASE_MS * BACKOFF_FACTOR ** attempt +
                    Math.random() * BACKOFF_BASE_MS * BACKOFF_FACTOR ** attempt * BACKOFF_JITTER,
                BACKOFF_MAX_MS,
            );
            attempt++;
            host.announce(
                `${label} stream interrupted — reconnecting in ${Math.round(delay / 1000)}s`,
                {
                    tone: 'warn',
                },
            );
            setTimeout(connect, delay);
        };
        events.onopen = () => {
            if (attempt > 0) {
                host.announce(`${label} stream reconnected`, { tone: 'ok' });
            }
            attempt = 0;
        };
    };

    connect();
    return events!;
}
const errorField = (id: 'prompt-error' | 'lens-error'): HTMLElement | null =>
    document.getElementById(id === 'prompt-error' ? 'prompt-input' : 'lens-input');
const visibleError = (id: 'prompt-error' | 'lens-error', message: string): void => {
    const target = el(id);
    target.textContent = message;
    target.hidden = false;
    errorField(id)?.setAttribute('aria-invalid', 'true');
    host.announce(message, { tone: 'error' });
};
const clearError = (id: 'prompt-error' | 'lens-error'): void => {
    const target = el(id);
    target.textContent = '';
    target.hidden = true;
    errorField(id)?.removeAttribute('aria-invalid');
};
if (observer) {
    el('app').dataset['observer'] = 'true';
    el('readonly-message').textContent =
        'Observer mode (read-only) — prompt and actions are hidden.';
}

const initialID =
    scenario ??
    shot ??
    replayID ??
    (asOf === undefined ? undefined : 'time-travel') ??
    'basic-turn';
let selectedID = initialID;
host.setFeedID(initialID);
if (params.get('instruments') === '1') {
    el('app').dataset['instruments'] = 'true';
    el('instruments-block').hidden = false;
}
host.onScrub = (seq) => {
    host.loadFeed(
        seq === undefined
            ? replayID
                ? replayFeed(replayID, seed)
                : localFeed(shot, seed, selectedID)
            : asOfFeed(selectedID, seq),
    );
};
if (asOf !== undefined) host.setAsOf(asOf);

let localOrdinal = 0;
let pendingRequestID: string | undefined;
let promptInFlight = false;

const setPromptBusy = (busy: boolean): void => {
    const button = el<HTMLButtonElement>('prompt-submit');
    button.dataset['busy'] = String(busy);
    button.disabled = busy;
    button.setAttribute('aria-busy', String(busy));
    const cancelButton = el<HTMLButtonElement>('prompt-cancel');
    cancelButton.hidden = !busy;
};

const localPrompt = (id: string, text: string): void => {
    const ordinal = ++localOrdinal;
    const user = `d:${id}:entry:local-${ordinal}-user`;
    const answer = `d:${id}:entry:local-${ordinal}-assistant`;
    const ops: KernelOp[] = [
        addNode(user, 'message', text, {
            runId: id,
            role: 'user',
            text,
            status: 'complete',
            lane: 'message',
        }),
        addNode(answer, 'message', 'Durable facts, navigable as a graph.', {
            runId: id,
            role: 'assistant',
            text: 'Durable facts, navigable as a graph.',
            status: 'complete',
            lane: 'message',
        }),
        addEdge('orders', `d:${id}:conversation`, user),
        addEdge('orders', user, answer),
    ];
    for (const op of ops) host.consume(id, op);
    host.announce(`Local answer for conversation ${id}`);
};

const cancelPrompt = async (): Promise<boolean> => {
    if (readOnly('cancel')) return false;
    const requestID = pendingRequestID;
    setPromptBusy(false);
    if (!requestID) {
        host.announce(
            offline ? 'Local answers are immediate — nothing to cancel' : 'No prompt to cancel',
        );
        return false;
    }
    pendingRequestID = undefined;
    promptInFlight = false;
    try {
        if (!offline) await postJSON(`/api/conversations/${registry.activeID()}/abort`);
        host.announce(`Cancelled ${requestID}`);
        return true;
    } catch (error) {
        announceError(error);
        return false;
    }
};

let composer: ComposerController | undefined;
const promptHistory: string[] = [];
let promptHistoryCursor = -1;

const fillComposer = (value: string): void => {
    const field = composer?.element;
    if (!field) return;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
};

const bindPrompt = (): void => {
    el('prompt-cancel').addEventListener('click', () => void cancelPrompt());
    el('prompt-rewind').addEventListener('click', () => void rewindTurn());
    el('prompt-redo').addEventListener('click', () => redoTurn());
    composer = mountComposer(el<HTMLTextAreaElement>('prompt-input'), {
        onSubmit: (text) => void submitPrompt(text),
    });
    host.onKernelChange(() => syncTurnControls());
    syncTurnControls();
    el<HTMLFormElement>('prompt-form').addEventListener('submit', (event) => {
        event.preventDefault();
        void submitPrompt(composer?.value().trim() ?? '');
    });
    const input = el<HTMLTextAreaElement>('prompt-input');
    input.addEventListener('keydown', (event) => {
        if (!promptHistory.length) return;
        if (event.key === 'ArrowUp' && !event.shiftKey) {
            event.preventDefault();
            promptHistoryCursor = Math.max(0, promptHistoryCursor - 1);
            fillComposer(promptHistory[promptHistoryCursor] ?? '');
        } else if (event.key === 'ArrowDown' && !event.shiftKey) {
            event.preventDefault();
            promptHistoryCursor = Math.min(promptHistory.length, promptHistoryCursor + 1);
            fillComposer(promptHistory[promptHistoryCursor] ?? '');
        }
    });
    input.addEventListener('input', () => {
        pendingCloseID = undefined;
    });
    input.addEventListener('paste', (event: ClipboardEvent) => {
        const isCodePaste =
            (event as unknown as { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean })
                .shiftKey &&
            ((event as unknown as { ctrlKey?: boolean }).ctrlKey ||
                (event as unknown as { metaKey?: boolean }).metaKey);
        if (isCodePaste) {
            event.preventDefault();
            const text = event.clipboardData?.getData('text') ?? '';
            composer?.element?.dispatchEvent(new Event('input', { bubbles: true }));
            const sel = window.getSelection();
            if (sel?.rangeCount) {
                const range = sel.getRangeAt(0);
                range.deleteContents();
                range.insertNode(document.createTextNode(`\n\`\`\`\n${text}\n\`\`\`\n`));
            }
        }
    });
};

const submitPrompt = async (text: string): Promise<void> => {
    if (!text || promptInFlight || readOnly('commit')) return;
    if (!registry.active() && !(await newConversation())) return;
    clearError('prompt-error');
    promptHistory.push(text);
    if (promptHistory.length > 50) promptHistory.shift();
    promptHistoryCursor = promptHistory.length;
    const mode = el<HTMLSelectElement>('prompt-mode').value as 'steer' | 'followUp';
    const started = performance.now();
    const requestID = offline ? undefined : `ui-${crypto.randomUUID()}`;
    if (requestID) {
        pendingRequestID = requestID;
        promptInFlight = true;
        setPromptBusy(true);
        host.announce('Sending prompt', {
            key: 'prompt',
            actions: [{ label: 'Cancel', run: () => void cancelPrompt() }],
        });
    }
    try {
        if (offline) {
            localPrompt(registry.activeID(), text);
            host.announce(
                `Local answer accepted ui-local-${localOrdinal} · ${Math.round(performance.now() - started)}ms`,
                { key: 'run' },
            );
        } else {
            const result = await postJSON<{ status: string; requestId: string }>(
                `/api/conversations/${registry.activeID()}/prompt`,
                { text, mode, requestId: requestID },
            );
            host.announce(
                `Prompt ${result.status} ${result.requestId} · ${Math.round(performance.now() - started)}ms`,
                { key: 'run', tone: result.status === 'failed' ? 'error' : 'ok' },
            );
        }
        composer?.clear();
    } catch (error) {
        visibleError('prompt-error', errorMessage(error));
    } finally {
        if (requestID) {
            promptInFlight = false;
            setPromptBusy(false);
            host.clearStatus('prompt');
        }
    }
};

type ForkResult = { readonly id: string; readonly entryID?: string } | undefined;

const rewinds = new Map<string, string>();

const forkAt = async (
    entryID: string | undefined,
    version: number | undefined,
): Promise<ForkResult> => {
    if (readOnly('fork')) return undefined;
    if (registry.list().length >= 10) {
        host.announce('Ten conversations open — close one before forking', { tone: 'warn' });
        return undefined;
    }
    const from = registry.activeID();
    const to = String(Number(from) + Math.max(10, registry.list().length * 10));
    try {
        if (offline) {
            registry.fork(from, to, version);
            if (entryID) for (const op of forkOps(from, to, entryID)) host.consume(to, op);
            host.setTab(to);
            return { id: to, entryID };
        }
        const result = await postJSON<{ id: string; entryId: string }>(
            `/api/conversations/${from}/fork`,
            entryID ? { entryId: entryID } : {},
        );
        if (!registry.get(result.id)) registry.add(result.id);
        host.setTab(result.id);
        return { id: result.id, entryID: result.entryId };
    } catch (error) {
        announceError(error);
        return undefined;
    }
};

const forkConversation = async (): Promise<boolean> => {
    const from = registry.activeID();
    const focus = host.address().focus;
    const tab = registry.get(from);
    const committedEntry = tab?.session.entries
        .map((entry) => entryIDFromNode(entry.id))
        .filter((id): id is string => Boolean(id))
        .at(-1);
    const entryID = entryIDFromNode(focus) ?? committedEntry;
    const version = focus && tab ? provenanceFor(tab, focus)?.sequence : undefined;
    const result = await forkAt(entryID, version);
    if (!result) return false;
    host.announce(`Forked conversation ${from} at ${result.entryID ?? 'the current entry'}`);
    return true;
};

const lastUserTurn = ():
    { readonly entryID: string | undefined; readonly text: string } | undefined => {
    const tab = registry.get(registry.activeID());
    const node = tab?.session
        .state()
        .nodes.filter((entry) => entry.kind === 'message' && entry.data?.['role'] === 'user')
        .at(-1);
    if (!tab || !node) return undefined;
    const index = tab.session.entries.findIndex(
        (entry) => entry.op.op === 'add-node' && entry.op.node.id === node.id,
    );
    const entryID =
        index > 0
            ? tab.session.entries
                  .slice(0, index)
                  .map((entry) => entryIDFromNode(entry.id))
                  .filter((value): value is string => Boolean(value))
                  .at(-1)
            : undefined;
    return { entryID, text: typeof node.data?.['text'] === 'string' ? node.data['text'] : '' };
};

const syncTurnControls = (): void => {
    const rewind = el<HTMLButtonElement>('prompt-rewind');
    const redo = el<HTMLButtonElement>('prompt-redo');
    const locked = Boolean(readOnly('fork'));
    const hasTurn = Boolean(lastUserTurn());
    const parent = rewinds.get(registry.activeID());
    const canRedo = Boolean(parent && registry.get(parent));
    const rewindReason = locked
        ? 'Rewinding is read-only here'
        : hasTurn
          ? 'Undo the last user turn by recording a fork at the previous entry'
          : 'No user turn to undo here';
    const redoReason = canRedo
        ? `Return to conversation ${parent}`
        : 'No rewind to redo in this tab';
    rewind.disabled = locked || !hasTurn;
    rewind.title = rewindReason;
    rewind.setAttribute('aria-label', rewindReason);
    redo.disabled = !canRedo;
    redo.title = redoReason;
    redo.setAttribute('aria-label', redoReason);
};

const rewindTurn = async (): Promise<boolean> => {
    if (readOnly('fork')) return false;
    const from = registry.activeID();
    const turn = lastUserTurn();
    if (!turn) {
        host.announce('No user turn to undo here', { tone: 'warn' });
        return false;
    }
    const result = await forkAt(turn.entryID, undefined);
    if (!result) return false;
    rewinds.set(result.id, from);
    fillComposer(turn.text);
    composer?.focus();
    syncTurnControls();
    host.announce(
        `Rewound before your last prompt — a fork at ${result.entryID ?? 'the start'} was recorded. Edit the prompt and send to continue.`,
    );
    return true;
};

const redoTurn = (): boolean => {
    const parent = rewinds.get(registry.activeID());
    if (!parent || !registry.get(parent)) return false;
    host.setTab(parent);
    syncTurnControls();
    host.announce(`Returned to conversation ${parent}`);
    return true;
};

const newConversation = async (): Promise<boolean> => {
    if (readOnly('create')) return false;
    if (registry.list().length >= 10) {
        host.announce('Ten conversations open — close one before starting another', {
            tone: 'warn',
        });
        return false;
    }
    try {
        if (offline) {
            const ids = registry
                .list()
                .map((tab) => Number(tab.id))
                .filter(Number.isFinite);
            const to = String(Math.max(0, ...ids) + 1);
            registry.add(to);
            host.setTab(to);
            host.announce(`New conversation ${to} in the local feed`);
        } else {
            const result = await postJSON<{ id: string }>('/api/conversations');
            if (!registry.get(result.id)) registry.add(result.id);
            host.setTab(result.id);
            host.announce(`New conversation ${result.id}`);
        }
        return true;
    } catch (error) {
        announceError(error);
        return false;
    }
};

let pendingCloseID: string | undefined;

const closeConversation = (id = registry.activeID()): boolean => {
    if (registry.list().length <= 1) {
        host.announce('Keep at least one conversation open', { tone: 'warn' });
        return false;
    }
    if (composer?.value().trim()) {
        if (pendingCloseID !== id) {
            pendingCloseID = id;
            host.announce('Unsent prompt — press Ctrl+W again to close', { tone: 'warn' });
            return false;
        }
    }
    pendingCloseID = undefined;
    return host.closeTab(id);
};

const localSessions = (): readonly SessionInfo[] =>
    registry.list().map((tab) => ({
        id: tab.id,
        status: 'idle',
        agent: null,
        name: `Conversation ${tab.id}`,
        preview: '',
        content: '',
        recap: 'No committed messages',
        messages: 0,
        updatedAt: 0,
        watched: true,
        archived: false,
        parentID: undefined,
    }));
const refreshSessions = async (): Promise<void> => {
    if (offline) {
        host.setSessionBrowser(localSessions());
        return;
    }
    host.setSessionBrowserLoading(true);
    try {
        const sessions = await getJSON<readonly SessionInfo[]>('/api/conversations');
        for (const session of sessions)
            if (session.watched && !registry.get(session.id)) registry.add(session.id);
        host.setSessionBrowser(sessions);
    } catch (error) {
        host.setSessionBrowserLoading(false);
        announceError(error);
    }
};
const openSession = async (id: string): Promise<boolean> => {
    if (readOnly('open')) return false;
    if (offline) {
        if (!registry.get(id)) {
            host.announce(`Unknown local session ${id}`, { tone: 'error' });
            return false;
        }
        host.setTab(id);
        host.announce(`Opened local session ${id}`);
        return true;
    }
    try {
        const result = await postJSON<{ readonly id: string }>(`/api/conversations/${id}/open`);
        if (!registry.get(result.id)) registry.add(result.id);
        host.setTab(result.id);
        host.announce(`Opened session ${result.id} in writable mode`);
        await refreshSessions();
        return true;
    } catch (error) {
        announceError(error);
        return false;
    }
};
const renameSession = async (id: string, name: string): Promise<boolean> => {
    if (readOnly('rename')) return false;
    if (offline) {
        host.announce('Renaming needs the owner server', { tone: 'warn' });
        return false;
    }
    try {
        const result = await postJSON<{ readonly name: string }>(`/api/conversations/${id}/name`, {
            name,
        });
        host.announce(`Renamed session ${id} to ${result.name}`);
        await refreshSessions();
        return true;
    } catch (error) {
        announceError(error);
        return false;
    }
};
const archiveSession = async (id: string, archive = true): Promise<boolean> => {
    if (readOnly('archive')) return false;
    if (offline) {
        host.announce('Archiving needs the owner server', { tone: 'warn' });
        return false;
    }
    try {
        const endpoint = archive
            ? `/api/conversations/${id}/archive`
            : `/api/conversations/${id}/unarchive`;
        await postJSON(endpoint);
        host.announce(`${archive ? 'Archived' : 'Unarchived'} session ${id}`);
        await refreshSessions();
        return true;
    } catch (error) {
        announceError(error);
        return false;
    }
};
const deleteSession = async (id: string): Promise<boolean> => {
    if (readOnly('delete')) return false;
    if (offline) {
        host.announce('Deleting needs the owner server', { tone: 'warn' });
        return false;
    }
    try {
        await fetch(`/api/conversations/${id}`, { method: 'DELETE' }).then((r) => parse(r));
        host.announce(`Deleted session ${id}`);
        if (registry.get(id)) registry.close(id);
        await refreshSessions();
        return true;
    } catch (error) {
        announceError(error);
        return false;
    }
};
const toggleSessionWatched = async (id: string, watched: boolean): Promise<boolean> => {
    if (readOnly('watch')) return false;
    if (offline) {
        host.announce('Watching needs the owner server', { tone: 'warn' });
        return false;
    }
    try {
        const method = watched ? 'POST' : 'DELETE';
        await fetch(`/api/conversations/${id}/watch`, { method }).then((r) => parse(r));
        host.announce(`${watched ? 'Watching' : 'Unwatching'} session ${id}`);
        await refreshSessions();
        return true;
    } catch (error) {
        announceError(error);
        return false;
    }
};
const bindFork = (): void => {
    el('fork-button').addEventListener('click', () => void forkConversation());
    el('new-button').addEventListener('click', () => void newConversation());
};

const bindApprove = (): void => {
    el('approve-button').addEventListener('click', async () => {
        if (readOnly('approve')) return;
        const id = registry.activeID();
        try {
            if (offline) {
                const task = registry
                    .get(id)
                    ?.session.state()
                    .nodes.find((node) => node.kind === 'task');
                if (task) {
                    host.consume(
                        id,
                        addNode(task.id, 'task', task.label, {
                            ...task.data,
                            status: 'complete',
                        }),
                    );
                }
                host.announce('Approved the sleeping task');
            } else {
                const result = await postJSON<{ status: string }>(
                    `/api/conversations/${id}/signal`,
                    { key: 'approve', value: true },
                );
                host.announce(`Approval ${result.status}`);
            }
        } catch (error) {
            announceError(error);
        }
    });
};

const bindCatalog = (): void => {
    el('catalog-button').addEventListener('click', async () => {
        const catalog = el('catalog');
        catalog.hidden = !catalog.hidden;
        if (catalog.hidden || el('scenario-list').childElementCount > 0) return;
        const scenarios: readonly Scenario[] = offline
            ? SCENARIOS.map((entry) => ({
                  id: entry.id,
                  question: entry.question,
                  description: entry.description,
              }))
            : await getJSON<readonly Scenario[]>('/api/scenarios');
        el('scenario-list').replaceChildren(
            ...scenarios.map((scenario) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'scenario';
                button.textContent = `${scenario.id} — ${scenario.description}`;
                button.addEventListener('click', async () => {
                    try {
                        const tier =
                            SCENARIOS.find((entry) => entry.id === scenario.id)?.tier ?? 'Core';
                        if (offline || tier === 'Next') {
                            history.replaceState(null, '', `?scenario=${scenario.id}`);
                            selectedID = scenario.id;
                            host.setFeedID(scenario.id);
                            host.loadFeed(localFeed(undefined, seed, scenario.id));
                            host.applyShot(scenario.id);
                            host.setStatus({
                                provider: 'local feed',
                                storage: 'fixture',
                                tasks:
                                    SCENARIOS.find((entry) => entry.id === scenario.id)?.tasks
                                        .length ?? 0,
                            });
                        } else {
                            const result = await postJSON<{ id: string }>(
                                `/api/scenarios/${scenario.id}/load`,
                            );
                            if (!registry.get(result.id)) registry.add(result.id);
                            selectedID = scenario.id;
                            host.setFeedID(scenario.id);
                            host.setTab(result.id);
                        }
                        catalog.hidden = true;
                        host.announce(`Loaded ${scenario.id}`);
                    } catch (error) {
                        announceError(error);
                    }
                });
                return button;
            }),
        );
    });
};

const bindLens = (): void => {
    const input = el<HTMLInputElement>('lens-input');
    const history: string[] = [];
    let cursor = -1;
    host.lensHistorySource = () => history;
    el<HTMLFormElement>('lens-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const query = input.value.trim();
        if (!query) return;
        if (!host.lens(query)) {
            visibleError('lens-error', `Unknown command: ${query}. Try “view diff”.`);
            return;
        }
        clearError('lens-error');
        history.push(query);
        cursor = history.length;
        input.value = '';
    });
    input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowUp' && history.length) {
            event.preventDefault();
            cursor = Math.max(0, cursor - 1);
            input.value = history[cursor]!;
        } else if (event.key === 'ArrowDown' && history.length) {
            event.preventDefault();
            cursor = Math.min(history.length, cursor + 1);
            input.value = history[cursor] ?? '';
        } else if (
            event.key === 'Tab' &&
            !event.shiftKey &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey
        ) {
            const modes = modeCompletions(input.value);
            const [completion] = modes.length ? modes : lensCompletions(input.value);
            if (!completion) return;
            event.preventDefault();
            input.value = completion;
        }
    });
};

let drawerTrigger: HTMLElement | undefined;

const closeDrawer = (): void => {
    el('drawer').hidden = true;
    delete el('app').dataset['drawerOpen'];
    for (const button of document.querySelectorAll<HTMLButtonElement>(
        '#rail .rail-icon[data-drawer]',
    ))
        button.setAttribute('aria-expanded', 'false');
    drawerTrigger?.focus();
    drawerTrigger = undefined;
    document.removeEventListener('keydown', trapDrawerFocus);
};

const openDrawer = (section: string, trigger: HTMLElement): void => {
    closeDrawer();
    drawerTrigger = trigger;
    el('drawer').hidden = false;
    el('app').dataset['drawerOpen'] = section;
    el('drawer-title').textContent = section;
    trigger.setAttribute('aria-expanded', 'true');
    host.refreshInsights();
    const panel = el('drawer').querySelector<HTMLElement>(`[data-section="${section}"]`);
    panel?.scrollIntoView({ block: 'nearest' });
    panel?.querySelector<HTMLElement>('button, input, select')?.focus();
    document.addEventListener('keydown', trapDrawerFocus);
};

function trapDrawerFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const drawer = el('drawer');
    if (drawer.hidden) return;
    const focusable = drawer.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
    }
}

const togglePresentation = (on?: boolean): void => {
    const next = on ?? el('app').dataset['present'] !== 'true';
    if (next) {
        closeDrawer();
    }
    el('app').dataset['present'] = String(next);
    const button = document.querySelector<HTMLButtonElement>('[data-action="present"]');
    button?.setAttribute('aria-pressed', String(next));
    const toolbarButton = document.querySelector<HTMLButtonElement>(
        '#toolbar-view [data-action="present"]',
    );
    toolbarButton?.setAttribute('aria-pressed', String(next));
    (next ? el('present-exit') : (button ?? toolbarButton ?? el('toolbar-controls'))).focus();
    host.announce(next ? 'Presentation mode — Shift+F to exit' : 'Presentation exited');
};

const closePriority = (): void => {
    // First priority: clear overlay pins when in transcript view
    if (host.getOverlayPins().length > 0) {
        host.clearOverlayPins();
        return;
    }

    const openMenu = document.querySelector<HTMLDetailsElement>(
        '#toolbar > details[open], #tab-overflow[open]',
    );
    if (openMenu) {
        openMenu.open = false;
        return;
    }
    if (host.doctorOpen()) {
        host.closeDoctor();
        return;
    }
    if (host.hudActive()) {
        host.closeHud();
        return;
    }
    const lensBar = el('lens-bar');
    if (lensBar && !lensBar.hidden) {
        host.toggleLens(false);
        return;
    }
    const panels: Array<{ id: string; fn: (trigger?: HTMLElement) => void; triggerKey: string }> = [
        {
            id: 'lab-mixed',
            fn: (trigger) => host.toggleMixedViewport(false, undefined, trigger),
            triggerKey: 'mixed',
        },
        {
            id: 'lab-weave',
            fn: (trigger) => {
                host.toggleWeave(false, trigger);
                syncLabsButton();
            },
            triggerKey: 'weave',
        },
        { id: 'lab-tabs', fn: (trigger) => host.toggleTabs(trigger), triggerKey: 'tabs' },
        { id: 'lab-team', fn: (trigger) => host.toggleTeam(trigger), triggerKey: 'team' },
        { id: 'lab-atlas', fn: (trigger) => host.toggleAtlas(trigger), triggerKey: 'atlas' },
    ];
    for (const { id, fn, triggerKey } of panels) {
        const panel = document.getElementById(id);
        if (panel && !panel.hidden) {
            const trigger = panelTriggers.get(triggerKey);
            fn(trigger);
            panelTriggers.delete(triggerKey);
            return;
        }
    }
    if (host.threadActive()) {
        host.exitThread();
        return;
    }
    if (host.consoleGrown()) {
        host.consoleGrow();
        return;
    }
    if (host.focusLensActive()) {
        host.exitFocusLens();
        return;
    }
    if (!el('help').hidden) host.toggleHelp(false);
    else if (!el('catalog').hidden) el('catalog').hidden = true;
    else if (!el('drawer').hidden) closeDrawer();
    else if (host.consoleBandZoomed()) host.consoleBandBack();
    // Last resort: return to the clean REPL home from any view.
    else if (host.currentView() !== 'transcript') host.setView('transcript');
};

const focusSelection = (): void => {
    const focus = host.address().focus;
    if (focus) host.focus(focus);
    else host.announce('Select a node to focus it');
};

const switchTab = (event: KeyboardEvent): void => {
    const tabs = registry.list();
    const index = tabs.findIndex((tab) => tab.id === registry.activeID());
    const delta = event.key === ']' ? 1 : -1;
    host.setTab(tabs[(index + delta + tabs.length) % tabs.length]!.id);
};

const WEAVE_KEYS = '1234567890-=_';

const KEY_BINDINGS: readonly KeyBinding[] = [
    {
        keys: '1–0 · - = _ · [ ] · ↑↓',
        label: 'Weave modes and selection (panel open)',
        category: 'Weave',
        match: (event) =>
            host.weaveEnabled() &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey &&
            !event.shiftKey &&
            (WEAVE_KEYS.includes(event.key) ||
                event.key === '[' ||
                event.key === ']' ||
                event.key === 'ArrowUp' ||
                event.key === 'ArrowDown'),
        run: (event) => {
            if (WEAVE_KEYS.includes(event.key)) host.setWeaveMode(WEAVE_KEYS.indexOf(event.key));
            else if (event.key === '[' || event.key === ']')
                host.cycleWeave(event.key === ']' ? 1 : -1);
            else host.stepWeave(event.key === 'ArrowDown' ? 1 : -1);
        },
    },
    {
        keys: 'Ctrl/⌘ K',
        label: 'Open Lens',
        whileTyping: true,
        category: 'Lens',
        match: (event) => (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k',
        run: () => {
            host.enableLabs();
            host.toggleLens(true);
        },
    },
    {
        keys: 'Ctrl/⌘ F',
        label: 'Find in console',
        whileTyping: true,
        category: 'Lens',
        match: (event) => (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f',
        run: () => host.consoleFocusSearch(),
    },
    {
        keys: 'F3 / Shift+F3',
        label: 'Next / previous console match',
        whileTyping: true,
        category: 'Lens',
        match: (event) => event.key === 'F3',
        run: (event) => {
            host.consoleFindNext(event.shiftKey ? -1 : 1);
        },
    },
    {
        keys: 'e',
        label: 'Focus neighbourhood',
        category: 'Lens',
        match: plainKey('e'),
        run: () => host.toggleFocusLens(),
    },
    {
        keys: 'z',
        label: 'View selection as lines',
        category: 'Lens',
        match: plainKey('z'),
        run: () => {
            host.viewSelection();
        },
    },
    {
        keys: 'Esc',
        label: 'Clear overlays / close panels',
        whileTyping: true,
        category: 'Panels',
        match: (event) => event.key === 'Escape',
        run: closePriority,
    },
    {
        keys: 'Ctrl/⌘ L',
        label: 'Clear the console view',
        whileTyping: true,
        category: 'Console',
        match: (event) => (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l',
        run: () => host.clearConsole(),
    },
    {
        keys: 'Ctrl/⌘ U',
        label: 'Clear the prompt line',
        whileTyping: true,
        category: 'Prompt',
        match: (event) => (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'u',
        run: () => {
            composer?.clear();
            composer?.focus();
        },
    },
    {
        keys: '?',
        label: 'Show shortcuts',
        category: 'Panels',
        match: (event) => event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey,
        run: () => host.toggleHelp(),
    },
    {
        keys: 'Alt+← / →',
        label: 'View history back and forward',
        whileTyping: true,
        category: 'Navigation',
        match: (event) => event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight'),
        run: (event) => {
            if (event.key === 'ArrowLeft') host.historyBack();
            else host.historyForward();
        },
    },
    {
        keys: '/',
        label: 'Focus prompt',
        category: 'Navigation',
        match: plainKey('/'),
        run: () => composer?.focus(),
    },
    {
        keys: 'Shift+F',
        label: 'Presentation mode',
        category: 'Navigation',
        match: (event) =>
            event.shiftKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'f',
        run: () => togglePresentation(),
    },
    {
        keys: 'g',
        label: 'Cycle overlay pins (transcript) / views',
        category: 'Navigation',
        match: plainKey('g'),
        run: () => host.cycleView(),
    },
    {
        keys: 'f',
        label: 'Focus selection',
        category: 'Navigation',
        match: plainKey('f'),
        run: focusSelection,
    },
    {
        keys: 'h',
        label: 'Toggle HUD follow',
        category: 'Navigation',
        match: plainKey('h'),
        run: () => host.toggleHudFollow(),
    },
    {
        keys: '0',
        label: 'Reset view',
        category: 'Navigation',
        match: plainKey('0'),
        run: () => host.resetView(),
    },
    {
        keys: 'm',
        label: 'Reset muting filters',
        category: 'Navigation',
        match: plainKey('m'),
        run: () => host.resetFilters(),
    },
    {
        keys: 'Shift+M',
        label: 'Open mode gallery',
        category: 'Navigation',
        match: shiftedKey('m'),
        run: () => host.openModeGallery(),
    },
    {
        keys: 'x',
        label: 'Grow graph from console line',
        category: 'Navigation',
        match: plainKey('x'),
        run: () => {
            host.setView('transcript');
            host.consoleGrow();
        },
    },
    {
        keys: 't',
        label: 'Toggle agent team (labs)',
        category: 'Labs',
        match: plainKey('t'),
        run: () => {
            host.enableLabs();
            host.toggleTeam();
        },
    },
    {
        keys: 'a',
        label: 'Toggle session atlas (labs)',
        category: 'Labs',
        match: plainKey('a'),
        run: () => {
            host.enableLabs();
            host.toggleAtlas();
        },
    },
    {
        keys: 'i',
        label: 'Toggle inner widgets (labs)',
        category: 'Labs',
        match: plainKey('i'),
        run: () => {
            host.enableLabs();
            host.openInnerTab();
        },
    },
    {
        keys: 'd',
        label: 'Toggle density kit (labs)',
        category: 'Labs',
        match: plainKey('d'),
        run: () => {
            host.enableLabs();
            host.toggleDensity();
        },
    },
    {
        keys: 'b',
        label: 'Toggle conversation branches (labs)',
        category: 'Labs',
        match: plainKey('b'),
        run: () => {
            host.enableLabs();
            host.toggleTabs();
        },
    },
    {
        keys: 'w',
        label: 'Toggle representation weave (labs)',
        category: 'Labs',
        match: plainKey('w'),
        run: () => {
            host.enableLabs();
            host.toggleWeave();
            syncLabsButton();
        },
    },
    {
        keys: 'Ctrl+Shift+W',
        label: 'Toggle mixed viewport (labs)',
        category: 'Labs',
        match: (event) =>
            (event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'w',
        run: () => {
            host.enableLabs();
            host.toggleMixedViewport();
        },
    },
    {
        keys: 'v',
        label: 'Toggle fractal workspace',
        category: 'Labs',
        match: plainKey('v'),
        run: toggleFractal,
    },
    {
        keys: 'm',
        label: 'Toggle survey plate (minimap)',
        category: 'Labs',
        match: plainKey('m'),
        run: () => host.setPreference('survey', host.preferences().survey === 'on' ? 'off' : 'on'),
    },
    {
        keys: 'Ctrl+C',
        label: 'Copy selected node IDs',
        whileTyping: true,
        category: 'Clipboard',
        match: (event) => (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c',
        run: () => {
            const sel = host.registry.active()?.view.selection;
            if (sel) copyToClipboard(sel);
        },
    },
    {
        keys: 'Ctrl+Shift+T',
        label: 'Toggle theme',
        category: 'Labs',
        match: (event) =>
            (event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 't',
        run: () => host.toggleTheme(),
    },
    {
        keys: 'Ctrl+Enter',
        label: 'Cancel and clear prompt',
        whileTyping: true,
        category: 'Prompt',
        match: (event) => (event.ctrlKey || event.metaKey) && event.key === 'Enter',
        run: () => {
            void cancelPrompt();
            composer?.clear();
        },
    },
    {
        keys: 'Shift+Z',
        label: 'Undo (rewind)',
        whileTyping: true,
        category: 'Prompt',
        match: (event) => event.shiftKey && event.key.toLowerCase() === 'z',
        run: () => void rewindTurn(),
    },
    {
        keys: 'Shift+Y',
        label: 'Redo',
        whileTyping: true,
        category: 'Prompt',
        match: (event) => event.shiftKey && event.key.toLowerCase() === 'y',
        run: () => void redoTurn(),
    },
    {
        keys: 'Shift+R',
        label: 'Fork at selected entry',
        category: 'Conversations',
        match: shiftedKey('r'),
        run: () => void forkConversation(),
    },
    {
        keys: 'n',
        label: 'New conversation',
        category: 'Conversations',
        match: plainKey('n'),
        run: () => void newConversation(),
    },
    {
        keys: '[ / ]',
        label: 'Switch tabs',
        category: 'Conversations',
        match: (event) => event.key === '[' || event.key === ']',
        run: switchTab,
    },
    {
        keys: 'Ctrl+W',
        label: 'Close conversation',
        whileTyping: true,
        category: 'Conversations',
        match: (event) => (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w',
        run: () => closeConversation(),
    },
];

const panelTriggers = new Map<string, HTMLElement>();
let tutorialController: { open(): void } | undefined;

const closeMenus = (except?: HTMLElement): void => {
    for (const menu of document.querySelectorAll<HTMLDetailsElement>('#toolbar > details[open]')) {
        if (menu !== except) menu.removeAttribute('open');
    }
};

const menuSummary = (item: HTMLElement): HTMLElement | undefined =>
    item.closest('details')?.querySelector<HTMLElement>('summary') ?? undefined;

const syncMenuView = (): void => {
    const active = el('view-badge').textContent;
    for (const item of document.querySelectorAll<HTMLElement>('#toolbar-view [data-menu-view]'))
        item.setAttribute('aria-checked', String(item.dataset['menuView'] === active));
};

const runMenuAction = (item: HTMLButtonElement): void => {
    const summary = menuSummary(item);
    const drawer = item.dataset['drawer'];
    if (drawer) {
        if (summary) openDrawer(drawer, summary);
        return;
    }
    const view = item.dataset['menuView'];
    if (view) {
        host.setView(view as ViewName);
        syncMenuView();
        return;
    }
    if (item.dataset['menu'] === 'new') void newConversation();
    else if (item.dataset['menu'] === 'fork') void forkConversation();
    else if (item.dataset['menu'] === 'close') closeConversation();
    else if (item.dataset['menu'] === 'undo') void rewindTurn();
    else if (item.dataset['menu'] === 'redo') redoTurn();
    else if (item.dataset['menu'] === 'approve') el('approve-button').click();
    else if (item.dataset['menu'] === 'permalink') el('permalink-button').click();
    else if (item.dataset['menu'] === 'focus') focusSelection();
    else if (item.dataset['menu'] === 'reset-view') host.resetView();
    else if (item.dataset['menu'] === 'follow') host.toggleHudFollow();
    else if (item.dataset['menu'] === 'scenarios') el('catalog-button').click();
    else if (item.dataset['menu'] === 'modes') host.openModeGallery();
    else if (item.dataset['menu'] === 'tutorial') tutorialController?.open();
    else if (item.dataset['menu'] === 'doctor') host.openDoctor();
    else if (item.dataset['menu'] === 'about') host.toggleHelp(true, summary);

    const action = item.dataset['action'] ?? item.dataset['btAction'];
    if (action === 'graph') host.cycleView();
    else if (action === 'atlas') {
        host.enableLabs();
        if (summary) panelTriggers.set('atlas', summary);
        host.toggleAtlas(summary);
    } else if (action === 'tabs') {
        host.enableLabs();
        if (summary) panelTriggers.set('tabs', summary);
        host.toggleTabs(summary);
    } else if (action === 'branches') {
        host.enableLabs();
        if (summary) panelTriggers.set('tabs', summary);
        host.toggleTabs(summary);
    } else if (action === 'team') {
        host.enableLabs();
        if (summary) panelTriggers.set('team', summary);
        host.toggleTeam(summary);
    } else if (action === 'weave') {
        host.enableLabs();
        host.toggleWeave(undefined, summary);
        syncLabsButton();
    } else if (action === 'density' || action === 'density-kit') {
        host.enableLabs();
        host.toggleDensity();
    } else if (action === 'inner') {
        host.enableLabs();
        host.openInnerTab();
    } else if (action === 'mixed') {
        host.enableLabs();
        host.toggleMixedViewport();
    } else if (action === 'fractal') toggleFractal();
    else if (action === 'theme') host.toggleTheme();
    else if (action === 'help') host.toggleHelp(true, summary);
    else if (action === 'present') togglePresentation();
};

const bindToolbar = (): void => {
    for (const menu of document.querySelectorAll<HTMLDetailsElement>('#toolbar > details')) {
        menu.addEventListener('toggle', () => {
            if (menu.open) closeMenus(menu);
        });
        for (const item of menu.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]'))
            item.addEventListener('click', () => {
                menu.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
                menu.removeAttribute('open');
                runMenuAction(item);
            });
    }
    for (const menu of document.querySelectorAll<HTMLDetailsElement>('#bottom-toolbar > details')) {
        menu.addEventListener('toggle', () => {
            if (menu.open) closeMenus(menu);
        });
        for (const item of menu.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]'))
            item.addEventListener('click', () => {
                menu.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
                menu.removeAttribute('open');
                runMenuAction(item);
            });
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>(
        '#bottom-toolbar > .toolbar-btn[data-bt-action]',
    )) {
        button.addEventListener('click', () => runMenuAction(button));
    }
    new MutationObserver(syncMenuView).observe(el('view-badge'), { childList: true });
    syncMenuView();

    // Lens input focus
    el('lens-input').addEventListener('focus', () => {
        host.enableLabs();
        host.toggleLens(true);
    });
    for (const button of document.querySelectorAll<HTMLButtonElement>(
        '#help-docs button[data-drawer]',
    )) {
        button.addEventListener('click', () => {
            const section = button.dataset['drawer'];
            const controlsSummary =
                document.querySelector<HTMLElement>('#toolbar-panels summary') ?? undefined;
            host.toggleHelp(false, controlsSummary);
            if (section && controlsSummary) {
                openDrawer(section, controlsSummary);
            }
        });
    }
    document.getElementById('help-doctor')?.addEventListener('click', () => {
        host.toggleHelp(false);
        host.openDoctor();
    });
    document.getElementById('doctor-close')?.addEventListener('click', () => host.closeDoctor());
    const copyCodeBlock = (event: Event): boolean => {
        const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>(
            '[data-code-copy]',
        );
        if (!button) return false;
        event.stopPropagation();
        const code = button.parentElement?.querySelector('code')?.textContent ?? '';
        if (!navigator.clipboard) {
            host.announce('Clipboard unavailable');
            return true;
        }
        void navigator.clipboard
            .writeText(code)
            .then(() => host.announce('Code block copied'))
            .catch(() => host.announce('Could not copy code block'));
        return true;
    };
    document.addEventListener('pointerdown', (event) => copyCodeBlock(event), true);
    document.addEventListener('click', (event) => copyCodeBlock(event), true);
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-orchestration]')) {
        button.addEventListener('click', () => {
            const verb = button.dataset['orchestration'];
            if (verb) host.consoleCommand(`/${verb}`);
        });
    }
    el('drawer-close').addEventListener('click', closeDrawer);
    el('console-reading-close').addEventListener('click', () => host.closeConsoleReading());
    el('present-exit').addEventListener('click', () => togglePresentation(false));
    document.addEventListener(
        'pointerdown',
        (event) => {
            const target = event.target as HTMLElement;
            if (!target.closest('#toolbar') && !target.closest('#bottom-toolbar')) closeMenus();
            if (!target.closest('#tab-overflow'))
                document.getElementById('tab-overflow')?.removeAttribute('open');
        },
        true,
    );
    document.addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        // Click outside focus overlay exits focus lens, except when activating a density tool
        const focusOverlay = el('focus-overlay');
        if (
            !focusOverlay.hidden &&
            !target.closest('#focus-overlay') &&
            !target.closest('#focus-inspector') &&
            !target.closest('[data-density-tool]')
        ) {
            host.exitFocusLens();
        }
    });
    document.addEventListener(
        'keydown',
        (event) => {
            if (event.key !== 'Escape') return;
            const open = document.querySelector<HTMLDetailsElement>(
                '#toolbar > details[open], #bottom-toolbar > details[open]',
            );
            if (!open) return;
            event.stopPropagation();
            closeMenus();
            open.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
        },
        true,
    );
};

const raisedDots = new Set<string>();
const bindCardFocus = (): void => {
    const canvas = el('canvas');
    const cards = (): readonly HTMLElement[] => [
        ...canvas.querySelectorAll<HTMLElement>('.durable-card'),
    ];
    const focusCard = (card: HTMLElement): void => {
        for (const other of cards()) other.tabIndex = -1;
        card.tabIndex = 0;
        card.focus();
    };
    document.querySelector('.skip-link')?.addEventListener('click', (event) => {
        event.preventDefault();
        const first = cards()[0];
        if (first) focusCard(first);
    });
    new MutationObserver(() => {
        const list = cards();
        if (list.length && !list.some((card) => card.tabIndex === 0)) list[0]!.tabIndex = 0;
    }).observe(canvas, { childList: true, subtree: true });
    canvas.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        const current = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(
            '.durable-card',
        );
        if (!current) return;
        const list = cards();
        const step = getComputedStyle(canvas).direction === 'rtl' ? -1 : 1;
        const next =
            list[
                (list.indexOf(current) +
                    (event.key === 'ArrowRight' ? step : -step) +
                    list.length) %
                    list.length
            ];
        if (!next) return;
        event.preventDefault();
        focusCard(next);
    });
    canvas.addEventListener('focusin', (event) => {
        const card = (event.target as HTMLElement).closest<HTMLElement>('.durable-card');
        if (card) {
            for (const other of cards()) other.tabIndex = other === card ? 0 : -1;
        }
        const band = card?.dataset['band'];
        const id = card?.closest<HTMLElement>('[data-node-id]')?.dataset['nodeId'];
        if (!id || !card || (band !== 'dot' && band !== 'chip') || raisedDots.has(id)) return;
        raisedDots.add(id);
        host.focus(id);
        queueMicrotask(() => {
            canvas
                .querySelector<HTMLElement>(`[data-node-id="${CSS.escape(id)}"] .durable-card`)
                ?.focus();
            raisedDots.delete(id);
        });
    });
    el('canvas').addEventListener('contextmenu', (event) => {
        if (host.address().view !== 'transcript') return;
        event.preventDefault();
        host.openConsoleMenu(event.clientX, event.clientY);
    });
    el('canvas').addEventListener('contextmenu', (event) => {
        if (host.address().view === 'transcript') return;
        const target = event.target as HTMLElement;
        const card = target.closest('.durable-card');
        if (!card) return;
        const nodeElement = card.closest('[data-node-id]') as HTMLElement | null;
        const nodeId = nodeElement?.dataset['nodeId'];
        if (!nodeId) return;
        event.preventDefault();
        void openCardContextMenu(event.clientX, event.clientY, nodeId);
    });
};

const bindEmpty = (): void => {
    el('empty-console').addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        const example = target.closest<HTMLElement>('[data-empty-prompt]');
        if (example?.dataset['emptyPrompt']) {
            fillComposer(example.dataset['emptyPrompt']);
            el<HTMLTextAreaElement>('prompt-input').focus({ preventScroll: true });
            el<HTMLFormElement>('prompt-form').requestSubmit();
            return;
        }
        if (target.closest('#empty-sessions')) {
            const controlsSummary =
                el<HTMLDetailsElement>('toolbar-controls').querySelector('summary')!;
            void refreshSessions().then(() => {
                openDrawer('sessions', controlsSummary);
            });
            return;
        }
        if (target.closest('#empty-scenarios')) {
            el('catalog-button').click();
            return;
        }
    });
};

const bindModeGallery = (): void => {
    const gallery = el('mode-gallery');
    el('mode-badge').addEventListener('click', () => host.openModeGallery());
    el('mode-gallery-close').addEventListener('click', () => host.closeModeGallery());
    const filter = el<HTMLInputElement>('mode-filter');
    filter.addEventListener('input', () => host.filterModeGallery(filter.value));
    gallery.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            host.stepModeGallery(event.key === 'ArrowDown' ? 1 : -1);
            return;
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            host.chooseModeGallery();
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            host.closeModeGallery();
        }
    });
    gallery.addEventListener('click', (event) => {
        const id = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-mode-id]')
            ?.dataset['modeId'];
        if (!id) return;
        host.applyMode(id);
        host.closeModeGallery();
    });
};

const bindTutorial = (): void => {
    const tutorial = el('tutorial');
    const steps = tutorial.querySelectorAll<HTMLElement>('.tutorial-step');
    const prevBtn = el('tutorial-prev');
    const nextBtn = el('tutorial-next');
    const doneBtn = el('tutorial-done');
    const closeBtn = el('tutorial-close');
    let currentStep = 0;

    const showStep = (index: number): void => {
        steps.forEach((step, i) => (step.hidden = i !== index));
        prevBtn.hidden = index === 0;
        nextBtn.hidden = index === steps.length - 1;
        doneBtn.hidden = index !== steps.length - 1;
        currentStep = index;
    };

    const openTutorial = (force = false): void => {
        if (!force && localStorage.getItem('onboardingComplete') === 'true') return;
        tutorial.hidden = false;
        showStep(0);
    };

    const closeTutorial = (): void => {
        tutorial.hidden = true;
        localStorage.setItem('onboardingComplete', 'true');
    };

    const nextStep = (): void => {
        if (currentStep < steps.length - 1) showStep(currentStep + 1);
    };

    const prevStep = (): void => {
        if (currentStep > 0) showStep(currentStep - 1);
    };

    nextBtn.addEventListener('click', nextStep);
    prevBtn.addEventListener('click', prevStep);
    doneBtn.addEventListener('click', closeTutorial);
    closeBtn.addEventListener('click', closeTutorial);

    // Also close on Escape
    tutorial.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeTutorial();
    });

    // Auto-open on first run - only when kernel is empty
    const checkAndOpenTutorial = (): void => {
        if (localStorage.getItem('onboardingComplete') === 'true') return;
        const hooks = host.hooks() as { ready: () => boolean; ops: () => number };
        if (!hooks.ready()) return;
        const tab = host.registry.active();
        const kernel = tab ? host.registry.get(tab.id)?.session.state() : undefined;
        const hasData = kernel && kernel.nodes.length > 0;
        const searchParams = new URLSearchParams(location.search);
        if (!hasData && !searchParams.has('shot') && !searchParams.has('scenario') && !offline) {
            requestAnimationFrame(() => openTutorial());
        }
    };

    // Check when host is ready and kernel has loaded (ops > 0)
    const checkReady = (): void => {
        const hooks = host.hooks() as { ready: () => boolean; ops: () => number };
        if (hooks.ready() && (hooks.ops() ?? 0) > 0) {
            checkAndOpenTutorial();
        } else {
            requestAnimationFrame(checkReady);
        }
    };
    checkReady();
    tutorialController = { open: () => openTutorial(true) };
};

const copyToClipboard = (text: string): void => {
    if (navigator.clipboard) {
        navigator.clipboard
            .writeText(text)
            .then(() => host.announce('Copied selection'))
            .catch(() => host.announce('Could not copy'));
    } else {
        host.announce('Clipboard unavailable');
    }
};

const openCardContextMenu = async (x: number, y: number, nodeId: string): Promise<void> => {
    const { Kernel } = await import('@spacegraphjs/kernel');
    const kernel = host.registry.active() ? tabKernel(host.registry.active()!) : new Kernel();
    const node = kernel.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const menu = document.createElement('menu');
    menu.className = 'card-context-menu';
    menu.style.position = 'fixed';
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.style.zIndex = '100';
    const items = [
        { label: 'Copy ID', text: nodeId },
        { label: 'Copy label', text: node.label ?? nodeId },
        {
            label: 'Copy summary',
            text: host.address().focus === nodeId ? 'Focused node' : node.kind,
        },
        { label: 'Copy permalink', text: new URL(host.permalink(), location.href).toString() },
    ];
    for (const item of items) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = item.label;
        button.addEventListener('click', async () => {
            if (navigator.clipboard) {
                await navigator.clipboard.writeText(item.text);
                host.announce(`Copied ${item.label.toLowerCase()}`);
            }
            document.body.removeChild(menu);
        });
        menu.appendChild(button);
    }
    document.body.appendChild(menu);
    menu.addEventListener('blur', () => document.body.removeChild(menu), { once: true });
    (menu.querySelector('button') as HTMLButtonElement)?.focus();
};

const PREFERENCE_KEYS = ['density', 'motion', 'tail', 'rung', 'lens'] as const;
const PREFERENCE_STORAGE = 'spacegraph.preferences';
const readPreferences = (): Record<string, string> => {
    try {
        const value: unknown = JSON.parse(localStorage.getItem(PREFERENCE_STORAGE) ?? '{}');
        if (!value || typeof value !== 'object') return {};
        return Object.fromEntries(
            Object.entries(value).filter(
                (entry): entry is [string, string] =>
                    PREFERENCE_KEYS.some((key) => key === entry[0]) && typeof entry[1] === 'string',
            ),
        );
    } catch {
        return {};
    }
};
const applyPreferences = (values: Readonly<Record<string, string>>, announce = false): void => {
    for (const key of PREFERENCE_KEYS) {
        const value = values[key];
        if (!value) continue;
        const select = el<HTMLSelectElement>(`pref-${key}`);
        if (select.value !== value) select.value = value;
        host.setPreference(key, value, announce);
    }
};
const bindPreferences = (): void => {
    for (const key of PREFERENCE_KEYS) {
        el<HTMLSelectElement>(`pref-${key}`).addEventListener('change', (event) => {
            const value = (event.target as HTMLSelectElement).value;
            localStorage.setItem(
                PREFERENCE_STORAGE,
                JSON.stringify({ ...readPreferences(), [key]: value }),
            );
            host.setPreference(key, value);
        });
    }
    window.addEventListener('storage', (event) => {
        if (event.key === PREFERENCE_STORAGE) applyPreferences(readPreferences());
    });
};

const bindChrome = (): void => {
    host.onAbort = cancelPrompt;
    host.onFork = forkConversation;
    host.onNew = newConversation;
    host.onCloseTab = closeConversation;
    host.onOpenSession = openSession;
    host.onRenameSession = renameSession;
    host.onArchiveSession = archiveSession;
    host.onDeleteSession = deleteSession;
    host.onToggleWatched = toggleSessionWatched;
    bindPrompt();
    bindEmpty();
    bindLens();
    bindFork();
    bindApprove();
    bindCatalog();
    bindToolbar();
    bindPreferences();
    bindCardFocus();
    bindTutorial();
    el('export-button').addEventListener('click', () => {
        const format = el<HTMLSelectElement>('export-format').value;
        host.export(format);
        host.announce(`Exporting ${format}`);
    });
    el('permalink-button').addEventListener('click', async () => {
        const link = new URL(host.permalink(), location.href);
        const api = fractal();
        const { writeFractalURL } = await import('@spacegraphjs/fractal-workspace');
        writeFractalURL(link, Boolean(api?.isActive()), api?.camera());
        history.replaceState(null, '', link.href);
        void navigator.clipboard
            ?.writeText(link.href)
            ?.then(() => host.announce('Permalink copied'))
            ?.catch(() => host.announce('Could not copy permalink'));
    });
    el<HTMLInputElement>('time-scrub').addEventListener('change', (event) =>
        host.scrubTo(Number((event.target as HTMLInputElement).value)),
    );
    el('time-present').addEventListener('click', () => host.scrubTo(undefined));
    el('readonly-return').addEventListener('click', () => host.scrubTo(undefined));
    el('route-prev').addEventListener('click', () => host.routeStep(-1));
    el('route-next').addEventListener('click', () => host.routeStep(1));
    el('compare-pin').addEventListener('click', () => host.pinCompare());
    el('compare-clear').addEventListener('click', () => host.clearCompare());
    el('filter-reset').addEventListener('click', () => host.resetFilters());
    const inspectorAction = (event: MouseEvent): void => {
        const action = (event.target as HTMLElement).closest<HTMLElement>('[data-inspector-action]')
            ?.dataset['inspectorAction'];
        if (action === 'fork') void forkConversation();
        if (action === 'read') host.readInTranscript();
    };
    el('inspector').addEventListener('click', inspectorAction);
    el('focus-inspector').addEventListener('click', inspectorAction);
    el<HTMLButtonElement>('focus-inspect-toggle').addEventListener('click', () =>
        host.toggleFocusInspector(),
    );
    el('thread-follow').addEventListener('click', () => {
        const id = host.address().focus;
        if (id) host.followThread(id);
        else host.announce('Select a node to follow its thread');
    });
    el('thread-next').addEventListener('click', () => host.nextThreadStep());
    bindModeGallery();
    renderShortcutList(el('help-shortcuts'), KEY_BINDINGS);
    document.addEventListener('keydown', (event) => dispatchKeys(event, KEY_BINDINGS));
};

const connect = async (): Promise<void> => {
    if (observer) {
        const info = await getJSON<{ readonly url: string | null; readonly readOnly: boolean }>(
            '/api/observer',
        );
        if (!info.url) {
            host.announce('No observer URL configured — set PI_DURABLE_OBSERVER_URL');
            return;
        }
        host.setStatus({ provider: 'observer', storage: 'read-only', tasks: 0 });
        host.onOpenSession = undefined;
        host.onRenameSession = undefined;
        try {
            host.setSessionBrowser(
                await getJSON<readonly SessionInfo[]>(`${info.url}/api/conversations`),
            );
            const health = await getJSON<{ cwd?: string }>(`${info.url}/api/health`);
            if (health.cwd) host.setWorkspaceIndicator(health.cwd);
        } catch (error) {
            announceError(error);
        }
        createEventSourceWithBackoff(
            `${info.url}/events/observe`,
            (event) =>
                demuxOp({ data: event.data, lastEventId: event.lastEventId }, (id, op) =>
                    host.consume(id, op),
                ),
            'Observer',
        );
        host.announce('Observer connected — read-only');
        return;
    }
    if (offline) {
        const selected =
            scenario ??
            shot ??
            replayID ??
            (asOf === undefined ? undefined : 'time-travel') ??
            'basic-turn';
        if (replayID) host.loadFeed(replayFeed(replayID, seed));
        else if (asOf !== undefined) host.loadFeed(asOfFeed(selected, asOf));
        else host.loadFeed(localFeed(shot, seed, selected));
        const source = replayID ? 'replay' : asOf !== undefined ? 'as-of' : 'fixture';
        const tasks = SCENARIOS.find((entry) => entry.id === selected)?.tasks.length ?? 0;
        host.setStatus({ provider: 'local feed', storage: source, tasks });
        host.setHealth(undefined);
        host.setCapabilities({ orchestration: true, codemode: true, images: true });
        host.applyShot(selected);
        if (replayID) host.announce(`Replayed ${replayID}`);
        else if (asOf !== undefined) host.announce(`Read-only view as of entry ${asOf}`);
        return;
    }
    try {
        const health = await getJSON<Health>('/api/health');
        host.setStatus({
            provider: health.provider,
            storage: health.storage,
            tasks: health.sleepingTasks,
            contextWindow: health.contextWindow,
        });
        host.setHealth(health);
        host.setCapabilities({
            orchestration: health.orchestration === true,
            codemode: health.capabilities?.codemode === true,
            images: health.capabilities?.images === true,
        });
        if (health.cwd) host.setWorkspaceIndicator(health.cwd);
        await refreshSessions();
    } catch (error) {
        host.loadFeed(localFeed(shot, seed));
        host.setStatus({ provider: 'local feed', storage: 'fixture', tasks: 1 });
        host.setHealth(undefined);
        host.setCapabilities({ orchestration: true, codemode: true, images: true });
        announceError(error);
        return;
    }
    createEventSourceWithBackoff(
        '/events',
        (event) =>
            demuxOp({ data: event.data, lastEventId: event.lastEventId }, (id, op) =>
                host.consume(id, op),
            ),
        'Event',
    );
};

const boot = async (): Promise<void> => {
    await host.mount(el('canvas'));
    bindChrome();
    host.markReady();
    await connect();
    if (story) host.setStory(story);
    if (['s', 'view', 'rung', 'layout', 'asOf', 'zoom'].some((key) => params.has(key)))
        host.applyPermalink(location.href);
    if (compact) host.applyAddress(compact);
    if (!host.registry.active() && offline) host.loadFeed(localFeed(shot, seed));
    if (!offline && !params.has('view') && !compact?.view) host.setView('transcript');
    host.refresh();
    syncTurnControls();
    applyPreferences(readPreferences());
    Object.assign(window, { __durable: host.hooks() });
    if (params.get('fractal') === '1' || compact?.fractal === 'on')
        void import('./fractal').then((module) => void module.activate());
};

void boot();
