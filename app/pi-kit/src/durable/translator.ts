import type { AgentEvent } from '@spacegraphjs/agent';
import { addEdge, addNode, type JsonValue, type KernelOp } from '@spacegraphjs/kernel';
import { opID } from '../ops';

export type DurableEntry = {
    readonly id: string | number;
    readonly kind: string;
    readonly data?: JsonValue;
    readonly model?: readonly {
        readonly role?: string;
        readonly content?: JsonValue;
        readonly [key: string]: JsonValue | undefined;
    }[];
    readonly head?: JsonValue;
    readonly byTaskId?: string | number;
};

export type DurableTaskState = {
    readonly status: string;
    readonly phase?: string;
    readonly until?: number;
    readonly signals?: readonly { readonly signal: string; readonly key: string }[];
    readonly on?: readonly (string | number)[];
    readonly policy?: string;
    readonly wake?: string;
    readonly outcome?: string;
    readonly attempt?: number;
    readonly failFast?: boolean;
    readonly mode?: string;
};

export type DurableTask = {
    readonly id: string | number;
    readonly kind?: string;
    readonly conversationId?: string | number;
    readonly owner?: string | number;
    readonly background?: boolean;
    readonly abortRequested?: boolean;
    readonly blocked?: string;
    readonly conversations?: readonly (string | number)[];
    readonly delegates?: readonly (string | number)[];
    readonly retryOf?: string | number;
    readonly reportBack?: string | number;
    /** Suffixes of existing nodes in this conversation that the task wrote. */
    readonly writes?: readonly (string | number)[];
    readonly state: DurableTaskState;
};

export type DurableView = {
    readonly conversation: { readonly id: string | number };
    readonly entries: readonly DurableEntry[];
    readonly docs?: Readonly<Record<string, JsonValue>>;
};

/** One op per stable id per stream: later revisions replace earlier ones. */
const dedupe = (ops: readonly KernelOp[]): KernelOp[] => {
    const byID = new Map<string, KernelOp>();
    for (const op of ops) byID.set(opID(op), op);
    return [...byID.values()];
};

const textOf = (content: JsonValue | undefined): string => {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content
        .map((part) =>
            part && typeof part === 'object' && !Array.isArray(part) && 'text' in part
                ? String(part.text ?? '')
                : '',
        )
        .join('');
};

export const entryText = (entry: DurableEntry): string => textOf(entry.model?.[0]?.content);

const recordOf = (value: unknown): Record<string, JsonValue> | undefined =>
    value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, JsonValue>)
        : undefined;

const contentParts = (entry: DurableEntry): readonly Record<string, JsonValue>[] => {
    const content = entry.model?.[0]?.content;
    return Array.isArray(content)
        ? content.flatMap((part): readonly Record<string, JsonValue>[] => {
              const record = recordOf(part);
              return record ? [record] : [];
          })
        : [];
};

export type ThinkingFact = { readonly text: string; readonly redacted: boolean };
/** Thinking is committed but never part of the visible message text; redacted payloads stay opaque. */
export const thinkingOf = (entry: DurableEntry): readonly ThinkingFact[] =>
    contentParts(entry)
        .filter((part) => part['type'] === 'thinking')
        .map((part) => ({
            text: typeof part['thinking'] === 'string' ? part['thinking'] : '',
            redacted: part['redacted'] === true,
        }))
        .filter((fact) => fact.text.length > 0 || fact.redacted);

export type ToolFacts = {
    readonly toolArgs?: string;
    readonly toolResult?: string;
    readonly durationMs?: number;
    readonly isError?: boolean;
    readonly diff?: string;
};
/** Structured tool facts already carried by the view; the node currently keeps only the name. */
export const toolFactsOf = (entry: DurableEntry): ToolFacts => {
    const data = recordOf(entry.data) ?? {};
    const message = recordOf(entry.model?.[0]);
    const parts = contentParts(entry);
    const call = parts.find((part) => part['type'] === 'toolCall');
    const result = message?.['role'] === 'toolResult' ? message : undefined;
    const details = recordOf(result?.['details']) ?? {};
    const content = result?.['content'];
    const resultText = Array.isArray(content)
        ? content
              .flatMap((part) => {
                  const record = recordOf(part);
                  return record && typeof record['text'] === 'string' ? [record['text']] : [];
              })
              .join('\n')
        : undefined;
    const duration = result?.['durationMs'] ?? data['durationMs'];
    const isError = result?.['isError'] ?? data['isError'];
    const diff = details['diff'] ?? data['diff'];
    return {
        ...(call?.['arguments'] !== undefined
            ? { toolArgs: JSON.stringify(call['arguments']) }
            : {}),
        ...(resultText ? { toolResult: resultText } : {}),
        ...(typeof duration === 'number' ? { durationMs: duration } : {}),
        ...(typeof isError === 'boolean' ? { isError } : {}),
        ...(typeof diff === 'string' ? { diff } : {}),
    };
};

export type Attribution = { readonly child: string; readonly owner?: string };
/** The child id is committed on the entry; nesting comes from its task, never from prose. */
export const attributionOf = (
    entry: DurableEntry,
    tasks: readonly DurableTask[],
): Attribution | undefined => {
    if (entry.byTaskId === undefined || entry.byTaskId === '') return undefined;
    const child = String(entry.byTaskId);
    const owner = tasks.find((task) => String(task.id) === child)?.owner;
    return { child, ...(owner === undefined ? {} : { owner: String(owner) }) };
};

const entryNodeKind = (entry: DurableEntry): string => {
    if (entry.kind === 'pi.user' || entry.kind === 'pi.assistant') return 'message';
    if (entry.kind === 'pi.tool-result' || entry.kind.startsWith('pi.tool')) return 'action';
    if (entry.kind === 'pi.reset' || entry.kind === 'pi.compaction') return 'boundary';
    return 'state';
};

export const entryNodeID = (prefix: string, entry: DurableEntry): string =>
    `${prefix}:${entryNodeKind(entry) === 'action' ? 'tool' : 'entry'}:${entry.id}`;

const liveAnswer = (view: DurableView): string | undefined => {
    const live = view.docs?.['pi.live'];
    if (!live || typeof live !== 'object' || Array.isArray(live)) return undefined;
    const message = (live as Record<string, JsonValue>)['message'];
    if (!message || typeof message !== 'object' || Array.isArray(message)) return undefined;
    return textOf((message as Record<string, JsonValue>)['content']) || undefined;
};

/** Every fact first becomes an AgentEvent; no Durable type crosses into the browser. */
export const toAgentEvents = (view: DurableView): readonly AgentEvent[] => {
    const runId = String(view.conversation.id);
    const events: AgentEvent[] = [{ type: 'run-start', runId }];
    for (const entry of view.entries) {
        const id = `entry:${entry.id}`;
        const text = entryText(entry);
        const at =
            typeof entry.data === 'object' && entry.data && 'at' in entry.data
                ? Number((entry.data as { at: JsonValue }).at)
                : undefined;
        if (entry.kind === 'pi.user' || entry.kind === 'pi.assistant') {
            events.push({
                type: 'message',
                runId,
                id,
                role: entry.kind === 'pi.user' ? 'user' : 'assistant',
                text,
                final: true,
                ...(at === undefined ? {} : { at }),
            });
        } else if (entryNodeKind(entry) === 'action') {
            const declared =
                entry.data && typeof entry.data === 'object' && !Array.isArray(entry.data)
                    ? (entry.data as { toolName?: JsonValue }).toolName
                    : undefined;
            events.push({
                type: 'action',
                runId,
                id: `tool:${entry.id}`,
                toolName: typeof declared === 'string' ? declared : entry.kind.replace(/^pi\./, ''),
                phase: 'end',
            });
        } else {
            events.push({ type: 'state', runId, id, reason: entry.kind, level: text });
        }
    }
    const partial = view.entries.some((entry) => entry.kind === 'pi.assistant')
        ? undefined
        : liveAnswer(view);
    if (partial)
        events.push({
            type: 'message',
            runId,
            id: 'live:answer',
            role: 'assistant',
            text: partial,
            final: false,
        });
    events.push({ type: 'run-settled', runId });
    return events;
};

const eventOps = (conversationID: string | number, events: readonly AgentEvent[]): KernelOp[] => {
    const prefix = `d:${conversationID}`;
    const runID = `${prefix}:run`;
    const ops: KernelOp[] = [];
    for (const event of events) {
        switch (event.type) {
            case 'run-start':
                ops.push(
                    addNode(runID, 'run', 'Conversation run', {
                        runId: String(conversationID),
                        status: 'active',
                        lane: 'run',
                    }),
                );
                break;
            case 'run-settled':
                ops.push(
                    addNode(runID, 'run', 'Conversation run', {
                        runId: String(conversationID),
                        status: 'settled',
                        lane: 'run',
                    }),
                );
                break;
            case 'message': {
                const streaming = event.final === false;
                const id = `${prefix}:${event.id ?? event.role}`;
                ops.push(
                    addNode(
                        id,
                        'message',
                        event.text || (streaming ? 'Answering…' : `${event.role} message`),
                        {
                            runId: String(conversationID),
                            role: event.role,
                            text: event.text ?? '',
                            status: streaming ? 'pending' : 'complete',
                            lane: 'message',
                            ...(event.at === undefined ? {} : { at: event.at }),
                        },
                    ),
                );
                break;
            }
            case 'action': {
                const id = `${prefix}:${event.id ?? event.toolName}`;
                ops.push(
                    addNode(id, 'action', event.toolName, {
                        runId: String(conversationID),
                        toolName: event.toolName,
                        status: event.phase === 'end' ? 'complete' : 'active',
                        lane: 'action',
                    }),
                );
                break;
            }
            case 'state': {
                const id = `${prefix}:${event.id ?? event.reason}`;
                ops.push(
                    addNode(id, 'state', event.level || event.reason, {
                        runId: String(conversationID),
                        status: 'complete',
                        reason: event.reason,
                        lane: 'message',
                    }),
                );
                break;
            }
            default:
                break;
        }
    }
    return ops;
};

const docOps = (
    conversationID: string | number,
    docs: Readonly<Record<string, JsonValue>>,
): KernelOp[] => {
    const prefix = `d:${conversationID}`;
    const kinds: Readonly<Record<string, string>> = {
        'pi.usage': 'artifact',
        'pi.agent': 'config',
        'pi.provider': 'config',
        'pi.live': 'run',
        'pi.settings': 'config',
        'pi.env': 'config',
        'pi.extension': 'config',
        'pi.instructions': 'config',
        'pi.error': 'config',
        'pi.trace': 'state',
    };
    return Object.entries(docs).flatMap(([kind, doc]) => {
        if (kind === 'pi.inbox') {
            const items =
                doc && typeof doc === 'object' && !Array.isArray(doc) && 'items' in doc
                    ? doc.items
                    : [];
            if (!Array.isArray(items)) return [];
            return items.map((item) => {
                const id =
                    item && typeof item === 'object' && 'id' in item ? String(item.id) : 'pending';
                return addNode(`${prefix}:inbox:${id}`, 'pending', `Pending ${id}`, {
                    runId: String(conversationID),
                    status: 'pending',
                    inboxId: id,
                });
            });
        }
        const nodeKind = kinds[kind] ?? 'artifact';
        const known = kind in kinds;
        const status = kind === 'pi.error' ? 'failed' : known ? 'complete' : 'deferred';
        const data: Record<string, JsonValue> = {
            runId: String(conversationID),
            status,
            doc: kind,
            json: JSON.stringify(doc).slice(0, 400),
        };
        if (!known) data.deferred = true;
        if (kind === 'pi.trace') data.trace = doc;
        if (kind === 'pi.usage' && doc && typeof doc === 'object' && !Array.isArray(doc)) {
            const usage = doc as Record<string, JsonValue>;
            for (const key of ['totalTokens', 'inputTokens', 'outputTokens', 'cost']) {
                const value = usage[key];
                if (typeof value === 'number') data[key] = value;
            }
        }
        if (kind === 'pi.error' && doc && typeof doc === 'object' && !Array.isArray(doc)) {
            if ('reason' in doc) data.error = doc.reason;
            if ('recovery' in doc) data.recovery = doc.recovery;
        }
        return [addNode(`${prefix}:${kind.replace(/^pi\./, '')}`, nodeKind, kind, data)];
    });
};

export const translateTasks = (
    conversationID: string | number,
    tasks: readonly DurableTask[],
): readonly KernelOp[] => dedupe(taskOps(conversationID, tasks));

const taskOps = (conversationID: string | number, tasks: readonly DurableTask[]): KernelOp[] => {
    const prefix = `d:${conversationID}`;
    return tasks.flatMap((task) => {
        const id = `${prefix}:task:${task.id}`;
        const status = task.state.status;
        const data: Record<string, JsonValue> = {
            runId: String(conversationID),
            taskId: String(task.id),
            status,
            phase: task.state.phase ?? '',
            kind: task.kind ?? 'task',
        };
        if (task.state.until !== undefined) data.until = task.state.until;
        if (task.state.signals)
            data.signals = task.state.signals.map((signal) => signal.key).join(',');
        if (task.state.on) data.on = task.state.on.map(String).join(',');
        if (task.state.policy !== undefined) data.policy = task.state.policy;
        if (task.state.wake !== undefined) data.wake = task.state.wake;
        if (task.state.outcome !== undefined) data.outcome = task.state.outcome;
        if (task.state.attempt !== undefined) data.attempt = task.state.attempt;
        if (task.state.failFast !== undefined) data.failFast = task.state.failFast;
        if (task.state.mode !== undefined) data.mode = task.state.mode;
        if (task.background !== undefined) data.background = task.background;
        if (task.abortRequested !== undefined) data.abortRequested = task.abortRequested;
        if (task.blocked !== undefined) data.blocked = task.blocked;
        if (task.conversations) data.conversations = task.conversations.map(String).join(',');
        if (task.reportBack !== undefined) data.reportBack = task.reportBack;
        if (task.retryOf !== undefined) data.retryOf = String(task.retryOf);
        const ops: KernelOp[] = [addNode(id, 'task', `Task ${task.id}`, data)];
        if (task.writes)
            for (const write of task.writes)
                ops.push(addEdge('writes', id, `${prefix}:${String(write)}`));
        if (task.owner !== undefined) ops.push(addEdge('owns', `${prefix}:task:${task.owner}`, id));
        if (task.state.on)
            for (const on of task.state.on)
                ops.push(addEdge('waiting.on', id, `${prefix}:task:${on}`));
        if (task.state.signals)
            for (const signal of task.state.signals) {
                ops.push(
                    addNode(`${prefix}:signal:${signal.key}`, 'pending', `Signal ${signal.key}`, {
                        runId: String(conversationID),
                        status: 'pending',
                        signal: signal.signal,
                        key: signal.key,
                    }),
                );
                ops.push(addEdge('sleeps-on', id, `${prefix}:signal:${signal.key}`));
            }
        if (task.delegates)
            for (const child of task.delegates)
                ops.push(addEdge('delegates', id, `${prefix}:task:${child}`));
        if (task.retryOf !== undefined)
            ops.push(addEdge('retry', id, `${prefix}:task:${task.retryOf}`));
        return ops;
    });
};

/** Fold a structural Durable view into stable, idempotent ops. */
export const translateView = (
    conversationID: string | number,
    view: DurableView,
    tasks: readonly DurableTask[] = [],
): readonly KernelOp[] => {
    const prefix = `d:${conversationID}`;
    const first = view.entries[0] ? entryNodeID(prefix, view.entries[0]) : `${prefix}:conversation`;
    const ops: KernelOp[] = [
        addNode(`${prefix}:conversation`, 'conversation', `Conversation ${conversationID}`, {
            runId: String(conversationID),
            status: 'complete',
        }),
        ...eventOps(conversationID, toAgentEvents(view)),
        ...docOps(conversationID, view.docs ?? {}),
        ...taskOps(conversationID, tasks),
    ];
    for (const entry of view.entries) {
        const facts: Record<string, JsonValue> = {};
        const thoughts = thinkingOf(entry);
        if (thoughts.length) {
            facts['thinking'] = thoughts
                .map((fact) => fact.text)
                .filter(Boolean)
                .join('\n');
            facts['redacted'] = thoughts.some((fact) => fact.redacted);
        }
        const tool = toolFactsOf(entry);
        if (tool.toolArgs !== undefined) facts['toolArgs'] = tool.toolArgs;
        if (tool.toolResult !== undefined) facts['toolResult'] = tool.toolResult;
        if (tool.durationMs !== undefined) facts['durationMs'] = tool.durationMs;
        if (tool.isError !== undefined) facts['isError'] = tool.isError;
        if (tool.diff !== undefined) facts['diff'] = tool.diff;
        const attribution = attributionOf(entry, tasks);
        if (attribution) {
            facts['byTaskId'] = attribution.child;
            if (attribution.owner !== undefined) facts['ownerTaskId'] = attribution.owner;
        }
        if (!Object.keys(facts).length) continue;
        const id = entryNodeID(prefix, entry);
        const index = ops.findIndex((op) => op.op === 'add-node' && op.node.id === id);
        const op = ops[index];
        if (op?.op === 'add-node')
            ops[index] = { ...op, node: { ...op.node, data: { ...op.node.data, ...facts } } };
    }
    const liveID = `${prefix}:live:answer`;
    if (
        view.docs &&
        'pi.live' in view.docs &&
        !ops.some((op) => op.op === 'add-node' && op.node.id === liveID)
    )
        ops.push({ op: 'remove-node', id: liveID });
    for (const entry of view.entries) {
        const data =
            entry.data && typeof entry.data === 'object' && !Array.isArray(entry.data)
                ? (entry.data as Record<string, JsonValue>)
                : undefined;
        const path = data?.['path'];
        if (typeof path !== 'string') continue;
        const id = entryNodeID(prefix, entry);
        const index = ops.findIndex((op) => op.op === 'add-node' && op.node.id === id);
        if (index < 0) continue;
        const op = ops[index]!;
        if (op.op === 'add-node')
            ops[index] = { ...op, node: { ...op.node, data: { ...op.node.data, path } } };
    }
    for (const entry of view.entries) {
        if (entryNodeKind(entry) !== 'boundary') continue;
        const boundaryID = entryNodeID(prefix, entry);
        const index = ops.findIndex((op) => op.op === 'add-node' && op.node.id === boundaryID);
        if (index >= 0) ops.splice(index, 1);
        ops.push(
            addNode(boundaryID, 'boundary', entry.kind, {
                runId: String(conversationID),
                status: 'complete',
                reason: entry.kind,
                ...(entry.head === undefined ? {} : { head: entry.head }),
            }),
        );
        if (entry.head !== undefined)
            ops.push(addEdge('checkpoint', boundaryID, `${prefix}:entry:${String(entry.head)}`));
    }
    let previous = `${prefix}:conversation`;
    for (const entry of view.entries) {
        const id = entryNodeID(prefix, entry);
        ops.push(addEdge('orders', previous, id));
        previous = id;
    }
    return dedupe(ops);
};

/** Fork is a real Durable link, so the child gets a `fork` edge back to its source entry. */
export const forkOps = (
    parentID: string | number,
    childID: string | number,
    entryID: string | number,
): readonly KernelOp[] => [
    addNode(`d:${childID}:conversation`, 'conversation', `Conversation ${childID}`, {
        runId: String(childID),
        status: 'complete',
    }),
    addNode(`d:${childID}:fork`, 'boundary', `Forked at ${entryID}`, {
        runId: String(childID),
        status: 'complete',
        forkOf: String(parentID),
        entryId: String(entryID),
    }),
    addEdge('fork', `d:${childID}:conversation`, `d:${parentID}:entry:${entryID}`),
    addEdge('forkedFrom', `d:${childID}:conversation`, `d:${parentID}:conversation`),
];
