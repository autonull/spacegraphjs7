import type { OverlayQuad } from '@spacegraphjs/renderer';
import { describe, expect, test } from 'vitest';
import { mountOverlays } from '../src/overlays';
import { createTerms, type TermsHost } from '../src/terms';

const termsHost: TermsHost = {
    space: () => undefined,
    wireScreen: () => undefined,
    setFocused: () => undefined,
    syncChrome: () => undefined,
    saveLayout: () => undefined,
    status: () => undefined,
    fitTerminal: () => undefined,
    relayout: () => undefined,
    viewport: () => undefined,
    onRemoved: () => undefined,
};

describe('overlays', () => {
    test('a selection paints the tint the theme names at paint time', () => {
        const stage = document.createElement('div');
        document.body.append(stage);
        const def = createTerms(termsHost).makeDef({
            key: 'shell',
            title: 'shell',
            columns: 10,
            rows: 4,
            scale: 1,
            offset: [0, 0],
            boot: [],
        });
        let tint = '#111111';
        let quads: readonly OverlayQuad[] = [];
        const overlays = mountOverlays({
            stage,
            defOf: () => def,
            focusedDef: () => def,
            gridOf: () => ({ columns: 10, rows: 4 }),
            cellWorldRect: (_def, x, y, columns, rows) => ({ x, y, width: columns, height: rows }),
            cellRect: () => ({ left: 0, top: 0, width: 1, height: 1 }),
            setOverlayQuads: (next) => {
                quads = next;
            },
            guideQuads: () => [],
            tint: () => tint,
            defRect: () => undefined,
            snapshotOf: () => undefined,
            typeText: () => undefined,
            repaint: () => undefined,
        });
        overlays.select({ key: 'shell', anchor: { x: 0, y: 0 }, focus: { x: 1, y: 1 } });
        overlays.paintOverlays(() => undefined);
        expect(quads.map((quad) => quad.fill)).toEqual(['#111111', '#111111']);
        // A live theme switch must land without rebuilding the selection.
        tint = '#222222';
        overlays.paintOverlays(() => undefined);
        expect(quads.map((quad) => quad.fill)).toEqual(['#222222', '#222222']);
        stage.remove();
    });
});
