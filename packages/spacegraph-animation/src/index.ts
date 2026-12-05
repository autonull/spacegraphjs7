import type { NodeID } from '@spacegraphjs/spacegraph-model';

// ============================================================================
// Types
// ============================================================================

/** Easing function type. */
export type EasingFunction = (t: number) => number;

/** Interpolation types for tracks. */
export type InterpolationType = 'linear' | 'step' | 'cubic-spline' | 'cubic-bezier' | 'catmull-rom';

/** Animation target specification. */
export interface AnimationTarget {
    nodeId: NodeID;
    property: string;
}

/** Single keyframe. */
export interface Keyframe<T = unknown> {
    time: number;
    value: T;
    easing?: EasingFunction;
}

/** Animation track. */
export interface AnimationTrack<T = unknown> {
    id: string;
    name: string;
    target: AnimationTarget;
    keyframes: Keyframe<T>[];
    interpolation: InterpolationType;
    easing?: EasingFunction;
    weight: number;
    additive: boolean;
    enabled: boolean;
}

/** Animation timeline state. */
export type PlaybackState = 'playing' | 'paused' | 'stopped';

/** Animation timeline interface. */
export interface AnimationTimeline {
    duration: number;
    currentTime: number;
    playbackRate: number;
    loop: boolean;
    state: PlaybackState;

    // Tracks
    addTrack<T>(track: AnimationTrack<T>): string;
    removeTrack(id: string): void;
    getTrack(id: string): AnimationTrack | undefined;
    listTracks(): AnimationTrack[];

    // Playback
    play(): void;
    pause(): void;
    stop(): void;
    seek(time: number): void;
    setPlaybackRate(rate: number): void;

    // Update (called by host RAF loop)
    update(deltaMs: number): void;

    // Events
    onUpdate: (callback: (time: number, delta: number) => void) => () => void;
    onComplete: (callback: () => void) => () => void;
    onLoop: (callback: () => void) => () => void;

    // Evaluation
    evaluate(): Map<string, unknown>;
    evaluateTrack(trackId: string): unknown | undefined;
}

/** Track creation options. */
export interface TrackOptions<T> {
    name?: string;
    interpolation?: InterpolationType;
    easing?: EasingFunction;
    weight?: number;
    additive?: boolean;
    enabled?: boolean;
}

/** Timeline configuration. */
export interface TimelineConfig {
    duration?: number;
    loop?: boolean;
    playbackRate?: number;
    autoPlay?: boolean;
}

// ============================================================================
// Easing Library
// ============================================================================

/** Default easing functions. */
export const Easings = {
    linear: (t: number): number => t,
    easeIn: (t: number): number => t * t,
    easeOut: (t: number): number => 1 - (1 - t) * (1 - t),
    easeInOut: (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    bounce: (t: number): number => t === 1 ? 1 : 1 - Math.pow(2, -10 * t) * Math.cos(t * 20 * Math.PI),
    elastic: (t: number): number => t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t - 0.1) * 5 * Math.PI) + 1,
} as const;

// ============================================================================
// Interpolation Functions
// ============================================================================

/** Interpolate between two numeric values. */
export function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

/** Interpolate between two vectors (arrays of numbers). */
export function lerpVector(a: readonly number[], b: readonly number[], t: number): number[] {
    const len = Math.min(a.length, b.length);
    const result: number[] = [];
    for (let i = 0; i < len; i++) {
        result.push(lerp(a[i], b[i], t));
    }
    return result;
}

/** Interpolate between two color strings (hex). */
export function lerpColor(a: string, b: string, t: number): string {
    const parse = (hex: string) => {
        const h = hex.replace('#', '');
        const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
        return [
            parseInt(full.slice(0, 2), 16),
            parseInt(full.slice(2, 4), 16),
            parseInt(full.slice(4, 6), 16),
        ];
    };

    const ca = parse(a);
    const cb = parse(b);
    const result = ca.map((v, i) => Math.round(lerp(v, cb[i], t)));
    return '#' + result.map(v => v.toString(16).padStart(2, '0')).join('');
}

/** Cubic bezier easing function generator. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EasingFunction {
    return (t: number) => {
        // Newton-Raphson to find t for given x
        let u = t;
        for (let i = 0; i < 8; i++) {
            const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
            const dx = 3 * (1 - u) * (1 - u) * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2);
            if (Math.abs(dx) < 1e-6) break;
            u -= (x - t) / dx;
            u = Math.max(0, Math.min(1, u));
        }
        return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
    };
}

// ============================================================================
// Track Evaluation
// ============================================================================

/** Evaluate a value at a given time from keyframes. */
export function evaluateTrack<T>(track: AnimationTrack<T>, time: number): T | undefined {
    const keyframes = track.keyframes;
    if (keyframes.length === 0) return undefined;

    // Find surrounding keyframes
    let before = keyframes[0];
    let after = keyframes[keyframes.length - 1];

    for (let i = 0; i < keyframes.length - 1; i++) {
        if (time >= keyframes[i].time && time <= keyframes[i + 1].time) {
            before = keyframes[i];
            after = keyframes[i + 1];
            break;
        }
    }

    // Before first keyframe
    if (time <= keyframes[0].time) return keyframes[0].value;

    // After last keyframe
    if (time >= keyframes[keyframes.length - 1].time) return keyframes[keyframes.length - 1].value;

    // Calculate interpolation parameter
    const duration = after.time - before.time;
    if (duration === 0) return before.value;

    let t = (time - before.time) / duration;

    // Apply easing
    const easing = after.easing ?? track.easing;
    if (easing) {
        t = easing(t);
    }

    // Apply interpolation type
    if (track.interpolation === 'step') {
        return before.value;
    }

    return interpolateValue(before.value, after.value, t, track.interpolation);
}

/** Interpolate two values based on type. */
function interpolateValue<T>(a: T, b: T, t: number, interpolation: InterpolationType): T {
    // Numeric
    if (typeof a === 'number' && typeof b === 'number') {
        return lerp(a, b, t) as T;
    }

    // Array (vector/color components)
    if (Array.isArray(a) && Array.isArray(b)) {
        return lerpVector(a, b, t) as T;
    }

    // String color (hex)
    if (typeof a === 'string' && typeof b === 'string' && a.startsWith('#') && b.startsWith('#')) {
        return lerpColor(a, b, t) as T;
    }

    // Boolean - switch at midpoint
    if (typeof a === 'boolean' && typeof b === 'boolean') {
        return (t < 0.5 ? a : b) as T;
    }

    // Object - interpolate numeric properties
    if (a && b && typeof a === 'object' && typeof b === 'object') {
        const result: Record<string, unknown> = { ...(a as Record<string, unknown>) };
        for (const key of Object.keys(b as Record<string, unknown>)) {
            const av = (a as Record<string, unknown>)[key];
            const bv = (b as Record<string, unknown>)[key];
            if (typeof av === 'number' && typeof bv === 'number') {
                result[key] = lerp(av, bv, t);
            } else if (typeof av === 'string' && typeof bv === 'string' && av.startsWith('#') && bv.startsWith('#')) {
                result[key] = lerpColor(av, bv, t);
            } else {
                result[key] = t < 0.5 ? av : bv;
            }
        }
        return result as T;
    }

    // Default: switch at midpoint
    return t < 0.5 ? a : b;
}

// ============================================================================
// Animation Timeline Implementation
// ============================================================================

/** Create an animation timeline. */
export function createAnimationTimeline(config: TimelineConfig = {}): AnimationTimeline {
    let duration = config.duration ?? 1000;
    let currentTime = 0;
    let playbackRate = config.playbackRate ?? 1;
    let loop = config.loop ?? false;
    let state: PlaybackState = config.autoPlay ? 'playing' : 'stopped';

    const tracks = new Map<string, AnimationTrack>();

    const updateListeners = new Set<(time: number, delta: number) => void>();
    const completeListeners = new Set<() => void>();
    const loopListeners = new Set<() => void>();

    let trackCounter = 0;

    const timeline: AnimationTimeline = {
        get duration() { return duration; },
        set duration(value: number) { duration = Math.max(0, value); },

        get currentTime() { return currentTime; },
        set currentTime(value: number) { currentTime = Math.max(0, Math.min(duration, value)); },

        get playbackRate() { return playbackRate; },
        set playbackRate(value: number) { playbackRate = value; },

        get loop() { return loop; },
        set loop(value: boolean) { loop = value; },

        get state() { return state; },

        addTrack<T>(track: AnimationTrack<T>): string {
            const id = track.id || `track-${++trackCounter}`;
            tracks.set(id, track as AnimationTrack);

            // Auto-extend duration to fit track
            if (track.keyframes.length > 0) {
                const lastTime = track.keyframes[track.keyframes.length - 1].time;
                if (lastTime > duration) duration = lastTime;
            }

            return id;
        },

        removeTrack(id: string) {
            tracks.delete(id);
        },

        getTrack(id: string) {
            return tracks.get(id);
        },

        listTracks() {
            return Array.from(tracks.values());
        },

        play() {
            if (state === 'stopped' && currentTime >= duration) currentTime = 0;
            state = 'playing';
        },

        pause() {
            if (state === 'playing') state = 'paused';
        },

        stop() {
            state = 'stopped';
            currentTime = 0;
        },

        seek(time: number) {
            currentTime = Math.max(0, Math.min(duration, time));
        },

        setPlaybackRate(rate: number) {
            playbackRate = rate;
        },

        update(deltaMs: number) {
            if (state !== 'playing') return;

            const scaledDelta = deltaMs * playbackRate;
            const previousTime = currentTime;
            currentTime += scaledDelta;

            for (const listener of updateListeners) {
                try {
                    listener(currentTime, scaledDelta);
                } catch {
                    // Ignore listener errors
                }
            }

            if (currentTime >= duration) {
                if (loop) {
                    currentTime = currentTime % duration;
                    for (const listener of loopListeners) {
                        listener();
                    }
                } else {
                    currentTime = duration;
                    state = 'paused';
                    for (const listener of completeListeners) {
                        listener();
                    }
                }
            }

            // Ensure previousTime is used (avoids unused variable)
            void previousTime;
        },

        onUpdate(callback: (time: number, delta: number) => void) {
            updateListeners.add(callback);
            return () => updateListeners.delete(callback);
        },

        onComplete(callback: () => void) {
            completeListeners.add(callback);
            return () => completeListeners.delete(callback);
        },

        onLoop(callback: () => void) {
            loopListeners.add(callback);
            return () => loopListeners.delete(callback);
        },

        evaluate() {
            const results = new Map<string, unknown>();
            for (const [id, track] of tracks) {
                if (!track.enabled) continue;
                const value = evaluateTrack(track, currentTime);
                if (value !== undefined) {
                    results.set(id, value);
                }
            }
            return results;
        },

        evaluateTrack(id: string) {
            const track = tracks.get(id);
            if (!track || !track.enabled) return undefined;
            return evaluateTrack(track, currentTime);
        },
    };

    return timeline;
}

// ============================================================================
// Track Builders
// ============================================================================

/** Create a numeric animation track. */
export function createNumericTrack(
    nodeId: NodeID,
    property: string,
    keyframes: Array<{ time: number; value: number; easing?: EasingFunction }>,
    opts: TrackOptions<number> = {},
): AnimationTrack<number> {
    return {
        id: opts.name ?? `${nodeId}.${property}`,
        name: opts.name ?? property,
        target: { nodeId, property },
        keyframes,
        interpolation: opts.interpolation ?? 'linear',
        easing: opts.easing,
        weight: opts.weight ?? 1,
        additive: opts.additive ?? false,
        enabled: opts.enabled ?? true,
    };
}

/** Create a vector animation track. */
export function createVectorTrack(
    nodeId: NodeID,
    property: string,
    keyframes: Array<{ time: number; value: number[]; easing?: EasingFunction }>,
    opts: TrackOptions<number[]> = {},
): AnimationTrack<number[]> {
    return {
        id: opts.name ?? `${nodeId}.${property}`,
        name: opts.name ?? property,
        target: { nodeId, property },
        keyframes,
        interpolation: opts.interpolation ?? 'linear',
        easing: opts.easing,
        weight: opts.weight ?? 1,
        additive: opts.additive ?? false,
        enabled: opts.enabled ?? true,
    };
}

// ============================================================================
// Animation Binding
// ============================================================================

/** Apply evaluated animation values to a node update callback. */
export function applyAnimationValues(
    values: Map<string, unknown>,
    tracks: AnimationTrack[],
    apply: (nodeId: NodeID, property: string, value: unknown) => void,
): void {
    const trackMap = new Map(tracks.map(t => [t.id, t]));
    for (const [trackId, value] of values) {
        const track = trackMap.get(trackId);
        if (!track) continue;
        apply(track.target.nodeId, track.target.property, value);
    }
}

// ============================================================================
// Export Types
// ============================================================================

export type {
    NodeID,
};