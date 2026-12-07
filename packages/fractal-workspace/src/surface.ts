import type { RenderModel, RenderTheme, RendererViewport } from '@spacegraphjs/renderer';
import { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';

export type MountFractalOptions = {
    theme: RenderTheme;
    onSelect?: (id: string) => void;
    onZoom?: (zoom: number) => void;
    /** Observes the full viewport (zoom + centre) for host view-state persistence. */
    onViewport?: (viewport: RendererViewport) => void;
    reducedMotion?: boolean;
};

export type FractalSurface = {
    setModel(model: RenderModel): void;
    model(): RenderModel | null;
    setSelection(ids: readonly string[]): void;
    getSelection(): readonly string[];
    setViewport(viewport: RendererViewport): void;
    getViewport(): RendererViewport | undefined;
    focus(id: string): void;
    zoomBy(delta: number): void;
    fit(): void;
    dispose(): void;
};

export const mountFractalSurface = async (
    container: HTMLElement,
    options: MountFractalOptions,
): Promise<FractalSurface> => {
    const renderer = new SpaceGraphRenderer();
    await renderer.mount(container, {
        theme: options.theme,
        projection: '2d',
        ...(options.reducedMotion !== undefined ? { reducedMotion: options.reducedMotion } : {}),
    });

    const listeners = [
        renderer.on('viewportChange', (viewport) => {
            options.onZoom?.(viewport.zoom);
            options.onViewport?.(viewport);
        }),
        renderer.on('nodeClick', ({ id }) => options.onSelect?.(id)),
    ];
    const range = renderer.capabilities.zoomRange ?? { min: 0, max: 1 };

    let selection: readonly string[] = [];
    return {
        setModel: (model) => renderer.setModel(model),
        model: () => renderer.getModel(),
        setSelection: (ids) => {
            selection = [...ids];
            renderer.setSelection(selection);
        },
        getSelection: () => selection,
        setViewport: (viewport) => renderer.setViewport(viewport),
        getViewport: () => renderer.getViewport?.(),
        focus: (id) => renderer.focus(id),
        zoomBy: (delta) => {
            const viewport = renderer.getViewport?.();
            if (!viewport) return;
            const zoom = Math.min(range.max, Math.max(range.min, viewport.zoom + delta));
            renderer.setViewport({ ...viewport, zoom });
        },
        fit: () => renderer.fit(),
        dispose: () => {
            listeners.forEach((off) => off());
            renderer.dispose();
        },
    };
};
