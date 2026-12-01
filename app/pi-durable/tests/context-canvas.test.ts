import { describe, expect, it } from 'vitest';
import {
    CONTEXT_CANVAS_SIZE,
    contextCanvasModel,
    contextZoomLevel,
    layoutContextCanvas,
    type ContextCanvasSource,
} from '../src/context-canvas';

const usage = {
    requests: 2,
    input: 10,
    output: 5,
    totalTokens: 15,
    cost: 0.001,
    lastDurationMs: 12,
};

const source: ContextCanvasSource = {
    nodes: [
        { id: 'run', label: 'Conversation run', kind: 'run' },
        {
            id: 'm1',
            label: 'user message',
            kind: 'message',
            data: { role: 'user', status: 'complete' },
        },
        { id: 'a1', label: 'tool search', kind: 'action', data: { toolName: 'search' } },
        { id: 's1', label: 'compaction', kind: 'state' },
        { id: 't1', label: 'sleeping task', kind: 'task', data: { status: 'sleeping' } },
        { id: 'p1', label: 'pending job', kind: 'pending' },
        { id: 'x1', label: 'report artifact', kind: 'artifact' },
        { id: 'u1', label: 'unknown fact', kind: 'custom' },
    ],
    usage,
    contextWindow: 2048,
};

describe('context canvas model', () => {
    it('groups kernel kinds into one ordered band vocabulary', () => {
        const model = contextCanvasModel(source);
        expect(model.total).toBe(8);
        expect(model.contextWindow).toBe(2048);
        expect(model.usage).toBe(usage);
        expect(model.bands.map((band) => band.kind)).toEqual([
            'system',
            'tools',
            'memory',
            'messages',
            'tasks',
            'artifacts',
        ]);
        expect(model.bands.find((band) => band.kind === 'messages')?.items[0]).toMatchObject({
            id: 'm1',
            role: 'user',
            status: 'complete',
        });
        expect(
            model.bands.find((band) => band.kind === 'tasks')?.items.map((item) => item.id),
        ).toEqual(['t1', 'p1']);
        expect(
            model.bands.find((band) => band.kind === 'memory')?.items.map((item) => item.id),
        ).toEqual(['s1', 'u1']);
    });

    it('returns no bands for an empty source', () => {
        const model = contextCanvasModel({ nodes: [], usage });
        expect(model.total).toBe(0);
        expect(model.bands).toEqual([]);
        expect(model.contextWindow).toBeUndefined();
        expect(layoutContextCanvas(model)).toEqual({ boxes: [], bands: [] });
    });
});

describe('context canvas layout', () => {
    it('places every item inside the fixed canvas with proportional band heights', () => {
        const model = contextCanvasModel(source);
        const layout = layoutContextCanvas(model);
        expect(layout.boxes).toHaveLength(model.total);
        const height = layout.bands.reduce((sum, band) => sum + band.height, 0);
        expect(height).toBeCloseTo(CONTEXT_CANVAS_SIZE.height, 5);
        for (const box of layout.boxes) {
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.y).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(CONTEXT_CANVAS_SIZE.width + 0.001);
            expect(box.y + box.height).toBeLessThanOrEqual(CONTEXT_CANVAS_SIZE.height + 0.001);
        }
        const message = layout.boxes.find((box) => box.id === 'm1');
        expect(message).toMatchObject({ band: 'messages', x: 0, width: CONTEXT_CANVAS_SIZE.width });
    });

    it('orders bands by the declared vocabulary, not by node order', () => {
        const layout = layoutContextCanvas(contextCanvasModel(source));
        expect(layout.bands.map((band) => band.kind)).toEqual([
            'system',
            'tools',
            'memory',
            'messages',
            'tasks',
            'artifacts',
        ]);
    });
});

describe('context zoom level', () => {
    it('maps zoom to four named levels without gaps', () => {
        expect(contextZoomLevel(0.2)).toBe('overview');
        expect(contextZoomLevel(0.5)).toBe('group');
        expect(contextZoomLevel(0.9)).toBe('group');
        expect(contextZoomLevel(1)).toBe('item');
        expect(contextZoomLevel(2.4)).toBe('item');
        expect(contextZoomLevel(2.5)).toBe('detail');
    });
});
