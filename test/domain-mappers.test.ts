import { describe, test } from 'vitest';
import { mapperConformance, type MapperConformanceInput } from '@spacegraphjs/kernel';
import { AgentEventMapper, type AgentEvent } from '@spacegraphjs/agent';
import { DataEventMapper, fixtureEvents as dataEvents } from '@spacegraphjs/data';
import { FilesystemEventMapper, fixtureEvents as filesystemEvents } from '@spacegraphjs/filesystem';
import { SourceEventMapper, fixtureSnapshot, snapshotEvents } from '@spacegraphjs/source';
import { WorkflowEventMapper, fixtureEvents as workflowEvents } from '@spacegraphjs/workflow';

const agentEvents: readonly AgentEvent[] = [
    { type: 'run-start', runId: 'r' },
    { type: 'unit-start', runId: 'r' },
    { type: 'artifact', runId: 'r', id: 'a', path: 'p' },
    { type: 'run-end', runId: 'r' },
];

const suite = <Event>(name: string, input: MapperConformanceInput<Event>): void => {
    describe(`${name} mapper conformance`, () => {
        for (const conformanceCase of mapperConformance(input))
            test(conformanceCase.name, conformanceCase.check);
    });
};

suite('agent', { makeMapper: () => new AgentEventMapper(), events: () => agentEvents });
suite('data', { makeMapper: () => new DataEventMapper(), events: dataEvents });
suite('filesystem', { makeMapper: () => new FilesystemEventMapper(), events: filesystemEvents });
suite('workflow', { makeMapper: () => new WorkflowEventMapper(), events: workflowEvents });
suite('source', {
    makeMapper: () => new SourceEventMapper(),
    events: () => snapshotEvents(fixtureSnapshot()),
    openEdgeKinds: ['exports', 'references', 'imports'],
});
