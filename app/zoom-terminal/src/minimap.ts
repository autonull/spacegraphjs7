/**
 * Minimap: a pure view showing all world surfaces + viewport rect.
 * 176×112 SVG, click centers, drag pans, updates on viewportChange/project.
 */

import type { SurfacesHandle, Surface } from './surfaces';
import type { RendererViewport } from '@spacegraphjs/renderer';

export type MinimapHandle = {
    /** Mount the minimap into a container element. */
    mount(container: HTMLElement): void;
    /** Update from surfaces and viewport. */
    update(surfaces: SurfacesHandle, viewport: RendererViewport): void;
    /** Show/hide the minimap. */
    setVisible(visible: boolean): void;
    dispose(): void;
};

export const mountMinimap = (
    onCenter: (x: number, y: number) => void,
    onPan: (dx: number, dy: number) => void,
): MinimapHandle => {
    const WIDTH = 176;
    const HEIGHT = 112;
    const PADDING = 8;

    let svg: SVGSVGElement | null = null;
    let viewportRect: SVGRectElement | null = null;
    const surfaceRects = new Map<string, SVGRectElement>();
    let visible = false;
    let currentSurfaces: SurfacesHandle | null = null;
    let currentViewport: RendererViewport | null = null;
    let dragState: { x: number; y: number; startX: number; startY: number } | null = null;

    const createSvg = (): SVGSVGElement => {
        const ns = 'http://www.w3.org/2000/svg';
        const svgEl = document.createElementNS(ns, 'svg');
        svgEl.setAttribute('width', String(WIDTH));
        svgEl.setAttribute('height', String(HEIGHT));
        svgEl.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
        svgEl.style.cssText = `
            display: block;
            background: rgba(10, 10, 10, 0.9);
            border: 1px solid var(--line, #30353c);
            border-radius: 4px;
            cursor: crosshair;
            touch-action: none;
        `;

        // Viewport rect (camera view)
        const vpRect = document.createElementNS(ns, 'rect');
        vpRect.setAttribute('fill', 'none');
        vpRect.setAttribute('stroke', 'var(--accent, #7cc4ff)');
        vpRect.setAttribute('stroke-width', '1.5');
        vpRect.setAttribute('stroke-dasharray', '4 3');
        vpRect.setAttribute('pointer-events', 'none');
        svgEl.append(vpRect);
        viewportRect = vpRect;

        // Click to center, drag to pan
        svgEl.addEventListener('pointerdown', (e) => {
            if (e.target !== svgEl && e.target !== vpRect) return;
            const rect = svgEl.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            if (e.button === 0 && !dragState) {
                // Click: center on this point
                const world = screenToWorld(x, y);
                if (world) onCenter(world.x, world.y);
            } else if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
                // Middle click or Shift+click: start pan drag
                dragState = { x, y, startX: x, startY: y };
                svgEl.setPointerCapture(e.pointerId);
            }
        });

        svgEl.addEventListener('pointermove', (e) => {
            if (!dragState) return;
            const rect = svgEl.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const dx = (dragState.startX - x) * (currentViewport?.extent?.width ?? 1) / WIDTH;
            const dy = (dragState.startY - y) * (currentViewport?.extent?.height ?? 1) / HEIGHT;
            if (dx || dy) {
                onPan(dx, dy);
                dragState.startX = x;
                dragState.startY = y;
            }
        });

        svgEl.addEventListener('pointerup', (e) => {
            if (dragState && e.pointerId === dragState.x) return; // Not the drag pointer
            dragState = null;
        });

        svgEl.addEventListener('pointerleave', () => {
            dragState = null;
        });

        return svgEl;
    };

    const screenToWorld = (sx: number, sy: number): { x: number; y: number } | null => {
        const bounds = currentSurfaces?.worldBounds();
        if (!bounds || bounds.width === 0 || bounds.height === 0) return null;
        const scaleX = (WIDTH - PADDING * 2) / bounds.width;
        const scaleY = (HEIGHT - PADDING * 2) / bounds.height;
        const scale = Math.min(scaleX, scaleY);
        const offsetX = (WIDTH - bounds.width * scale) / 2;
        const offsetY = (HEIGHT - bounds.height * scale) / 2;
        return {
            x: (sx - offsetX) / scale + bounds.x,
            y: (sy - offsetY) / scale + bounds.y,
        };
    };

    const worldToScreen = (wx: number, wy: number, bounds: { x: number; y: number; width: number; height: number }) => {
        const scaleX = (WIDTH - PADDING * 2) / bounds.width;
        const scaleY = (HEIGHT - PADDING * 2) / bounds.height;
        const scale = Math.min(scaleX, scaleY);
        const offsetX = (WIDTH - bounds.width * scale) / 2;
        const offsetY = (HEIGHT - bounds.height * scale) / 2;
        return {
            x: (wx - bounds.x) * scale + offsetX,
            y: (wy - bounds.y) * scale + offsetY,
        };
    };

    const updateSurfaceRects = (surfaces: SurfacesHandle) => {
        if (!svg) return;
        const bounds = surfaces.worldBounds();
        if (!bounds) return;

        const live = new Set(surfaces.worldKeys());
        // Remove stale
        for (const [key, rect] of surfaceRects) {
            if (!live.has(key)) {
                rect.remove();
                surfaceRects.delete(key);
            }
        }
        // Add/update
        for (const key of live) {
            const surface = surfaces.get(key);
            if (!surface) continue;
            let rect = surfaceRects.get(key);
            const screen = worldToScreen(surface.world.x, surface.world.y, bounds);
            const w = surface.world.width * ((WIDTH - PADDING * 2) / bounds.width);
            const h = surface.world.height * ((HEIGHT - PADDING * 2) / bounds.height);
            const scale = Math.min((WIDTH - PADDING * 2) / bounds.width, (HEIGHT - PADDING * 2) / bounds.height);
            const rectW = surface.world.width * scale;
            const rectH = surface.world.height * scale;
            const rectX = (surface.world.x - bounds.x) * scale + (WIDTH - bounds.width * scale) / 2;
            const rectY = (surface.world.y - bounds.y) * scale + (HEIGHT - bounds.height * scale) / 2;

            if (!rect) {
                const ns = 'http://www.w3.org/2000/svg';
                rect = document.createElementNS(ns, 'rect');
                rect.setAttribute('fill', surface.kind === 'note' ? 'var(--accent, #7cc4ff)' : 'var(--text, #c7cdd5)');
                rect.setAttribute('fill-opacity', '0.4');
                rect.setAttribute('stroke', 'var(--border, #30353c)');
                rect.setAttribute('stroke-width', '0.5');
                rect.setAttribute('data-key', key);
                svg.insertBefore(rect, viewportRect!);
                surfaceRects.set(key, rect);
            }
            rect.setAttribute('x', String(rectX));
            rect.setAttribute('y', String(rectY));
            rect.setAttribute('width', String(Math.max(1, rectW)));
            rect.setAttribute('height', String(Math.max(1, rectH)));
        }
    };

    const updateViewportRect = (viewport: RendererViewport) => {
        if (!viewportRect || !svg) return;
        const bounds = currentSurfaces?.worldBounds();
        if (!bounds) return;

        const center = viewport.center ?? [0, 0, 0];
        const zoom = viewport.zoom ?? 1;
        // Calculate viewport extent in world units
        // extent is the world size of the visible area at zoom 1
        const extent = viewport.extent ?? { width: bounds.width, height: bounds.height };
        const extentW = extent.width;
        const extentH = extent.height;

        const screen = worldToScreen(center[0], center[1], bounds);
        const scale = Math.min((WIDTH - PADDING * 2) / bounds.width, (HEIGHT - PADDING * 2) / bounds.height);
        const rectW = extentW * scale / zoom;
        const rectH = extentH * scale / zoom;
        const rectX = (center[0] - bounds.x - extentW / (2 * zoom)) * scale + (WIDTH - bounds.width * scale) / 2;
        const rectY = (center[1] - bounds.y - extentH / (2 * zoom)) * scale + (HEIGHT - bounds.height * scale) / 2;

        viewportRect.setAttribute('x', String(Math.max(0, rectX)));
        viewportRect.setAttribute('y', String(Math.max(0, rectY)));
        viewportRect.setAttribute('width', String(Math.min(WIDTH, Math.max(2, rectW))));
        viewportRect.setAttribute('height', String(Math.min(HEIGHT, Math.max(2, rectH))));
    };

    return {
        mount: (container) => {
            svg = createSvg();
            container.append(svg);
            visible = true;
        },
        update: (surfaces, viewport) => {
            currentSurfaces = surfaces;
            currentViewport = viewport;
            if (!visible || !svg) return;
            updateSurfaceRects(surfaces);
            updateViewportRect(viewport);
        },
        setVisible: (v) => {
            visible = v;
            if (svg) svg.style.display = v ? 'block' : 'none';
        },
        dispose: () => {
            if (svg) {
                svg.remove();
                svg = null;
            }
            surfaceRects.clear();
        },
    };
};