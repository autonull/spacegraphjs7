import { foldKernelOps } from '@spacegraphjs/kernel';
import { describe, expect, it } from 'vitest';
import { planDiff, planExplanation, planOps, planView } from '../src/plan';
import { scenarioByID, scenarioOps } from '../src/scenarios';

const fixture = scenarioByID('orchestration')!;
const kernel = foldKernelOps(scenarioOps(fixture));
const view = planView(kernel);

describe('plan read model', () => {
    it('projects committed task kinds into workflow roles without new ids', () => {
        expect(view.root).toBe('d:1:task:2');
        expect(view.turns).toContain('d:1:task:4');
        const roles = new Map(view.nodes.map((node) => [node.id, node.data?.['role']]));
        expect(roles.get('d:1:task:2')).toBe('workflow');
        expect(roles.get('d:1:task:3')).toBe('trigger');
        expect(roles.get('d:1:task:4')).toBe('step');
        expect(roles.get('d:1:task:5')).toBe('retry');
        expect(roles.get('d:1:signal:approve')).toBe('trigger');
        for (const node of view.nodes)
            expect(kernel.nodes.some((n) => n.id === node.id)).toBe(true);
    });

    it('maps only recorded relations and reverses waits into prerequisites', () => {
        const kinds = new Set(view.edges.map((edge) => edge.kind));
        for (const kind of ['contains', 'orders', 'delegates', 'retries'])
            expect(kinds.has(kind)).toBe(true);
        expect(kinds.has('waiting.on')).toBe(false);
        expect(kinds.has('sleeps-on')).toBe(false);
        expect(kinds.has('retry')).toBe(false);
        expect(
            view.edges.filter((edge) => edge.kind === 'orders').map((edge) => edge.source),
        ).toEqual(expect.arrayContaining(['d:1:task:3', 'd:1:task:4']));
        expect(view.edges).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    kind: 'retries',
                    source: 'd:1:task:5',
                    target: 'd:1:task:3',
                }),
                expect.objectContaining({
                    kind: 'contains',
                    source: 'd:1:signal:approve',
                    target: 'd:1:task:3',
                }),
            ]),
        );
    });

    it('is deterministic and never folds an inferred edge', () => {
        expect(planOps(kernel)).toEqual(planOps(kernel));
        expect(view.edges.some((edge) => edge.kind === 'inferred-cause')).toBe(false);
        expect(foldKernelOps(planOps(kernel)).nodes.length).toBe(view.nodes.length);
    });

    it('answers why, led-here, upstream and downstream from one overlay', () => {
        const explain = planExplanation(view, 'd:1:task:3');
        expect(explain.why.answerIds.has('d:1:signal:approve')).toBe(true);
        expect(explain.upstream.answerIds.has('d:1:signal:approve')).toBe(true);
        expect(explain.overlay.visibleEdgeIds.size).toBeGreaterThan(0);
        expect(planExplanation(view, 'd:1:task:2').ledHere.answerIds.has('d:1:task:2')).toBe(false);
    });

    it('diffs two plan prefixes through the same terminal differ', () => {
        const shorter = planView({
            nodes: kernel.nodes.filter((n) => n.id !== 'd:1:task:5'),
            edges: kernel.edges,
        });
        expect(planDiff(view, shorter).removed).toEqual(['d:1:task:5']);
        expect(planDiff(view, view)).toEqual({ added: [], removed: [], changed: [] });
    });
});
