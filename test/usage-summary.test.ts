import { describe, expect, it } from 'vitest';
import { formatUsage, usageFromNodes, usageSummary } from '../src/a11y/usage';

describe('usage summary', () => {
    it('sums captured samples and keeps the last latency', () => {
        const summary = usageSummary([
            { input: 120, output: 40, totalTokens: 160, cost: 0.001, durationMs: 900 },
            { input: 80, output: 20, totalTokens: 100, cost: 0.0005, durationMs: 450 },
        ]);
        expect(summary).toEqual({
            requests: 2,
            input: 200,
            output: 60,
            totalTokens: 260,
            cost: 0.0015,
            lastDurationMs: 450,
        });
        expect(formatUsage(summary)).toBe('2× · 260 tok · $0.0015 · 450ms');
    });

    it('is deterministic for empty and partially populated samples', () => {
        const empty = usageSummary([]);
        expect(formatUsage(empty)).toBe('0× · 0 tok · $0.0000');
        expect(usageSummary([{ totalTokens: 12, durationMs: 0 }])).toEqual({
            requests: 1,
            input: 0,
            output: 0,
            totalTokens: 12,
            cost: 0,
            lastDurationMs: 0,
        });
    });

    it('reads both hosts committed node shapes', () => {
        const agent = usageFromNodes([
            {
                data: {
                    usage: JSON.stringify({
                        input: 120,
                        output: 40,
                        totalTokens: 160,
                        cost: 0.001,
                    }),
                },
            },
            { data: { kind: 'message' } },
            { data: { usage: '{not json' } },
        ]);
        expect(agent.requests).toBe(1);
        expect(agent.totalTokens).toBe(160);
        expect(formatUsage(agent)).toBe('1× · 160 tok · $0.0010');

        const durable = usageFromNodes([
            { data: { totalTokens: 8, inputTokens: 5, outputTokens: 3, cost: 0.0002 } },
        ]);
        expect(durable.input).toBe(5);
        expect(durable.output).toBe(3);
        expect(durable.totalTokens).toBe(8);
        expect(formatUsage(durable)).toBe('1× · 8 tok · $0.0002');
    });
});
