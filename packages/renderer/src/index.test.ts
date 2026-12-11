import { describe, expect, test, vi } from 'vitest';
import {
    DEFAULT_THEME,
    ModelRenderer,
    clamp,
    clamp01,
    escapeHtml,
    escapeXml,
    copyToClipboard,
    el,
    invertProjectWorld,
    METAFRAME_CSS,
    mountMetaframes,
    isRecord,
    parseJson,
    storeJson,
    storedJson,
    lerp,
    pixelsPerUnit,
    projectWorldRect,
    supports,
    supportsMotionVerb,
    supportsSceneFeature,
    supportsSensorySeam,
    supportsWidgetKind,
    areaIdOf,
    type FitOptions,
    type RenderModel,
    type RendererViewport,
    type RendererCapabilities,
    type RenderTheme,
} from './index';

const capabilities = (overrides: Partial<RendererCapabilities> = {}): RendererCapabilities => ({
    projections: ['2d'],
    domNodes: true,
    maxDomNodes: 40,
    edgeLabels: true,
    clusterNodes: true,
    minimap: false,
    maxRecommendedNodes: 300,
    ...overrides,
});

describe('markup escaping', () => {
    test('escapes the five special characters', () => {
        expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
    });

    test('uses the entity a context expects for apostrophes', () => {
        expect(escapeHtml("'", '&#039;')).toBe('&#039;');
        expect(escapeXml("'")).toBe('&apos;');
        expect(escapeXml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&apos;');
    });
});

describe('clamp, clamp01 and lerp', () => {
    test('constrains values to the inclusive range', () => {
        expect(clamp(5, 0, 10)).toBe(5);
        expect(clamp(-1, 0, 10)).toBe(0);
        expect(clamp(11, 0, 10)).toBe(10);
        expect(clamp01(-0.5)).toBe(0);
        expect(clamp01(0.5)).toBe(0.5);
        expect(clamp01(2)).toBe(1);
    });

    test('interpolates linearly', () => {
        expect(lerp(0, 10, 0)).toBe(0);
        expect(lerp(0, 10, 0.25)).toBe(2.5);
        expect(lerp(0, 10, 1)).toBe(10);
    });
});

describe('projector probes', () => {
    // Y-up world on a Y-down screen: 2px per unit in x, 3px (flipped) in y.
    const project = ([x, y]: readonly [number, number, number]) => ({
        x: 10 + x * 2,
        y: 20 - y * 3,
    });

    test('pixelsPerUnit reads the signed scale', () => {
        expect(pixelsPerUnit(project)).toEqual({ sx: 2, sy: -3 });
        expect(pixelsPerUnit(() => undefined)).toBeUndefined();
    });

    test('invertProjectWorld round-trips world points', () => {
        const invert = invertProjectWorld(project);
        expect(invert(20, -1)).toEqual({ x: 5, y: 7 });
        expect(invertProjectWorld(() => undefined)(0, 0)).toBeUndefined();
    });

    test('projectWorldRect places a y-up rect in screen space', () => {
        expect(projectWorldRect(project, { x: 0, y: 0, width: 10, height: 10 })).toEqual({
            left: 10,
            top: -10,
            width: 20,
            height: 30,
        });
        expect(
            projectWorldRect(() => undefined, { x: 0, y: 0, width: 1, height: 1 }),
        ).toBeUndefined();
    });
});

describe('stored JSON and clipboard', () => {
    test('parseJson answers undefined for unparseable text', () => {
        expect(parseJson('{"a":1}')).toEqual({ a: 1 });
        expect(parseJson('nope')).toBeUndefined();
        expect(parseJson(null)).toBeNull();
    });

    test('storeJson/storedJson round-trip through localStorage', () => {
        const data = new Map<string, string>();
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => data.get(key) ?? null,
            setItem: (key: string, value: string) => void data.set(key, String(value)),
            removeItem: (key: string) => void data.delete(key),
        });
        try {
            storeJson('probe', { a: [1, 2] });
            expect(storedJson('probe')).toEqual({ a: [1, 2] });
            localStorage.setItem('probe', 'not json');
            expect(storedJson('probe')).toBeUndefined();
            expect(storedJson('absent-probe')).toBeNull();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    test('copyToClipboard answers false without a clipboard', async () => {
        expect(await copyToClipboard('x')).toBe(false);
    });

    test('el resolves a present element and throws naming a missing one', () => {
        const node = { id: 'probe-el' };
        vi.stubGlobal('document', {
            getElementById: (id: string) => (id === 'probe-el' ? node : null),
        });
        try {
            expect(el('probe-el')).toBe(node);
            expect(el<HTMLInputElement>('probe-el')).toBe(node);
            expect(() => el('absent', 'probe-host')).toThrow(
                'missing element #absent (probe-host)',
            );
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe('metaframe stylesheet ownership', () => {
    test('the canonical CSS covers frames, label, cursors and reduced motion', () => {
        expect(METAFRAME_CSS).toContain('.metaframe {');
        expect(METAFRAME_CSS).toContain('.metaframe-label {');
        expect(METAFRAME_CSS).toContain("[data-mf-cursor='move']");
        expect(METAFRAME_CSS).toContain("[data-mf-cursor='activate']");
        expect(METAFRAME_CSS).toContain('@media (prefers-reduced-motion: reduce)');
        expect(METAFRAME_CSS).toContain('var(--mf-color, var(--accent, #5b8cff))');
    });

    test('mountMetaframes injects the stylesheet once per document', () => {
        const injected = new Map<string, { id: string; textContent: string }>();
        vi.stubGlobal('document', {
            getElementById: (id: string) => injected.get(id) ?? null,
            createElement: () => ({ id: '', textContent: '' }),
            head: {
                append: (node: { id: string; textContent: string }) => injected.set(node.id, node),
            },
        });
        vi.stubGlobal('window', { addEventListener: vi.fn() });
        try {
            const stage = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
            mountMetaframes(stage as never);
            mountMetaframes(stage as never);
            expect([...injected.keys()]).toEqual(['sg-metaframe-css']);
            expect(injected.get('sg-metaframe-css')?.textContent).toBe(METAFRAME_CSS);
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe('isRecord', () => {
    test('accepts plain objects and rejects arrays and primitives', () => {
        expect(isRecord({})).toBe(true);
        expect(isRecord([])).toBe(false);
        expect(isRecord(null)).toBe(false);
        expect(isRecord('x')).toBe(false);
        expect(isRecord(undefined)).toBe(false);
    });
});

describe('@spacegraphjs/renderer contract', () => {
    test('supports resolves projection capabilities', () => {
        expect(supports(capabilities(), '2d')).toBe(true);
        expect(supports(capabilities(), '3d')).toBe(false);
        expect(supports(capabilities({ projections: ['2d', '3d'] }), '3d')).toBe(true);
    });

    test('supports resolves the a11y mirror', () => {
        expect(supports(capabilities(), 'a11yMirror')).toBe(false);
        expect(supports(capabilities({ a11yMirror: true }), 'a11yMirror')).toBe(true);
    });

    test('supports resolves overlay quads', () => {
        expect(supports(capabilities(), 'overlayQuads')).toBe(false);
        expect(supports(capabilities({ overlayQuads: true }), 'overlayQuads')).toBe(true);
    });

    test('supports resolves multi-pointer hover and affordance frames', () => {
        expect(supports(capabilities(), 'multiPointerHover')).toBe(false);
        expect(supports(capabilities(), 'affordanceFrames')).toBe(false);
        expect(supports(capabilities({ multiPointerHover: true }), 'multiPointerHover')).toBe(true);
        expect(supports(capabilities({ affordanceFrames: true }), 'affordanceFrames')).toBe(true);
    });

    test('supports resolves hit areas and native widget kinds', () => {
        expect(supports(capabilities(), 'hitAreas')).toBe(false);
        expect(supports(capabilities(), 'nativeWidgets')).toBe(false);
        expect(supports(capabilities({ hitAreas: true }), 'hitAreas')).toBe(true);
        const advertised = capabilities({ widgetKinds: ['button', 'slider'] });
        expect(supports(advertised, 'nativeWidgets')).toBe(true);
        expect(supportsWidgetKind(advertised, 'button')).toBe(true);
        expect(supportsWidgetKind(advertised, 'toggle')).toBe(false);
        expect(supportsWidgetKind(capabilities(), 'button')).toBe(false);
    });

    test('areaIdOf reads the winning area from backend payloads', () => {
        expect(areaIdOf({ id: 'n1', areaId: 'grip' })).toBe('grip');
        expect(areaIdOf({ id: 'n1' })).toBeUndefined();
        expect(areaIdOf(undefined)).toBeUndefined();
    });

    test('supports resolves boolean capabilities', () => {
        expect(supports(capabilities(), 'domNodes')).toBe(true);
        expect(supports(capabilities(), 'edgeLabels')).toBe(true);
        expect(supports(capabilities(), 'clusterNodes')).toBe(true);
        expect(supports(capabilities(), 'minimap')).toBe(false);
    });

    test('supports treats capability fields as authoritative, not inferred from contract version', () => {
        expect(supports(capabilities({ domNodes: false }), 'domNodes')).toBe(false);
        expect(supports(capabilities({ minimap: true }), 'minimap')).toBe(true);
    });

    test('descriptor gates default to false when a renderer omits the field', () => {
        expect(supportsMotionVerb(capabilities(), 'flyTo')).toBe(false);
        expect(supportsSceneFeature(capabilities(), 'trails')).toBe(false);
        expect(supportsSensorySeam(capabilities(), 'webxr')).toBe(false);
    });

    test('descriptor gates read what a renderer advertises', () => {
        const advertised = capabilities({
            motionVerbs: ['flyTo', 'trace'],
            sceneFeatures: ['trails', 'fog'],
            sensorySeams: ['webxr'],
        });
        expect(supportsMotionVerb(advertised, 'flyTo')).toBe(true);
        expect(supportsMotionVerb(advertised, 'sweep')).toBe(false);
        expect(supportsSceneFeature(advertised, 'trails')).toBe(true);
        expect(supportsSceneFeature(advertised, 'lights')).toBe(false);
        expect(supportsSensorySeam(advertised, 'webxr')).toBe(true);
        expect(supportsSensorySeam(advertised, 'sound')).toBe(false);
    });
});

describe('ModelRenderer.setPositions', () => {
    class Probe extends ModelRenderer {
        calls: string[] = [];

        get snapshot(): RenderModel | null {
            return this.getModel();
        }

        protected getTheme(): RenderTheme {
            return DEFAULT_THEME;
        }

        protected setThemeInternal(): void {}

        protected applyModel(): void {
            this.calls.push('model');
        }

        protected override applyPositions(): void {
            this.calls.push('positions');
        }
    }

    test('moves stored nodes through the positions-only path', () => {
        const renderer = new Probe();
        renderer.setModel({
            nodes: [{ id: 'a', kind: 'card', label: 'A', position: [0, 0, 0] }],
            edges: [],
        });
        renderer.calls.length = 0;
        renderer.setPositions({ a: [1, 2, 3] });
        expect(renderer.calls).toEqual(['positions']);
        expect(renderer.snapshot?.nodes[0]?.position).toEqual([1, 2, 3]);
    });

    test('is a no-op before a model exists', () => {
        const renderer = new Probe();
        expect(() => renderer.setPositions({ a: [1, 2, 3] })).not.toThrow();
        expect(renderer.calls).toEqual([]);
    });

    test('exposes the current model to hosts', () => {
        const renderer = new Probe();
        expect(renderer.getModel()).toBeNull();
        const model: RenderModel = {
            nodes: [{ id: 'a', kind: 'card', label: 'A', position: [0, 0, 0] }],
            edges: [],
        };
        renderer.setModel(model);
        expect(renderer.getModel()).toBe(model);
    });
});

describe('ModelRenderer.fit and flyToViewport', () => {
    class Probe extends ModelRenderer {
        fits: { ids?: readonly string[]; options?: FitOptions }[] = [];
        flights: { viewport: RendererViewport; duration?: number }[] = [];

        protected getTheme(): RenderTheme {
            return DEFAULT_THEME;
        }

        protected setThemeInternal(): void {}

        protected override applyFit(ids?: readonly string[], options?: FitOptions): void {
            this.fits.push({ ids, options });
        }

        protected override applyFlyToViewport(
            viewport: RendererViewport,
            options?: { duration?: number },
        ): void {
            this.flights.push({ viewport, duration: options?.duration });
        }
    }

    test('passes the duration of a fit through to the backend', () => {
        const renderer = new Probe();
        renderer.fit(['a'], { padding: 8, duration: 0.45 });
        expect(renderer.fits).toEqual([{ ids: ['a'], options: { padding: 8, duration: 0.45 } }]);
    });

    test('flights carry a viewport and a duration', () => {
        const renderer = new Probe();
        const viewport: RendererViewport = { zoom: 0.5, center: [1, 2, 3] };
        renderer.flyToViewport(viewport, { duration: 0.45 });
        expect(renderer.flights).toEqual([{ viewport, duration: 0.45 }]);
    });

    test('a backend without a flight applies the viewport instantly', () => {
        class Instant extends ModelRenderer {
            views: RendererViewport[] = [];

            protected getTheme(): RenderTheme {
                return DEFAULT_THEME;
            }

            protected setThemeInternal(): void {}

            protected override applyViewport(viewport: RendererViewport): void {
                this.views.push(viewport);
            }
        }
        const renderer = new Instant();
        const viewport: RendererViewport = { zoom: 0.25, center: [4, 5, 6] };
        renderer.flyToViewport(viewport, { duration: 1 });
        expect(renderer.views).toEqual([viewport]);
    });
});
