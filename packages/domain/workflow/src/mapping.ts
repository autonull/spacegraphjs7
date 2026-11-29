import {
    addEdge,
    addNode,
    createRunStepOps,
    DomainEventMapper,
    type KernelOp,
} from '@spacegraphjs/kernel';

export type WorkflowEvent =
    | {
          readonly type: 'workflow-start';
          readonly workflowId: string;
          readonly name?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'workflow-end';
          readonly workflowId: string;
          readonly status?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'subworkflow-start';
          readonly workflowId: string;
          readonly subworkflowId: string;
          readonly parentId?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'subworkflow-end';
          readonly workflowId: string;
          readonly subworkflowId: string;
          readonly status?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'step-start';
          readonly workflowId: string;
          readonly stepId: string;
          readonly subworkflowId?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'step-end';
          readonly workflowId: string;
          readonly stepId: string;
          readonly status?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'run-start';
          readonly workflowId: string;
          readonly stepId: string;
          readonly runId?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'run-end';
          readonly workflowId: string;
          readonly stepId: string;
          readonly runId?: string;
          readonly status?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'trigger';
          readonly workflowId: string;
          readonly source?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'artifact';
          readonly workflowId: string;
          readonly stepId?: string;
          readonly runId?: string;
          readonly id?: string;
          readonly path: string;
          readonly producerId?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'retry';
          readonly workflowId: string;
          readonly stepId: string;
          readonly runId: string;
          readonly id?: string;
          readonly reason?: string;
          readonly at?: number;
      };

/** Converts host events into KernelOps. Hosts may use it or write their own. No host vocabulary inside. */
export class WorkflowEventMapper extends DomainEventMapper {
    constructor(prefix = 'workflow') {
        super(prefix);
    }

    map(event: WorkflowEvent): readonly KernelOp[] {
        const { id, next } = this;
        const root = id(event.workflowId, 'workflow');
        const owner = (stepID: string | undefined, subworkflowID: string | undefined): string =>
            stepID
                ? id(event.workflowId, stepID)
                : subworkflowID
                  ? id(event.workflowId, subworkflowID)
                  : root;
        const steps = createRunStepOps({ id, next }, {
            rootKey: 'workflowId',
            rootKind: 'workflow',
            rootLabel: 'Workflow',
            rootLane: 'workflow',
            stepLane: 'step',
            runLane: 'run',
        });

        switch (event.type) {
            case 'workflow-start':
                return steps.start(event.workflowId, event.name, event.at);
            case 'workflow-end':
                return steps.end(event.workflowId, event.status);
            case 'subworkflow-start': {
                const parent = event.parentId ? id(event.workflowId, event.parentId) : root;
                return [
                    addNode(
                        id(event.workflowId, event.subworkflowId),
                        'subworkflow',
                        event.subworkflowId,
                        {
                            workflowId: event.workflowId,
                            subworkflowId: event.subworkflowId,
                            status: 'active',
                            lane: 'step',
                        },
                    ),
                    addEdge('contains', parent, id(event.workflowId, event.subworkflowId)),
                ];
            }
            case 'subworkflow-end':
                return [
                    addNode(
                        id(event.workflowId, event.subworkflowId),
                        'subworkflow',
                        event.subworkflowId,
                        {
                            workflowId: event.workflowId,
                            subworkflowId: event.subworkflowId,
                            status: event.status ?? 'complete',
                            lane: 'step',
                        },
                    ),
                ];
            case 'step-start':
                return steps.stepStart(
                    event.workflowId, event.stepId, owner(undefined, event.subworkflowId),
                    { subworkflowId: event.subworkflowId ?? null },
                );
            case 'step-end':
                return steps.stepEnd(event.workflowId, event.stepId, event.status);
            case 'run-start':
                return steps.runStart(event.workflowId, event.stepId, event.runId ?? next(), event.at);
            case 'run-end':
                return steps.runEnd(event.workflowId, event.stepId, event.runId ?? next(), event.status);
            case 'trigger': {
                const triggerID = id(event.workflowId, 'trigger', next());
                return [
                    addNode(triggerID, 'trigger', event.source ?? 'Trigger', {
                        workflowId: event.workflowId,
                        source: event.source ?? null,
                        role: 'trigger',
                        status: 'complete',
                    }),
                    addEdge('contains', root, triggerID),
                ];
            }
            case 'artifact': {
                const artifactID = event.id ?? next();
                const target = id(event.workflowId, artifactID);
                const ops: KernelOp[] = [
                    addNode(target, 'artifact', event.path, {
                        workflowId: event.workflowId,
                        stepId: event.stepId ?? null,
                        runId: event.runId ?? null,
                        path: event.path,
                        role: 'artifact',
                        status: 'complete',
                    }),
                    addEdge('contains', owner(event.stepId, undefined), target),
                ];
                if (event.producerId)
                    ops.push(addEdge('writes', id(event.workflowId, event.producerId), target));
                return ops;
            }
            case 'retry':
                return steps.retry(
                    event.workflowId, event.stepId, event.runId, event.id, event.reason,
                );
        }
    }
}
