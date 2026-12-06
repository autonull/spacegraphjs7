import { DataEventMapper, fixtureEvents as dataEvents } from '@spacegraphjs/data';
import { FilesystemEventMapper, fixtureEvents as filesystemEvents } from '@spacegraphjs/filesystem';
import type { KernelOp } from '@spacegraphjs/kernel';
import { fixtureSnapshot, snapshotEvents, SourceEventMapper } from '@spacegraphjs/source';
import { fixtureEvents as workflowEvents, WorkflowEventMapper } from '@spacegraphjs/workflow';
import committed from '../../../script/op-shapes.json';

type TraceEvent = { readonly type: string };
type EventMapper<E> = { map(event: E): readonly KernelOp[] };

export type OpTraceRow = {
    readonly event: string;
    readonly ops: readonly KernelOp[];
};

export type OpTraceDomain = {
    readonly domain: string;
    /** The digest committed by `check:op-shapes`, shown as the stream's stable fingerprint. */
    readonly digest: string;
    readonly rows: readonly OpTraceRow[];
    readonly ops: readonly KernelOp[];
};

const digests: Readonly<Record<string, string>> = committed;

const traceDomain = <E extends TraceEvent>(
    domain: string,
    events: readonly E[],
    mapper: EventMapper<E>,
): OpTraceDomain => {
    const rows = events.map((event) => ({ event: event.type, ops: mapper.map(event) }));
    return {
        domain,
        digest: digests[domain] ?? '',
        rows,
        ops: rows.flatMap((row) => row.ops),
    };
};

export const opSummary = (op: KernelOp): string => {
    switch (op.op) {
        case 'add-node':
            return `add-node ${op.node.id}`;
        case 'add-edge':
            return `add-edge ${op.edge.id}`;
        case 'add-hyperedge':
            return `add-hyperedge ${op.hyperedge.id}`;
        default:
            return `${op.op} ${op.id}`;
    }
};

/** The four golden fixture streams, projected one event at a time with fresh mappers. */
export const opTrace = (): readonly OpTraceDomain[] => [
    traceDomain('data', dataEvents(), new DataEventMapper()),
    traceDomain('filesystem', filesystemEvents(), new FilesystemEventMapper()),
    traceDomain('source', snapshotEvents(fixtureSnapshot()), new SourceEventMapper()),
    traceDomain('workflow', workflowEvents(), new WorkflowEventMapper()),
];
