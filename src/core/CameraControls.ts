// SpaceGraphJS - Camera Controls
// Pure camera state machine - all input handled via Fingering

import gsap from 'gsap';
import { Camera, OrthographicCamera, PerspectiveCamera, Spherical, Vector3 } from 'three';
import type { SpaceGraph } from '../SpaceGraph';
import type { KeyboardScope } from '../types';
import { fitOrthoFrustum, visibleWorldExtent } from '../utils/CameraUtils';
import { Animation, Input, Zoom } from './constants';
import { isEditableTarget } from '../utils/DOMUtils';
import { clamp, lerp } from '../utils/math';
import type { Surface } from './Surface';

// The flight curve. gsap's `power2.out` is the cubic-out curve the camera has always used.
const cubicOut = gsap.parseEase('power2.out');

/** The channels of one camera flight. All share a clock; `null` means a channel is not animated. */
interface CameraFlight {
    target: Vector3 | null;
    radius: number | null;
    phi: number | null;
    theta: number | null;
    zoom: number | null;
    startTime: number;
    duration: number;
    fromTarget: Vector3;
    fromRadius: number;
    fromPhi: number;
    fromTheta: number;
    fromZoom: number;
}

const createFlight = (): CameraFlight => ({
    target: null,
    radius: null,
    phi: null,
    theta: null,
    zoom: null,
    startTime: 0,
    duration: 0,
    fromTarget: new Vector3(),
    fromRadius: 0,
    fromPhi: 0,
    fromTheta: 0,
    fromZoom: 1,
});

export interface CameraControlsConfig {
    enableRotate: boolean;
    enableZoom: boolean;
    enablePan: boolean;
    rotateSpeed: number;
    zoomSpeed: number;
    panSpeed: number;
    minDistance: number;
    maxDistance: number;
    keyboard: KeyboardScope;
}

const KEY_CONFIG = {
    pan: [
        { key: 'a', axis: 'right', dir: -1 },
        { key: 'd', axis: 'right', dir: 1 },
        { key: 'w', axis: 'forward', dir: 1 },
        { key: 's', axis: 'forward', dir: -1 },
        { key: 'q', axis: 'up', dir: 1 },
        { key: 'e', axis: 'up', dir: -1 },
    ] as const,
    rotate: [
        { key: 'j', delta: 'theta', dir: -1 },
        { key: 'l', delta: 'theta', dir: 1 },
        { key: 'i', delta: 'phi', dir: -1 },
        { key: 'k', delta: 'phi', dir: 1 },
    ] as const,
    zoom: [
        { key: 'z', factor: 0.9 },
        { key: 'x', factor: 1.1 },
    ] as const,
    speed: { pan: 10.0, zoom: Zoom.SPEED, rotate: 0.05 },
} as const;

const MIN_ORTHO_ZOOM = 0.01;
const MAX_ORTHO_ZOOM = 100;

/** T1.8: how far past the fitted frame the orthographic camera may travel before the scene empties. */
export const ORTHO_ZOOM_SPAN = { out: 1 / 3, in: 2.5 };

// Module-level cached vectors - shared across all instances (frame-local, not instance-local)
const _camRight = new Vector3();
const _camForward = new Vector3();
const _camUp = new Vector3();
const _tempVec = new Vector3();
const _tempOffset = new Vector3();
const _tempSide = new Vector3();

export class CameraControls {
    camera!: Camera;
    readonly domElement: HTMLElement;
    sg?: SpaceGraph;
    target: Vector3;
    spherical: Spherical;

    private config: CameraControlsConfig;
    readonly sphericalDelta = new Spherical();
    private scale = 1;
    readonly panOffset = new Vector3();
    private zoomStack: Array<{
        target: Vector3;
        distance: number;
        phi: number;
        theta: number;
        zoom: number | null;
    }> = [];
    readonly MAX_ZOOM_DEPTH = 8;
    private keyState = new Map<string, boolean>();
    private flight: CameraFlight | null = null;
    private isOrthographic = false;
    private orbitInOrthographic = false;
    private orthoCamera: OrthographicCamera | null = null;
    private perspectiveCamera: Camera;
    private keyboardTarget: EventTarget | null = null;
    private orthoZoomRange: { min: number; max: number } | null = null;

    constructor(
        camera: Camera,
        domElement: HTMLElement,
        config: Partial<CameraControlsConfig> = {},
    ) {
        this.perspectiveCamera = camera;
        this.domElement = domElement;
        this.setCamera(camera);
        this.config = {
            enableRotate: true,
            enableZoom: true,
            enablePan: true,
            rotateSpeed: 1.0,
            zoomSpeed: 1.0,
            panSpeed: 1.0,
            minDistance: 10,
            maxDistance: 10000,
            keyboard: 'container',
            ...config,
        };
        this.target = new Vector3();
        this.spherical = new Spherical();
        this.updateSpherical();
        this.onKeyDown = this.onKeyDown.bind(this);
        this.onKeyUp = this.onKeyUp.bind(this);
        this.setKeyboardScope(this.config.keyboard);
    }

    /** Request a render frame from the SpaceGraph instance if available. */
    requestFrame(): void {
        this.sg?.requestFrame?.();
    }

    get hasZoomHistory(): boolean {
        return this.canZoomOut();
    }

    get isUsingOrthographic(): boolean {
        return this.isOrthographic;
    }

    /** Opt-in P4.2 fix for the historical middle-drag orbit no-op in orthographic projection. */
    setOrbitInOrthographic(enabled: boolean): void {
        this.orbitInOrthographic = enabled;
    }

    rotate(dx: number, dy: number): void {
        if (!this.config.enableRotate || (this.isOrthographic && !this.orbitInOrthographic)) return;
        this.sphericalDelta.theta -= dx * this.config.rotateSpeed * Input.ORBIT_SPEED_FACTOR;
        this.sphericalDelta.phi -= dy * this.config.rotateSpeed * Input.ORBIT_SPEED_FACTOR;
        this.requestFrame();
    }

    /**
     * The world units one screen pixel covers at the current zoom. A drag is measured in pixels and
     * applied in world units, so the view follows the cursor at every zoom level.
     */
    get worldUnitsPerPixel(): number {
        const height = this.sg?.renderer?.surfaceSize?.height || this.domElement.clientHeight || 1;
        return visibleWorldExtent(this.camera, this.spherical.radius).height / height;
    }

    /** Pan by a screen delta: the view follows the cursor. */
    pan(dx: number, dy: number): void {
        if (!this.config.enablePan) return;
        // A hand on the mouse outranks a camera that is still flying.
        this.cancelTweens();
        const scale = this.config.panSpeed * this.worldUnitsPerPixel;
        this.applyPan(dx * scale, dy * scale);
        this.requestFrame();
    }

    zoom(factor: number): void {
        if (!this.config.enableZoom) return;
        this.cancelTweens();
        this.scale *= factor;
        this.requestFrame();
    }

    /**
     * Zoom by a factor about a point in NDC, so the content under the pointer stays under it. A
     * factor above one moves the camera away (the view shows more), below one moves it closer.
     * The factor is clamped to the zoom limits first, so wheeling past a limit holds the view
     * still instead of drifting the target toward the pointer while the scale stops changing.
     */
    zoomAt(ndc: { x: number; y: number }, factor: number): void {
        if (!this.config.enableZoom) return;
        const effective = this.#clampedZoomFactor(factor);
        if (effective === 1) return;
        const extent = visibleWorldExtent(this.camera, this.spherical.radius);
        // The visible extent grows by the factor, so the target moves to keep the pointed-at place put.
        this.panOffset.add(this.#anchorShift(ndc, effective, extent));
        this.zoom(effective);
    }

    /**
     * Zoom by a factor about a point in NDC with a short flight, so a double-click (or a keyboard
     * step about the selection) glides to the anchored zoom instead of jumping. A factor above
     * one moves the camera away, as in `zoomAt`; the limits clamp the destination, and a factor
     * already at a limit starts no flight at all.
     */
    animateZoomAt(
        ndc: { x: number; y: number },
        factor: number,
        duration: number = Animation.Duration.FAST,
    ): void {
        if (!this.config.enableZoom || !Number.isFinite(factor) || factor <= 0) return;
        const effective = this.#clampedZoomFactor(factor);
        if (effective === 1) return;
        const extent = visibleWorldExtent(this.camera, this.spherical.radius);
        const dest = this.target.clone().add(this.#anchorShift(ndc, effective, extent));
        const radius = clamp(
            this.spherical.radius * effective,
            this.config.minDistance,
            this.config.maxDistance,
        );
        const zoom = this.isOrthographic
            ? this.clampOrthoZoom((this.camera as OrthographicCamera).zoom / effective)
            : undefined;
        this.setTargetSmooth(dest, radius, duration, zoom);
    }

    /** The world shift that keeps the content under an NDC point put while the extent scales. */
    #anchorShift(
        ndc: { x: number; y: number },
        effective: number,
        extent: { width: number; height: number },
    ): Vector3 {
        _tempOffset.copy(this.camera.position).sub(this.target);
        _tempSide.crossVectors(this.camera.up, _tempOffset).normalize();
        _camUp.copy(this.camera.up).normalize();
        return new Vector3()
            .addScaledVector(_tempSide, ndc.x * (extent.width / 2) * (1 - effective))
            .addScaledVector(_camUp, ndc.y * (extent.height / 2) * (1 - effective));
    }

    /** The factor actually applied after the ortho range or perspective distance clamp. */
    #clampedZoomFactor(factor: number): number {
        if (!Number.isFinite(factor) || factor <= 0) return 1;
        if (this.isOrthographic) {
            const zoom = (this.camera as OrthographicCamera).zoom;
            if (!(zoom > 0)) return 1;
            return zoom / this.clampOrthoZoom(zoom / factor);
        }
        const radius = this.spherical.radius;
        if (!(radius > 0)) return 1;
        return clamp(radius * factor, this.config.minDistance, this.config.maxDistance) / radius;
    }

    /**
     * Zoom by a factor with a short flight about the current target, so a stepped zoom (a button,
     * a key) glides instead of teleporting. A factor above one moves the camera away, as in
     * `zoomAt`; the limits clamp the destination.
     */
    animateZoomBy(factor: number, duration: number = Animation.Duration.FAST): void {
        if (!this.config.enableZoom || !Number.isFinite(factor) || factor <= 0) return;
        const radius = clamp(
            this.spherical.radius * factor,
            this.config.minDistance,
            this.config.maxDistance,
        );
        const zoom = this.isOrthographic
            ? this.clampOrthoZoom((this.camera as OrthographicCamera).zoom / factor)
            : undefined;
        this.setTargetSmooth(this.target, radius, duration, zoom);
    }

    /** Mirrors the historical guard: only target, phi and zoom sustain a flight. */
    private get activeFlight(): CameraFlight | null {
        const flight = this.flight;
        return flight && (flight.target || flight.phi !== null || flight.zoom !== null)
            ? flight
            : null;
    }

    private applyKeyboardInput(): void {
        _camRight.setFromMatrixColumn(this.camera.matrix, 0);
        _camForward.setFromMatrixColumn(this.camera.matrix, 2).negate();
        _camUp.copy(this.camera.up);

        for (const { key, axis, dir } of KEY_CONFIG.pan) {
            if (this.keyState.get(key)) {
                const vec =
                    axis === 'right' ? _camRight : axis === 'forward' ? _camForward : _camUp;
                this.panOffset.add(_tempVec.copy(vec).multiplyScalar(dir * KEY_CONFIG.speed.pan));
            }
        }

        for (const { key, delta, dir } of KEY_CONFIG.rotate) {
            if ((!this.isOrthographic || this.orbitInOrthographic) && this.keyState.get(key)) {
                this.sphericalDelta[delta] += dir * KEY_CONFIG.speed.rotate;
            }
        }

        for (const { key, factor } of KEY_CONFIG.zoom) {
            if (this.keyState.get(key)) this.scale *= factor;
        }
    }

    private integrateDeltas(): void {
        this.spherical.theta += this.sphericalDelta.theta;
        this.spherical.phi += this.sphericalDelta.phi;
        this.spherical.phi = clamp(this.spherical.phi, 0.01, Math.PI - 0.01);
        if (this.isOrthographic) {
            const cam = this.camera as OrthographicCamera;
            cam.zoom = this.clampOrthoZoom(cam.zoom / this.scale);
            cam.updateProjectionMatrix();
        } else {
            this.spherical.radius *= this.scale;
            this.spherical.radius = clamp(
                this.spherical.radius,
                this.config.minDistance,
                this.config.maxDistance,
            );
        }
        this.target.add(this.panOffset);
    }

    private advanceFlight(): void {
        const flight = this.activeFlight;
        if (!flight) return;

        const t = Math.min((performance.now() - flight.startTime) / flight.duration, 1);
        const eased = cubicOut(t);
        this.sg?.events?.emit('camera:fly:progress', t);

        if (flight.target) this.target.lerpVectors(flight.fromTarget, flight.target, eased);
        if (flight.radius) this.spherical.radius = lerp(flight.fromRadius, flight.radius, eased);
        if (flight.phi !== null) this.spherical.phi = lerp(flight.fromPhi, flight.phi, eased);
        if (flight.theta !== null)
            this.spherical.theta = lerp(flight.fromTheta, flight.theta, eased);
        if (flight.zoom !== null) {
            const ortho = this.camera as OrthographicCamera;
            ortho.zoom = lerp(flight.fromZoom, flight.zoom, eased);
            ortho.updateProjectionMatrix();
        }

        if (t >= 1) {
            flight.target = null;
            flight.radius = null;
            flight.phi = null;
            flight.theta = null;
            flight.zoom = null;
            this.sg?.events?.emit('camera:fly:end', {});
        }
    }

    private commitCamera(): void {
        this.camera.position.copy(this.target).add(_tempVec.setFromSpherical(this.spherical));
        this.camera.lookAt(this.target);
        this.sphericalDelta.set(0, 0, 0);
        this.scale = 1;
        this.panOffset.set(0, 0, 0);
    }

    update(): void {
        this.applyKeyboardInput();
        this.integrateDeltas();
        this.advanceFlight();
        this.commitCamera();
        if (this.activeFlight || this.hasKeyInput()) this.requestFrame();
    }

    private hasKeyInput(): boolean {
        for (const active of this.keyState.values()) if (active) return true;
        return false;
    }

    panBy(dx: number, dy: number): void {
        this.applyPan(dx, dy);
    }

    /** Shift the camera sideways and upwards, along the camera's own axes. */
    private applyPan(dx: number, dy: number): void {
        this.shiftTarget(-dx, dy);
    }

    /** Move the target along the camera's own axes, in world units. */
    private shiftTarget(worldRight: number, worldUp: number): void {
        _tempOffset.copy(this.camera.position).sub(this.target);
        _tempSide.crossVectors(this.camera.up, _tempOffset).normalize();
        _camUp.copy(this.camera.up).normalize();
        this.panOffset.add(_tempSide.multiplyScalar(worldRight));
        this.panOffset.add(_camUp.multiplyScalar(worldUp));
    }

    updateSpherical(): void {
        _tempOffset.copy(this.camera.position).sub(this.target);
        this.spherical.setFromVector3(_tempOffset);
    }

    flyTo(
        target: Vector3,
        distance: number,
        duration: number = Animation.Duration.LAYOUT,
        zoom?: number,
    ): void {
        this.setTargetSmooth(target, distance, duration, zoom);
    }

    zoomTo(
        target: Vector3,
        distance: number,
        duration: number = Animation.Duration.LAYOUT,
        zoom?: number,
    ): void {
        this.zoomToPoint(target, distance, duration, zoom);
    }

    zoomToSurface3D(surface: Surface, duration: number = Animation.Duration.LAYOUT): void {
        if (!surface.bounds3D) return;
        const bounds = surface.bounds3D;
        const maxDim = Math.max(bounds.size.x, bounds.size.y, bounds.size.z);
        this.zoomToPoint(bounds.center, maxDim * 2.5, duration);
    }

    /** Move the camera to a point, remembering where it came from so a zoom-out returns there. */
    private zoomToPoint(target: Vector3, distance: number, duration: number, zoom?: number): void {
        const top = this.zoomStack.at(-1);
        if (top && top.target.distanceTo(target) < distance * 0.1) {
            this.zoomOut();
            return;
        }
        const ortho = this.isOrthographic ? (this.camera as OrthographicCamera) : null;
        this.zoomStack.push({
            target: this.target.clone(),
            distance: this.spherical.radius,
            phi: this.spherical.phi,
            theta: this.spherical.theta,
            zoom: ortho?.zoom ?? null,
        });
        if (this.zoomStack.length > this.MAX_ZOOM_DEPTH) this.zoomStack.shift();
        // An ortho view has no distance to fly to, so its zoom is derived from the distance
        // ratio unless the caller framed an exact zoom (a double-click fit passes one).
        const targetZoom =
            zoom ??
            (ortho && distance > 0 && this.spherical.radius > 0
                ? this.clampOrthoZoom(ortho.zoom * (this.spherical.radius / distance))
                : undefined);
        this.flyTo(target, distance, duration, targetZoom);
    }

    zoomOut(): void {
        if (this.zoomStack.length === 0) return;
        const entry = this.zoomStack.pop()!;
        this.spherical.phi = entry.phi;
        this.spherical.theta = entry.theta;
        this.flyTo(
            entry.target,
            entry.distance,
            Animation.Duration.LAYOUT,
            entry.zoom ?? undefined,
        );
    }

    getZoomDepth(): number {
        return this.zoomStack.length;
    }

    /** T1.8: the fitted frame is the zoom reference; limits keep the camera a couple of steps from it. */
    setOrthoZoomRange(fitZoom?: number): void {
        this.orthoZoomRange = fitZoom
            ? { min: fitZoom * ORTHO_ZOOM_SPAN.out, max: fitZoom * ORTHO_ZOOM_SPAN.in }
            : null;
    }

    getOrthoZoomRange(): { min: number; max: number } | null {
        return this.orthoZoomRange;
    }

    private clampOrthoZoom(zoom: number): number {
        const range = this.orthoZoomRange;
        const min = Math.max(MIN_ORTHO_ZOOM, range?.min ?? MIN_ORTHO_ZOOM);
        const max = Math.min(MAX_ORTHO_ZOOM, range?.max ?? MAX_ORTHO_ZOOM);

        return clamp(zoom, min, max);
    }

    canZoomOut(): boolean {
        return this.zoomStack.length > 0;
    }

    private beginFlight(duration: number): CameraFlight {
        const flight = (this.flight ??= createFlight());
        flight.startTime = performance.now();
        flight.duration = duration * 1000;
        return flight;
    }

    setTargetSmooth(
        target: Vector3,
        radius: number,
        duration: number = Animation.Duration.DEFAULT,
        zoom?: number,
    ): void {
        const flight = this.beginFlight(duration);
        flight.fromTarget.copy(this.target);
        flight.fromRadius = this.spherical.radius;
        flight.target = target.clone();
        flight.radius = radius;
        flight.zoom = zoom !== undefined && this.isOrthographic ? this.clampOrthoZoom(zoom) : null;
        if (flight.zoom !== null) flight.fromZoom = (this.camera as OrthographicCamera).zoom;
        this.requestFrame();
    }

    // Abandon any in-flight camera animation so an explicit programmatic move is authoritative.
    cancelTweens(): void {
        this.flight = null;
    }

    setTarget(x: number, y: number, z: number): void {
        // The camera moves with the target: a jump to a node is a pan, not a re-aim. Leaving the camera
        // in place and looking at the new target tilts the view, so a top-down camera stops being
        // top-down (T1.19).
        this.camera.position.x += x - this.target.x;
        this.camera.position.y += y - this.target.y;
        this.camera.position.z += z - this.target.z;
        this.target.set(x, y, z);
        this.updateSpherical();
    }

    // Gate orbit input without swapping the camera; ortho never orbits regardless (see rotate()).
    setOrbitEnabled(enabled: boolean): void {
        this.config.enableRotate = enabled;
    }

    /** Gate the camera's pan: a host that gives the left button to the void can take the right one. */
    setPanEnabled(enabled: boolean): void {
        this.config.enablePan = enabled;
    }

    /** Gate the camera's zoom, so a host can own the wheel itself. */
    setZoomEnabled(enabled: boolean): void {
        this.config.enableZoom = enabled;
    }

    // Point the camera at a polar (from +Y) and azimuth angle, animating when a duration is given.
    setPolar(phi: number, theta: number, duration = 0): void {
        const targetPhi = clamp(phi, 0.01, Math.PI - 0.01);
        if (duration <= 0) {
            this.spherical.phi = targetPhi;
            this.spherical.theta = theta;
            if (this.flight) {
                this.flight.phi = null;
                this.flight.theta = null;
            }
        } else {
            const flight = this.beginFlight(duration);
            flight.fromPhi = this.spherical.phi;
            flight.fromTheta = this.spherical.theta;
            flight.phi = targetPhi;
            flight.theta = theta;
        }
        this.requestFrame();
    }

    toggleOrthographic(): void {
        if (this.isOrthographic) {
            this.setCamera(this.perspectiveCamera);
            return;
        }
        if (!this.orthoCamera) {
            const aspect = this.domElement.clientHeight
                ? this.domElement.clientWidth / this.domElement.clientHeight
                : 1;
            const perspective = this.perspectiveCamera as PerspectiveCamera;
            this.orthoCamera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100000);
            fitOrthoFrustum(this.orthoCamera, perspective.fov ?? 75, this.spherical.radius, aspect);
        }
        this.orthoCamera.position.copy(this.camera.position);
        this.orthoCamera.quaternion.copy(this.camera.quaternion);
        this.setCamera(this.orthoCamera);
    }

    // Point the controls at the renderer's active camera; ortho behaviour follows the camera type.
    setCamera(camera: Camera): void {
        this.camera = camera;
        if ((camera as OrthographicCamera).isOrthographicCamera) {
            this.orthoCamera = camera as OrthographicCamera;
            this.isOrthographic = true;
        } else {
            this.isOrthographic = false;
        }
    }

    getOrthoCamera(): OrthographicCamera | null {
        return this.orthoCamera;
    }

    reset(): void {
        this.target.set(0, 0, 0);
        this.spherical.set(500, Math.PI / 4, 0);
        this.updateSpherical();
    }

    dispose(): void {
        this.zoomStack = [];
        this.setKeyboardScope(false);
    }

    // Scope camera keyboard input: off, the graph container, or the whole window.
    setKeyboardScope(scope: KeyboardScope): void {
        if (this.keyboardTarget) {
            this.keyboardTarget.removeEventListener('keydown', this.onKeyDown as EventListener);
            this.keyboardTarget.removeEventListener('keyup', this.onKeyUp as EventListener);
            this.keyboardTarget = null;
        }
        this.keyState.clear();
        if (scope === false) return;
        this.keyboardTarget = scope === 'window' ? window : this.domElement;
        this.keyboardTarget.addEventListener('keydown', this.onKeyDown as EventListener);
        this.keyboardTarget.addEventListener('keyup', this.onKeyUp as EventListener);
    }

    private onKeyDown(e: KeyboardEvent): void {
        if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
        this.keyState.set(e.key.toLowerCase(), true);
        this.requestFrame();
    }

    private onKeyUp(e: KeyboardEvent): void {
        this.keyState.set(e.key.toLowerCase(), false);
    }
}
