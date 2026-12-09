import {
    AmbientLight,
    Color,
    DirectionalLight,
    FogExp2,
    Matrix4,
    OrthographicCamera,
    PerspectiveCamera,
    Scene,
    Vector2,
    Vector3,
    WebGLRenderer as ThreeWebGLRenderer,
} from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { Node } from '../nodes/Node';
import { InstancedNodeRenderer } from '../rendering/InstancedNodeRenderer';
import type { SpaceGraph } from '../SpaceGraph';
import type { CameraViewport, CardFacing, Projection, RenderOptions } from '../types';
import { parseColor } from '../utils/color';
import { fitOrthoFrustum, setOrthoFrustum, visibleWorldExtent } from '../utils/CameraUtils';
import { declutterLabels, type LabelRect } from '../utils/labelDeclutter';
import { FpsMeter } from '../utils/FpsMeter';
import { RenderContext } from './RenderContext';
import { clamp, denormalizeZoom, normalizeZoom, type ZoomRange } from './zoom';

const CSS_STYLES = {
    position: 'absolute',
    top: '0px',
    left: '0px',
    pointerEvents: 'none',
} as const;
const labelHidden = new WeakMap<HTMLElement, boolean>();
const OPT_INTERVAL_MS = 250;
const LABEL_DECLUTTER_CAP = 200;
const FOV = 75;
const NEAR = 0.1;
const FAR = 10000;
const ORTHO_FAR = 100000;
const DEFAULT_DISTANCE = 500;
const PERSPECTIVE_DISTANCE: ZoomRange = { min: 10, max: 10000, closerIsLarger: false };
const ORTHO_ZOOM: ZoomRange = { min: 0.01, max: 100, closerIsLarger: true };

export class WebGLRenderer {
    public scene: Scene;
    public perspectiveCamera: PerspectiveCamera;
    public orthographicCamera: OrthographicCamera;
    public renderer: ThreeWebGLRenderer;
    public cssRenderer: CSS3DRenderer;
    public css2dRenderer: CSS2DRenderer;
    public instancedRenderer: InstancedNodeRenderer;
    public renderContext: RenderContext;

    private _projection: Projection;
    private _cardFacing: CardFacing = 'plane';
    private _bgColor: number;
    private _depthFade = 0;
    private _depthFadeStrength = 0;
    private _depthFadeCameraDistance = 0;
    private _depthFadeSceneDepth = 0;
    private _fog?: FogExp2;
    private _resizeObserver: ResizeObserver | null = null;
    /**
     * The surface size, as last measured. Reading `clientWidth` forces the browser to lay the page
     * out, and the viewport is asked for it every frame; the size only changes when the surface
     * does, so it is measured on the resize instead.
     */
    #size = { width: 1, height: 1 };
    #orthoRangeCache?: ZoomRange;
    private readonly labelRectBuffer: LabelRect[] = [];
    private readonly labelElementBuffer: Array<HTMLElement | undefined> = [];
    private renderScheduled = false;
    readonly projScreenMatrix: Matrix4;
    private readonly fpsMeter = new FpsMeter(OPT_INTERVAL_MS);
    private fps = 60;

    constructor(
        public sg: SpaceGraph,
        public container: HTMLElement,
        options: RenderOptions = {},
    ) {
        const pixelRatio = options.pixelRatio ?? Math.min(window.devicePixelRatio, 2);
        const transparent = options.transparent ?? false;
        const alpha = options.alpha ?? true;
        const bgColor = parseColor(options.backgroundColor ?? 0x1a1a2e);
        this._bgColor = bgColor;

        this.scene = new Scene();
        this.scene.background = transparent ? null : new Color(bgColor);

        const aspect = container.clientWidth / (container.clientHeight || 1);
        this.perspectiveCamera = new PerspectiveCamera(FOV, aspect, NEAR, FAR);
        this.perspectiveCamera.position.set(0, 0, DEFAULT_DISTANCE);
        this.orthographicCamera = new OrthographicCamera(-1, 1, 1, -1, NEAR, ORTHO_FAR);
        this.orthographicCamera.position.copy(this.perspectiveCamera.position);
        this._projection = options.projection ?? 'perspective';
        this.#fitOrthographicFrustum(DEFAULT_DISTANCE, aspect);

        this.renderer = new ThreeWebGLRenderer({
            antialias: options.antialias ?? true,
            alpha: alpha || transparent,
            preserveDrawingBuffer: options.preserveDrawingBuffer ?? true,
        });
        this.renderer.setSize(container.clientWidth, container.clientHeight);
        this.renderer.setPixelRatio(pixelRatio);
        this.renderer.setClearColor(bgColor, transparent ? 0 : alpha ? 0 : 1);
        Object.assign(this.renderer.domElement.style, {
            position: 'absolute',
            top: '0px',
            left: '0px',
            zIndex: '0',
            touchAction: 'none',
            pointerEvents: 'auto',
        });
        container.appendChild(this.renderer.domElement);
        container.style.position = 'relative';

        this.cssRenderer = new CSS3DRenderer();
        this.#mountCssLayer(container, this.cssRenderer, '1');

        // CSS2D layer for edge labels; keeps text at a constant screen size across zoom.
        this.css2dRenderer = new CSS2DRenderer();
        this.#mountCssLayer(container, this.css2dRenderer, '2');

        this.instancedRenderer = new InstancedNodeRenderer(sg, this.scene);
        this.projScreenMatrix = new Matrix4();

        this.renderContext = new RenderContext(
            this.camera,
            { width: container.clientWidth, height: container.clientHeight },
            0.5,
        );
        this.#size = { width: container.clientWidth, height: container.clientHeight };

        this._resizeObserver = new ResizeObserver(() => this.syncSize());
        this._resizeObserver.observe(container);
    }

    get projection(): Projection {
        return this._projection;
    }

    /** The surface size, as last measured. Reading it costs nothing; measuring it costs a layout. */
    get surfaceSize(): { width: number; height: number } {
        return this.#size;
    }

    // The active camera. Both stay in sync; hosts switch with setProjection.
    get camera(): PerspectiveCamera | OrthographicCamera {
        return this._projection === 'orthographic'
            ? this.orthographicCamera
            : this.perspectiveCamera;
    }

    setProjection(projection: Projection, target?: Vector3): this {
        if (projection === this._projection) return this;
        this.sg.cameraControls?.cancelTweens();
        const from = this.camera;
        this._projection = projection;
        const to = this.camera;
        to.position.copy(from.position);
        to.quaternion.copy(from.quaternion);
        if (projection === 'orthographic') {
            const distance = target
                ? this.perspectiveCamera.position.distanceTo(target)
                : this.perspectiveCamera.position.length();
            this.orthographicCamera.zoom = 1;
            this.#fitOrthographicFrustum(
                distance,
                this.container.clientWidth / (this.container.clientHeight || 1),
            );
        }
        this.renderContext?.setCamera(to);
        this.syncSize();
        return this;
    }

    // T1.8: the orthographic range follows the last fitted frame, so normalized zoom covers only the
    // useful band and the host's 0..1 control can never reach an empty canvas.
    #orthoRange(): ZoomRange {
        const range = this.sg?.cameraControls?.getOrthoZoomRange?.();
        if (!range) return ORTHO_ZOOM;
        const cached = this.#orthoRangeCache;
        if (cached?.min === range.min && cached.max === range.max) return cached;
        return (this.#orthoRangeCache = { min: range.min, max: range.max, closerIsLarger: true });
    }

    // Normalized 0..1 zoom; 1 is closest. Perspective uses camera distance, ortho uses frustum zoom.
    getZoom(): number {
        if (this._projection === 'orthographic') {
            return normalizeZoom(this.orthographicCamera.zoom, this.#orthoRange());
        }
        const distance = this.sg.cameraControls?.spherical.radius ?? this.camera.position.length();
        return normalizeZoom(distance, PERSPECTIVE_DISTANCE);
    }

    setZoom(value: number): this {
        const v = clamp(value, 0, 1);
        this.sg.cameraControls?.cancelTweens();
        if (this._projection === 'orthographic') {
            this.orthographicCamera.zoom = denormalizeZoom(v, this.#orthoRange());
            this.orthographicCamera.updateProjectionMatrix();
        } else if (this.sg.cameraControls) {
            this.sg.cameraControls.spherical.radius = denormalizeZoom(v, PERSPECTIVE_DISTANCE);
        }
        return this;
    }

    /** The raw camera value (distance or frustum zoom) for a normalized 0..1 zoom. */
    rawZoom(value: number): number {
        const v = clamp(value, 0, 1);
        return this._projection === 'orthographic'
            ? denormalizeZoom(v, this.#orthoRange())
            : denormalizeZoom(v, PERSPECTIVE_DISTANCE);
    }

    getViewport(): CameraViewport {
        return { ...this.getCameraState(), extent: this.getWorldExtent() };
    }

    /** The camera's frame without the world extent: cheap enough to ask for every frame. */
    getCameraState(): { zoom: number; center: [number, number, number]; distance: number } {
        const cc = this.sg.cameraControls;
        return {
            zoom: this.getZoom(),
            center: cc ? [cc.target.x, cc.target.y, cc.target.z] : [0, 0, 0],
            distance: cc ? cc.spherical.radius : this.camera.position.length(),
        };
    }

    /** Visible world width/height in the camera's XY plane, for host-side minimaps. */
    getWorldExtent(): { width: number; height: number } {
        if (this._projection === 'orthographic') {
            return visibleWorldExtent(this.orthographicCamera, 0);
        }
        const aspect = (this.#size.width || 1) / (this.#size.height || 1);
        const cam = this.perspectiveCamera;
        const dist = this.sg.cameraControls?.spherical.radius ?? cam.position.length();
        return visibleWorldExtent(cam, dist, aspect);
    }

    /** LE.14: exponential depth attenuation toward the theme background; `density <= 0` clears the fog. */
    setDepthFade(density: number): this {
        if (this._depthFade === density) return this;
        this._depthFade = density;
        if (density > 0) {
            this._fog ??= new FogExp2(this._bgColor, density);
            this._fog.density = density;
            this.scene.fog = this._fog;
        } else this.scene.fog = null;
        this.sg.requestFrame?.();
        return this;
    }

    /** Internal: set depth fade from scene parameters to avoid redundant fog updates. */
    setDepthFadeFromScene(strength: number, cameraDistance: number, sceneDepth: number): this {
        const density = strength <= 0 ? 0 : strength / Math.max(cameraDistance + sceneDepth, 1);
        if (
            this._depthFadeStrength === strength &&
            this._depthFadeCameraDistance === cameraDistance &&
            this._depthFadeSceneDepth === sceneDepth
        )
            return this;
        this._depthFadeStrength = strength;
        this._depthFadeCameraDistance = cameraDistance;
        this._depthFadeSceneDepth = sceneDepth;
        return this.setDepthFade(density);
    }

    /**
     * How the DOM cards face the camera. `plane` leaves a card lying in the content plane; `camera`
     * turns it to face the reader, which is what a tilted depth treatment needs — a flat card is
     * sheared into a quadrilateral and its text stops being readable (T1.19).
     */
    setCardFacing(facing: CardFacing): this {
        this._cardFacing = facing;
        this.sg.requestFrame?.();
        return this;
    }

    get cardFacing(): CardFacing {
        return this._cardFacing;
    }

    init(): void {
        const ambientLight = new AmbientLight(0xffffff, 1.0);
        this.scene.add(ambientLight);
        const directionalLight = new DirectionalLight(0xffffff, 1.0);
        directionalLight.position.set(1, 1, 1).normalize();
        this.scene.add(directionalLight);
    }

    scheduleRender(): void {
        if (this.renderScheduled) return;
        this.renderScheduled = true;
        requestAnimationFrame((ts) => {
            this.renderScheduled = false;
            this.render(ts);
        });
    }

    render(timestamp = 0): void {
        if (timestamp > 0) {
            this.beginFrameOptimization(timestamp);
        }
        this.renderContext?.startFrame(timestamp);
        if (this.renderContext) this.renderContext.visibilityContext.zoom = this.getZoom();

        const camera = this.camera;
        camera.updateMatrixWorld();
        this.projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this.renderContext?.updateFrustum(this.projScreenMatrix);
        this.renderContext?.updateCameraPosition();

        this.instancedRenderer.update();
        for (const edge of this.sg.graph.edges.values()) {
            if (edge) edge.update?.();
        }

        Node.lodFrame++;
        const ctx = this.renderContext;
        if (ctx) {
            for (const node of this.sg.graph.nodes.values()) {
                if (!node) continue;
                node.object.visible = ctx.shouldRender(node) && node.visible;
            }
        }

        this.cssRenderer.render(this.scene, camera);
        this.css2dRenderer.render(this.scene, camera);
        this.#declutterLabels();
        this.renderer.render(this.scene, camera);

        this.renderContext?.endFrame();
    }

    // Hide edge labels that would overlap a higher-priority neighbour or a DOM card this frame. Cheap
    // for small label counts; skipped entirely above the cap so large graphs never pay the cost.
    #declutterLabels(): void {
        const rects = this.labelRectBuffer;
        const labels = this.labelElementBuffer;
        rects.length = 0;
        labels.length = 0;
        const push = (id: string, box: DOMRect, element?: HTMLElement, priority = 0): void => {
            const index = rects.length;
            const rect =
                rects[index] ?? (rects[index] = { id, left: 0, top: 0, width: 0, height: 0 });
            rect.id = id;
            rect.left = box.left;
            rect.top = box.top;
            rect.width = box.width;
            rect.height = box.height;
            rect.priority = priority;
            labels[index] = element;
        };
        for (const edge of this.sg.graph.edges.values()) {
            const el = edge?.labelElement;
            if (!el) continue;
            push(`edge:${edge.id}`, el.getBoundingClientRect(), el);
            if (rects.length >= LABEL_DECLUTTER_CAP) break;
        }
        // Without labels there is nothing to hide; measuring card rects would only force layout.
        if (rects.length === 0) return;
        // DOM cards are obstacles, never hidden: a label overlapping a card loses.
        for (const node of this.sg.graph.nodes.values()) {
            const el = (node as { domElement?: HTMLElement } | undefined)?.domElement;
            if (!el || !node.object.visible) continue;
            const box = el.getBoundingClientRect();
            if (box.width === 0 || box.height === 0) continue;
            push(`node:${node.id}`, box, undefined, 1);
            if (rects.length >= LABEL_DECLUTTER_CAP * 2) break;
        }
        if (rects.length < 2) return;
        const hidden = declutterLabels(rects);
        rects.forEach((rect, index) => {
            const el = labels[index];
            if (!el) return;
            const isHidden = hidden.has(rect.id);
            if (labelHidden.get(el) === isHidden) return;
            labelHidden.set(el, isHidden);
            el.style.opacity = isHidden ? '0' : '';
        });
    }

    beginFrameOptimization(timestamp: number): void {
        const sample = this.fpsMeter.tick(timestamp);
        if (sample) this.fps = sample.fps;
    }

    getFPS(): number {
        return this.fps;
    }

    async exportPNG(scale = 1): Promise<Blob> {
        this.render();
        return new Promise<Blob>((resolve, reject) => {
            this.renderer.domElement.toBlob(
                (blob) => (blob ? resolve(blob) : reject(new Error('toBlob failed'))),
                'image/png',
                scale,
            );
        });
    }

    dispose(): void {
        this._resizeObserver?.disconnect();
        this.instancedRenderer.dispose();
        this.renderer.dispose();
        this.css2dRenderer.domElement.remove();
        this.cssRenderer.domElement.remove();
        this.renderer.domElement.remove();
    }

    /** Mount a CSS layer over the canvas, behind the chrome the host draws on top. */
    #mountCssLayer(
        container: HTMLElement,
        layer: { domElement: HTMLElement; setSize(width: number, height: number): void },
        zIndex: string,
    ): void {
        layer.setSize(container.clientWidth, container.clientHeight);
        Object.assign(layer.domElement.style, CSS_STYLES);
        layer.domElement.style.zIndex = zIndex;
        container.appendChild(layer.domElement);
    }

    #fitOrthographicFrustum(distance: number, aspect: number): void {
        fitOrthoFrustum(
            this.orthographicCamera,
            this.perspectiveCamera.fov,
            Math.max(distance, 1e-3),
            aspect,
        );
    }

    /**
     * Re-measure the container and update the camera's frustum, the drawing buffers and the edge
     * resolution to match it.
     *
     * The ResizeObserver calls this, but it delivers its notification asynchronously: a fit that
     * measures before it runs frames the content for a surface that no longer exists, and the frame
     * then changes when the observer arrives. A fit therefore syncs the size first (T6.20).
     */
    syncSize(): void {
        const { clientWidth: w, clientHeight: h } = this.container;
        this.#size = { width: w, height: h };
        const aspect = w / (h || 1);
        if (this._projection === 'orthographic') {
            const height = this.orthographicCamera.top - this.orthographicCamera.bottom || 1;
            setOrthoFrustum(this.orthographicCamera, height, aspect);
        } else {
            this.perspectiveCamera.aspect = aspect;
            this.perspectiveCamera.updateProjectionMatrix();
        }
        this.renderer.setSize(w, h);
        this.cssRenderer.setSize(w, h);
        this.css2dRenderer.setSize(w, h);
        this.renderContext?.updateViewport({ width: w, height: h });

        const resolution = new Vector2(w, h);
        for (const edge of this.sg.graph.edges.values()) {
            if (edge.line?.material instanceof LineMaterial) {
                edge.line.material.resolution.copy(resolution);
            }
        }
        this.sg.requestFrame?.();
    }
}
