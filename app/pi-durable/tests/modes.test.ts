import { describe, expect, it } from 'vitest';
import {
    COLUMN_NODE_THRESHOLD,
    heuristicMode,
    VIEW_MODE_IDS,
    VIEW_MODES,
    type ModeContext,
} from '../src/modes';

const base: ModeContext = {
    view: 'graph',
    nodeCount: 2,
    selection: false,
    coveredFocus: false,
};

describe('view mode catalogue', () => {
    it('declares every projection once', () => {
        expect(new Set(VIEW_MODE_IDS).size).toBe(VIEW_MODES.length);
        expect(VIEW_MODE_IDS).toContain('view:transcript');
        expect(VIEW_MODE_IDS).toContain('layout:column');
        expect(VIEW_MODE_IDS).toContain('layout:lanes');
        expect(VIEW_MODE_IDS).toContain('part:lines');
        expect(VIEW_MODE_IDS).toContain('part:expanded');
        expect(VIEW_MODE_IDS).toContain('scope:all');
        expect(VIEW_MODE_IDS).toContain('scope:turn');
        expect(VIEW_MODE_IDS).toContain('focus:3');
        expect(VIEW_MODE_IDS).toContain('profile:logs');
        expect(VIEW_MODE_IDS).toContain('lod:detail');
        expect(VIEW_MODE_IDS).toContain('weave:fractal');
    });

    it('labels the discarded layouts as experimental without hiding them', () => {
        for (const id of ['layout:column', 'layout:lanes'])
            expect(VIEW_MODES.find((mode) => mode.id === id)?.experimental).toBe(true);
        for (const id of ['view:graph', 'layout:grid'])
            expect(VIEW_MODES.find((mode) => mode.id === id)?.experimental).toBeUndefined();
    });

    it('picks a listed default without removing other modes', () => {
        const cases: readonly (readonly [Partial<ModeContext>, string])[] = [
            [{}, 'view:graph'],
            [{ view: 'transcript' }, 'view:transcript'],
            [{ selection: true }, 'part:lines'],
            [{ coveredFocus: true }, 'part:expanded'],
            [{ nodeCount: COLUMN_NODE_THRESHOLD }, 'layout:column'],
        ];
        for (const [patch, expected] of cases) {
            const id = heuristicMode({ ...base, ...patch });
            expect(id).toBe(expected);
            expect(VIEW_MODE_IDS).toContain(id);
        }
    });
});
