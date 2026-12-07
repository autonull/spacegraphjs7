import { OrthographicCamera, PerspectiveCamera } from 'three';
import { DOMUtils } from '../utils/DOMUtils';
import { visibleWorldExtent } from '../utils/CameraUtils';
import { BaseSystemPlugin } from './BaseSystemPlugin';

/**
 * MinimapPlugin — Renders a thumbnail overview of the graph in a corner overlay.
 *
 * Container-scoped (the overlay lives inside the graph container, not `document.body`) and safe to
 * embed: it can be toggled at runtime and the scene pass is throttled so enabling it does not double
 * frame cost. The viewport rectangle is derived from the active camera (orthographic or perspective).
 *
 * Plugin settings:
 *   position   : 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
 *   size       : pixel size of the square minimap (default 160)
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
    };
    private orthoCamera!: OrthographicCamera;
    private isDragging = false;
    private container?: HTMLElement;
    private indicator?: HTMLElement;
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

        const dom = this.sg.renderer.renderer.domElement;
        dom.addEventListener('pointerdown', this._onPointerDown);
        dom.addEventListener('pointermove', this._onPointerMove);
        window.addEventListener('pointerup', this._onPointerUp);
    }

    /** Turn the minimap on or off without disposing the plugin. */
    setEnabled(enabled: boolean): void {
        this.settings.enabled = enabled;
        if (this.container) this.container.style.display = enabled ? '' : 'none';
        this.sg.requestFrame?.();
    }

    onPostRender(delta: number): void {
        if (!this.settings.enabled) return;
        if (!this.sg?.renderer?.renderer) return;

        this.elapsed += delta * 1000;
        if (this.elapsed >= this.settings.intervalMs) {
            this.elapsed = 0;
            this._renderMinimap();
        }
        this._updateOverlay();
    }

    dispose(): void {
        const dom = this.sg?.renderer?.renderer?.domElement;
        if (dom) {
            dom.removeEventListener('pointerdown', this._onPointerDown);
            dom.removeEventListener('pointermove', this._onPointerMove);
        }
        window.removeEventListener('pointerup', this._onPointerUp);
        this.container?.remove();
        this.container = undefined;
        this.indicator = undefined;
        this.overlayKey = undefined;
        super.dispose();
    }

    private _buildCamera(): void {
        const z = this.settings.zoom;
        this.orthoCamera = new OrthographicCamera(-z, z, z, -z, 1, 10000);
        this.orthoCamera.position.set(0, 0, 1000);
        this.orthoCamera.lookAt(0, 0, 0);
    }

    private _getBounds() {
        const canvas = this.sg.renderer.renderer.domElement;
        const cw = canvas.clientWidth;
        const ch = canvas.clientHeight;
        const { size, margin } = this.settings;

        let left: number, bottom: number;
        switch (this.settings.position) {
            case 'bottom-left':
                left = margin;
                bottom = margin;
                break;
            case 'top-right':
                left = cw - size - margin;
                bottom = ch - size - margin;
                break;
            case 'top-left':
                left = margin;
                bottom = ch - size - margin;
                break;
            default:
                left = cw - size - margin;
                bottom = margin;
        }
        return { left, top: ch - bottom - size, bottom, size, cw, ch };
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

    #localPoint(e: PointerEvent): { x: number; y: number } {
        const rect = this.sg.renderer.renderer.domElement.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    private _inBounds(e: PointerEvent): boolean {
        const { x, y } = this.#localPoint(e);
        const { left, top, size } = this._getBounds();
        return x >= left && x <= left + size && y >= top && y <= top + size;
    }

    #navigateTo(e: PointerEvent): void {
        const { x, y } = this.#localPoint(e);
        const pt = this._pointerToWorld(x, y);
        this.sg.cameraControls?.setTarget?.(pt.x, pt.y, 0);
        this._updateOverlay();
        e.stopPropagation();
    }

    private _onPointerDown = (e: PointerEvent) => {
        if (!this.settings.enabled || !this._inBounds(e)) return;
        this.isDragging = true;
        this.#navigateTo(e);
        e.preventDefault();
    };

    private _onPointerUp = () => {
        if (!this.isDragging) return;
        this.isDragging = false;
        this.sg.renderer.renderer.domElement.style.cursor = 'auto';
    };

    private _onPointerMove = (e: PointerEvent) => {
        if (!this.isDragging) return;
        this.#navigateTo(e);
    };

    // Scene pass: fit the minimap camera to the graph and render one thumbnail frame. Throttled.
    private _renderMinimap(): void {
        const renderer = this.sg.renderer.renderer;
        if (!renderer) return;

        const pr = renderer.getPixelRatio();
        const { left, bottom, size, cw, ch } = this._getBounds();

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

        renderer.setViewport(left * pr, bottom * pr, size * pr, size * pr);
        renderer.setScissor(left * pr, bottom * pr, size * pr, size * pr);
        renderer.setScissorTest(true);
        renderer.setClearColor(this.settings.bgColor, this.settings.alpha);
        renderer.clear(true, true, false);
        renderer.render(this.sg.renderer.scene, this.orthoCamera);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, cw * pr, ch * pr);
    }

    // Overlay pass: border + main-camera viewport rectangle. Cheap; runs every frame.
    private _updateOverlay(): void {
        if (typeof document === 'undefined' || !this.settings.enabled) return;
        const { left, top, size } = this._getBounds();

        if (!this.container) {
            this.container = DOMUtils.createElement('div');
            Object.assign(this.container.style, {
                position: 'absolute',
                pointerEvents: 'none',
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
                border: `1px solid ${this.indicatorColor}`,
                backgroundColor: 'rgba(139, 92, 246, 0.1)',
                boxSizing: 'border-box',
            });

            this.container.appendChild(this.indicator);
            this.sg.renderer.container.appendChild(this.container);
        }

        const world = this._visibleWorldSize();
        const target = this.sg.cameraControls.target;
        const span = this.halfSize * 2;
        const mapX = ((target.x - this.orthoCamera.position.x) / span) * size + size / 2;
        const mapY = -((target.y - this.orthoCamera.position.y) / span) * size + size / 2;
        const mapW = (world.width / span) * size;
        const mapH = (world.height / span) * size;

        const key = [left, top, size, mapX, mapY, mapW, mapH];
        if (this.overlayKey?.every((value, index) => value === key[index])) return;
        this.overlayKey = key;

        Object.assign(this.container.style, {
            left: `${left}px`,
            top: `${top}px`,
            width: `${size}px`,
            height: `${size}px`,
        });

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
