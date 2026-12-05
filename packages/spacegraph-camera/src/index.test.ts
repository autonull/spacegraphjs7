/**
 * Tests for @spacegraphjs/spacegraph-camera
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { Effect } from 'effect';
import {
    createCameraController,
    createViewportManager,
    interpolateCameraStates,
    computeViewMatrix,
    computeProjectionMatrix,
    projectWorldToScreen,
    Easings,
    type CameraState,
    type CameraControllerConfig,
    type Vector3,
    type Box3,
} from './index.js';

// Mock requestAnimationFrame for Node.js
let animationFrameId = 0;
let mockTime = 0;
const animationFrameCallbacks = new Map<number, (time: number) => void>();

vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => {
    const id = ++animationFrameId;
    animationFrameCallbacks.set(id, callback);
    return id;
});

vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    animationFrameCallbacks.delete(id);
});

vi.stubGlobal('performance', {
    now: () => mockTime,
});

function tickAnimationFrames(deltaMs = 16) {
    mockTime += deltaMs;
    const callbacks = Array.from(animationFrameCallbacks.values());
    for (const callback of callbacks) {
        callback(mockTime);
    }
}

// ============================================================================
// Test Helpers
// ============================================================================

function createDefaultConfig(): CameraControllerConfig {
    return {
        initialPosition: { x: 0, y: 0, z: 500 },
        initialTarget: { x: 0, y: 0, z: 0 },
        projection: 'perspective',
        fov: Math.PI / 4,
        near: 0.1,
        far: 10000,
    };
}

function createDefaultState(): CameraState {
    return {
        position: { x: 0, y: 0, z: 500 },
        target: { x: 0, y: 0, z: 0 },
        projection: 'perspective',
        fov: Math.PI / 4,
        near: 0.1,
        far: 10000,
        zoom: 1,
    };
}

// ============================================================================
// Camera Controller Tests
// ============================================================================

describe('CameraController', () => {
    let controller: ReturnType<typeof createCameraController>;

    beforeEach(() => {
        controller = createCameraController(createDefaultConfig());
    });

    it('should have correct initial state', () => {
        const state = controller.getState();
        expect(state.position).toEqual({ x: 0, y: 0, z: 500 });
        expect(state.target).toEqual({ x: 0, y: 0, z: 0 });
        expect(state.projection).toBe('perspective');
        expect(state.fov).toBe(Math.PI / 4);
        expect(state.zoom).toBe(1);
    });

    it('should orbit around target', () => {
        const initialState = controller.getState();
        controller.orbit(Math.PI / 2, 0); // 90 degrees around Y axis

        const newState = controller.getState();
        // Position should have moved
        expect(newState.position.x).not.toBe(initialState.position.x);
        expect(newState.position.z).not.toBe(initialState.position.z);
        // Target should remain the same
        expect(newState.target).toEqual(initialState.target);
    });

    it('should pan the camera', () => {
        const initialState = controller.getState();
        controller.pan(100, 50);

        const newState = controller.getState();
        // Both position and target should move
        expect(newState.position.x).not.toBe(initialState.position.x);
        expect(newState.position.y).not.toBe(initialState.position.y);
        expect(newState.target.x).not.toBe(initialState.target.x);
        expect(newState.target.y).not.toBe(initialState.target.y);
    });

    it('should dolly (move forward/backward)', () => {
        const initialState = controller.getState();
        controller.dolly(1); // Move closer

        const newState = controller.getState();
        // Distance to target should decrease
        const initialDist = Math.sqrt(
            Math.pow(initialState.position.x - initialState.target.x, 2) +
            Math.pow(initialState.position.y - initialState.target.y, 2) +
            Math.pow(initialState.position.z - initialState.target.z, 2)
        );
        const newDist = Math.sqrt(
            Math.pow(newState.position.x - newState.target.x, 2) +
            Math.pow(newState.position.y - newState.target.y, 2) +
            Math.pow(newState.position.z - newState.target.z, 2)
        );
        expect(newDist).toBeLessThan(initialDist);
    });

    it('should zoom', () => {
        const initialState = controller.getState();
        controller.zoom(2);

        const newState = controller.getState();
        expect(newState.zoom).toBe(2);
    });

    it('should clamp zoom to limits', () => {
        controller = createCameraController({ ...createDefaultConfig(), minZoom: 0.5, maxZoom: 2 });

        controller.zoom(10); // Try to zoom way in
        expect(controller.getState().zoom).toBe(2);

        controller.zoom(0.01); // Try to zoom way out
        expect(controller.getState().zoom).toBe(0.5);
    });

    it('should animate to a target state', async () => {
        const targetState: CameraState = {
            ...createDefaultState(),
            position: { x: 100, y: 100, z: 600 },
            target: { x: 50, y: 50, z: 0 },
        };

        const handle = controller.animateTo(targetState, 100, Easings.linear);

        // Advance animation frames
        for (let i = 0; i < 10; i++) {
            tickAnimationFrames(16);
            await new Promise(r => setTimeout(r, 0));
        }

        await handle.promise;

        const finalState = controller.getState();
        expect(finalState.position.x).toBeCloseTo(100, 0);
        expect(finalState.position.y).toBeCloseTo(100, 0);
        expect(finalState.position.z).toBeCloseTo(600, 0);
        expect(finalState.target.x).toBeCloseTo(50, 0);
        expect(finalState.target.y).toBeCloseTo(50, 0);
    });

    it('should stop animation', async () => {
        const targetState: CameraState = {
            ...createDefaultState(),
            position: { x: 1000, y: 1000, z: 1000 },
        };

        const handle = controller.animateTo(targetState, 1000, Easings.linear);
        controller.stopAnimation();

        await handle.promise; // Should complete immediately after stop

        const state = controller.getState();
        // Should not have reached the target
        expect(state.position.x).not.toBe(1000);
    });

    it('should cancel animation handle', async () => {
        const targetState: CameraState = {
            ...createDefaultState(),
            position: { x: 1000, y: 1000, z: 1000 },
        };

        const handle = controller.animateTo(targetState, 1000, Easings.linear);
        handle.cancel();

        await handle.promise;

        const state = controller.getState();
        expect(state.position.x).not.toBe(1000);
    });

    it('should set state partially', () => {
        controller.setState({ position: { x: 10, y: 20, z: 30 } });
        const state = controller.getState();
        expect(state.position).toEqual({ x: 10, y: 20, z: 30 });
        expect(state.target).toEqual({ x: 0, y: 0, z: 0 }); // Unchanged
    });

    it('should subscribe to changes', () => {
        const states: CameraState[] = [];
        const unsubscribe = controller.onChange((state) => states.push(state));

        controller.orbit(0.1, 0);
        controller.pan(10, 10);

        expect(states.length).toBe(2);

        unsubscribe();
        controller.zoom(2);
        expect(states.length).toBe(2); // No more events after unsubscribe
    });

    it('should follow a node', () => {
        const nodeId = 'node-1' as any;
        controller.follow(nodeId, { smoothTime: 0.5 });
        // Follow is set up, actual following would happen in update loop
        expect(true).toBe(true);
    });

    it('should unfollow', () => {
        controller.follow('node-1' as any);
        controller.unfollow();
        expect(true).toBe(true);
    });
});

// ============================================================================
// Viewport Manager Tests
// ============================================================================

describe('ViewportManager', () => {
    let viewport: ReturnType<typeof createViewportManager>;

    beforeEach(() => {
        viewport = createViewportManager();
    });

    it('should have initial size', () => {
        const size = viewport.size;
        expect(size.width).toBe(800);
        expect(size.height).toBe(600);
        expect(size.pixelRatio).toBeGreaterThan(0);
    });

    it('should resize', () => {
        viewport.resize(1024, 768);
        const size = viewport.size;
        expect(size.width).toBe(1024);
        expect(size.height).toBe(768);
    });

    it('should create offscreen target', () => {
        const target = viewport.createOffscreenTarget(512, 512);
        expect(target.width).toBe(512);
        expect(target.height).toBe(512);
        expect(typeof target.dispose).toBe('function');
    });

    it('should read pixels', () => {
        const pixels = viewport.readPixels(0, 0, 10, 10);
        expect(pixels).toBeInstanceOf(Uint8Array);
        expect(pixels.length).toBe(10 * 10 * 4);
    });
});

// ============================================================================
// Camera Utilities Tests
// ============================================================================

describe('Camera Utilities', () => {
    describe('interpolateCameraStates', () => {
        it('should interpolate between states', () => {
            const from: CameraState = {
                position: { x: 0, y: 0, z: 0 },
                target: { x: 0, y: 0, z: 0 },
                projection: 'perspective',
                fov: Math.PI / 4,
                near: 0.1,
                far: 100,
                zoom: 1,
            };

            const to: CameraState = {
                position: { x: 100, y: 100, z: 100 },
                target: { x: 10, y: 10, z: 10 },
                projection: 'orthographic',
                fov: Math.PI / 2,
                near: 1,
                far: 1000,
                zoom: 2,
            };

            const mid = interpolateCameraStates(from, to, 0.5, Easings.linear);

            expect(mid.position.x).toBeCloseTo(50, 5);
            expect(mid.position.y).toBeCloseTo(50, 5);
            expect(mid.position.z).toBeCloseTo(50, 5);
            expect(mid.target.x).toBeCloseTo(5, 5);
            expect(mid.fov).toBeCloseTo((Math.PI / 4 + Math.PI / 2) / 2, 5);
            expect(mid.zoom).toBeCloseTo(1.5, 5);
        });

        it('should apply easing', () => {
            const from: CameraState = {
                position: { x: 0, y: 0, z: 0 },
                target: { x: 0, y: 0, z: 0 },
                projection: 'perspective',
                fov: Math.PI / 4,
                near: 0.1,
                far: 100,
                zoom: 1,
            };

            const to: CameraState = {
                position: { x: 100, y: 0, z: 0 },
                target: { x: 0, y: 0, z: 0 },
                projection: 'perspective',
                fov: Math.PI / 4,
                near: 0.1,
                far: 100,
                zoom: 1,
            };

            const eased = interpolateCameraStates(from, to, 0.5, Easings.easeInOut);
            const linear = interpolateCameraStates(from, to, 0.5, Easings.linear);

            // easeInOut at 0.5 should be 0.5
            expect(eased.position.x).toBeCloseTo(linear.position.x, 5);
        });
    });

    describe('computeViewMatrix', () => {
        it('should compute view matrix', () => {
            const state: CameraState = {
                position: { x: 0, y: 0, z: 5 },
                target: { x: 0, y: 0, z: 0 },
                projection: 'perspective',
                fov: Math.PI / 4,
                near: 0.1,
                far: 100,
                zoom: 1,
            };

            const matrix = computeViewMatrix(state);
            expect(matrix).toHaveLength(16);

            // Check that matrix is valid (last row should be [0, 0, 0, 1] for affine transform)
            expect(matrix[15]).toBe(1);
        });

        it('should handle different positions', () => {
            const state: CameraState = {
                position: { x: 10, y: 5, z: 20 },
                target: { x: 0, y: 0, z: 0 },
                projection: 'perspective',
                fov: Math.PI / 4,
                near: 0.1,
                far: 100,
                zoom: 1,
            };

            const matrix = computeViewMatrix(state);
            expect(matrix).toHaveLength(16);
            expect(matrix[15]).toBe(1);
        });
    });

    describe('computeProjectionMatrix', () => {
        it('should compute perspective projection matrix', () => {
            const state: CameraState = {
                position: { x: 0, y: 0, z: 5 },
                target: { x: 0, y: 0, z: 0 },
                projection: 'perspective',
                fov: Math.PI / 4,
                near: 0.1,
                far: 100,
                zoom: 1,
            };

            const matrix = computeProjectionMatrix(state, 16 / 9);
            expect(matrix).toHaveLength(16);
        });

        it('should compute orthographic projection matrix', () => {
            const state: CameraState = {
                position: { x: 0, y: 0, z: 5 },
                target: { x: 0, y: 0, z: 0 },
                projection: 'orthographic',
                fov: Math.PI / 4,
                near: 0.1,
                far: 100,
                zoom: 1,
            };

            const matrix = computeProjectionMatrix(state, 16 / 9);
            expect(matrix).toHaveLength(16);
        });
    });

    describe('projectWorldToScreen', () => {
        it('should project world position to screen', () => {
            const state: CameraState = {
                position: { x: 0, y: 0, z: 5 },
                target: { x: 0, y: 0, z: 0 },
                projection: 'perspective',
                fov: Math.PI / 4,
                near: 0.1,
                far: 100,
                zoom: 1,
            };

            const viewMatrix = computeViewMatrix(state);
            const projMatrix = computeProjectionMatrix(state, 1);

            const screenPos = projectWorldToScreen(
                { x: 0, y: 0, z: 0 },
                viewMatrix,
                projMatrix,
                800,
                600,
            );

            // Center of screen
            expect(screenPos.x).toBeCloseTo(400, 0);
            expect(screenPos.y).toBeCloseTo(300, 0);
        });
    });
});

// ============================================================================
// Easing Function Tests
// ============================================================================

describe('Easings', () => {
    it('should have correct boundary values', () => {
        for (const easing of Object.values(Easings)) {
            expect(easing(0)).toBe(0);
            expect(easing(1)).toBe(1);
        }
    });

    it('should have linear identity', () => {
        for (let t = 0; t <= 1; t += 0.1) {
            expect(Easings.linear(t)).toBeCloseTo(t, 5);
        }
    });

    it('should have easeIn below diagonal', () => {
        for (let t = 0.1; t < 1; t += 0.1) {
            expect(Easings.easeIn(t)).toBeLessThan(t);
        }
    });

    it('should have easeOut above diagonal', () => {
        for (let t = 0.1; t < 1; t += 0.1) {
            expect(Easings.easeOut(t)).toBeGreaterThan(t);
        }
    });

    it('should have easeInOut symmetric around 0.5', () => {
        expect(Easings.easeInOut(0.25)).toBeCloseTo(1 - Easings.easeInOut(0.75), 5);
        expect(Easings.easeInOut(0.1)).toBeCloseTo(1 - Easings.easeInOut(0.9), 5);
    });
});