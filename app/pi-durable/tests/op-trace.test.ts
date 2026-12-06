import { createHash } from 'node:crypto';
import type { KernelOp } from '@spacegraphjs/kernel';
import { describe, expect, it } from 'vitest';
import { opSummary, opTrace } from '../src/op-trace';

const digest = (ops: readonly KernelOp[]): string =>
    createHash('sha256').update(JSON.stringify(ops)).digest('hex');

describe('event-to-op trace', () => {
    it('projects the four fixture streams deterministically, one event at a time', () => {
        const domains = opTrace();
        expect(opTrace()).toEqual(domains);
        expect(domains.map((entry) => entry.domain)).toEqual([
            'data',
            'filesystem',
            'source',
            'workflow',
        ]);
        expect(domains.every((entry) => entry.rows.length > 0 && entry.ops.length > 0)).toBe(true);
        expect(domains.every((entry) => entry.ops.length >= entry.rows.length)).toBe(true);
    });

    it('matches the committed op-shape digests', () => {
        for (const domain of opTrace()) expect(digest(domain.ops)).toBe(domain.digest);
    });

    it('summarises every op kind by its committed id', () => {
        const node: KernelOp = {
            op: 'add-node',
            node: { id: 'n:1', kind: 'step', label: 'one', data: {} },
        };
        const edge: KernelOp = {
            op: 'add-edge',
            edge: { id: 'contains:a:b', kind: 'contains', source: 'a', target: 'b' },
        };
        expect(opSummary(node)).toBe('add-node n:1');
        expect(opSummary(edge)).toBe('add-edge contains:a:b');
        expect(opSummary({ op: 'remove-node', id: 'n:1' })).toBe('remove-node n:1');
    });
});
