import { SessionKernel, type KernelOp } from '@spacegraphjs/kernel';
import { opID } from 'pi-kit';
import type { Feed } from 'pi-kit/durable';
import { opTrace } from './op-trace';
import { scenarioByID, scenarioOps, type Scenario } from 'pi-kit/durable';
import type { DurableView } from 'pi-kit/durable';

export type Snapshot = {
    readonly seq: number;
    readonly view: DurableView;
};

/** Each committed entry yields one read-only point; no later fact leaks into an earlier view. */
export const snapshotsOf = (scenario: Scenario): readonly Snapshot[] =>
    scenario.view.entries.map((_, index) => ({
        seq: index + 1,
        view: { ...scenario.view, entries: scenario.view.entries.slice(0, index + 1) },
    }));

export const asOfFeed = (id: string, seq: number): Feed => {
    const scenario = scenarioByID(id);
    if (!scenario) return { active: '1', tabs: [] };
    const snapshots = snapshotsOf(scenario);
    const snapshot = snapshots.find((entry) => entry.seq === seq) ?? snapshots.at(-1);
    if (!snapshot) return { active: String(scenario.view.conversation.id), tabs: [] };
    const tabID = String(scenario.view.conversation.id);
    return {
        active: tabID,
        tabs: [{ id: tabID, ops: scenarioOps({ ...scenario, view: snapshot.view }) }],
    };
};

export type ReplayStep = {
    readonly seq: number;
    readonly event: string;
    readonly ops: number;
    readonly version: number;
    readonly nodeCount: number;
    readonly edgeCount: number;
};

export type ReplayProjection = {
    readonly domain: string;
    readonly digest: string;
    readonly steps: readonly ReplayStep[];
    readonly branch: {
        readonly at: number;
        readonly version: number;
        readonly forkedFrom: number;
        readonly nodeCount: number;
        readonly edgeCount: number;
    };
};

const sessionOf = (ops: readonly KernelOp[]): SessionKernel =>
    new SessionKernel({ entries: ops.map((op) => ({ id: opID(op), op })) });

/** Steps a golden stream into versioned checkpoints and forks a prefix; never writes to a host. */
export const replayModel = (domain: string, at = 0): ReplayProjection | undefined => {
    const trace = opTrace().find((entry) => entry.domain === domain);
    if (!trace) return undefined;
    const cut = Math.max(0, Math.min(at, trace.rows.length));
    const removedOps = trace.rows.slice(0, cut).flatMap((row) => row.ops).length;
    const steps = trace.rows.map((row, index) => {
        const session = sessionOf(trace.rows.slice(0, index + 1).flatMap((entry) => entry.ops));
        const state = session.state();
        return {
            seq: index + 1,
            event: row.event,
            ops: row.ops.length,
            version: session.version,
            nodeCount: state.nodes.length,
            edgeCount: state.edges.length,
        };
    });
    const fork = sessionOf(trace.rows.flatMap((row) => row.ops)).fork(removedOps);
    const state = fork.state();
    return {
        domain,
        digest: trace.digest,
        steps,
        branch: {
            at: cut,
            version: fork.version,
            forkedFrom: fork.forkedFrom ?? 0,
            nodeCount: state.nodes.length,
            edgeCount: state.edges.length,
        },
    };
};
