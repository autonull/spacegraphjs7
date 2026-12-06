import {
    addEdge,
    addNode,
    createRunStepOps,
    DomainEventMapper,
    ownerOf,
    relationOp,
    type KernelOp,
} from '@spacegraphjs/kernel';

export type DataEvent =
    | {
          readonly type: 'pipeline-start';
          readonly pipelineId: string;
          readonly name?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'pipeline-end';
          readonly pipelineId: string;
          readonly status?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'dataset';
          readonly pipelineId: string;
          readonly id: string;
          readonly name: string;
          readonly source?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'step-start';
          readonly pipelineId: string;
          readonly stepId: string;
          readonly at?: number;
      }
    | {
          readonly type: 'step-end';
          readonly pipelineId: string;
          readonly stepId: string;
          readonly status?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'run-start';
          readonly pipelineId: string;
          readonly stepId: string;
          readonly runId?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'run-end';
          readonly pipelineId: string;
          readonly stepId: string;
          readonly runId?: string;
          readonly status?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'model';
          readonly pipelineId: string;
          readonly id: string;
          readonly name: string;
          readonly stepId?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'metric';
          readonly pipelineId: string;
          readonly id: string;
          readonly name: string;
          readonly value: number;
          readonly baseline?: number;
          readonly stepId?: string;
          readonly runId?: string;
          readonly at?: number;
      }
    | {
          readonly type: 'feeds';
          readonly pipelineId: string;
          readonly sourceId: string;
          readonly targetId: string;
      }
    | {
          readonly type: 'evaluates';
          readonly pipelineId: string;
          readonly sourceId: string;
          readonly targetId: string;
      }
    | {
          readonly type: 'retries';
          readonly pipelineId: string;
          readonly stepId: string;
          readonly runId: string;
          readonly id?: string;
          readonly reason?: string;
      };

/** Converts host events into KernelOps. Hosts may use it or write their own. No host vocabulary inside. */
export class DataEventMapper extends DomainEventMapper {
    constructor(prefix = 'data') {
        super(prefix);
    }

    map(event: DataEvent): readonly KernelOp[] {
        const { id, next } = this;
        const root = id(event.pipelineId, 'pipeline');
        const owner = ownerOf(id, event.pipelineId, 'pipeline');
        const steps = createRunStepOps(
            { id, next },
            {
                rootKey: 'pipelineId',
                rootKind: 'pipeline',
                rootLabel: 'Pipeline',
                rootLane: 'pipeline',
                stepLane: 'step',
                runLane: 'run',
            },
        );

        switch (event.type) {
            case 'pipeline-start':
                return steps.start(event.pipelineId, event.name, event.at);
            case 'pipeline-end':
                return steps.end(event.pipelineId, event.status);
            case 'dataset': {
                const target = id(event.pipelineId, event.id);
                return [
                    addNode(target, 'dataset', event.name, {
                        pipelineId: event.pipelineId,
                        datasetId: event.id,
                        source: event.source ?? null,
                        status: 'complete',
                        lane: 'step',
                    }),
                    addEdge('contains', root, target),
                ];
            }
            case 'step-start':
                return steps.stepStart(event.pipelineId, event.stepId, root, {});
            case 'step-end':
                return steps.stepEnd(event.pipelineId, event.stepId, event.status);
            case 'run-start':
                return steps.runStart(
                    event.pipelineId,
                    event.stepId,
                    event.runId ?? next(),
                    event.at,
                );
            case 'run-end':
                return steps.runEnd(
                    event.pipelineId,
                    event.stepId,
                    event.runId ?? next(),
                    event.status,
                );
            case 'model': {
                const target = id(event.pipelineId, event.id);
                const ops: KernelOp[] = [
                    addNode(target, 'model', event.name, {
                        pipelineId: event.pipelineId,
                        modelId: event.id,
                        stepId: event.stepId ?? null,
                        role: 'model',
                        status: 'complete',
                    }),
                    addEdge(
                        'contains',
                        event.stepId ? id(event.pipelineId, event.stepId) : root,
                        target,
                    ),
                ];
                return ops;
            }
            case 'metric': {
                const target = id(event.pipelineId, event.id);
                const ops: KernelOp[] = [
                    addNode(target, 'metric', event.name, {
                        pipelineId: event.pipelineId,
                        metricId: event.id,
                        value: event.value,
                        baseline: event.baseline ?? null,
                        role: 'metric',
                        status: 'complete',
                        lane: 'metric',
                    }),
                    addEdge('contains', owner(event.runId, event.stepId), target),
                ];
                return ops;
            }
            case 'feeds':
            case 'evaluates':
                return [
                    relationOp(id, event.type, event.pipelineId, event.sourceId, event.targetId),
                ];
            case 'retries':
                return steps.retry(
                    event.pipelineId,
                    event.stepId,
                    event.runId,
                    event.id,
                    event.reason,
                );
        }
    }
}
