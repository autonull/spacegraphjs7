import { foldKernelOps } from '@spacegraphjs/kernel';
import { describe, expect, it } from 'vitest';
import { scenarioByID, scenarioOps } from '../src/scenarios';
import {
    sourceAt,
    sourceExplain,
    sourceFixture,
    sourceOps,
    sourceText,
    sourceView,
} from '../src/source-plan';
import { buildSourceView } from '@spacegraphjs/source';

const scenario = scenarioByID('source')!;
const kernel = foldKernelOps(scenarioOps(scenario));
const view = sourceView(kernel);
const symbol = 'source:pi-durable:pi-durable:src/translator:translateTasks';

describe('source read model', () => {
    it('folds a build-time snapshot into the same kernel with stable ids', () => {
        expect(sourceOps()).toEqual(sourceOps());
        expect(kernel.nodes.some((node) => node.id === symbol)).toBe(true);
        expect(kernel.nodes.some((node) => node.id === 'source:pi-durable:pi-durable')).toBe(true);
        expect(buildSourceView(foldKernelOps(sourceOps()), 'pi-durable').root).toBe(view.root);
    });

    it('joins only recorded paths and captions test adjacency, not coverage', () => {
        const edges = kernel.edges;
        expect(
            edges.some(
                (edge) =>
                    edge.kind === 'writes' &&
                    edge.source === 'd:1:tool:1-write' &&
                    edge.target === 'source:pi-durable:pi-durable:src/translator',
            ),
        ).toBe(true);
        const adjacent = edges.filter(
            (edge) =>
                (edge.data as Record<string, unknown> | undefined)?.['relation'] ===
                'test-adjacency',
        );
        expect(adjacent).toHaveLength(1);
        expect(adjacent[0]?.kind).toBe('references');
        expect(
            sourceFixture.files.flatMap((file) => file.symbols).every((s) => !('calls' in s)),
        ).toBe(true);
    });

    it('discloses by zoom band without hiding committed facts', () => {
        const packages = sourceAt(view, 'dot');
        const files = sourceAt(view, 'chip');
        const symbols = sourceAt(view, 'card');
        expect(packages.every((node) => node.kind === 'package')).toBe(true);
        expect(files.some((node) => node.kind === 'file')).toBe(true);
        expect(symbols.some((node) => node.id === symbol)).toBe(true);
        expect(view.nodes.length).toBeGreaterThan(symbols.length);
    });

    it('keeps containment apart from dependency and returns symbol text', () => {
        const explain = sourceExplain(view, symbol);
        expect(explain.containment).toContain('source:pi-durable:pi-durable:src/translator');
        expect(explain.why.some((id) => id.startsWith('source:'))).toBe(true);
        expect(sourceText(view, symbol)).toContain('translateTasks');
        expect(sourceText(view, symbol)).toContain('tasks.flatMap');
        expect(sourceText(view, 'source:pi-durable:pi-durable:src/translator')).toContain(
            'answerFor',
        );
        expect(sourceText(view, 'missing')).toBe('');
    });
});
