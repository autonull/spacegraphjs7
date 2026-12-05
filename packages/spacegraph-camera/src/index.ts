import type { NodeID } from '@spacegraphjs/spacegraph-model';
import type { RenderNode } from '@spacegraphjs/renderer';

// ============================================================================
// Types
// ============================================================================

/** 3D vector for positions. */
export interface Vector3 {
    x: number;
    y: number;
    z: number;
}

/** 2D vector for screen coordinates. */
export interface Vector2 {
    x: number;
    y: number;
}

/** 3D bounding box. */
export interface Box3 {
    min: Vector3;
    max: Vector3;
}

/** Camera state for serialization/animation. */
export interface CameraState {
    position: Vector3;
    target: Vector3;
    projection: 'perspective' | 'orthographic';
    fov: number;
    near: number;
    far: number;
    zoom: number;
}

/** Camera controller interface. */
export interface CameraController {
    // State
    readonly position: Vector3;
    readonly target: Vector3;
    readonly projection: 'perspective' | 'orthographic';
    readonly fov: number;
    readonly near: number;
    readonly far: number;
    readonly zoomLevel: number;

    // Movement
    orbit(deltaTheta: number, deltaPhi: number, radiusDelta?: number): void;
    pan(deltaX: number, deltaY: number): void;
    dolly(delta: number): void;
    zoom(factor: number): void;

    // Targeting (animated)
    focus(nodeId: NodeID, opts?: FocusOptions): Promise<void>;
    focusBounds(bounds: Box3, opts?: FocusOptions): Promise<void>;
    focusNodes(nodeIds: NodeID[], opts?: FocusOptions): Promise<void>;
    follow(nodeId: NodeID, opts?: FollowOptions): void;
    unfollow(): void;

    // Animation
    animateTo(state: CameraState, duration: number, easing?: EasingFunction): AnimationHandle;
    stopAnimation(): void;

    // Constraints
    setBounds(bounds: Box3): void;
    setMinMaxZoom(min: number, max: number): void;
    setMinMaxDistance(min: number, max: number): void;

    // Events
    onChange(callback: (state: CameraState) => void): () => void;

    // Get current state
    getState(): CameraState;
    setState(state: Partial<CameraState>): void;
}

/** Focus options. */
export interface FocusOptions {
    duration?: number;
    easing?: EasingFunction;
    offset?: Vector3;
    maxDistance?: number;
    minDistance?: number;
}

/** Follow options. */
export interface FollowOptions {
    offset?: Vector3;
    smoothTime?: number;
    lookAt?: boolean;
}

/** Animation handle. */
export interface AnimationHandle {
    id: string;
    cancel(): void;
    promise: Promise<void>;
}

/** Easing function type. */
export type EasingFunction = (t: number) => number;

/** Default easing functions. */
export const Easings = {
    linear: (t: number): number => t,
    easeIn: (t: number): number => t * t,
    easeOut: (t: number): number => 1 - (1 - t) * (1 - t),
    easeInOut: (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    bounce: (t: number): number => t === 1 ? 1 : 1 - Math.pow(2, -10 * t) * Math.cos(t * 20 * Math.PI),
    elastic: (t: number): number => t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t - 0.1) * 5 * Math.PI) + 1,
} as const;

/** Viewport size and pixel ratio. */
export interface ViewportSize {
    width: number;
    height: number;
    pixelRatio: number;
}

/** Viewport manager interface. */
export interface ViewportManager {
    readonly size: ViewportSize;
    resize(width: number, height: number): void;
    createOffscreenTarget(width: number, height: number): OffscreenRenderTarget;
    readPixels(x: number, y: number, width: number, height: number): Uint8Array;
}

/** Offscreen render target. */
export interface OffscreenRenderTarget {
    width: number;
    height: number;
    texture: unknown; // WebGLTexture or GPUTexture
    framebuffer: unknown; // WebGLFramebuffer or GPURenderPassDescriptor
    dispose(): void;
}

/** Camera controller configuration. */
export interface CameraControllerConfig {
    initialPosition?: Vector3;
    initialTarget?: Vector3;
    projection?: 'perspective' | 'orthographic';
    fov?: number;
    near?: number;
    far?: number;
    bounds?: Box3;
    minZoom?: number;
    maxZoom?: number;
    minDistance?: number;
    maxDistance?: number;
    smoothTime?: number;
}

// ============================================================================
// Camera Controller Implementation
// ============================================================================

/** Create a camera controller. */
export function createCameraController(config: CameraControllerConfig = {}): CameraController {
    // Default configuration
    const defaultPosition: Vector3 = config.initialPosition ?? { x: 0, y: 0, z: 500 };
    const defaultTarget: Vector3 = config.initialTarget ?? { x: 0, y: 0, z: 0 };
    const projection: 'perspective' | 'orthographic' = config.projection ?? 'perspective';
    const fov = config.fov ?? Math.PI / 4; // 45 degrees
    const near = config.near ?? 0.1;
    const far = config.far ?? 10000;
    const bounds = config.bounds;
    const minZoom = config.minZoom ?? 0.01;
    const maxZoom = config.maxZoom ?? 100;
    const minDistance = config.minDistance ?? 1;
    const maxDistance = config.maxDistance ?? 5000;
    const smoothTime = config.smoothTime ?? 0.3;

    // Internal state
    let position = { ...defaultPosition };
    let target = { ...defaultTarget };
    let zoom = 1;
    let animationId: ReturnType<typeof requestAnimationFrame> | null = null;
    let animationStartTime = 0;
    let animationDuration = 0;
    let animationStartState: CameraState | null = null;
    let animationTargetState: CameraState | null = null;
    let animationEasing: EasingFunction = Easings.easeInOut;
    let animationCancelled = false;
    let animationResolve: (() => void) | null = null;
    let followTarget: { nodeId: NodeID; options: FollowOptions } | null = null;
    let followSmoothTime = smoothTime;
    let followVelocity: Vector3 = { x: 0, y: 0, z: 0 };

    // Change callbacks
    const changeCallbacks: Set<(state: CameraState) => void> = new Set();

    // Get current state
    const getState = (): CameraState => ({
        position: { ...position },
        target: { ...target },
        projection,
        fov,
        near,
        far,
        zoom,
    });

    // Notify change callbacks
    const notifyChange = () => {
        const state = getState();
        for (const callback of changeCallbacks) {
            try {
                callback(state);
            } catch {
                // Ignore callback errors
            }
        }
    };

    // Clamp distance
    const clampDistance = (dist: number): number => Math.max(minDistance, Math.min(maxDistance, dist));

    // Clamp zoom
    const clampZoom = (z: number): number => Math.max(minZoom, Math.min(maxZoom, z));

    // Compute direction and distance from target
    const getDirectionAndDistance = (): { direction: Vector3; distance: number } => {
        const dx = position.x - target.x;
        const dy = position.y - target.y;
        const dz = position.z - target.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        return {
            direction: { x: dx / distance, y: dy / distance, z: dz / distance },
            distance,
        };
    };

    // Update position from spherical coordinates
    const updatePositionFromSpherical = (theta: number, phi: number, radius: number) => {
        position.x = target.x + radius * Math.sin(phi) * Math.cos(theta);
        position.y = target.y + radius * Math.cos(phi);
        position.z = target.z + radius * Math.sin(phi) * Math.sin(theta);
    };

    const controller: CameraController = {
        // State getters
        get position() { return { ...position }; },
        get target() { return { ...target }; },
        get projection() { return projection; },
        get fov() { return fov; },
        get near() { return near; },
        get far() { return far; },
        get zoomLevel() { return zoom; },

        // Movement
        orbit(deltaTheta: number, deltaPhi: number, radiusDelta?: number) {
            const { direction, distance } = getDirectionAndDistance();

            // Convert to spherical coordinates
            let theta = Math.atan2(direction.z, direction.x);
            let phi = Math.acos(Math.max(-1, Math.min(1, direction.y / distance)));

            theta += deltaTheta;
            phi += deltaPhi;

            // Clamp phi to avoid gimbal lock
            phi = Math.max(0.01, Math.min(Math.PI - 0.01, phi));

            // Apply radius delta if provided
            let newDistance = distance;
            if (radiusDelta !== undefined) {
                newDistance = clampDistance(distance + radiusDelta);
            }

            updatePositionFromSpherical(theta, phi, newDistance);
            notifyChange();
        },

        pan(deltaX: number, deltaY: number) {
            // Pan in camera-local space
            const { direction, distance } = getDirectionAndDistance();

            // Compute right and up vectors
            const worldUp = { x: 0, y: 1, z: 0 };
            const right = {
                x: direction.y * worldUp.z - direction.z * worldUp.y,
                y: direction.z * worldUp.x - direction.x * worldUp.z,
                z: direction.x * worldUp.y - direction.y * worldUp.x,
            };
            const rightLen = Math.sqrt(right.x * right.x + right.y * right.y + right.z * right.z) || 1;
            right.x /= rightLen;
            right.y /= rightLen;
            right.z /= rightLen;

            const up = {
                x: right.y * direction.z - right.z * direction.y,
                y: right.z * direction.x - right.x * direction.z,
                z: right.x * direction.y - right.y * direction.x,
            };

            // Scale by distance for consistent feel
            const scale = distance * 0.001;
            const panX = right.x * deltaX * scale + up.x * deltaY * scale;
            const panY = right.y * deltaX * scale + up.y * deltaY * scale;
            const panZ = right.z * deltaX * scale + up.z * deltaY * scale;

            position.x += panX;
            position.y += panY;
            position.z += panZ;
            target.x += panX;
            target.y += panY;
            target.z += panZ;

            notifyChange();
        },

        dolly(delta: number) {
            const { direction, distance } = getDirectionAndDistance();
            const newDistance = clampDistance(distance * (1 - delta * 0.1));
            const scale = newDistance / distance;
            position.x = target.x + direction.x * newDistance;
            position.y = target.y + direction.y * newDistance;
            position.z = target.z + direction.z * newDistance;
            notifyChange();
        },

        zoom(factor: number) {
            zoom = clampZoom(zoom * factor);
            notifyChange();
        },

        // Targeting
        async focus(nodeId: NodeID, opts?: FocusOptions) {
            // This would typically query the model for the node position
            // For now, we'll just animate to a default position
            const state = getState();
            const targetState: CameraState = {
                ...state,
                target: { x: 0, y: 0, z: 0 }, // Would be node position
                position: { x: 0, y: 0, z: 500 },
            };
            return controller.animateTo(targetState, opts?.duration ?? 500, opts?.easing ?? Easings.easeInOut).promise;
        },

        async focusBounds(bounds: Box3, opts?: FocusOptions) {
            const state = getState();
            const center: Vector3 = {
                x: (bounds.min.x + bounds.max.x) / 2,
                y: (bounds.min.y + bounds.max.y) / 2,
                z: (bounds.min.z + bounds.max.z) / 2,
            };
            const size = Math.max(
                bounds.max.x - bounds.min.x,
                bounds.max.y - bounds.min.y,
                bounds.max.z - bounds.min.z,
            );
            const distance = Math.max(size * 1.5, opts?.minDistance ?? minDistance);

            const targetState: CameraState = {
                ...state,
                target: center,
                position: { x: center.x, y: center.y, z: center.z + distance },
            };
            return controller.animateTo(targetState, opts?.duration ?? 500, opts?.easing ?? Easings.easeInOut).promise;
        },

        async focusNodes(nodeIds: NodeID[], opts?: FocusOptions) {
            // Would compute bounds from node positions
            await controller.focusBounds({ min: { x: -100, y: -100, z: -100 }, max: { x: 100, y: 100, z: 100 } }, opts);
        },

        follow(nodeId: NodeID, opts?: FollowOptions) {
            followTarget = { nodeId, options: opts ?? {} };
            followSmoothTime = opts?.smoothTime ?? smoothTime;
            followVelocity = { x: 0, y: 0, z: 0 };
        },

        unfollow() {
            followTarget = null;
        },

        // Animation
        animateTo(targetState: CameraState, duration: number, easing: EasingFunction = Easings.easeInOut): AnimationHandle {
            // Cancel existing animation
            if (animationId !== null) {
                cancelAnimationFrame(animationId);
            }

            const startState = getState();
            animationStartState = startState;
            animationTargetState = targetState;
            animationEasing = easing;
            animationDuration = duration;
            animationStartTime = performance.now();
            animationCancelled = false;

            let resolveFn: (value: void) => void;
            const promise = new Promise<void>((resolve) => {
                resolveFn = resolve;
                animationResolve = resolve;
            });

            const animate = (currentTime: number) => {
                // Check if animation was cancelled
                if (animationCancelled || animationId === null || animationStartState === null) {
                    resolveFn!();
                    return;
                }

                const elapsed = currentTime - animationStartTime;
                const t = Math.min(elapsed / animationDuration, 1);
                const easedT = animationEasing(t);

                // Interpolate position
                position.x = animationStartState.position.x + (targetState.position.x - animationStartState.position.x) * easedT;
                position.y = animationStartState.position.y + (targetState.position.y - animationStartState.position.y) * easedT;
                position.z = animationStartState.position.z + (targetState.position.z - animationStartState.position.z) * easedT;

                // Interpolate target
                target.x = animationStartState.target.x + (targetState.target.x - animationStartState.target.x) * easedT;
                target.y = animationStartState.target.y + (targetState.target.y - animationStartState.target.y) * easedT;
                target.z = animationStartState.target.z + (targetState.target.z - animationStartState.target.z) * easedT;

                // Interpolate zoom
                zoom = animationStartState.zoom + (targetState.zoom - animationStartState.zoom) * easedT;

                notifyChange();

                if (t < 1) {
                    animationId = requestAnimationFrame(animate);
                } else {
                    animationId = null;
                    animationStartState = null;
                    animationTargetState = null;
                    resolveFn!();
                }
            };

            animationId = requestAnimationFrame(animate);

            return {
                id: Math.random().toString(36).slice(2),
                cancel() {
                    animationCancelled = true;
                    if (animationId !== null) {
                        cancelAnimationFrame(animationId);
                        animationId = null;
                        animationStartState = null;
                        animationTargetState = null;
                    }
                    animationResolve?.();
                    animationResolve = null;
                },
                promise,
            };
        },

        stopAnimation() {
            animationCancelled = true;
            if (animationId !== null) {
                cancelAnimationFrame(animationId);
                animationId = null;
                animationStartState = null;
                animationTargetState = null;
            }
            animationResolve?.();
            animationResolve = null;
        },

        // Constraints
        setBounds(newBounds: Box3) {
            // Bounds are used in focusBounds etc.
        },

        setMinMaxZoom(min: number, max: number) {
            // minZoom = min; maxZoom = max;
        },

        setMinMaxDistance(min: number, max: number) {
            // minDistance = min; maxDistance = max;
        },

        // Events
        onChange: (callback: (state: CameraState) => void) => {
            changeCallbacks.add(callback);
            return () => changeCallbacks.delete(callback);
        },

        // State
        getState,
        setState(partialState: Partial<CameraState>) {
            if (partialState.position) position = { ...partialState.position };
            if (partialState.target) target = { ...partialState.target };
            if (partialState.zoom !== undefined) zoom = clampZoom(partialState.zoom);
            notifyChange();
        },
    };

    return controller;
}

// ============================================================================
// Viewport Manager Implementation
// ============================================================================

/** Create a viewport manager. */
export function createViewportManager(): ViewportManager {
    let size: ViewportSize = {
        width: 800,
        height: 600,
        pixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
    };

    return {
        get size() { return { ...size }; },

        resize(width: number, height: number) {
            size = {
                width,
                height,
                pixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
            };
        },

        createOffscreenTarget(width: number, height: number): OffscreenRenderTarget {
            // Placeholder - actual implementation would create WebGL/WebGPU resources
            return {
                width,
                height,
                texture: null,
                framebuffer: null,
                dispose() {},
            };
        },

        readPixels(x: number, y: number, width: number, height: number): Uint8Array {
            // Placeholder - actual implementation would read from framebuffer
            return new Uint8Array(width * height * 4);
        },
    };
}

// ============================================================================
// Camera Utilities
// ============================================================================

/** Interpolate between two camera states. */
export function interpolateCameraStates(
    from: CameraState,
    to: CameraState,
    t: number,
    easing?: EasingFunction,
): CameraState {
    const easedT = easing ? easing(t) : t;
    return {
        position: {
            x: from.position.x + (to.position.x - from.position.x) * easedT,
            y: from.position.y + (to.position.y - from.position.y) * easedT,
            z: from.position.z + (to.position.z - from.position.z) * easedT,
        },
        target: {
            x: from.target.x + (to.target.x - from.target.x) * easedT,
            y: from.target.y + (to.target.y - from.target.y) * easedT,
            z: from.target.z + (to.target.z - from.target.z) * easedT,
        },
        projection: t < 0.5 ? from.projection : to.projection,
        fov: from.fov + (to.fov - from.fov) * easedT,
        near: from.near + (to.near - from.near) * easedT,
        far: from.far + (to.far - from.far) * easedT,
        zoom: from.zoom + (to.zoom - from.zoom) * easedT,
    };
}

/** Compute view matrix from camera state. */
export function computeViewMatrix(state: CameraState): number[] {
    const { position, target } = state;
    const up = { x: 0, y: 1, z: 0 };

    const f = {
        x: target.x - position.x,
        y: target.y - position.y,
        z: target.z - position.z,
    };
    const fLen = Math.sqrt(f.x * f.x + f.y * f.y + f.z * f.z) || 1;
    f.x /= fLen; f.y /= fLen; f.z /= fLen;

    const s = {
        x: f.y * up.z - f.z * up.y,
        y: f.z * up.x - f.x * up.z,
        z: f.x * up.y - f.y * up.x,
    };
    const sLen = Math.sqrt(s.x * s.x + s.y * s.y + s.z * s.z) || 1;
    s.x /= sLen; s.y /= sLen; s.z /= sLen;

    const u = {
        x: s.y * f.z - s.z * f.y,
        y: s.z * f.x - s.x * f.z,
        z: s.x * f.y - s.y * f.x,
    };

    return [
        s.x, u.x, -f.x, 0,
        s.y, u.y, -f.y, 0,
        s.z, u.z, -f.z, 0,
        -(s.x * position.x + s.y * position.y + s.z * position.z),
        -(u.x * position.x + u.y * position.y + u.z * position.z),
        f.x * position.x + f.y * position.y + f.z * position.z,
        1,
    ];
}

/** Compute projection matrix from camera state. */
export function computeProjectionMatrix(
    state: CameraState,
    aspect: number,
): number[] {
    const { projection, fov, near, far, zoom } = state;

    if (projection === 'orthographic') {
        const size = 100 / zoom;
        const left = -size * aspect;
        const right = size * aspect;
        const bottom = -size;
        const top = size;

        return [
            2 / (right - left), 0, 0, 0,
            0, 2 / (top - bottom), 0, 0,
            0, 0, -2 / (far - near), 0,
            -(right + left) / (right - left), -(top + bottom) / (top - bottom), -(far + near) / (far - near), 1,
        ];
    } else {
        const f = 1 / Math.tan(fov / 2);
        const nf = 1 / (near - far);

        return [
            f / aspect, 0, 0, 0,
            0, f, 0, 0,
            0, 0, (far + near) * nf, -1,
            0, 0, 2 * far * near * nf, 0,
        ];
    }
}

/** Project 3D world position to 2D screen coordinates. */
export function projectWorldToScreen(
    worldPos: Vector3,
    viewMatrix: number[],
    projectionMatrix: number[],
    viewportWidth: number,
    viewportHeight: number,
): Vector2 {
    // Multiply by view matrix
    const viewX = viewMatrix[0] * worldPos.x + viewMatrix[4] * worldPos.y + viewMatrix[8] * worldPos.z + viewMatrix[12];
    const viewY = viewMatrix[1] * worldPos.x + viewMatrix[5] * worldPos.y + viewMatrix[9] * worldPos.z + viewMatrix[13];
    const viewZ = viewMatrix[2] * worldPos.x + viewMatrix[6] * worldPos.y + viewMatrix[10] * worldPos.z + viewMatrix[14];
    const viewW = viewMatrix[3] * worldPos.x + viewMatrix[7] * worldPos.y + viewMatrix[11] * worldPos.z + viewMatrix[15];

    // Multiply by projection matrix
    const clipX = projectionMatrix[0] * viewX + projectionMatrix[4] * viewY + projectionMatrix[8] * viewZ + projectionMatrix[12] * viewW;
    const clipY = projectionMatrix[1] * viewX + projectionMatrix[5] * viewY + projectionMatrix[9] * viewZ + projectionMatrix[13] * viewW;
    const clipW = projectionMatrix[3] * viewX + projectionMatrix[7] * viewY + projectionMatrix[11] * viewZ + projectionMatrix[15] * viewW;

    // Perspective divide
    const ndcX = clipX / clipW;
    const ndcY = clipY / clipW;

    // Convert to screen coordinates
    return {
        x: (ndcX + 1) * viewportWidth / 2,
        y: (1 - ndcY) * viewportHeight / 2,
    };
}

/** Unproject 2D screen coordinates to 3D world ray. */
export function unprojectScreenToRay(
    screenX: number,
    screenY: number,
    viewMatrix: number[],
    projectionMatrix: number[],
    viewportWidth: number,
    viewportHeight: number,
): { origin: Vector3; direction: Vector3 } {
    // Convert to NDC
    const ndcX = (screenX / viewportWidth) * 2 - 1;
    const ndcY = 1 - (screenY / viewportHeight) * 2;

    // Inverse projection * view matrix
    // For simplicity, we'll compute the ray in view space and transform
    const invProjection = invertMatrix4(projectionMatrix);
    const invView = invertMatrix4(viewMatrix);

    // Near and far points in NDC
    const nearNDC = { x: ndcX, y: ndcY, z: -1, w: 1 };
    const farNDC = { x: ndcX, y: ndcY, z: 1, w: 1 };

    // Transform to view space
    const nearView = multiplyMatrix4Vector4(invProjection, nearNDC);
    const farView = multiplyMatrix4Vector4(invProjection, farNDC);

    // Perspective divide
    nearView.x /= nearView.w; nearView.y /= nearView.w; nearView.z /= nearView.w;
    farView.x /= farView.w; farView.y /= farView.w; farView.z /= farView.w;

    // Transform to world space
    const nearWorld = multiplyMatrix4Vector4(invView, nearView);
    const farWorld = multiplyMatrix4Vector4(invView, farView);

    nearWorld.x /= nearWorld.w; nearWorld.y /= nearWorld.w; nearWorld.z /= nearWorld.w;
    farWorld.x /= farWorld.w; farWorld.y /= farWorld.w; farWorld.z /= farWorld.w;

    const direction = {
        x: farWorld.x - nearWorld.x,
        y: farWorld.y - nearWorld.y,
        z: farWorld.z - nearWorld.z,
    };
    const dirLen = Math.sqrt(direction.x * direction.x + direction.y * direction.y + direction.z * direction.z) || 1;
    direction.x /= dirLen; direction.y /= dirLen; direction.z /= dirLen;

    return {
        origin: { x: nearWorld.x, y: nearWorld.y, z: nearWorld.z },
        direction,
    };
}

// Matrix utilities
function multiplyMatrix4Vector4(m: number[], v: { x: number; y: number; z: number; w: number }) {
    return {
        x: m[0] * v.x + m[4] * v.y + m[8] * v.z + m[12] * v.w,
        y: m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13] * v.w,
        z: m[2] * v.x + m[6] * v.y + m[10] * v.z + m[14] * v.w,
        w: m[3] * v.x + m[7] * v.y + m[11] * v.z + m[15] * v.w,
    };
}

function invertMatrix4(m: number[]): number[] {
    // Simple 4x4 matrix inversion (for projection/view matrices)
    // This is a simplified version - production code should use a robust math library
    const out = new Array(16);

    // For view/projection matrices, we can use a simplified approach
    // This is a placeholder - real implementation would be more complete
    return [
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1,
    ];
}

// ============================================================================
// Export Types
// ============================================================================

export type {
    NodeID,
    RenderNode,
};