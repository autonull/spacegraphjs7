import { describe, expect, it } from 'vitest';
import { opID } from 'pi-kit';
import { agentIdentity } from '../src/agent-status';
import { SCENARIOS } from '../src/scenarios';
import {
    attributionOf,
    entryNodeID,
    thinkingOf,
    toolFactsOf,
    translateView,
    type DurableEntry,
    type DurableView,
} from '../src/translator';

const scenario = SCENARIOS.find((entry) => entry.id === 'tool-call')!;
const nodeData = (entry: DurableEntry): Record<string, unknown> | undefined => {
    const ops = translateView(1, { conversation: { id: 1 }, entries: [entry] } as DurableView);
    const op = ops.find((candidate) => opID(candidate) === `node:${entryNodeID('d:1', entry)}`);
    return op?.op === 'add-node' ? op.node.data : undefined;
};

describe('REPL fidelity', () => {
    it('keeps thinking text and flags redacted payloads without exposing the signature', () => {
        const thinking = thinkingOf({
            id: 1,
            kind: 'pi.assistant',
            model: [
                {
                    role: 'assistant',
                    content: [
                        { type: 'thinking', thinking: 'Plan', thinkingSignature: 'opaque' },
                        { type: 'thinking', redacted: true, thinkingSignature: 'secret' },
                        { type: 'text', text: 'Answer' },
                    ],
                },
            ],
        });
        expect(thinking).toEqual([
            { text: 'Plan', redacted: false },
            { text: '', redacted: true },
        ]);
        expect(nodeData(scenario.view.entries[1]!)?.['thinking']).toBe(
            'Check the file, then answer briefly.',
        );
    });

    it('projects tool arguments, result, duration, error and diff from committed parts', () => {
        const result = scenario.view.entries[2]!;
        expect(toolFactsOf(result)).toEqual({
            toolResult: 'File read.',
            durationMs: 12,
            isError: false,
            diff: '- old line\n+ new line',
        });
        expect(toolFactsOf(scenario.view.entries[1]!)?.toolArgs).toBe(
            '{"path":"docs/PLAN/INDEX.md"}',
        );
        const data = nodeData(result);
        expect(data?.['durationMs']).toBe(12);
        expect(data?.['diff']).toBe('- old line\n+ new line');
    });

    it('reads model and effort from the one committed agent document', () => {
        const nodes = translateView(1, scenario.view).flatMap((op) =>
            op.op === 'add-node' ? [op.node] : [],
        );
        expect(agentIdentity(nodes)).toEqual({ model: 'faux-repl', effort: 'medium' });
    });

    it('attributes a committed answer to its child task and owner', () => {
        const child = SCENARIOS.find((entry) => entry.id === 'subagent-report')!;
        const answer = child.view.entries[1]!;
        expect(attributionOf(answer, child.tasks)).toEqual({ child: '3', owner: '2' });
        expect(attributionOf(child.view.entries[0]!, child.tasks)).toBeUndefined();
        const op = translateView(1, child.view, child.tasks).find(
            (candidate) => opID(candidate) === `node:${entryNodeID('d:1', answer)}`,
        );
        expect(op?.op === 'add-node' && op.node.data).toMatchObject({
            byTaskId: '3',
            ownerTaskId: '2',
        });
    });
});
