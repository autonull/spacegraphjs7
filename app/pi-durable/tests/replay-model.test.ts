import { describe, expect, it } from 'vitest';
import { opTrace } from '../src/op-trace';
import { replayModel } from '../src/time-travel';

const traces = opTrace();
const domains = traces.map((entry) => entry.domain);

describe('replay model', () => {
    it('steps every golden stream into monotonic versions with the committed digest', () => {
        for (const trace of traces) {
            const model = replayModel(trace.domain);
            expect(model).toBeDefined();
            expect(model!.digest).toBe(trace.digest);
            expect(model!.steps).toHaveLength(trace.rows.length);
            const cumulative = trace.rows.map((_, index) =>
                trace.rows.slice(0, index + 1).reduce((total, row) => total + row.ops.length, 0),
            );
            expect(model!.steps.map((step) => step.version)).toEqual(cumulative);
            expect(model!.steps.map((step) => step.event)).toEqual(
                trace.rows.map((row) => row.event),
            );
            expect(model!.steps.every((step) => step.nodeCount > 0)).toBe(true);
        }
        expect(domains).toEqual(['data', 'filesystem', 'source', 'workflow']);
    });

    it('forks a prefix read-only without changing the trace', () => {
        const before = traces.map((entry) => entry.ops.length);
        const model = replayModel('data', 2);
        expect(model!.branch.at).toBe(2);
        expect(model!.branch.version).toBe(model!.steps[1]!.version);
        expect(model!.branch.forkedFrom).toBe(model!.steps[1]!.version);
        expect(model!.branch.nodeCount).toBe(model!.steps[1]!.nodeCount);
        expect(model!.branch.edgeCount).toBe(model!.steps[1]!.edgeCount);
        expect(traces.map((entry) => entry.ops.length)).toEqual(before);
        expect(replayModel('unknown')).toBeUndefined();
        expect(replayModel('data', 999)!.branch.at).toBe(traces[0]!.rows.length);
    });
});
