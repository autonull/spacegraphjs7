import { addNode, foldKernelOps, type KernelOp } from '@spacegraphjs/kernel';
import { sourceJoins, sourceOps } from './source-plan';
import { translateView, type DurableEntry, type DurableTask, type DurableView } from './translator';

export type ScenarioTier = 'Core' | 'Next';
export type ViewName = 'graph' | 'tasks' | 'timeline' | 'diff' | 'trace' | 'docs' | 'transcript' | 'spine';
export const VIEW_NAMES: readonly ViewName[] = [
    'graph',
    'tasks',
    'timeline',
    'diff',
    'trace',
    'docs',
    'transcript',
    'spine',
];

export type Scenario = {
    readonly id: string;
    readonly title: string;
    readonly question: string;
    readonly description: string;
    readonly tier: ScenarioTier;
    readonly row: string;
    readonly rail: ViewName;
    readonly view: DurableView;
    readonly tasks: readonly DurableTask[];
    readonly extraOps?: readonly KernelOp[];
    readonly fork?: boolean;
    readonly expected: {
        readonly nodes: readonly string[];
        readonly edges: readonly string[];
    };
    readonly test: string;
};

const message = (
    id: string,
    role: 'user' | 'assistant' | 'system',
    content: string,
): DurableEntry => ({
    id,
    kind: role === 'system' ? 'pi.system' : `pi.${role}`,
    model: [{ role, content }],
});

const tool = (id: string, name: string): DurableEntry => ({
    id,
    kind: 'pi.tool-result',
    model: [{ role: 'tool', content: [{ type: 'text', text: `${name} ok` }] }],
    data: { toolName: name, status: 'complete' },
});

const boundary = (id: string, kind: string, head?: string): DurableEntry => ({
    id,
    kind,
    head,
    model: [{ role: 'system', content: `${kind} boundary` }],
});

const sleeping = (id: string): DurableTask => ({
    id,
    kind: 'durable.approval',
    state: {
        status: 'sleeping',
        phase: 'ask',
        signals: [{ signal: 'durable.approval', key: 'approve' }],
        until: Date.UTC(2030, 0, 1),
    },
});

const answered = (id: string): DurableTask => ({
    id,
    kind: 'durable.approval',
    state: { status: 'terminal', phase: 'answered', outcome: 'completed' },
});

const base = (
    id: string,
    question: string,
    answer: string,
    docs: DurableView['docs'] = {},
): DurableView => ({
    conversation: { id: Number(id) || 1 },
    entries: [
        message(`${id}-user`, 'user', question),
        message(`${id}-answer`, 'assistant', answer),
    ],
    docs: {
        'pi.agent': { model: { provider: 'faux', modelId: 'faux-1' } },
        'pi.provider': { sessionId: id },
        'pi.usage': { totalTokens: 8 },
        'pi.inbox': { items: [] },
        'pi.live': {},
        ...docs,
    },
});

const scenario = (
    value: Omit<Scenario, 'view' | 'tasks' | 'expected'> & {
        readonly view?: DurableView;
        readonly tasks?: readonly DurableTask[];
        readonly expected?: Scenario['expected'];
    },
): Scenario => {
    const id = value.id;
    const view = value.view ?? base(id, value.question, value.description);
    const tasks = value.tasks ?? [];
    const prefix = `d:${view.conversation.id}`;
    return {
        ...value,
        view,
        tasks,
        expected: value.expected ?? {
            nodes: [
                `${prefix}:conversation`,
                `${prefix}:entry:${id}-user`,
                `${prefix}:entry:${id}-answer`,
            ],
            edges: ['orders'],
        },
    };
};

/** A 4 × 4 RGBA PNG, generated once with zlib and kept as a deterministic fixture. */
const TINY_PNG =
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAMUlEQVR4nBXIQREAMAzDsAALsMIxiPDzbnoqCTZ4wQWTYotXXH8c9vAOdz+GHd5wwwd8yCUxWFpdYwAAAABJRU5ErkJggg==';

/** One named, deterministic scenario per coverage row in TODO12 §2. */
export const SCENARIOS: readonly Scenario[] = [
    scenario({
        id: 'basic-turn',
        title: 'One durable turn',
        question: 'Capital of France?',
        description: 'A faux answer committed as an assistant entry.',
        tier: 'Core',
        row: 'Quick Start',
        rail: 'graph',
        view: {
            ...base('1', 'Capital of France?', 'Paris.'),
            entries: [
                boundary('1-guide', 'pi.instructions', '1-user'),
                message('1-user', 'user', 'Capital of France?'),
                tool('1-lookup', 'lookup'),
                tool('1-format', 'format'),
                message('1-answer', 'assistant', 'Paris.'),
                message('1-follow', 'user', 'And its population?'),
                tool('1-population', 'population'),
                message('1-final', 'assistant', 'About 2.1 million in the city.'),
                message('1-source', 'user', 'Show the source.'),
                tool('1-source-tool', 'source'),
                message('1-source-answer', 'assistant', 'pi.usage records the call.'),
                message('1-summary', 'user', 'Summarize.'),
                tool('1-summary-tool', 'summarize'),
                message('1-resume', 'assistant', 'One turn, committed.'),
            ],
        },
        tasks: [sleeping('2')],
        test: 'first-run.spec.ts',
        expected: {
            nodes: ['d:1:conversation', 'd:1:entry:1-user', 'd:1:entry:1-answer', 'd:1:task:2'],
            edges: ['orders'],
        },
    }),
    scenario({
        id: 'sleeping-approval',
        title: 'A parked approval',
        question: 'Allow the sleeping task to wake?',
        description: 'A task asleep on the approve signal with a deadline.',
        tier: 'Core',
        row: 'Hooks',
        rail: 'tasks',
        view: base('1', 'Allow the sleeping task to wake?', 'Waiting on approval.'),
        tasks: [sleeping('2')],
        test: 'first-run.spec.ts',
        expected: { nodes: ['d:1:task:2', 'd:1:signal:approve'], edges: ['sleeps-on'] },
    }),
    scenario({
        id: 'fork-tabs',
        title: 'Forked tabs',
        question: 'Can two conversations stay open with independent state?',
        description: 'A child conversation with a fork edge back to its source.',
        tier: 'Core',
        row: 'More Conversations and Forks',
        rail: 'graph',
        fork: true,
        view: base('2', 'Capital of France?', 'Paris.'),
        test: 'tabs.test.ts',
        expected: { nodes: ['d:2:fork'], edges: ['fork', 'forkedFrom'] },
    }),
    scenario({
        id: 'resumed',
        title: 'Resumed without duplicates',
        question: 'Does a retried request id produce one answer?',
        description: 'A reopened conversation with a settled submission.',
        tier: 'Core',
        row: 'Persist and Resume',
        rail: 'graph',
        view: base('1', 'Capital of France?', 'Paris.'),
        tasks: [answered('2')],
        test: 'first-run.spec.ts',
        expected: { nodes: ['d:1:task:2'], edges: ['orders'] },
    }),
    scenario({
        id: 'task-graph',
        title: 'Task graph',
        question: 'Can I see committed task owners and waits?',
        description: 'The same kernel placed as a task view.',
        tier: 'Next',
        row: 'Task Graph',
        rail: 'tasks',
        view: base('1', 'What can this workspace show?', 'Durable facts, navigable as a graph.'),
        tasks: [sleeping('2')],
        test: 'first-run.spec.ts',
        expected: { nodes: ['d:1:task:2', 'd:1:signal:approve'], edges: ['sleeps-on'] },
    }),
    scenario({
        id: 'orchestration',
        title: 'Orchestration plan',
        question: 'Can I read a plan as committed tasks?',
        description: 'An orchestrator, a sleeping gate, a steered worker and a retry successor.',
        tier: 'Next',
        row: 'Orchestration',
        rail: 'tasks',
        view: base('1', 'Delegate a plan', 'Durable facts, navigable as a graph.', {
            'pi.inbox': { items: [] },
        }),
        tasks: [
            {
                id: '2',
                kind: 'durable.orchestrator',
                delegates: ['3', '4', '5'],
                state: {
                    status: 'waiting',
                    phase: 'synthesize',
                    on: ['3', '4'],
                    policy: 'allSettled',
                },
            },
            {
                id: '3',
                kind: 'durable.gate',
                owner: '2',
                state: {
                    status: 'sleeping',
                    phase: 'answered',
                    wake: 'signal',
                    signals: [{ signal: 'durable.approval', key: 'approve' }],
                },
            },
            {
                id: '4',
                kind: 'durable.worker',
                owner: '2',
                state: {
                    status: 'sleeping',
                    phase: 'answer',
                    signals: [{ signal: 'durable.steer', key: 'steer' }],
                },
            },
            {
                id: '5',
                kind: 'durable.gate',
                owner: '2',
                retryOf: '3',
                state: { status: 'terminal', phase: 'answered', outcome: 'completed' },
            },
        ],
        test: 'journey.spec.ts',
        expected: {
            nodes: ['d:1:task:2', 'd:1:task:3', 'd:1:signal:approve', 'd:1:signal:steer'],
            edges: ['owns', 'delegates', 'waiting.on', 'sleeps-on', 'retry'],
        },
    }),
    scenario({
        id: 'source',
        title: 'Source facts',
        question: 'Which file did the tool touch?',
        description:
            'A scanned source file, its symbols, a test adjacency and a recorded tool write.',
        tier: 'Next',
        row: 'Source',
        rail: 'graph',
        view: {
            ...base('1', 'Which file did the tool touch?', 'Source facts, folded.'),
            entries: [
                message('1-user', 'user', 'Which file did the tool touch?'),
                {
                    id: '1-write',
                    kind: 'pi.tool-result',
                    data: {
                        toolName: 'write',
                        path: 'app/pi-durable/src/translator.ts',
                        status: 'complete',
                    },
                    model: [
                        { role: 'tool', content: [{ type: 'text', text: 'Wrote translator.ts' }] },
                    ],
                },
                message('1-answer', 'assistant', 'Source facts, folded.'),
            ],
        },
        extraOps: sourceOps(),
        expected: {
            nodes: [
                'source:pi-durable:pi-durable:src/translator',
                'source:pi-durable:pi-durable:src/translator:translateTasks',
            ],
            edges: ['contains', 'imports', 'references', 'writes'],
        },
        test: 'source.spec.ts',
    }),
    scenario({
        id: 'timeline',
        title: 'Timeline',
        question: 'Can I read the committed transcript in order?',
        description: 'The same kernel placed as an ordered timeline.',
        tier: 'Next',
        row: 'Watching a Conversation',
        rail: 'timeline',
        view: base('1', 'What can this workspace show?', 'Durable facts, navigable as a graph.'),
        tasks: [sleeping('2')],
        test: 'first-run.spec.ts',
        expected: { nodes: ['d:1:entry:1-user', 'd:1:entry:1-answer'], edges: ['orders'] },
    }),
    scenario({
        id: 'busy-inbox',
        title: 'Busy inbox',
        question: 'Can steers queue while a run is busy?',
        description: 'Two inbox submissions parked before delivery.',
        tier: 'Next',
        row: 'Busy Conversations',
        rail: 'graph',
        view: base('1', 'Steer while busy', 'Queued.', {
            'pi.inbox': { items: [{ id: 'steer-1' }, { id: 'follow-2' }] },
        }),
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:inbox:steer-1', 'd:1:inbox:follow-2'], edges: ['orders'] },
    }),
    scenario({
        id: 'extension-section',
        title: 'Extension sections',
        question: 'Can an extension add sections and hooks?',
        description: 'A registered section with a beforeTool hook and a task.',
        tier: 'Next',
        row: 'Extensions',
        rail: 'graph',
        view: base('1', 'Load an extension', 'Section registered.', {
            'pi.extension': {
                name: 'terse',
                sections: ['answer'],
                hooks: ['beforeTool'],
                wraps: [],
                tasks: ['durable.approval'],
            },
        }),
        tasks: [sleeping('2')],
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:extension'], edges: ['sleeps-on'] },
    }),
    scenario({
        id: 'tool-call',
        title: 'Tool call',
        question: 'Does a tool result become an action node?',
        description: 'One committed tool call with a text result.',
        tier: 'Next',
        row: 'Tools',
        rail: 'graph',
        view: {
            ...base('1', 'Read a file', 'Read.', {
                'pi.agent': {
                    model: { provider: 'faux', modelId: 'faux-repl' },
                    thinkingLevel: 'medium',
                },
            }),
            entries: [
                message('1-user', 'user', 'Read a file'),
                {
                    id: '1-answer',
                    kind: 'pi.assistant',
                    model: [
                        {
                            role: 'assistant',
                            content: [
                                {
                                    type: 'thinking',
                                    thinking: 'Check the file, then answer briefly.',
                                    redacted: false,
                                },
                                { type: 'text', text: 'Read.' },
                                {
                                    type: 'toolCall',
                                    id: 'call-1',
                                    name: 'read',
                                    arguments: { path: 'docs/PLAN/INDEX.md' },
                                },
                            ],
                        },
                    ],
                },
                {
                    id: '1-tool',
                    kind: 'pi.tool-result',
                    data: { toolName: 'read', path: 'docs/PLAN/INDEX.md', status: 'complete' },
                    model: [
                        {
                            role: 'toolResult',
                            toolCallId: 'call-1',
                            toolName: 'read',
                            content: [{ type: 'text', text: 'File read.' }],
                            isError: false,
                            durationMs: 12,
                            details: { diff: '- old line\n+ new line' },
                        },
                    ],
                },
            ],
        },
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:tool:1-tool'], edges: ['orders'] },
    }),
    scenario({
        id: 'system-prompt',
        title: 'System prompt',
        question: 'Are instructions a committed entry?',
        description: 'A system entry with instructions and a positional message.',
        tier: 'Next',
        row: 'System Prompt',
        rail: 'graph',
        view: {
            ...base('1', 'Follow the style guide', 'Done.', {
                'pi.instructions': { style: 'terse', position: 'head' },
            }),
            entries: [
                message('1-system', 'system', 'Answer in one line.'),
                message('1-user', 'user', 'Follow the style guide'),
                message('1-answer', 'assistant', 'Done.'),
            ],
        },
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:entry:1-system', 'd:1:instructions'], edges: ['orders'] },
    }),
    scenario({
        id: 'agent-settings',
        title: 'Per-conversation agent',
        question: 'Can a tab keep its own agent?',
        description: 'A conversation-level agent and provider document.',
        tier: 'Next',
        row: 'Per-Conversation Agent',
        rail: 'graph',
        view: base('1', 'Use the terse agent', 'Terse.', {
            'pi.agent': { model: { provider: 'faux', modelId: 'faux-terse' }, maxTurns: 2 },
        }),
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:agent', 'd:1:provider'], edges: ['orders'] },
    }),
    scenario({
        id: 'configure',
        title: 'Settings',
        question: 'Can settings round-trip through the session?',
        description: 'Compaction, modes and afterFailedRun in a settings document.',
        tier: 'Next',
        row: 'Settings',
        rail: 'graph',
        view: base('1', 'Configure the run', 'Configured.', {
            'pi.settings': {
                compaction: { keepRecentTokens: 200 },
                modes: ['steer'],
                afterFailedRun: 'retry',
            },
        }),
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:settings'], edges: ['orders'] },
    }),
    scenario({
        id: 'environment',
        title: 'Environment',
        question: 'Is the execution environment inspectable?',
        description: 'A cwd and environment document with no host filesystem.',
        tier: 'Next',
        row: 'Environment',
        rail: 'graph',
        view: base('1', 'Inspect the environment', 'cwd: /workspace.', {
            'pi.env': { cwd: '/workspace', keys: ['PATH', 'PI_DURABLE_FAUX_SEED'] },
        }),
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:env'], edges: ['orders'] },
    }),
    scenario({
        id: 'reload-extension',
        title: 'Reload extension',
        question: 'Can an installed extension be replaced?',
        description: 'A second registry install shown as one updated config node.',
        tier: 'Next',
        row: 'Reload',
        rail: 'graph',
        view: base('1', 'Reload the extension', 'Replaced.', {
            'pi.extension': { name: 'terse', version: 2, reloaded: true },
        }),
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:extension'], edges: ['orders'] },
    }),
    scenario({
        id: 'reset-handoff',
        title: 'Reset and handoff',
        question: 'Does a handoff keep its boundary id?',
        description: 'A reset entry that hands control to a new context.',
        tier: 'Next',
        row: 'Reset and Handoff',
        rail: 'timeline',
        view: {
            ...base('1', 'Hand off to a new run', 'Handed off.'),
            entries: [
                message('1-user', 'user', 'Hand off to a new run'),
                boundary('1-reset', 'pi.reset', '1-user'),
                message('1-answer', 'assistant', 'Handed off.'),
            ],
        },
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:entry:1-reset'], edges: ['checkpoint', 'orders'] },
    }),
    scenario({
        id: 'compaction',
        title: 'Compaction',
        question: 'Can a compacted transcript stay navigable?',
        description: 'A compaction boundary with a head and a recent-token window.',
        tier: 'Next',
        row: 'Compaction',
        rail: 'timeline',
        view: {
            ...base('1', 'Compact this conversation', 'Compacted.', {
                'pi.settings': { compaction: { head: '1-user', keepRecentTokens: 50 } },
            }),
            entries: [
                message('1-user', 'user', 'Compact this conversation'),
                boundary('1-compact', 'pi.compaction', '1-user'),
                message('1-answer', 'assistant', 'Compacted.'),
            ],
        },
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:entry:1-compact'], edges: ['checkpoint'] },
    }),
    scenario({
        id: 'agent-events',
        title: 'Agent events',
        question: 'Are span events kept off the causal graph?',
        description: 'pi.durable spans recorded as trace data, never as edges.',
        tier: 'Next',
        row: 'Agent Events',
        rail: 'graph',
        view: base('1', 'Trace the run', 'Traced.', {
            'pi.trace': { spans: ['pi.durable.tool.call', 'pi.durable.llm.stream'] },
        }),
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:trace'], edges: ['orders'] },
    }),
    scenario({
        id: 'subagent-report',
        title: 'Subagent report',
        question: 'Does a child report back to its owner?',
        description: 'A foreground child with a delegates edge and a report-back id.',
        tier: 'Next',
        row: 'Abort and Subagents',
        rail: 'tasks',
        view: {
            ...base('1', 'Delegate a question', 'Reported.', { 'pi.inbox': { items: [] } }),
            entries: [
                message('1-user', 'user', 'Delegate a question'),
                { ...message('1-answer', 'assistant', 'Reported.'), byTaskId: '3' },
            ],
        },
        tasks: [
            {
                id: '2',
                kind: 'durable.research',
                state: { status: 'running', mode: 'foreground' },
                delegates: ['3'],
                reportBack: '2',
            },
            {
                id: '3',
                kind: 'durable.research',
                state: { status: 'complete', outcome: 'reported' },
                owner: '2',
                reportBack: '2',
            },
        ],
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:task:2', 'd:1:task:3'], edges: ['delegates', 'owns'] },
    }),
    scenario({
        id: 'checkout-children',
        title: 'Child tasks',
        question: 'Can child tasks restart or abort independently?',
        description: 'Two owned children with failFast, an attempt, and a wait edge.',
        tier: 'Next',
        row: 'Child Tasks',
        rail: 'tasks',
        view: base('1', 'Check out child tasks', 'Checked.', {
            'pi.inbox': { items: [] },
        }),
        tasks: [
            { id: '2', kind: 'durable.checkout', state: { status: 'running', failFast: true } },
            {
                id: '3',
                kind: 'durable.checkout',
                owner: '2',
                background: true,
                state: { status: 'waiting', on: ['2'], attempt: 2 },
            },
        ],
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:task:2', 'd:1:task:3'], edges: ['owns', 'waiting.on'] },
    }),
    scenario({
        id: 'app-state',
        title: 'Host-owned documents',
        question: 'Can host state be shown without becoming a fact?',
        description: 'A deferred app.todos document rendered beside committed facts.',
        tier: 'Next',
        row: 'Your Own State',
        rail: 'graph',
        view: base('1', 'Track host todos', 'Tracked.', {
            'app.todos': { items: [{ id: 't1', text: 'Review draft', done: false }] },
        }),
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:app.todos'], edges: ['orders'] },
    }),
    scenario({
        id: 'usage',
        title: 'Usage and cost',
        question: 'Can token usage be inspected offline?',
        description: 'A pi.usage document with tokens and an estimated cost.',
        tier: 'Next',
        row: 'Usage and Cost',
        rail: 'graph',
        view: base('1', 'Show usage', '8 tokens.', {
            'pi.usage': { totalTokens: 8, inputTokens: 5, outputTokens: 3, cost: 0.0002 },
        }),
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:usage'], edges: ['orders'] },
    }),
    scenario({
        id: 'typed-errors',
        title: 'Typed errors',
        question: 'Does a run failure offer a recovery action?',
        description: 'A turn_limit failure with a typed reason and recovery.',
        tier: 'Core',
        row: 'Errors',
        rail: 'graph',
        view: base('1', 'Hit the turn limit', 'Stopped.', {
            'pi.error': { reason: 'turn_limit', recovery: 'raise maxTurns and retry' },
        }),
        test: 'scenarios.test.ts',
        expected: { nodes: ['d:1:error'], edges: ['orders'] },
    }),
    scenario({
        id: 'diff',
        title: 'Tab diff',
        question: 'What changed between this tab and its peer?',
        description: 'A child tab compared with its parent through diffKernels.',
        tier: 'Next',
        row: 'More Conversations and Forks',
        rail: 'diff',
        fork: true,
        view: base('2', 'Capital of France?', 'Paris.'),
        test: 'representations.spec.ts',
        expected: { nodes: ['d:2:fork'], edges: ['fork', 'forkedFrom'] },
    }),
    scenario({
        id: 'trace',
        title: 'Trace facet',
        question: 'Can spans be read without inventing causes?',
        description: 'pi.durable spans shown as a trace facet with no edges.',
        tier: 'Next',
        row: 'Agent Events',
        rail: 'trace',
        view: base('1', 'Trace the run', 'Traced.', {
            'pi.trace': {
                spans: [
                    'pi.durable.tool.call',
                    'pi.durable.llm.stream',
                    'pi.durable.session.prompt',
                ],
            },
        }),
        test: 'representations.spec.ts',
        expected: { nodes: ['d:1:trace'], edges: ['orders'] },
    }),
    scenario({
        id: 'docs',
        title: 'Documents',
        question: 'Can built-in and host documents stay distinct?',
        description: 'Documents rendered as committed or deferred, never as facts.',
        tier: 'Next',
        row: 'Design Documents',
        rail: 'docs',
        view: base('1', 'Inspect documents', 'Inspected.', {
            'pi.inbox': { items: [] },
            'app.todos': { items: [{ id: 't1', text: 'Review draft', done: false }] },
        }),
        test: 'representations.spec.ts',
        expected: { nodes: ['d:1:usage', 'd:1:app.todos', 'd:1:agent'], edges: ['orders'] },
    }),
    scenario({
        id: 'transcript',
        title: 'Transcript',
        question: 'Can the committed transcript carry boundaries and heads?',
        description: 'Ordered entries with compact text, a tool result and a checkpoint.',
        tier: 'Next',
        row: 'Watching a Conversation',
        rail: 'transcript',
        view: {
            ...base('1', 'Compact this transcript', 'Compacted.'),
            entries: [
                message('1-user', 'user', 'Compact this transcript'),
                tool('1-tool', 'read'),
                boundary('1-compact', 'pi.compaction', '1-user'),
                message('1-answer', 'assistant', 'Compacted.'),
            ],
        },
        test: 'representations.spec.ts',
        expected: {
            nodes: ['d:1:tool:1-tool', 'd:1:entry:1-compact'],
            edges: ['orders', 'checkpoint'],
        },
    }),
    scenario({
        id: 'replay',
        title: 'Recorded replay',
        question: 'Can host actions replay without a model call?',
        description:
            'A deferred app.replay document replays prompt, approve and view actions on the local feed.',
        tier: 'Next',
        row: 'Your Own State',
        rail: 'graph',
        view: base('1', 'Replay host actions', 'Replayed.', {
            'app.replay': {
                events: [
                    { at: 1000, action: { kind: 'prompt', text: 'Reply with exactly: ready.' } },
                    { at: 2000, action: { kind: 'approve' } },
                    { at: 3000, action: { kind: 'view', view: 'graph' } },
                ],
            },
        }),
        tasks: [sleeping('2')],
        test: 'replay.test.ts',
        expected: { nodes: ['d:1:app.replay', 'd:1:task:2'], edges: ['orders'] },
    }),
    scenario({
        id: 'time-travel',
        title: 'Time travel',
        question: 'Can an earlier committed state be read without changing the present?',
        description: 'Two committed answers, read at a stored asOf point with a read-only badge.',
        tier: 'Next',
        row: 'Persist and Resume',
        rail: 'timeline',
        test: 'time-travel.test.ts',
        view: {
            ...base('1', 'Remember the first answer', 'First answer.'),
            entries: [
                message('1-user', 'user', 'Remember the first answer'),
                message('1-first', 'assistant', 'First answer.'),
                message('1-follow', 'user', 'And the second?'),
                message('1-second', 'assistant', 'Second answer.'),
            ],
        },
        expected: { nodes: ['d:1:entry:1-first', 'd:1:entry:1-second'], edges: ['orders'] },
    }),
    scenario({
        id: 'code-mode',
        title: 'Code workshop',
        question: 'Can a code call keep nested results?',
        description: 'A code() call with nested tool results and a committed artifact.',
        tier: 'Next',
        row: 'Hooks',
        rail: 'graph',
        test: 'workshop.test.ts',
        view: base(
            '1',
            'Run a code call',
            'Nested results committed.\n```ts\nconst note = "read";\n```',
            {
                'app.code': {
                    version: 1,
                    call: 'code()',
                    nested: [
                        { name: 'read', path: 'docs/PLAN/INDEX.md' },
                        { name: 'summarize', bytes: 412 },
                    ],
                    artifacts: [{ id: 'a1', text: 'Workshop plan read.' }],
                },
            },
        ),
        extraOps: [
            addNode('d:1:code:call', 'action', 'code()', {
                runId: '1',
                status: 'complete',
                toolName: 'code',
                text: 'code() → read → summarize',
                importance: 'hero',
                workshop: 'program',
                workshopDepth: 0,
            }),
            addNode('d:1:code:read', 'action', 'read', {
                runId: '1',
                status: 'complete',
                toolName: 'read',
                text: 'docs/PLAN/INDEX.md',
                workshop: 'call',
                workshopDepth: 1,
            }),
            addNode('d:1:code:summarize', 'action', 'summarize', {
                runId: '1',
                status: 'complete',
                toolName: 'summarize',
                text: '412 bytes',
                workshop: 'call',
                workshopDepth: 1,
            }),
            addNode('d:1:code:artifact:a1', 'artifact', 'Workshop note', {
                runId: '1',
                status: 'complete',
                doc: 'app.code',
                text: 'Workshop plan read.',
                importance: 'medium',
                workshop: 'artifact',
                workshopDepth: 2,
            }),
        ],
        expected: {
            nodes: ['d:1:code:call', 'd:1:code:read', 'd:1:code:summarize', 'd:1:code:artifact:a1'],
            edges: ['orders'],
        },
    }),
    scenario({
        id: 'images',
        title: 'Image plate',
        question: 'Can a fitted PNG stay a bounded artifact?',
        description:
            'A deterministic tiny PNG fitted by the image workshop and shown from committed data.',
        tier: 'Next',
        row: 'Your Own State',
        rail: 'graph',
        test: 'workshop.test.ts',
        view: base('1', 'Inspect an image artifact', 'Tiny PNG fitted.', {
            'app.images': {
                tool: 'fit',
                images: [{ id: 'pixel', mediaType: 'image/png', bytes: 106 }],
            },
        }),
        extraOps: [
            addNode('d:1:image:pixel', 'artifact', 'Tiny PNG', {
                runId: '1',
                status: 'complete',
                toolName: 'fit',
                doc: 'app.images',
                text: '4 × 4 PNG fitted to 106 bytes',
                importance: 'medium',
                image: TINY_PNG,
                workshop: 'plate',
                workshopDepth: 1,
            }),
        ],
        expected: { nodes: ['d:1:image:pixel'], edges: ['orders'] },
    }),
];

export const scenarioByID = (id: string | null | undefined): Scenario | undefined =>
    SCENARIOS.find((entry) => entry.id === id);

/** Every row in TODO12 §2 that claims Core coverage names a scenario and its test. */
export const CORE_COVERAGE: readonly {
    readonly row: string;
    readonly scenario: string;
    readonly test: string;
}[] = [
    { row: 'Installation', scenario: 'basic-turn', test: 'first-run.spec.ts' },
    { row: 'Quick Start', scenario: 'basic-turn', test: 'first-run.spec.ts' },
    { row: 'Concepts', scenario: 'basic-turn', test: 'translator.test.ts' },
    { row: 'Persist and Resume', scenario: 'resumed', test: 'first-run.spec.ts' },
    { row: 'Storage', scenario: 'basic-turn', test: 'first-run.spec.ts' },
    { row: 'Watching a Conversation', scenario: 'basic-turn', test: 'first-run.spec.ts' },
    { row: 'Busy Conversations', scenario: 'busy-inbox', test: 'scenarios.test.ts' },
    { row: 'Hooks', scenario: 'sleeping-approval', test: 'first-run.spec.ts' },
    { row: 'Errors', scenario: 'typed-errors', test: 'scenarios.test.ts' },
    { row: 'More Conversations and Forks', scenario: 'fork-tabs', test: 'tabs.test.ts' },
    { row: 'Task Graph', scenario: 'sleeping-approval', test: 'first-run.spec.ts' },
    { row: 'Design Documents', scenario: 'basic-turn', test: 'scenarios.test.ts' },
];

/** Translate a scenario without depending on a live server; the test boundary owns the fixtures. */
export const scenarioOps = (value: Scenario): readonly KernelOp[] => {
    const ops = [
        ...translateView(value.view.conversation.id, value.view, value.tasks),
        ...(value.extraOps ?? []),
    ];
    return [...ops, ...sourceJoins(foldKernelOps(ops))];
};
