import { describe, expect, test } from 'vitest';
import { supports, supportsEmphasis, supportsWidgetKind } from '@spacegraphjs/renderer';
import { WIDGET_SLOTS } from 'spacegraphjs/widgets';
import { rendererContractCases } from '../../renderer/test/fixtures';
import { SpaceGraphRenderer } from './index';

describe('@spacegraphjs/spacegraph-renderer', () => {
    test('declares its capabilities without lying about minimap support', () => {
        const capabilities = new SpaceGraphRenderer().capabilities;
        expect(supports(capabilities, '2d')).toBe(true);
        expect(supports(capabilities, '3d')).toBe(true);
        expect(supports(capabilities, 'domNodes')).toBe(true);
        expect(supports(capabilities, 'edgeLabels')).toBe(true);
        expect(supports(capabilities, 'minimap')).toBe(false);
        expect(capabilities.maxDomNodes).toBe(80);
    });

    test('declares the emphasis channels and widget slots the core honours', () => {
        const capabilities = new SpaceGraphRenderer().capabilities;
        expect(supports(capabilities, 'widgets')).toBe(true);
        expect(capabilities.widgetSlots).toEqual([...WIDGET_SLOTS]);
        expect(supportsEmphasis(capabilities, 'size')).toBe(true);
        expect(supportsEmphasis(capabilities, 'opacity')).toBe(true);
        expect(supportsEmphasis(capabilities, 'edgeThickness')).toBe(true);
        expect(supportsEmphasis(capabilities, 'glow')).toBe(false);
    });

    test('declares hit areas, native widget kinds, and native affordance frames honestly', () => {
        const capabilities = new SpaceGraphRenderer().capabilities;
        expect(supports(capabilities, 'hitAreas')).toBe(true);
        expect(supports(capabilities, 'nativeWidgets')).toBe(true);
        expect(supportsWidgetKind(capabilities, 'button')).toBe(true);
        expect(supportsWidgetKind(capabilities, 'slider')).toBe(true);
        expect(supportsWidgetKind(capabilities, 'toggle')).toBe(true);
        expect(supportsWidgetKind(capabilities, 'panel')).toBe(false);
        expect(supportsWidgetKind(capabilities, 'frame')).toBe(true);
        expect(supportsWidgetKind(capabilities, 'plate')).toBe(true);
        expect(supportsWidgetKind(capabilities, 'tui-screen')).toBe(true);
        expect(supports(capabilities, 'affordanceFrames')).toBe(true);
        expect(supports(capabilities, 'overlayQuads')).toBe(true);
        expect(supports(capabilities, 'a11yMirror')).toBe(true);
        expect(supports(capabilities, 'multiPointerHover')).toBe(true);
    });

    test('declares the zoom range its normalized zoom cannot leave', () => {
        // The core's zoom is normalized over the fitted band: 0 is the farthest and 1 the closest. A
        // host that zooms past 1 asks for a zoom the renderer cannot deliver (T6.20).
        const capabilities = new SpaceGraphRenderer().capabilities;
        expect(capabilities.zoomRange).toEqual({ min: 0, max: 1 });
    });
});
rendererContractCases(() => new SpaceGraphRenderer());
