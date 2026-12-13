import { OrthographicCamera, PerspectiveCamera } from 'three';
import { wheelPixels } from '../input/CameraWheel';
import { DOMUtils } from '../utils/DOMUtils';
import { clamp, clamp01 } from '../utils/math';
import { visibleWorldExtent } from '../utils/CameraUtils';
import { BaseSystemPlugin } from './BaseSystemPlugin';

/**
 * MinimapPlugin — Renders a thumbnail overview of the graph in a corner overlay.
 *
 * Container-scoped (the overlay lives inside the graph container, not `document.body`) and safe to
 * embed: it can be toggled at runtime and the scene pass is throttled so enabling it does not double
 * frame cost. The viewport rectangle is derived from the active camera (orthographic or perspective).
 * Dragging pans, the wheel zooms about the cursor, arrow keys pan, `+`/`−` zoom and `F` fits; the
 * overlay shrinks on small canvases and can be collapsed to a chip.
 *
 * Plugin settings:
 *   position   : 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
 *   size       : pixel size of the square minimap (default 160, shrunk to fit small canvases)
 *   margin     : px from the edge of the container (default 12)
 *   bgColor    : minimap background (default 0x0a0a0a)
 *   alpha      : minimap opacity 0–1 (default 0.8)
 *   zoom       : minimum orthographic half-size (default 1500)
 *   enabled    : render the minimap at all (default true)
 *   intervalMs : minimum ms between minimap scene passes (default 100)
 */
export class MinimapPlugin extends BaseSystemPlugin {
    readonly id = 'minimap';
    readonly name = 'Minimap';
    public settings = {
        position: 'bottom-right' as 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left',
        size: 160,
        margin: 12,
        bgColor: 0x0a0a0a,
        alpha: 0.8,
        zoom: 1500,
        enabled: true,
        intervalMs: 100,
        /** Live world markers (unread windows), drawn over each thumbnail pass. */
        markers: undefined as
            (() => readonly { x: number; y: number; color: string }[]) | undefined,
    };
    private orthoCamera!: OrthographicCamera;
    private isDragging = false;
    private container: HTMLElement | undefined = undefined;
    private thumbnail: HTMLCanvasElement | undefined = undefined;
    private indicator: HTMLElement | undefined = undefined;
    private chip: HTMLButtonElement | undefined = undefined;
    private collapsed = false;
    private halfSize = 1500;
    private elapsed = 0;
    private overlayKey: readonly number[] | undefined;
    private readonly indicatorColor = 'rgba(139, 92, 246, 0.8)';
    private readonly borderColor = 'rgba(255, 255, 255, 0.1)';

    constructor(options: Partial<MinimapPlugin['settings']> = {}) {
        super();
        Object.assign(this.settings, options);
    }

    protected onInit(): void {
        this.halfSize = this.settings.zoom;
        this._buildCamera();
        window.addEventListener('pointermove', this._onPointerMove);
        window.addEventListener('pointerup', this._onPointerUp);
    }

    /** Set the backdrop colour (a live theme swap); the next pass redraws it. */
    setBackground(color: number): void {
        this.settings.bgColor = color;
        this.sg.requestFrame?.();
    }

    /** Turn the minimap on or off without disposing the plugin. */
    setEnabled(enabled: boolean): void {
        this.settings.enabled = enabled;
        if (this.container) this.container.style.display = enabled && !this.collapsed ? '' : 'none';
        if (this.thumbnail) this.thumbnail.style.display = enabled && !this.collapsed ? '' : 'none';
        if (this.chip) this.chip.style.display = enabled && this.collapsed ? '' : 'none';
        this.sg.requestFrame?.();
    }

    onPostRender(delta: number): void {
        if (!this.settings.enabled) return;
        if (!this.sg?.renderer?.renderer) return;

        this._updateOverlay();
        if (this.collapsed) return;

        this.elapsed += delta * 1000;
        if (this.elapsed >= this.settings.intervalMs) {
            this.elapsed = 0;
            this._renderMinimap();
        }
    }

    dispose(): void {
        window.removeEventListener('pointermove', this._onPointerMove);
        window.removeEventListener('pointerup', this._onPointerUp);
        this.container?.remove();
        this.thumbnail?.remove();
        this.chip?.remove();
        this.thumbnail = undefined;
        this.container = undefined;
        this.indicator = undefined;
        this.chip = undefined;
        this.overlayKey = undefined;
        super.dispose();
    }

    private _buildCamera(): void {
        const z = this.settings.zoom;
        this.orthoCamera = new OrthographicCamera(-z, z, z, -z, 1, 10000);
        this.orthoCamera.position.set(0, 0, 1000);
        this.orthoCamera.lookAt(0, 0, 0);
    }

    /** The configured size, shrunk when the canvas is small so the map stays an overview, not a tax. */
    private _effectiveSize(cw: number, ch: number): number {
        if (!cw || !ch) return this.settings.size;
        return Math.round(Math.min(this.settings.size, Math.max(72, Math.min(cw, ch) * 0.4)));
    }

    private _cornerPos(boxSize: number): { left: number; top: number } {
        const canvas = this.sg.renderer.renderer.domElement;
        const cw = canvas.clientWidth;
        const ch = canvas.clientHeight;
        const { margin } = this.settings;
        const left = this.settings.position.includes('left') ? margin : cw - boxSize - margin;
        const top = this.settings.position.includes('top') ? margin : ch - boxSize - margin;
        return { left, top };
    }

    private _getBounds() {
        const canvas = this.sg.renderer.renderer.domElement;
        const size = this._effectiveSize(canvas.clientWidth, canvas.clientHeight);
        const { left, top } = this._cornerPos(size);
        return { left, top, size, cw: canvas.clientWidth, ch: canvas.clientHeight };
    }

    private _pointerToWorld(px: number, py: number) {
        const { left, top, size } = this._getBounds();
        const nx = ((px - left) / size) * 2 - 1;
        const ny = -(((py - top) / size) * 2 - 1);
        return {
            x: this.orthoCamera.position.x + nx * this.halfSize,
            y: this.orthoCamera.position.y + ny * this.halfSize,
        };
    }

    #localPoint(e: { clientX: number; clientY: number }): { x: number; y: number } {
        const rect = this.sg.renderer.renderer.domElement.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    #navigateTo(e: { clientX: number; clientY: number }): void {
        const { x, y } = this.#localPoint(e);
        const { left, top, size } = this._getBounds();
        const pt = this._pointerToWorld(clamp(x, left, left + size), clamp(y, top, top + size));
        this.sg.cameraControls?.setTarget?.(pt.x, pt.y, 0);
        this._updateOverlay();
        if (e instanceof PointerEvent) e.stopPropagation();
    }

    private _onPointerDown = (e: PointerEvent) => {
        if (!this.settings.enabled || this.collapsed) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        this.isDragging = true;
        if (this.container) this.container.style.cursor = 'grabbing';
        this.#navigateTo(e);
        e.preventDefault();
    };

    private _onPointerMove = (e: PointerEvent) => {
        if (!this.isDragging) return;
        this.#navigateTo(e);
    };

    private _onPointerUp = () => {
        if (!this.isDragging) return;
        this.isDragging = false;
        if (this.container) this.container.style.cursor = 'grab';
    };

    private _onWheel = (e: WheelEvent) => {
        if (!this.settings.enabled || this.collapsed) return;
        if (typeof this.sg.setZoom !== 'function' || !Number.isFinite(this.sg.zoom)) return;
        const target = this.sg.cameraControls?.target;
        if (!target) return;
        e.preventDefault();
        e.stopPropagation();

        const { x, y } = this.#localPoint(e);
        const point = this._pointerToWorld(x, y);
        const before = this._visibleWorldSize();
        const next = clamp01(
            this.sg.zoom - wheelPixels(e.deltaY, e.deltaMode, e.deltaX, e.shiftKey) * 0.00075,
        );
        if (next === this.sg.zoom) return;
        this.sg.setZoom(next);

        // Keep the world point under the cursor under the cursor at the new zoom.
        const after = this._visibleWorldSize();
        const shiftX =
            after.width > 0 && before.width > 0
                ? (point.x - target.x) * (1 - after.width / before.width)
                : 0;
        const shiftY =
            after.height > 0 && before.height > 0
                ? (point.y - target.y) * (1 - after.height / before.height)
                : 0;
        if (shiftX || shiftY) {
            this.sg.cameraControls?.setTarget?.(target.x + shiftX, target.y + shiftY, target.z);
        }
        this._updateOverlay();
    };

    private _onKeyDown = (e: KeyboardEvent) => {
        if (!this.settings.enabled || this.collapsed) return;
        const target = this.sg.cameraControls?.target;
        if (!target) return;
        const extent = this._visibleWorldSize();
        const stepX = extent.width * 0.15;
        const stepY = extent.height * 0.15;
        const pan = (dx: number, dy: number) =>
            this.sg.cameraControls?.setTarget?.(target.x + dx, target.y + dy, target.z);
        const zoomStep = (delta: number) => {
            if (typeof this.sg.setZoom === 'function' && Number.isFinite(this.sg.zoom)) {
                this.sg.setZoom(clamp01(this.sg.zoom + delta));
            }
        };

        const handled =
            e.key === 'ArrowRight'
                ? (pan(stepX, 0), true)
                : e.key === 'ArrowLeft'
                  ? (pan(-stepX, 0), true)
                  : e.key === 'ArrowUp'
                    ? (pan(0, stepY), true)
                    : e.key === 'ArrowDown'
                      ? (pan(0, -stepY), true)
                      : e.key === '+' || e.key === '='
                        ? (zoomStep(0.1), true)
                        : e.key === '-' || e.key === '_'
                          ? (zoomStep(-0.1), true)
                          : e.key === '0' || e.key === 'f' || e.key === 'F'
                            ? (typeof this.sg.fitView === 'function' && this.sg.fitView(), true)
                            : false;
        if (handled) {
            e.preventDefault();
            e.stopPropagation();
        }
    };

    private _onDblClick = () => {
        if (!this.settings.enabled || this.collapsed) return;
        if (typeof this.sg.fitView === 'function') this.sg.fitView();
    };

    private _setCollapsed(collapsed: boolean): void {
        this.collapsed = collapsed;
        if (this.container)
            this.container.style.display = collapsed ? 'none' : this.settings.enabled ? '' : 'none';
        if (this.thumbnail)
            this.thumbnail.style.display = collapsed || !this.settings.enabled ? 'none' : '';
        if (collapsed) this._ensureChip();
        if (this.chip) this.chip.style.display = collapsed && this.settings.enabled ? '' : 'none';
        this._updateOverlay();
        this.sg.requestFrame?.();
    }

    private _ensureChip(): void {
        if (this.chip) return;
        const chip = DOMUtils.createElement('button', { textContent: 'Map' });
        chip.type = 'button';
        chip.setAttribute('aria-label', 'Show minimap');
        chip.title = 'Show minimap';
        Object.assign(chip.style, {
            position: 'absolute',
            padding: '6px 12px',
            borderRadius: '99px',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            background: 'rgba(10, 10, 14, 0.8)',
            color: '#ffffff',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            cursor: 'pointer',
            zIndex: '9997',
            backdropFilter: 'blur(8px)',
        });
        chip.addEventListener(
            'mouseenter',
            () => (chip.style.background = 'rgba(30, 32, 42, 0.9)'),
        );
        chip.addEventListener(
            'mouseleave',
            () => (chip.style.background = 'rgba(10, 10, 14, 0.8)'),
        );
        chip.addEventListener('click', () => this._setCollapsed(false));
        this.chip = chip;
        this.sg.renderer.container.appendChild(chip);
    }

    // Scene pass: fit the minimap camera to the graph and render one thumbnail frame. Throttled.
    private _renderMinimap(): void {
        const renderer = this.sg.renderer.renderer;
        if (!renderer) return;

        const { left, top, size, cw, ch } = this._getBounds();
        const bottom = ch - top - size;

        let half = this.settings.zoom;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const node of this.sg.graph.nodes.values()) {
            const p = node?.position;
            if (!p) continue;
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
        }
        if (minX <= maxX) {
            half = Math.max(this.settings.zoom, Math.max(maxX - minX, maxY - minY) * 0.6 + 40);
            const cx = (minX + maxX) / 2;
            const cy = (minY + maxY) / 2;
            this.orthoCamera.position.set(cx, cy, 1000);
            this.orthoCamera.lookAt(cx, cy, 0);
        } else if (this.sg.graph.nodes.size > 0) {
            this.orthoCamera.position.set(0, 0, 1000);
            this.orthoCamera.lookAt(0, 0, 0);
        }
        this.halfSize = half;
        this.orthoCamera.left = -half;
        this.orthoCamera.right = half;
        this.orthoCamera.top = half;
        this.orthoCamera.bottom = -half;
        this.orthoCamera.updateProjectionMatrix();

        // THREE multiplies viewport/scissor by the pixel ratio internally:
        // pass logical (CSS) pixels, never physical ones.
        renderer.setViewport(left, bottom, size, size);
        renderer.setScissor(left, bottom, size, size);
        renderer.setScissorTest(true);
        renderer.setClearColor(this.settings.bgColor, this.settings.alpha);
        renderer.clear(true, true, false);
        renderer.render(this.sg.renderer.scene, this.orthoCamera);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, cw, ch);
        this._blitThumbnail(left, top, size);
    }

    /**
     * Copy the thumbnail pass into a DOM canvas. The next main-scene clear
     * would erase the GL rect until the following throttled pass (flicker);
     * the DOM copy sits under the overlay chrome and survives every clear.
     */
    private _blitThumbnail(left: number, top: number, size: number): void {
        const gl = this.sg.renderer.renderer.domElement;
        const thumb = this.thumbnail;
        if (!thumb || !gl.clientWidth) return;
        const pr = gl.width / gl.clientWidth;
        const w = Math.max(1, Math.round(size * pr));
        if (thumb.width !== w || thumb.height !== w) {
            thumb.width = w;
            thumb.height = w;
        }
        const ctx = thumb.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(gl, Math.round(left * pr), Math.round(top * pr), w, w, 0, 0, w, w);
        this._drawMarkers(ctx, w);
    }

    /**
     * Live world markers over the thumbnail: unread windows read at any
     * zoom. They share the thumbnail pass, so they cost no extra frame.
     */
    private _drawMarkers(ctx: CanvasRenderingContext2D, size: number): void {
        const markers = this.settings.markers?.() ?? [];
        if (!markers.length) return;
        const half = this.halfSize;
        if (!half) return;
        const camera = this.orthoCamera;
        const scale = size / (2 * half);
        const radius = Math.max(2, size * 0.012);
        for (const marker of markers) {
            const x = (marker.x - camera.position.x + half) * scale;
            const y = (camera.position.y + half - marker.y) * scale;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fillStyle = marker.color;
            ctx.fill();
        }
    }

    // Overlay pass: border + main-camera viewport rectangle. Cheap; runs every frame.
    private _updateOverlay(): void {
        if (typeof document === 'undefined' || !this.settings.enabled) return;
        const { left, top, size } = this._getBounds();

        if (!this.container) {
            if (!document.getElementById('sg-minimap-style')) {
                const style = document.createElement('style');
                style.id = 'sg-minimap-style';
                style.textContent =
                    '.sg-minimap:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }';
                document.head.appendChild(style);
            }

            this.container = DOMUtils.createElement('div');
            this.container.className = 'sg-minimap';
            this.container.tabIndex = 0;
            this.container.setAttribute('role', 'group');
            this.container.setAttribute(
                'aria-label',
                'Minimap. Drag to pan; arrow keys pan, plus and minus zoom, F fits the view.',
            );
            this.container.title =
                'Drag to pan · scroll to zoom · arrow keys pan · F fits the view';
            Object.assign(this.container.style, {
                position: 'absolute',
                pointerEvents: 'auto',
                cursor: 'grab',
                touchAction: 'none',
                border: `2px solid ${this.borderColor}`,
                borderRadius: '8px',
                boxSizing: 'border-box',
                overflow: 'hidden',
                zIndex: '9997',
            });

            this.indicator = DOMUtils.createElement('div');
            this.indicator.id = 'sg-minimap-indicator';
            Object.assign(this.indicator.style, {
                position: 'absolute',
                pointerEvents: 'none',
                border: `1px solid ${this.indicatorColor}`,
                backgroundColor: 'rgba(139, 92, 246, 0.1)',
                boxSizing: 'border-box',
            });

            const hideButton = DOMUtils.createElement('button', { textContent: '×' });
            hideButton.type = 'button';
            hideButton.setAttribute('aria-label', 'Hide minimap');
            hideButton.title = 'Hide minimap';
            Object.assign(hideButton.style, {
                position: 'absolute',
                top: '4px',
                right: '4px',
                width: '22px',
                height: '22px',
                padding: '0',
                border: 'none',
                borderRadius: '6px',
                background: 'rgba(0, 0, 0, 0.5)',
                color: '#ffffff',
                fontSize: '14px',
                lineHeight: '1',
                cursor: 'pointer',
                opacity: '0.55',
                zIndex: '1',
            });
            hideButton.addEventListener('mouseenter', () => (hideButton.style.opacity = '1'));
            hideButton.addEventListener('mouseleave', () => (hideButton.style.opacity = '0.55'));
            hideButton.addEventListener('pointerdown', (e) => e.stopPropagation());
            hideButton.addEventListener('click', (e) => {
                e.stopPropagation();
                this._setCollapsed(true);
            });

            this.thumbnail = DOMUtils.createElement('canvas');
            this.thumbnail.className = 'sg-minimap-thumb';
            this.thumbnail.setAttribute('aria-hidden', 'true');
            Object.assign(this.thumbnail.style, {
                position: 'absolute',
                pointerEvents: 'none',
                borderRadius: '8px',
                zIndex: '9996',
            });
            this.sg.renderer.container.appendChild(this.thumbnail);

            this.container.append(this.indicator, hideButton);
            this.container.addEventListener('pointerdown', this._onPointerDown);
            this.container.addEventListener('wheel', this._onWheel, { passive: false });
            this.container.addEventListener('keydown', this._onKeyDown);
            this.container.addEventListener('dblclick', this._onDblClick);
            this.sg.renderer.container.appendChild(this.container);
        }

        this.container.style.display = this.collapsed ? 'none' : '';
        if (this.collapsed) {
            if (this.thumbnail) this.thumbnail.style.display = 'none';
            this._ensureChip();
            if (this.chip) {
                const pos = this._cornerPos(44);
                this.chip.style.left = `${pos.left}px`;
                this.chip.style.top = `${pos.top}px`;
                this.chip.style.display = this.settings.enabled ? '' : 'none';
            }
            return;
        }
        if (this.chip) this.chip.style.display = 'none';

        const world = this._visibleWorldSize();
        const target = this.sg.cameraControls.target;
        const span = this.halfSize * 2;
        const mapX = ((target.x - this.orthoCamera.position.x) / span) * size + size / 2;
        const mapY = -((target.y - this.orthoCamera.position.y) / span) * size + size / 2;
        const mapW = (world.width / span) * size;
        const mapH = (world.height / span) * size;

        const key = [left, top, size, mapX, mapY, mapW, mapH, globalThis.devicePixelRatio || 1];
        if (this.overlayKey?.every((value, index) => value === key[index])) return;
        this.overlayKey = key;

        Object.assign(this.container.style, {
            left: `${left}px`,
            top: `${top}px`,
            width: `${size}px`,
            height: `${size}px`,
        });

        if (this.thumbnail) {
            Object.assign(this.thumbnail.style, {
                left: `${left}px`,
                top: `${top}px`,
                width: `${size}px`,
                height: `${size}px`,
                display: '',
            });
        }

        if (this.indicator) {
            Object.assign(this.indicator.style, {
                left: `${mapX - mapW / 2}px`,
                top: `${mapY - mapH / 2}px`,
                width: `${mapW}px`,
                height: `${mapH}px`,
            });
        }
    }

    // Visible world extent of the active camera, correct for both ortho and perspective.
    private _visibleWorldSize(): { width: number; height: number } {
        const camera = this.sg.renderer.camera;
        const target = this.sg.cameraControls.target;
        if ((camera as OrthographicCamera).isOrthographicCamera) {
            return visibleWorldExtent(camera, 0);
        }
        const perspective = camera as PerspectiveCamera;
        return visibleWorldExtent(perspective, perspective.position.distanceTo(target));
    }
}
