import { fauxAssistantMessage } from '@earendil-works/pi-ai/providers/faux';
import { AssistantEntry, defineSignal, defineTask, type TaskId } from '@earendil-works/pi-durable';
import { bool, obj, str } from '@earendil-works/pi-schema';

export const APPROVAL_KEY = 'approve';
export const STEER_KEY = 'steer';

export const Approval = defineSignal({
    name: 'durable.approval',
    version: 1,
    schema: obj({ allow: bool() }),
});
export const Steer = defineSignal({
    name: 'durable.steer',
    version: 1,
    schema: obj({ text: str() }),
});

type TaskInput = { readonly question: string; readonly retryOf?: string };
type TerminalResult = string | null;

const complete = (result: string) =>
    ({ status: 'terminal', outcome: { status: 'completed', result } }) as const;
const abort = (reason: string) =>
    ({ status: 'terminal', outcome: { status: 'aborted', reason } }) as const;

/**
 * The orchestrator commits children, waits, and a retry successor as durable task facts. No agent text is parsed
 * into structure; ownership, signals and `retryOf` inputs are the only links.
 */
export const createOrchestrationTasks = (answer: (question: string) => string) => {
    const GateTask = defineTask<
        TaskInput,
        { phase: 'ask' } | { phase: 'answered' },
        TerminalResult
    >({
        name: 'durable.gate',
        version: 1,
        initial: () => ({ phase: 'ask' }),
        phases: {
            ask: (_task, runtime, context) =>
                runtime.commit(
                    () => ({
                        status: 'sleeping',
                        signals: [Approval.key(APPROVAL_KEY)],
                        checkpoint: { phase: 'answered' },
                    }),
                    context,
                ),
            answered: async (task, runtime, context) => {
                const signal = await runtime.readSignal(Approval, APPROVAL_KEY, context);
                const allowed = signal !== undefined && 'value' in signal && signal.value.allow;
                await runtime.commit(
                    () => (allowed ? complete(task.input.question) : abort('rejected')),
                    context,
                );
            },
        },
        abort: (_task, runtime, context) => runtime.commit(() => abort('aborted'), context),
    });

    const WorkerTask = defineTask<
        TaskInput,
        { phase: 'work' } | { phase: 'answer' },
        TerminalResult
    >({
        name: 'durable.worker',
        version: 1,
        initial: () => ({ phase: 'work' }),
        phases: {
            work: (_task, runtime, context) =>
                runtime.commit(
                    () => ({
                        status: 'sleeping',
                        signals: [Steer.key(STEER_KEY)],
                        checkpoint: { phase: 'answer' },
                    }),
                    context,
                ),
            answer: async (task, runtime, context) => {
                const signal = await runtime.readSignal(Steer, STEER_KEY, context);
                const steer = signal !== undefined && 'value' in signal ? signal.value.text : '';
                const result = `Worker ${String(task.id)}: ${answer(task.input.question)}${steer ? ` — ${steer}` : ''}`;
                await runtime.commit((tx) => {
                    tx.appendEntry(AssistantEntry, runtime.conversationId, {
                        model: [fauxAssistantMessage(result)],
                    });
                    return complete(result);
                }, context);
            },
        },
        abort: (_task, runtime, context) => runtime.commit(() => abort('aborted'), context),
    });

    type OrchestratorState = { phase: 'plan' } | { phase: 'synthesize' } | { phase: 'done' };
    const OrchestratorTask = defineTask<TaskInput, OrchestratorState, TerminalResult>({
        name: 'durable.orchestrator',
        version: 1,
        initial: () => ({ phase: 'plan' }),
        phases: {
            plan: async (task, runtime, context) => {
                await runtime.commit(async (tx) => {
                    const ownership = { kind: 'task', taskId: runtime.taskId } as const;
                    const gate = await tx.createTask(
                        GateTask,
                        { question: task.input.question },
                        { ownership },
                    );
                    const worker = await tx.createTask(
                        WorkerTask,
                        { question: task.input.question },
                        { ownership },
                    );
                    await tx.createConversation({ ownership: { kind: 'task', taskId: worker } });
                    return {
                        status: 'waiting',
                        on: [gate, worker],
                        policy: 'allSettled',
                        checkpoint: { phase: 'synthesize' },
                    };
                }, context);
            },
            synthesize: async (task, runtime, context) => {
                const state = task.state;
                const ended =
                    'wake' in state && state.wake?.reason === 'tasks' ? state.wake.ended : [];
                const records = await Promise.all(ended.map((id) => runtime.getTask(id, context)));
                const failed = records.find(
                    (record) =>
                        record?.state.status === 'terminal' &&
                        record.state.outcome.status !== 'completed',
                );
                if (!failed) {
                    await runtime.commit(
                        () => complete(`Synthesized ${task.input.question}`),
                        context,
                    );
                    return;
                }
                await runtime.commit(async (tx) => {
                    const input = { question: task.input.question, retryOf: String(failed.id) };
                    const ownership = { kind: 'task', taskId: runtime.taskId } as const;
                    const successor =
                        failed.kind === GateTask.definition.name
                            ? await tx.createTask(GateTask, input, { ownership })
                            : await tx.createTask(WorkerTask, input, { ownership });
                    return {
                        status: 'waiting',
                        on: [successor],
                        policy: 'allSettled',
                        checkpoint: { phase: 'done' },
                    };
                }, context);
            },
            done: async (task, runtime, context) => {
                await runtime.commit(() => complete(`Synthesized ${task.input.question}`), context);
            },
        },
        abort: (_task, runtime, context) => runtime.commit(() => abort('aborted'), context),
    });

    return { GateTask, WorkerTask, OrchestratorTask };
};
