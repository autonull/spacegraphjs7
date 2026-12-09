import type { CameraViewport, FitInsets } from '../types';
import { calculateFitView, focusNodeCamera } from '../utils';
import { Vector3, type OrthographicCamera } from 'three';
import { depthTreatment } from '../depth/DepthCues';
import type { SpaceGraph } from '../SpaceGraph';

export class CameraController {
    #lastZoom = -1;
    #lastCenter: [number, number, number] = [Number.NaN, Number.NaN, Number.NaN];

    get lastZoom(): number {
        return this.#lastZoom;
    }

    get lastCenter(): [number, number, number] {
        return this.#lastCenter;
    }

    constructor(readonly sg: SpaceGraph) {}

    #minZoomFor(minScale: number | undefined): number | undefined {
        if (minScale === undefined) return undefined;

        const camera = this.sg.renderer?.camera as OrthographicCamera | undefined;
        if (!camera?.isOrthographicCamera) return undefined;

        const baseHeight = camera.top - camera.bottom || 1;
        const height = this.sg.renderer.container?.clientHeight || 1;

        return (minScale * baseHeight) / height;
    }

    #effectiveDuration(duration: number): number {
        return this.sg.reducedMotion ? 0 : duration;
    }

    fitView(
        padding = 100,
        duration = 1.5,
        ids?: readonly string[],
        options?: { minScale?: number; insets?: FitInsets },
    ): SpaceGraph {
        if (!this.sg.graph || !this.sg.renderer?.camera || !this.sg.cameraControls) return this.sg;
        const nodes = ids
            ? ids.flatMap((id) => {
                  const node = this.sg.graph.nodes.get(id);
                  return node ? [node] : [];
              })
            : Array.from(this.sg.graph.nodes.values());
        if (nodes.length === 0) return this.sg;

        this.sg.renderer.syncSize();

        const isPerspective = this.sg.renderer.projection === 'perspective';
        const targetPhi = isPerspective ? depthTreatment(this.sg.depth).phi : undefined;

        const fit = calculateFitView(
            nodes,
            this.sg.renderer.camera,
            padding,
            200,
            targetPhi,
            this.#minZoomFor(options?.minScale),
            {
                width: this.sg.renderer.container?.clientWidth ?? 0,
                height: this.sg.renderer.container?.clientHeight ?? 0,
            },
            options?.insets,
        );
        if (fit) {
            if (fit.zoom !== undefined) this.sg.cameraControls?.setOrthoZoomRange(fit.zoom);
            const distance =
                fit.zoom !== undefined ? this.sg.cameraControls.spherical.radius : fit.cameraZ;
            const effectiveDuration = this.#effectiveDuration(duration);
            this.sg.cameraControls.flyTo(fit.center, distance, effectiveDuration, fit.zoom);
            this.reportViewport(true);
            this.sg.requestFrame();
        }
        return this.sg;
    }

    /** Fly to a stored viewport: normalized zoom and center. Reduced motion frames instantly. */
    flyToViewport(viewport: Pick<CameraViewport, 'zoom' | 'center'>, duration = 0.45): SpaceGraph {
        const controls = this.sg.cameraControls;
        if (!controls) return this.sg;
        const raw = this.sg.renderer.rawZoom(viewport.zoom);
        const orthographic = this.sg.renderer.projection === 'orthographic';
        const [x, y, z] = viewport.center;
        controls.flyTo(
            new Vector3(x, y, z),
            orthographic ? controls.spherical.radius : raw,
            this.#effectiveDuration(duration),
            orthographic ? raw : undefined,
        );
        this.reportViewport(true);
        this.sg.requestFrame();
        return this.sg;
    }

    focusNode(id: string, padding = 100, duration = 1): SpaceGraph {
        const node = this.sg.graph.queryEngine.getNode(id);
        if (node) {
            // Frame the node: re-centre and zoom to its size, in either projection.
            focusNodeCamera(this.sg, node, {
                padding,
                duration: this.#effectiveDuration(duration),
            });
            this.reportViewport(true);
            this.sg.requestFrame();
        }
        return this.sg;
    }

    /**
     * Zoom by a magnification factor about the current target with a short flight: above one
     * zooms in, below one zooms out. A stepped zoom for buttons and keys; the wheel and pinch
     * stay direct. The destination clamps to the camera's zoom limits.
     */
    zoomBy(factor: number, duration: number = 0.3): SpaceGraph {
        if (!this.sg.cameraControls || !Number.isFinite(factor) || factor <= 0) return this.sg;
        this.sg.cameraControls.animateZoomBy(1 / factor, this.#effectiveDuration(duration));
        this.reportViewport(true);
        this.sg.requestFrame();
        return this.sg;
    }

    /**
     * Zoom by a magnification factor about a point in NDC, gliding so the anchored place stays
     * under it: above one zooms in, below one zooms out. For a double-click on the void and for
     * keyboard steps about the selection. Clamped to the zoom limits.
     */
    zoomByAt(factor: number, ndc: { x: number; y: number }, duration: number = 0.3): SpaceGraph {
        if (!this.sg.cameraControls || !Number.isFinite(factor) || factor <= 0) return this.sg;
        this.sg.cameraControls.animateZoomAt(ndc, 1 / factor, this.#effectiveDuration(duration));
        this.reportViewport(true);
        this.sg.requestFrame();
        return this.sg;
    }

    center(x: number, y: number, z = 0): SpaceGraph {
        this.sg.cameraControls.target.set(x, y, z);
        return this.commitCamera();
    }

    resetCamera(): SpaceGraph {
        this.sg.renderer.camera.position.set(0, 500, 500);
        this.sg.cameraControls.target.set(0, 0, 0);
        return this.commitCamera();
    }

    setCamera(position: [number, number, number], target?: [number, number, number]): SpaceGraph {
        this.sg.renderer.camera.position.set(...position);
        if (target) this.sg.cameraControls.target.set(...target);
        return this.commitCamera();
    }

    commitCamera(): SpaceGraph {
        return this.sg.commitCamera();
    }

    setOrbitEnabled(enabled: boolean): SpaceGraph {
        this.sg.cameraControls?.setOrbitEnabled(enabled);
        return this.sg;
    }

    setPolar(phi: number, theta: number, duration = 0): SpaceGraph {
        this.sg.cameraControls?.setPolar(phi, theta, duration);
        return this.sg;
    }

    reportViewport(force = false): void {
        if (!this.sg.renderer || !this.sg.events) return;
        if (this.sg.depth !== 'flat') this.sg.applySceneFade();
        const controls = this.sg.cameraControls;
        const zoom = this.sg.renderer.getZoom();
        const x = controls?.target.x ?? 0;
        const y = controls?.target.y ?? 0;
        const z = controls?.target.z ?? 0;
        const zoomChanged = Math.abs(zoom - this.#lastZoom) > 1e-4;
        const moved =
            Math.abs(x - this.#lastCenter[0]) > 1e-3 ||
            Math.abs(y - this.#lastCenter[1]) > 1e-3 ||
            Math.abs(z - this.#lastCenter[2]) > 1e-3;
        if (!force && !zoomChanged && !moved) return;
        const center: [number, number, number] = [x, y, z];
        const viewport = this.sg.renderer.getViewport();
        if (zoomChanged) {
            this.sg.events.emit('zoom:change', { zoom: viewport.zoom, previous: this.#lastZoom });
        }
        this.sg.events.emit('camera:change', viewport);
        this.sg.events.emit('camera:move', {
            position: [
                this.sg.renderer.camera.position.x,
                this.sg.renderer.camera.position.y,
                this.sg.renderer.camera.position.z,
            ],
            target: center,
            timestamp: Date.now(),
        });
        this.#lastZoom = viewport.zoom;
        this.#lastCenter = viewport.center;
    }
}
